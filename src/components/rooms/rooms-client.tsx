"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CalendarRange,
  CheckCircle2,
  DoorOpen,
  Loader2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  bulkAssignStudentsToRoom,
  createDormitory,
  createDormitoryCycle,
  createRoom,
  deleteDormitoryPermanent,
  deleteRoomPermanent,
  toggleDormitoryActive,
  toggleRoomActive,
  transferStudentRoom,
  updateDormitory,
  updateRoom,
} from "@/app/actions/rooms";
import { formatThaiDate, getBangkokDateISO } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";
import type { Dormitory, DormitoryCycle, Room } from "@/types/database";

interface AssignableStudent {
  id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  nickname: string | null;
  religious_grade: string | null;
  general_grade: string | null;
  grade_level: string | null;
  classroom: string | null;
  status: string;
}

interface ActiveStayItem {
  id: string;
  student_id: string;
  room_id: string;
  dormitory_id: string;
  cycle_id: string;
  label: string;
}

type LifecycleAction =
  | {
      kind: "deactivate";
      target: "dormitory" | "room";
      id: string;
      code: string;
      name: string;
      dormName?: string;
      activeOccupancy: number;
      roomCount?: number;
      activeRoomCount?: number;
    }
  | {
      kind: "reactivate";
      target: "dormitory" | "room";
      id: string;
      code: string;
      name: string;
      dormName?: string;
    }
  | {
      kind: "delete";
      target: "dormitory" | "room";
      id: string;
      code: string;
      name: string;
      dormName?: string;
      blockedReason?: string;
      isActive?: boolean;
      activeOccupancy?: number;
      roomCount?: number;
      activeRoomCount?: number;
    };

function formatDormTypeLabel(type: Dormitory["type"]): string {
  if (type === "male") return "หอพักชาย";
  if (type === "female") return "หอพักหญิง";
  return "หอพักรวม";
}

