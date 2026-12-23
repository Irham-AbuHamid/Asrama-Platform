"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Building2,
  CalendarRange,
  DoorOpen,
  Loader2,
  Plus,
} from "lucide-react";
import {
  createDormitory,
  createDormitoryCycle,
  createRoom,
  transferStudentRoom,
} from "@/app/actions/rooms";
import { formatThaiDate, getBangkokDateISO } from "@/lib/datetime";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";
import type { Dormitory, DormitoryCycle, Room } from "@/types/database";

export function RoomsClient({
  dormitories,
  rooms,
  cycles,
  occupancyByRoom,
  activeStays,
  isAdmin,
}: {
  dormitories: Dormitory[];
  rooms: Room[];
  cycles: DormitoryCycle[];
  occupancyByRoom: Record<string, number>;
  activeStays: Array<{ id: string; room_id: string; dormitory_id: string; label: string }>;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [dormModal, setDormModal] = React.useState(false);
  const [roomModal, setRoomModal] = React.useState(false);
  const [cycleModal, setCycleModal] = React.useState(false);
  const [transferModal, setTransferModal] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [dormForm, setDormForm] = React.useState({
    code: "",
    name: "",
    description: "",
    type: "male",
  });
  const [roomForm, setRoomForm] = React.useState({
    dormitory_id: dormitories[0]?.id ?? "",
    code: "",
    name: "",
    zone: "",
    floor: "1",
    capacity: "8",
  });
  const [cycleForm, setCycleForm] = React.useState({
    name: "",
    academic_year: "2569",
    semester: "2",
    start_date: getBangkokDateISO(),
    end_date: getBangkokDateISO(),
    status: "active",
  });
  const [transferForm, setTransferForm] = React.useState({
    student_stay_id: activeStays[0]?.id ?? "",
    to_dormitory_id: dormitories[0]?.id ?? "",
    to_room_id: rooms[0]?.id ?? "",
    effective_date: getBangkokDateISO(),
    reason: "",
  });

  async function submitAction(
    fn: () => Promise<{ ok: boolean; error?: string }>,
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
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="หอพักและห้องพัก"
        description="จัดการอาคารหอพัก ห้องพัก รอบการพักอาศัย และการย้ายห้อง"
        actions={
          isAdmin && (
            <>
              <Button variant="outline" size="sm" onClick={() => setTransferModal(true)}>
                <ArrowLeftRight className="h-4 w-4" />
                ย้ายห้องนักเรียน
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCycleModal(true)}>
                <CalendarRange className="h-4 w-4" />
                เพิ่มรอบหอพัก
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDormModal(true)}>
                <Building2 className="h-4 w-4" />
                เพิ่มหอพัก
              </Button>
              <Button variant="primary" size="sm" onClick={() => setRoomModal(true)}>
                <Plus className="h-4 w-4" />
                เพิ่มห้องพัก
              </Button>
            </>
          )
        }
      />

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
            <p className="text-sm text-slate-500">ยังไม่มีรอบหอพัก กรุณาเพิ่มรอบหอพักก่อนเริ่มเช็คชื่อ</p>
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

          return (
            <Card key={dorm.id}>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="h-4.5 w-4.5 text-[#1e3a5f]" />
                    {dorm.name}
                    <Badge variant="muted">{dorm.code}</Badge>
                  </CardTitle>
                  <CardDescription>
                    ผู้พัก {dormOcc} / {dormCap} คน · {dormRooms.length} ห้อง
                  </CardDescription>
                </div>
                <Badge variant={dorm.is_active ? "success" : "muted"}>
                  {dorm.is_active ? "เปิดใช้งาน" : "ปิด"}
                </Badge>
              </CardHeader>
              <CardContent>
                {dormRooms.length === 0 ? (
                  <p className="text-sm text-slate-400">ยังไม่มีห้องพักในหอนี้</p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                    {dormRooms.map((room) => {
                      const occ = occupancyByRoom[room.id] || 0;
                      const pct = Math.min(100, Math.round((occ / room.capacity) * 100));
                      return (
                        <div
                          key={room.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                              <DoorOpen className="h-4 w-4 text-slate-400" />
                              ห้อง {room.code}
                            </span>
                            {room.zone && <Badge variant="muted">{room.zone}</Badge>}
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            ผู้พัก {occ} / {room.capacity} เตียง ({pct}%)
                          </p>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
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

      {/* Add Dormitory Modal */}
      <Modal open={dormModal} onClose={() => setDormModal(false)} title="เพิ่มหอพักใหม่">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () => createDormitory(dormForm),
              () => setDormModal(false)
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>รหัสหอพัก *</Label>
            <Input
              required
              placeholder="เช่น DORM-M1"
              value={dormForm.code}
              onChange={(e) => setDormForm({ ...dormForm, code: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>ชื่อหอพัก *</Label>
            <Input
              required
              placeholder="เช่น หอพักชายอาคาร 1"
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
                  capacity: Number(roomForm.capacity) || 8,
                }),
              () => setRoomModal(false)
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>หอพัก *</Label>
            <Select
              required
              value={roomForm.dormitory_id}
              onChange={(e) => setRoomForm({ ...roomForm, dormitory_id: e.target.value })}
            >
              {dormitories.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>รหัสห้อง *</Label>
              <Input
                required
                placeholder="เช่น 101"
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
              <Label>ความจุ (เตียง)</Label>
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
            <Button type="submit" disabled={saving}>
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
        description="ระบบจะบันทึกประวัติการย้ายห้องและ Audit Log อัตโนมัติ"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAction(
              () => transferStudentRoom(transferForm),
              () => setTransferModal(false)
            );
          }}
          className="space-y-4"
        >
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>นักเรียนที่ต้องการย้าย *</Label>
            <Select
              required
              value={transferForm.student_stay_id}
              onChange={(e) =>
                setTransferForm({ ...transferForm, student_stay_id: e.target.value })
              }
            >
              {activeStays.length === 0 && <option value="">ไม่มีรายการพักที่ใช้งานอยู่</option>}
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
                {dormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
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
                {rooms
                  .filter((r) => r.dormitory_id === transferForm.to_dormitory_id)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      ห้อง {r.code}
                    </option>
                  ))}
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
            <Button type="submit" disabled={saving || activeStays.length === 0}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              ยืนยันการย้าย
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