export function RoomsClient({
  dormitories,
  rooms,
  cycles,
  occupancyByRoom,
  roomRoster,
  roomRefCounts,
  dormRefCounts,
  students,
  activeStays,
  isAdmin,
}: {
  dormitories: Dormitory[];
  rooms: Room[];
  cycles: DormitoryCycle[];
  occupancyByRoom: Record<string, number>;
  roomRoster: Record<
    string,
    Array<{ stay_id: string; student_id: string; student_code: string; full_name: string }>
  >;
  roomRefCounts: Record<string, number>;
  dormRefCounts: Record<string, number>;
  students: AssignableStudent[];
  activeStays: ActiveStayItem[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const activeDormitories = React.useMemo(
    () => dormitories.filter((d) => d.is_active),
    [dormitories]
  );
  const selectableCycles = React.useMemo(
    () => cycles.filter((c) => c.status !== "closed"),
    [cycles]
  );
  const defaultCycleId =
    selectableCycles.find((c) => c.status === "active")?.id ??
    selectableCycles[0]?.id ??
    "";

  // Modals
  const [dormModal, setDormModal] = React.useState(false);
  const [roomModal, setRoomModal] = React.useState(false);
  const [editingDorm, setEditingDorm] = React.useState<Dormitory | null>(null);
  const [editingRoom, setEditingRoom] = React.useState<Room | null>(null);
  const [cycleModal, setCycleModal] = React.useState(false);
  const [assignModal, setAssignModal] = React.useState(false);
  const [transferModal, setTransferModal] = React.useState(false);
  const [lifecycle, setLifecycle] = React.useState<LifecycleAction | null>(null);

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Forms
  const [dormForm, setDormForm] = React.useState({
    code: "",
    name: "",
    description: "",
    type: "male" as "male" | "female" | "mixed",
  });
  const [roomForm, setRoomForm] = React.useState({
    dormitory_id: activeDormitories[0]?.id ?? "",
    code: "",
    name: "",
    zone: "",
    floor: "1",
    capacity: "6",
  });
  const [cycleForm, setCycleForm] = React.useState({
    name: "",
    academic_year: "2569",
    semester: "2",
    start_date: getBangkokDateISO(),
    end_date: getBangkokDateISO(),
    status: "active",
  });

  // Bulk Assign State
  const [assignCycleId, setAssignCycleId] = React.useState(defaultCycleId);
  const [assignDormId, setAssignDormId] = React.useState(activeDormitories[0]?.id ?? "");
  const activeRoomsForAssignDorm = React.useMemo(
    () => rooms.filter((r) => r.dormitory_id === assignDormId && r.is_active),
    [rooms, assignDormId]
  );
  const [assignRoomId, setAssignRoomId] = React.useState(
    activeRoomsForAssignDorm[0]?.id ?? ""
  );
  const [assignStartDate, setAssignStartDate] = React.useState(getBangkokDateISO());
  const [assignNote, setAssignNote] = React.useState("");
  const [assignSearch, setAssignSearch] = React.useState("");
  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);

  // Transfer State
  const [transferForm, setTransferForm] = React.useState({
    student_stay_id: activeStays[0]?.id ?? "",
    to_dormitory_id: activeDormitories[0]?.id ?? "",
    to_room_id: "",
    effective_date: getBangkokDateISO(),
    reason: "",
  });

  // Lifecycle Confirm State
  const [lifecycleReason, setLifecycleReason] = React.useState("");
  const [confirmCodeInput, setConfirmCodeInput] = React.useState("");

  // Sync assign room when dorm changes
  React.useEffect(() => {
    const valid = rooms.filter((r) => r.dormitory_id === assignDormId && r.is_active);
    if (!valid.some((r) => r.id === assignRoomId)) {
      setAssignRoomId(valid[0]?.id ?? "");
    }
  }, [assignDormId, assignRoomId, rooms]);

  // Sync transfer student stay & target room
  React.useEffect(() => {
    if (!activeStays.some((s) => s.id === transferForm.student_stay_id)) {
      setTransferForm((prev) => ({ ...prev, student_stay_id: activeStays[0]?.id ?? "" }));
    }
  }, [activeStays, transferForm.student_stay_id]);

  const transferTargetRooms = React.useMemo(
    () => rooms.filter((r) => r.dormitory_id === transferForm.to_dormitory_id && r.is_active),
    [rooms, transferForm.to_dormitory_id]
  );

  React.useEffect(() => {
    if (!transferTargetRooms.some((r) => r.id === transferForm.to_room_id)) {
      setTransferForm((prev) => ({
        ...prev,
        to_room_id: transferTargetRooms[0]?.id ?? "",
      }));
    }
  }, [transferTargetRooms, transferForm.to_room_id]);

  // Unassigned students for the selected cycle
  const assignedStudentIdSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of activeStays) {
      if (!assignCycleId || s.cycle_id === assignCycleId) {
        set.add(s.student_id);
      }
    }
    return set;
  }, [activeStays, assignCycleId]);

  const unassignedStudents = React.useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return students.filter((st) => {
      if (assignedStudentIdSet.has(st.id)) return false;
      if (!q) return true;
      const hay = `${st.student_code} ${st.first_name} ${st.last_name} ${st.nickname ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [students, assignedStudentIdSet, assignSearch]);

  const selectedAssignRoom = rooms.find((r) => r.id === assignRoomId) ?? null;
  const selectedAssignRoomOcc = selectedAssignRoom
    ? occupancyByRoom[selectedAssignRoom.id] || 0
    : 0;
  const selectedAssignRoomAvail = selectedAssignRoom
    ? Math.max(0, selectedAssignRoom.capacity - selectedAssignRoomOcc)
    : 0;
  const overCapacity =
    selectedAssignRoom !== null && selectedStudentIds.length > selectedAssignRoomAvail;

  function openAssignModal(presetDormId?: string, presetRoomId?: string) {
    setError(null);
    setSelectedStudentIds([]);
    setAssignSearch("");
    setAssignNote("");
    setAssignStartDate(getBangkokDateISO());
    if (!assignCycleId && defaultCycleId) {
      setAssignCycleId(defaultCycleId);
    }
    if (presetDormId) {
      setAssignDormId(presetDormId);
      setAssignRoomId(presetRoomId ?? "");
    } else if (!activeDormitories.some((d) => d.id === assignDormId)) {
      setAssignDormId(activeDormitories[0]?.id ?? "");
    }
    setAssignModal(true);
  }

  function openTransferModal(presetStayId?: string) {
    setError(null);
    setTransferForm((prev) => ({
      ...prev,
      student_stay_id: presetStayId ?? activeStays[0]?.id ?? "",
      to_dormitory_id: activeDormitories.some((d) => d.id === prev.to_dormitory_id)
        ? prev.to_dormitory_id
        : activeDormitories[0]?.id ?? "",
      effective_date: getBangkokDateISO(),
      reason: "",
    }));
    setTransferModal(true);
  }

  function openLifecycleModal(action: LifecycleAction) {
    setError(null);
    setLifecycleReason("");
    setConfirmCodeInput("");
    setLifecycle(action);
  }

  function closeLifecycleModal() {
    setLifecycle(null);
    setError(null);
    setLifecycleReason("");
    setConfirmCodeInput("");
  }

  function toggleStudentSelection(id: string) {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectUpToAvailable() {
    if (selectedAssignRoomAvail <= 0) return;
    const ids = unassignedStudents.slice(0, selectedAssignRoomAvail).map((s) => s.id);
    setSelectedStudentIds(ids);
  }

  async function submitAction(
    fn: () => Promise<{ ok: boolean; error?: string }>,
    successMsg: string,
    onDone: () => void
  ) {
    setSaving(true);
    setError(null);
    const res = await fn();
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "ดำเนินการไม่สำเร็จ");
      return;
    }
    onDone();
    setBanner({ type: "ok", text: successMsg });
    router.refresh();
  }

  async function handleLifecycleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!lifecycle) return;

    if (lifecycle.kind === "deactivate") {
      if (lifecycle.activeOccupancy > 0) {
        setError(`ยังมีผู้พักปัจจุบัน ${lifecycle.activeOccupancy} คน ไม่สามารถปิดใช้งานได้`);
        return;
      }
      if (!lifecycleReason.trim()) {
        setError("กรุณาระบุเหตุผลในการปิดใช้งาน");
        return;
      }
      const fn =
        lifecycle.target === "dormitory"
          ? () =>
              toggleDormitoryActive({
                id: lifecycle.id,
                is_active: false,
                reason: lifecycleReason.trim(),
              })
          : () =>
              toggleRoomActive({
                id: lifecycle.id,
                is_active: false,
                reason: lifecycleReason.trim(),
              });
      await submitAction(
        fn,
        `ปิดใช้งาน${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"} ${lifecycle.code} เรียบร้อยแล้ว`,
        closeLifecycleModal
      );
      return;
    }

    if (lifecycle.kind === "reactivate") {
      const fn =
        lifecycle.target === "dormitory"
          ? () =>
              toggleDormitoryActive({
                id: lifecycle.id,
                is_active: true,
                reason: lifecycleReason.trim() || null,
              })
          : () =>
              toggleRoomActive({
                id: lifecycle.id,
                is_active: true,
                reason: lifecycleReason.trim() || null,
              });
      await submitAction(
        fn,
        `เปิดใช้งาน${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"} ${lifecycle.code} อีกครั้งเรียบร้อยแล้ว`,
        closeLifecycleModal
      );
      return;
    }

    // Permanent delete
    if (confirmCodeInput.trim() !== lifecycle.code) {
      setError(`กรุณาพิมพ์รหัส "${lifecycle.code}" ให้ตรงกันก่อนยืนยันลบถาวร`);
      return;
    }
    const fn =
      lifecycle.target === "dormitory"
        ? () =>
            deleteDormitoryPermanent({
              id: lifecycle.id,
              confirm_code: confirmCodeInput.trim(),
              reason: lifecycleReason.trim() || null,
            })
        : () =>
            deleteRoomPermanent({
              id: lifecycle.id,
              confirm_code: confirmCodeInput.trim(),
              reason: lifecycleReason.trim() || null,
            });
    await submitAction(
      fn,
      `ลบถาวร${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"} ${lifecycle.code} เรียบร้อยแล้ว`,
      closeLifecycleModal
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="หอพักและห้องพัก"
        description="จัดการอาคารหอพักชาย/หญิง ห้องพัก รอบการพักอาศัย การจัดห้องครั้งแรก และการย้ายห้อง"
        actions={
          isAdmin && (
            <>
              <Button variant="primary" size="sm" onClick={() => openAssignModal()}>
                <UserPlus className="h-4 w-4" />
                จัดนักเรียนเข้าห้อง
              </Button>
              <Button variant="outline" size="sm" onClick={() => openTransferModal()}>
                <ArrowLeftRight className="h-4 w-4" />
                ย้ายห้องนักเรียน
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError(null);
                  setCycleModal(true);
                }}
              >
                <CalendarRange className="h-4 w-4" />
                เพิ่มรอบหอพัก
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError(null);
                  setDormModal(true);
                }}
              >
                <Building2 className="h-4 w-4" />
                เพิ่มหอพัก
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError(null);
                  setRoomForm((prev) => ({
                    ...prev,
                    dormitory_id: activeDormitories[0]?.id ?? "",
                  }));
                  setRoomModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                เพิ่มห้องพัก
              </Button>
            </>
          )
        }
      />

      {banner && (
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm",
            banner.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          )}
        >
          <span className="flex items-center gap-2">
            {banner.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline opacity-75 hover:opacity-100"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Dormitory Cycles */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="h-4 w-4 text-slate-500" />
            รอบการพักอาศัย / ภาคเรียน
          </CardTitle>
        </CardHeader>
        <CardContent>
          {cycles.length === 0 ? (
            <p className="text-sm text-slate-500">
              ยังไม่มีรอบหอพัก กรุณาเพิ่มรอบหอพักก่อนเริ่มจัดนักเรียนเข้าห้องและเช็กชื่อ
            </p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {cycles.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {formatThaiDate(c.start_date)} – {formatThaiDate(c.end_date)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      c.status === "active"
                        ? "success"
                        : c.status === "planned"
                        ? "info"
                        : "muted"
                    }
                  >
                    {c.status === "active"
                      ? "ใช้งานอยู่"
                      : c.status === "planned"
                      ? "วางแผน"
                      : "ปิดรอบแล้ว"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary Bar */}
      {isAdmin && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-xs">
          <span className="flex items-center gap-1.5 font-medium text-slate-800">
            <Users className="h-4 w-4 text-blue-600" />
            นักเรียนสถานะปกติทั้งหมด {students.length} คน
          </span>
          <span>·</span>
          <span>จัดห้องแล้ว {activeStays.length} รายการ</span>
          <span>·</span>
          <span className={unassignedStudents.length > 0 ? "font-semibold text-amber-700" : "text-emerald-700"}>
            รอจัดห้อง {students.filter((st) => !activeStays.some((a) => a.student_id === st.id && (!defaultCycleId || a.cycle_id === defaultCycleId))).length} คน
          </span>
        </div>
      )}

      {/* Dormitories & Rooms Grid */}
      {dormitories.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-6 w-6" />}
          title="ยังไม่มีข้อมูลหอพัก"
          description="ผู้ดูแลระบบสามารถเพิ่มอาคารหอพักและห้องพักเพื่อเริ่มใช้งานระบบ"
        />
      ) : (
        dormitories.map((dorm) => {
          const dormRooms = rooms.filter((r) => r.dormitory_id === dorm.id);
          const dormOcc = dormRooms.reduce(
            (sum, r) => sum + (occupancyByRoom[r.id] || 0),
            0
          );
          const dormCap = dormRooms.reduce((sum, r) => sum + r.capacity, 0);
          const activeRoomCount = dormRooms.filter((r) => r.is_active).length;
          const dormRefCount = dormRefCounts[dorm.id] || 0;
          const canDeleteDorm = dormRooms.length === 0 && dormRefCount === 0;

          return (
            <Card key={dorm.id} className={!dorm.is_active ? "border-slate-300 bg-slate-50/40" : ""}>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2
                      className={cn(
                        "h-4.5 w-4.5",
                        dorm.is_active ? "text-[#1e3a5f]" : "text-slate-400"
                      )}
                    />
                    <CardTitle className={dorm.is_active ? "" : "text-slate-600"}>
                      {dorm.name}
                    </CardTitle>
                    <Badge variant="default" className="font-mono">
                      {dorm.code}
                    </Badge>
                    <Badge variant="info">{formatDormTypeLabel(dorm.type)}</Badge>
                    {/* Operational Status Badge */}
                    {dorm.is_active ? (
                      <Badge variant="active">เปิดใช้งาน</Badge>
                    ) : (
                      <Badge variant="inactive">ปิดใช้งาน</Badge>
                    )}
                    {/* Occupancy Badge */}
                    {dormCap > 0 && dormOcc === 0 ? (
                      <Badge variant="vacant">ห้องว่าง</Badge>
                    ) : dormCap > 0 && dormOcc >= dormCap ? (
                      <Badge variant="full">เต็ม · ผู้พัก {dormOcc}/{dormCap} คน</Badge>
                    ) : dormOcc > 0 ? (
                      <Badge variant="occupied">มีผู้พัก · {dormOcc}/{dormCap} คน</Badge>
                    ) : null}
                  </div>
                  <CardDescription>
                    {dormRooms.length} ห้อง (เปิดใช้ {activeRoomCount} ห้อง) · ผู้พักรวม {dormOcc} / {dormCap} คน
                    {dorm.description ? ` · ${dorm.description}` : ""}
                  </CardDescription>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setError(null);
                        setEditingDorm(dorm);
                        setDormForm({
                          code: dorm.code,
                          name: dorm.name,
                          description: dorm.description ?? "",
                          type: dorm.type,
                        });
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      แก้ไข
                    </Button>

                    {dorm.is_active ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="warning"
                        onClick={() =>
                          openLifecycleModal({
                            kind: "deactivate",
                            target: "dormitory",
                            id: dorm.id,
                            code: dorm.code,
                            name: dorm.name,
                            activeOccupancy: dormOcc,
                            roomCount: dormRooms.length,
                            activeRoomCount,
                          })
                        }
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        ปิดใช้งาน
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900"
                        onClick={() =>
                          openLifecycleModal({
                            kind: "reactivate",
                            target: "dormitory",
                            id: dorm.id,
                            code: dorm.code,
                            name: dorm.name,
                          })
                        }
                      >
                        <Power className="h-3.5 w-3.5" />
                        เปิดใช้งานอีกครั้ง
                      </Button>
                    )}

                    <span className="hidden h-5 w-px bg-slate-300 sm:inline-block" aria-hidden="true" />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className={cn(
                        "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800",
                        !canDeleteDorm && "opacity-75"
                      )}
                      onClick={() =>
                        openLifecycleModal({
                          kind: "delete",
                          target: "dormitory",
                          id: dorm.id,
                          code: dorm.code,
                          name: dorm.name,
                          isActive: dorm.is_active,
                          activeOccupancy: dormOcc,
                          roomCount: dormRooms.length,
                          activeRoomCount,
                          blockedReason:
                            dormRooms.length > 0
                              ? `หอพักนี้ยังมีห้องพักภายใน ${dormRooms.length} ห้อง กรุณาลบหรือย้ายห้องพักออกก่อนลบหอพัก`
                              : dormRefCount > 0
                              ? `หอพักนี้มีประวัติหรือข้อมูลอ้างอิงในระบบ ${dormRefCount} รายการ จึงไม่สามารถลบถาวรได้ แนะนำให้ปิดใช้งานแทน`
                              : undefined,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบถาวร
                    </Button>
                  </div>
                )}
              </CardHeader>

              <CardContent>
                {dormRooms.length === 0 ? (
                  <p className="text-sm text-slate-400">ยังไม่มีห้องพักในหอนี้</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {dormRooms.map((room) => {
                      const occ = occupancyByRoom[room.id] || 0;
                      const pct = Math.min(100, Math.round((occ / room.capacity) * 100));
                      const roster = roomRoster[room.id] || [];
                      const canDeleteRoom = (roomRefCounts[room.id] || 0) === 0;
                      const isFull = occ >= room.capacity;

                      return (
                        <div
                          key={room.id}
                          className={cn(
                            "flex flex-col justify-between rounded-xl border p-4 shadow-xs transition-colors",
                            room.is_active
                              ? "border-slate-200 bg-white"
                              : "border-slate-300 bg-slate-50"
                          )}
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <DoorOpen
                                  className={cn(
                                    "h-4 w-4",
                                    room.is_active ? "text-slate-500" : "text-slate-400"
                                  )}
                                />
                                <span className="text-sm font-bold text-slate-900">
                                  ห้อง {room.code}
                                </span>
                                <span className="text-xs font-mono text-slate-400">
                                  ({dorm.code}/{room.code})
                                </span>
                                {room.zone && <Badge variant="muted">{room.zone}</Badge>}
                              </div>
                            </div>

                            {/* Badges: Operational Status + Occupancy Status */}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {room.is_active ? (
                                <Badge variant="active">เปิดใช้งาน</Badge>
                              ) : (
                                <Badge variant="inactive">ปิดใช้งาน</Badge>
                              )}

                              {occ === 0 ? (
                                <Badge variant="vacant">ห้องว่าง · 0/{room.capacity} คน</Badge>
                              ) : isFull ? (
                                <Badge variant="full">เต็ม · ผู้พัก {occ}/{room.capacity} คน</Badge>
                              ) : (
                                <Badge variant="occupied">
                                  มีผู้พัก · ผู้พัก {occ}/{room.capacity} คน
                                </Badge>
                              )}
                            </div>

                            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  isFull
                                    ? "bg-rose-500"
                                    : occ > 0
                                    ? "bg-amber-500"
                                    : "bg-slate-300"
                                )}
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            <p className="mt-1.5 text-xs text-slate-500">
                              ว่าง {Math.max(0, room.capacity - occ)} ที่ · ความจุ {room.capacity} คน ({pct}%)
                            </p>

                            {/* Compact Roster */}
                            {roster.length > 0 && (
                              <div className="mt-3 space-y-1 border-t border-slate-100 pt-2">
                                <p className="text-[11px] font-semibold text-slate-500">
                                  ผู้พักในห้อง ({roster.length} คน)
                                </p>
                                <ul className="max-h-24 space-y-0.5 overflow-y-auto text-xs text-slate-700">
                                  {roster.map((m) => (
                                    <li key={m.stay_id} className="truncate">
                                      <span className="font-mono text-slate-400">
                                        {m.student_code}
                                      </span>{" "}
                                      {m.full_name}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>

                          {isAdmin && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {room.is_active && dorm.is_active && !isFull && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs text-blue-700 border-blue-200 bg-blue-50 hover:bg-blue-100"
                                    onClick={() => openAssignModal(dorm.id, room.id)}
                                  >
                                    <UserPlus className="h-3 w-3" />
                                    จัดเข้าห้อง
                                  </Button>
                                )}

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    setError(null);
                                    setEditingRoom(room);
                                    setRoomForm({
                                      dormitory_id: room.dormitory_id,
                                      code: room.code,
                                      name: room.name ?? "",
                                      zone: room.zone ?? "",
                                      floor: room.floor !== null ? String(room.floor) : "",
                                      capacity: String(room.capacity),
                                    });
                                  }}
                                >
                                  <Pencil className="h-3 w-3" />
                                  แก้ไข
                                </Button>

                                {room.is_active ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="warning"
                                    className="h-7 px-2 text-xs"
                                    onClick={() =>
                                      openLifecycleModal({
                                        kind: "deactivate",
                                        target: "room",
                                        id: room.id,
                                        code: room.code,
                                        name: room.name || `ห้อง ${room.code}`,
                                        dormName: `${dorm.name} (${dorm.code})`,
                                        activeOccupancy: occ,
                                      })
                                    }
                                  >
                                    <PowerOff className="h-3 w-3" />
                                    ปิดใช้งาน
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                    onClick={() =>
                                      openLifecycleModal({
                                        kind: "reactivate",
                                        target: "room",
                                        id: room.id,
                                        code: room.code,
                                        name: room.name || `ห้อง ${room.code}`,
                                        dormName: `${dorm.name} (${dorm.code})`,
                                      })
                                    }
                                  >
                                    <Power className="h-3 w-3" />
                                    เปิดใช้งานอีกครั้ง
                                  </Button>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 border-l border-slate-200 pl-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className={cn(
                                    "h-7 px-2 text-xs border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100",
                                    !canDeleteRoom && "opacity-75"
                                  )}
                                  onClick={() =>
                                    openLifecycleModal({
                                      kind: "delete",
                                      target: "room",
                                      id: room.id,
                                      code: room.code,
                                      name: room.name || `ห้อง ${room.code}`,
                                      dormName: `${dorm.name} (${dorm.code})`,
                                      isActive: room.is_active,
                                      activeOccupancy: occ,
                                      blockedReason: !canDeleteRoom
                                        ? `ห้อง ${dorm.code}/${room.code} เคยถูกใช้งานหรือมีประวัติอ้างอิงอยู่ ${roomRefCounts[room.id]} รายการ จึงไม่สามารถลบถาวรได้ แนะนำให้ปิดใช้งานแทน`
                                        : undefined,
                                    })
                                  }
                                >
                                  <Trash2 className="h-3 w-3" />
                                  ลบถาวร
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })
      )}

      {/* Bulk Initial Room Assignment Modal */}
      <Modal
        open={assignModal}
        onClose={() => setAssignModal(false)}
        title="จัดนักเรียนเข้าห้องพัก (ครั้งแรก)"
        description="เลือกเฉพาะนักเรียนที่ยังไม่มีรายการพักอาศัยในรอบนี้ สามารถเลือกได้หลายคนพร้อมกัน"
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!assignCycleId || !assignDormId || !assignRoomId) {
              setError("กรุณาเลือกรอบหอพัก หอพัก และห้องพักให้ครบถ้วน");
              return;
            }
            if (selectedStudentIds.length === 0) {
              setError("กรุณาเลือกนักเรียนอย่างน้อย 1 คน");
              return;
            }
            if (overCapacity) {
              setError(
                `เลือกนักเรียนเกินความจุห้อง (ว่าง ${selectedAssignRoomAvail} ที่ แต่เลือก ${selectedStudentIds.length} คน)`
              );
              return;
            }
            submitAction(
              () =>
                bulkAssignStudentsToRoom({
                  student_ids: selectedStudentIds,
                  dormitory_id: assignDormId,
                  room_id: assignRoomId,
                  cycle_id: assignCycleId,
                  start_date: assignStartDate,
                  note: assignNote || null,
                }),
              `จัดนักเรียนเข้าห้องจำนวน ${selectedStudentIds.length} คนเรียบร้อยแล้ว`,
              () => {
                setAssignModal(false);
                setSelectedStudentIds([]);
              }
            );
          }}
          className="space-y-4"
        >
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>รอบการพักอาศัย *</Label>
              <Select
                required
                value={assignCycleId}
                onChange={(e) => {
                  setAssignCycleId(e.target.value);
                  setSelectedStudentIds([]);
                }}
              >
                {selectableCycles.length === 0 && (
                  <option value="">ยังไม่มีรอบหอพักที่เปิดใช้งาน</option>
                )}
                {selectableCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>วันที่เริ่มเข้าพัก *</Label>
              <Input
                type="date"
                required
                value={assignStartDate}
                onChange={(e) => setAssignStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>หอพัก (เฉพาะที่เปิดใช้งาน) *</Label>
              <Select
                required
                value={assignDormId}
                onChange={(e) => {
                  setAssignDormId(e.target.value);
                  setSelectedStudentIds([]);
                }}
              >
                {activeDormitories.length === 0 && (
                  <option value="">ไม่มีหอพักที่เปิดใช้งาน</option>
                )}
                {activeDormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code}) · {formatDormTypeLabel(d.type)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ห้องพัก (เฉพาะที่เปิดใช้งาน) *</Label>
              <Select
                required
                value={assignRoomId}
                onChange={(e) => setAssignRoomId(e.target.value)}
              >
                {activeRoomsForAssignDorm.length === 0 && (
                  <option value="">ไม่มีห้องพักที่เปิดใช้งานในหอนี้</option>
                )}
                {activeRoomsForAssignDorm.map((r) => {
                  const occ = occupancyByRoom[r.id] || 0;
                  const avail = Math.max(0, r.capacity - occ);
                  return (
                    <option key={r.id} value={r.id}>
                      ห้อง {r.code} {r.zone ? `(${r.zone})` : ""} — {occ}/{r.capacity} คน (ว่าง {avail})
                    </option>
                  );
                })}
              </Select>
            </div>
          </div>

          {/* Room Capacity Summary */}
          {selectedAssignRoom && (
            <div
              className={cn(
                "grid grid-cols-3 gap-2 rounded-xl border p-3 text-center text-xs",
                overCapacity
                  ? "border-rose-300 bg-rose-50 text-rose-800"
                  : selectedAssignRoomAvail === 0
                  ? "border-rose-200 bg-rose-50 text-rose-700"
                  : "border-blue-200 bg-blue-50 text-blue-900"
              )}
            >
              <div>
                <p className="opacity-75">ความจุห้อง</p>
                <p className="text-base font-bold">{selectedAssignRoom.capacity} คน</p>
              </div>
              <div>
                <p className="opacity-75">ผู้พักปัจจุบัน</p>
                <p className="text-base font-bold">{selectedAssignRoomOcc} คน</p>
              </div>
              <div>
                <p className="opacity-75">ที่ว่างคงเหลือ</p>
                <p className="text-base font-bold">
                  {selectedAssignRoomAvail} ที่
                  {selectedStudentIds.length > 0 && (
                    <span className="ml-1 text-xs font-medium">
                      (หลังจัด {selectedAssignRoomAvail - selectedStudentIds.length})
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Student Search & Checklist */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>
                เลือกนักเรียนที่ยังไม่มีห้องพัก (เลือกแล้ว {selectedStudentIds.length} คน)
              </Label>
              <div className="flex gap-2">
                {selectedAssignRoomAvail > 0 && unassignedStudents.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={selectUpToAvailable}
                  >
                    เลือกเท่าที่ว่าง ({Math.min(selectedAssignRoomAvail, unassignedStudents.length)})
                  </Button>
                )}
                {selectedStudentIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setSelectedStudentIds([])}
                  >
                    ล้างที่เลือก
                  </Button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="ค้นหาด้วยรหัสนักเรียน ชื่อ หรือนามสกุล..."
                value={assignSearch}
                onChange={(e) => setAssignSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {unassignedStudents.length === 0 ? (
                <p className="p-4 text-center text-sm text-slate-500">
                  ไม่พบนักเรียนที่ยังไม่มีห้องพักในรอบนี้
                </p>
              ) : (
                unassignedStudents.map((st) => {
                  const checked = selectedStudentIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-slate-50",
                        checked && "bg-blue-50/70"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudentSelection(st.id)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-mono text-xs font-semibold text-slate-600 w-20 shrink-0">
                        {st.student_code}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900 truncate">
                          {st.first_name} {st.last_name}
                          {st.nickname ? ` (${st.nickname})` : ""}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          ศาสนา: {st.religious_grade || "-"} · สามัญ: {st.general_grade || "-"}
                          {!st.religious_grade && !st.general_grade && (st.grade_level || st.classroom)
                            ? ` (เดิม: ${[st.grade_level, st.classroom].filter(Boolean).join(" / ")})`
                            : ""}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="space-y-1">
            <Label>หมายเหตุ (ถ้ามี)</Label>
            <Input
              placeholder="เช่น จัดห้องครั้งแรกภาคเรียน 2/2569"
              value={assignNote}
              onChange={(e) => setAssignNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignModal(false)}>
              ยกเลิก
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={
                saving ||
                selectedStudentIds.length === 0 ||
                !assignRoomId ||
                !assignCycleId ||
                overCapacity ||
                selectedAssignRoomAvail === 0
              }
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              ยืนยันจัดเข้าห้อง ({selectedStudentIds.length} คน)
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Dormitory Modal */}
      <Modal open={dormModal} onClose={() => setDormModal(false)} title="เพิ่มหอพักใหม่">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () => createDormitory(dormForm),
              `เพิ่มหอพัก ${dormForm.code} เรียบร้อยแล้ว`,
              () => {
                setDormModal(false);
                setDormForm({ code: "", name: "", description: "", type: "male" });
              }
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>รหัสหอพัก *</Label>
              <Input
                required
                placeholder="เช่น AL หรือ AP"
                value={dormForm.code}
                onChange={(e) => setDormForm({ ...dormForm, code: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ประเภทหอพัก *</Label>
              <Select
                value={dormForm.type}
                onChange={(e) =>
                  setDormForm({
                    ...dormForm,
                    type: e.target.value as "male" | "female" | "mixed",
                  })
                }
              >
                <option value="male">หอพักชาย</option>
                <option value="female">หอพักหญิง</option>
                <option value="mixed">หอพักรวม</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label>ชื่อหอพัก *</Label>
            <Input
              required
              placeholder="เช่น Asrama Lelaki"
              value={dormForm.name}
              onChange={(e) => setDormForm({ ...dormForm, name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>รายละเอียด</Label>
            <Input
              value={dormForm.description}
              onChange={(e) => setDormForm({ ...dormForm, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDormModal(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึก
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Room Modal */}
      <Modal open={roomModal} onClose={() => setRoomModal(false)} title="เพิ่มห้องพักใหม่">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () =>
                createRoom({
                  ...roomForm,
                  floor: Number(roomForm.floor) || null,
                  capacity: Number(roomForm.capacity) || 6,
                }),
              `เพิ่มห้อง ${roomForm.code} เรียบร้อยแล้ว`,
              () => {
                setRoomModal(false);
                setRoomForm((prev) => ({ ...prev, code: "", name: "", zone: "" }));
              }
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>หอพัก (เฉพาะที่เปิดใช้งาน) *</Label>
            <Select
              required
              value={roomForm.dormitory_id}
              onChange={(e) => setRoomForm({ ...roomForm, dormitory_id: e.target.value })}
            >
              {activeDormitories.length === 0 && (
                <option value="">ไม่มีหอพักที่เปิดใช้งาน</option>
              )}
              {activeDormitories.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>รหัสห้อง *</Label>
              <Input
                required
                placeholder="เช่น A1"
                value={roomForm.code}
                onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>โซน / ปีก</Label>
              <Input
                placeholder="เช่น ปีก A"
                value={roomForm.zone}
                onChange={(e) => setRoomForm({ ...roomForm, zone: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชั้น</Label>
              <Input
                type="number"
                value={roomForm.floor}
                onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ความจุ (คน)</Label>
              <Input
                type="number"
                min={1}
                value={roomForm.capacity}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRoomModal(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving || !roomForm.dormitory_id}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึก
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Cycle Modal */}
      <Modal open={cycleModal} onClose={() => setCycleModal(false)} title="เพิ่มรอบหอพัก / ภาคเรียน">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () => createDormitoryCycle(cycleForm),
              `เพิ่มรอบหอพัก "${cycleForm.name}" เรียบร้อยแล้ว`,
              () => setCycleModal(false)
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>ชื่อรอบหอพัก *</Label>
            <Input
              required
              placeholder="เช่น ภาคเรียนที่ 2/2569"
              value={cycleForm.name}
              onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>วันเริ่มต้น *</Label>
              <Input
                type="date"
                required
                value={cycleForm.start_date}
                onChange={(e) => setCycleForm({ ...cycleForm, start_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>วันสิ้นสุด *</Label>
              <Input
                type="date"
                required
                value={cycleForm.end_date}
                onChange={(e) => setCycleForm({ ...cycleForm, end_date: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCycleModal(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึก
            </Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Room Modal */}
      <Modal
        open={transferModal}
        onClose={() => setTransferModal(false)}
        title="ย้ายห้องพักนักเรียน"
        description="สำหรับนักเรียนที่มีรายการพักที่ใช้งานอยู่แล้ว ระบบจะบันทึกประวัติการย้ายห้องและ Audit Log อัตโนมัติ"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () => transferStudentRoom(transferForm),
              "ย้ายห้องพักนักเรียนเรียบร้อยแล้ว",
              () => setTransferModal(false)
            );
          }}
          className="space-y-4"
        >
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}
          <div className="space-y-1">
            <Label>นักเรียนที่ต้องการย้าย *</Label>
            <Select
              required
              value={transferForm.student_stay_id}
              onChange={(e) =>
                setTransferForm({ ...transferForm, student_stay_id: e.target.value })
              }
            >
              {activeStays.length === 0 && (
                <option value="">ไม่มีรายการพักที่ใช้งานอยู่</option>
              )}
              {activeStays.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>หอพักปลายทาง *</Label>
              <Select
                required
                value={transferForm.to_dormitory_id}
                onChange={(e) =>
                  setTransferForm({ ...transferForm, to_dormitory_id: e.target.value })
                }
              >
                {activeDormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ห้องปลายทาง *</Label>
              <Select
                required
                value={transferForm.to_room_id}
                onChange={(e) =>
                  setTransferForm({ ...transferForm, to_room_id: e.target.value })
                }
              >
                {transferTargetRooms.length === 0 && (
                  <option value="">ไม่มีห้องที่เปิดใช้งาน</option>
                )}
                {transferTargetRooms.map((r) => {
                  const occ = occupancyByRoom[r.id] || 0;
                  const avail = Math.max(0, r.capacity - occ);
                  return (
                    <option key={r.id} value={r.id}>
                      ห้อง {r.code} ({occ}/{r.capacity} · ว่าง {avail})
                    </option>
                  );
                })}
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label>วันที่มีผล *</Label>
            <Input
              type="date"
              required
              value={transferForm.effective_date}
              onChange={(e) =>
                setTransferForm({ ...transferForm, effective_date: e.target.value })
              }
            />
          </div>
          <div className="space-y-1">
            <Label>เหตุผลในการย้าย</Label>
            <Input
              value={transferForm.reason}
              onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTransferModal(false)}>
              ยกเลิก
            </Button>
            <Button
              type="submit"
              disabled={saving || activeStays.length === 0 || !transferForm.to_room_id}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              ยืนยันการย้าย
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lifecycle Confirmation Modal (Deactivate / Reactivate / Permanent Delete) */}
      <Modal
        open={lifecycle !== null}
        onClose={closeLifecycleModal}
        title={
          lifecycle?.kind === "deactivate"
            ? `ยืนยันปิดใช้งาน${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"}`
            : lifecycle?.kind === "reactivate"
            ? `ยืนยันเปิดใช้งาน${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"}อีกครั้ง`
            : lifecycle?.kind === "delete"
            ? `ยืนยันลบถาวร${lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"}`
            : ""
        }
      >
        {lifecycle && (
          <form onSubmit={handleLifecycleConfirm} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm space-y-1">
              <p>
                <span className="text-slate-500">รายการ:</span>{" "}
                <strong className="text-slate-900">{lifecycle.name}</strong>
              </p>
              <p>
                <span className="text-slate-500">รหัส:</span>{" "}
                <span className="font-mono font-bold text-slate-900">{lifecycle.code}</span>
              </p>
              {lifecycle.dormName && (
                <p>
                  <span className="text-slate-500">สังกัดหอพัก:</span>{" "}
                  <span className="text-slate-800">{lifecycle.dormName}</span>
                </p>
              )}
            </div>

            {lifecycle.kind === "deactivate" && (
              <>
                {lifecycle.activeOccupancy > 0 ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        ไม่สามารถปิดใช้งานได้ เนื่องจากยังมีผู้พักปัจจุบัน {lifecycle.activeOccupancy} คน
                      </p>
                      <p className="mt-1 text-xs">
                        กรุณาย้ายนักเรียนออกจาก{lifecycle.target === "dormitory" ? "หอพัก" : "ห้องพัก"}นี้ก่อนจึงจะปิดใช้งานได้
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 space-y-1">
                    <p className="font-semibold">ผลกระทบของการปิดใช้งาน</p>
                    <ul className="list-disc pl-5 text-xs space-y-0.5">
                      <li>รายการนี้จะไม่ปรากฏเป็นตัวเลือกสำหรับจัดนักเรียนเข้าห้องใหม่</li>
                      <li>ระบบจะไม่ลบประวัติการเข้าพัก เช็กชื่อ การลา หรือรายงานย้อนหลัง</li>
                      <li>สามารถเปิดใช้งานอีกครั้งผ่านหน้าเว็บได้ภายหลัง</li>
                      {lifecycle.target === "dormitory" && (lifecycle.roomCount ?? 0) > 0 && (
                        <li>
                          หอพักนี้มีห้องพักภายใน {lifecycle.roomCount} ห้อง (เปิดใช้อยู่ {lifecycle.activeRoomCount ?? 0} ห้อง) ซึ่งไม่มีผู้พักปัจจุบัน
                        </li>
                      )}
                    </ul>
                  </div>
                )}

                <div className="space-y-1">
                  <Label>เหตุผลในการปิดใช้งาน *</Label>
                  <Textarea
                    required
                    disabled={lifecycle.activeOccupancy > 0}
                    placeholder="เช่น ปิดปรับปรุงห้องพักชั่วคราว"
                    value={lifecycleReason}
                    onChange={(e) => setLifecycleReason(e.target.value)}
                    rows={2}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={closeLifecycleModal}>
                    ยกเลิก
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      saving ||
                      lifecycle.activeOccupancy > 0 ||
                      !lifecycleReason.trim()
                    }
                    className="bg-amber-600 text-white hover:bg-amber-700"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    <PowerOff className="h-4 w-4" />
                    ยืนยันปิดใช้งาน
                  </Button>
                </div>
              </>
            )}

            {lifecycle.kind === "reactivate" && (
              <>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                  เมื่อเปิดใช้งานอีกครั้ง รายการนี้จะกลับมาเลือกใช้งานได้ตามเงื่อนไขของหอพักและห้องพัก
                </div>
                <div className="space-y-1">
                  <Label>หมายเหตุ / เหตุผล (ถ้ามี)</Label>
                  <Input
                    placeholder="เช่น ปรับปรุงเสร็จสิ้นพร้อมใช้งาน"
                    value={lifecycleReason}
                    onChange={(e) => setLifecycleReason(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={closeLifecycleModal}>
                    ยกเลิก
                  </Button>
                  <Button type="submit" variant="success" disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    <Power className="h-4 w-4" />
                    ยืนยันเปิดใช้งานอีกครั้ง
                  </Button>
                </div>
              </>
            )}

            {lifecycle.kind === "delete" && (
              <>
                {lifecycle.blockedReason ? (
                  <>
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">ไม่สามารถลบถาวรได้ในขณะนี้</p>
                        <p className="mt-0.5 text-xs">{lifecycle.blockedReason}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                      <Button type="button" variant="outline" onClick={closeLifecycleModal}>
                        ยกเลิก
                      </Button>
                      {lifecycle.isActive && (lifecycle.activeOccupancy ?? 0) === 0 && (
                        <Button
                          type="button"
                          variant="warning"
                          onClick={() =>
                            openLifecycleModal({
                              kind: "deactivate",
                              target: lifecycle.target,
                              id: lifecycle.id,
                              code: lifecycle.code,
                              name: lifecycle.name,
                              dormName: lifecycle.dormName,
                              activeOccupancy: lifecycle.activeOccupancy ?? 0,
                              roomCount: lifecycle.roomCount,
                              activeRoomCount: lifecycle.activeRoomCount,
                            })
                          }
                        >
                          <PowerOff className="h-4 w-4" />
                          เปลี่ยนเป็นปิดใช้งานแทน
                        </Button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold">คำเตือน: ลบแล้วไม่สามารถกู้คืนผ่านหน้าเว็บได้</p>
                        <p className="mt-0.5 text-xs">
                          ระบบจะตรวจสอบเงื่อนไขซ้ำอีกครั้งก่อนลบจริง และจะบันทึกผู้ดำเนินการ เวลา และเหตุผลใน Audit Log (ไม่ลบหรือแก้ไขประวัติเดิม)
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label>
                        พิมพ์รหัส <span className="font-mono font-bold">{lifecycle.code}</span> เพื่อยืนยัน *
                      </Label>
                      <Input
                        required
                        placeholder={`พิมพ์ ${lifecycle.code}`}
                        value={confirmCodeInput}
                        onChange={(e) => setConfirmCodeInput(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>เหตุผลในการลบ (ถ้ามี)</Label>
                      <Input
                        placeholder="เช่น สร้างรายการซ้ำโดยไม่ตั้งใจ"
                        value={lifecycleReason}
                        onChange={(e) => setLifecycleReason(e.target.value)}
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button type="button" variant="outline" onClick={closeLifecycleModal}>
                        ยกเลิก
                      </Button>
                      <Button
                        type="submit"
                        variant="destructive"
                        disabled={saving || confirmCodeInput.trim() !== lifecycle.code}
                      >
                        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                        <Trash2 className="h-4 w-4" />
                        ยืนยันลบถาวร
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
          </form>
        )}
      </Modal>

      {/* Edit Dormitory Modal */}
      <Modal
        open={editingDorm !== null}
        onClose={() => setEditingDorm(null)}
        title="แก้ไขข้อมูลหอพัก"
      >
        {editingDorm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAction(
                () => updateDormitory(editingDorm.id, dormForm),
                `แก้ไขข้อมูลหอพัก ${dormForm.code} เรียบร้อยแล้ว`,
                () => setEditingDorm(null)
              );
            }}
            className="space-y-4"
          >
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>รหัสหอพัก *</Label>
                <Input
                  required
                  value={dormForm.code}
                  onChange={(e) => setDormForm({ ...dormForm, code: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>ประเภทหอพัก *</Label>
                <Select
                  value={dormForm.type}
                  onChange={(e) =>
                    setDormForm({
                      ...dormForm,
                      type: e.target.value as "male" | "female" | "mixed",
                    })
                  }
                >
                  <option value="male">หอพักชาย</option>
                  <option value="female">หอพักหญิง</option>
                  <option value="mixed">หอพักรวม</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>ชื่อหอพัก *</Label>
              <Input
                required
                value={dormForm.name}
                onChange={(e) => setDormForm({ ...dormForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>รายละเอียด</Label>
              <Input
                value={dormForm.description}
                onChange={(e) => setDormForm({ ...dormForm, description: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingDorm(null)}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                บันทึกการแก้ไข
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Room Modal */}
      <Modal
        open={editingRoom !== null}
        onClose={() => setEditingRoom(null)}
        title="แก้ไขข้อมูลห้องพัก"
      >
        {editingRoom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAction(
                () =>
                  updateRoom(editingRoom.id, {
                    ...roomForm,
                    floor: roomForm.floor !== "" ? Number(roomForm.floor) : null,
                    capacity: Number(roomForm.capacity) || 1,
                  }),
                `แก้ไขข้อมูลห้อง ${roomForm.code} เรียบร้อยแล้ว`,
                () => setEditingRoom(null)
              );
            }}
            className="space-y-4"
          >
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>รหัสห้อง *</Label>
                <Input
                  required
                  value={roomForm.code}
                  onChange={(e) => setRoomForm({ ...roomForm, code: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>โซน / ปีก</Label>
                <Input
                  value={roomForm.zone}
                  onChange={(e) => setRoomForm({ ...roomForm, zone: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>ชั้น</Label>
                <Input
                  type="number"
                  value={roomForm.floor}
                  onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>ความจุ (คน) *</Label>
                <Input
                  type="number"
                  min={Math.max(1, occupancyByRoom[editingRoom.id] || 0)}
                  required
                  value={roomForm.capacity}
                  onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>ชื่อห้อง (ถ้ามี)</Label>
              <Input
                value={roomForm.name}
                onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingRoom(null)}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                บันทึกการแก้ไข
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
