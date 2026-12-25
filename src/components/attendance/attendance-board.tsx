"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Save,
  WifiOff,
  AlertTriangle,
  Users,
} from "lucide-react";
import { submitRoomAttendanceAction } from "@/app/actions/attendance";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { PageHeader, EmptyState } from "@/components/ui/stat-card";
import type { AttendanceStatus } from "@/types/database";

interface StayRow {
  stay_id: string;
  student_id: string;
  student_code: string;
  full_name: string;
  nickname: string | null;
  classroom: string | null;
  existing_status: AttendanceStatus | null;
  existing_reason: string;
  has_approved_leave: boolean;
}

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: "present",
    label: "อยู่",
    activeClass: "border-emerald-600 bg-emerald-600 text-white",
  },
  {
    value: "absent",
    label: "ขาด",
    activeClass: "border-rose-600 bg-rose-600 text-white",
  },
  {
    value: "late",
    label: "สาย",
    activeClass: "border-amber-500 bg-amber-500 text-white",
  },
  {
    value: "leave",
    label: "ลา",
    activeClass: "border-sky-600 bg-sky-600 text-white",
  },
  {
    value: "sick",
    label: "ป่วย",
    activeClass: "border-orange-500 bg-orange-500 text-white",
  },
];

export function AttendanceBoard({
  dormitories,
  rooms,
  selectedDormId,
  selectedRoomId,
  selectedDate,
  cycleId,
  cycleName,
  stays,
  initialBatchVersion,
  initialBatchStatus,
  initialBatchSubmittedAt,
}: {
  dormitories: Array<{ id: string; code: string; name: string }>;
  rooms: Array<{ id: string; code: string; name: string | null; zone: string | null; capacity: number }>;
  selectedDormId: string;
  selectedRoomId: string;
  selectedDate: string;
  cycleId: string;
  cycleName: string;
  stays: StayRow[];
  initialBatchVersion: number | null;
  initialBatchStatus: string | null;
  initialBatchSubmittedAt: string | null;
}) {
  const router = useRouter();
  const draftKey = `asrama_draft_${selectedDormId}_${selectedRoomId}_${selectedDate}`;

  const buildInitialMap = React.useCallback(() => {
    const map: Record<string, { status: AttendanceStatus; reason: string }> = {};
    for (const s of stays) {
      map[s.stay_id] = {
        status: s.existing_status ?? (s.has_approved_leave ? "leave" : "present"),
        reason: s.existing_reason || (s.has_approved_leave && !s.existing_status ? "มีใบลาอนุมัติแล้ว" : ""),
      };
    }
    return map;
  }, [stays]);

  const [entries, setEntries] = React.useState(buildInitialMap);
  const [batchNote, setBatchNote] = React.useState("");
  const [version, setVersion] = React.useState<number | null>(initialBatchVersion);
  const [status, setStatus] = React.useState<string | null>(initialBatchStatus);
  const [submittedAt, setSubmittedAt] = React.useState<string | null>(initialBatchSubmittedAt);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{ type: "ok" | "error" | "warn"; text: string } | null>(null);
  const [isOnline, setIsOnline] = React.useState(true);

  React.useEffect(() => {
    setEntries(buildInitialMap());
    setVersion(initialBatchVersion);
    setStatus(initialBatchStatus);
    setSubmittedAt(initialBatchSubmittedAt);
    setMessage(null);
  }, [selectedDormId, selectedRoomId, selectedDate, initialBatchVersion, initialBatchStatus, initialBatchSubmittedAt, buildInitialMap]);

  React.useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Load local pending draft if exists
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved && stays.length > 0) {
        const parsed = JSON.parse(saved) as {
          entries?: Record<string, { status: AttendanceStatus; reason: string }>;
        };
        if (parsed.entries) {
          setMessage({
            type: "warn",
            text: "พบร่างการเช็คชื่อที่บันทึกไว้ในเครื่อง (Pending Draft)",
          });
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [draftKey, stays.length]);

  function updateEntry(
    stayId: string,
    patch: Partial<{ status: AttendanceStatus; reason: string }>
  ) {
    setEntries((prev) => {
      const next = {
        ...prev,
        [stayId]: {
          status: patch.status ?? prev[stayId]?.status ?? "present",
          reason: patch.reason ?? prev[stayId]?.reason ?? "",
        },
      };
      try {
        localStorage.setItem(draftKey, JSON.stringify({ entries: next, updatedAt: Date.now() }));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }

  function markAllPresent() {
    setEntries((prev) => {
      const next = { ...prev };
      for (const s of stays) {
        if (!s.has_approved_leave) {
          next[s.stay_id] = { status: "present", reason: "" };
        }
      }
      return next;
    });
  }

  async function handleSave(submit: boolean) {
    if (!cycleId || !selectedDormId || !selectedRoomId || stays.length === 0) return;

    if (!navigator.onLine) {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ entries, updatedAt: Date.now() }));
      } catch {
        // ignore
      }
      setMessage({
        type: "warn",
        text: "ขณะนี้ออฟไลน์ บันทึกร่างไว้ในเครื่องเรียบร้อยแล้ว กรุณาส่งอีกครั้งเมื่อเชื่อมต่ออินเทอร์เน็ต",
      });
      return;
    }

    setSaving(true);
    setMessage(null);

    const idemKey = `${selectedRoomId}-${selectedDate}-v${version ?? 0}-${Date.now()}`;

    const res = await submitRoomAttendanceAction({
      dormitory_id: selectedDormId,
      cycle_id: cycleId,
      room_id: selectedRoomId,
      attendance_date: selectedDate,
      expected_version: version,
      idempotency_key: idemKey,
      batch_note: batchNote || null,
      submit,
      records: stays.map((s) => ({
        student_stay_id: s.stay_id,
        status: entries[s.stay_id]?.status ?? "present",
        reason: entries[s.stay_id]?.reason || null,
      })),
    });

    setSaving(false);

    if (!res.ok) {
      setMessage({
        type: res.conflict ? "warn" : "error",
        text: res.error || "ไม่สามารถบันทึกข้อมูลได้",
      });
      return;
    }

    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }

    const r = res.result as {
      version?: number;
      status?: string;
      is_late_submission?: boolean;
      records_saved?: number;
    };
    setVersion(r.version ?? version);
    setStatus(r.status ?? (submit ? "submitted" : "draft"));
    if (submit) setSubmittedAt(new Date().toISOString());

    setMessage({
      type: "ok",
      text: `${submit ? "ส่งเช็คชื่อสำเร็จ" : "บันทึกร่างสำเร็จ"} (${r.records_saved ?? stays.length} คน)${r.is_late_submission ? " · ส่งหลัง 22:00 น." : ""}`,
    });
    router.refresh();
  }

  function navigate(next: { dormitoryId?: string; roomId?: string; date?: string }) {
    const q = new URLSearchParams();
    q.set("dormitoryId", next.dormitoryId ?? selectedDormId);
    if (next.roomId) q.set("roomId", next.roomId);
    q.set("date", next.date ?? selectedDate);
    router.push(`/attendance?${q.toString()}`);
  }

  const summary = React.useMemo(() => {
    const s = { present: 0, absent: 0, late: 0, leave: 0, sick: 0 };
    for (const st of stays) {
      const val = entries[st.stay_id]?.status ?? "present";
      s[val]++;
    }
    return s;
  }, [entries, stays]);

  return (
    <div className="space-y-5 pb-24">
      <PageHeader
        title="เช็คชื่อกลางคืน"
        description={`ประจำวันที่ ${formatThaiDate(selectedDate, { fullMonth: true })}${cycleName ? ` · ${cycleName}` : ""}`}
        actions={
          !isOnline ? (
            <Badge variant="warning">
              <WifiOff className="h-3 w-3" />
              โหมดออฟไลน์
            </Badge>
          ) : status === "submitted" ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              ส่งแล้ว (v{version ?? 1})
            </Badge>
          ) : (
            <Badge variant="muted">ยังไม่ส่ง</Badge>
          )
        }
      />

      {/* Selectors */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">หอพัก</label>
          <Select
            value={selectedDormId}
            onChange={(e) => navigate({ dormitoryId: e.target.value, roomId: undefined })}
          >
            {dormitories.length === 0 && <option value="">ไม่มีหอพัก</option>}
            {dormitories.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">ห้องพัก</label>
          <Select
            value={selectedRoomId}
            onChange={(e) => navigate({ roomId: e.target.value })}
          >
            {rooms.length === 0 && <option value="">ไม่มีห้องพัก</option>}
            {rooms.map((r) => {
              const dormCode = dormitories.find((d) => d.id === selectedDormId)?.code;
              return (
                <option key={r.id} value={r.id}>
                  {dormCode ? `${dormCode} / ` : ""}ห้อง {r.code} {r.zone ? `(${r.zone})` : ""}
                </option>
              );
            })}
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">วันที่เช็คชื่อ</label>
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => navigate({ roomId: selectedRoomId, date: e.target.value })}
          />
        </div>
      </div>

      {/* Feedback Banner */}
      {message && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border px-4 py-3 text-sm",
            message.type === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-800",
            message.type === "warn" && "border-amber-200 bg-amber-50 text-amber-800",
            message.type === "error" && "border-rose-200 bg-rose-50 text-rose-800"
          )}
        >
          {message.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {submittedAt && (
        <p className="text-xs text-slate-500">
          ส่งล่าสุดเมื่อ {formatThaiDateTime(submittedAt)} · เวอร์ชัน {version ?? 1}
        </p>
      )}

      {/* Quick Summary Pills */}
      {stays.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap gap-2 text-xs font-medium">
            <Badge variant="success">อยู่ {summary.present}</Badge>
            <Badge variant="danger">ขาด {summary.absent}</Badge>
            <Badge variant="warning">สาย {summary.late}</Badge>
            <Badge variant="info">ลา {summary.leave}</Badge>
            <Badge variant="warning">ป่วย {summary.sick}</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={markAllPresent}>
            เลือกอยู่ทั้งหมด
          </Button>
        </div>
      )}

      {/* Student List (Mobile-first Cards) */}
      {stays.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="ไม่พบนักเรียนในห้องพักนี้"
          description="กรุณาตรวจสอบว่าได้สร้างรอบหอพัก ห้องพัก และมอบหมายนักเรียนเข้าห้องแล้ว"
        />
      ) : (
        <div className="space-y-3">
          {stays.map((s, idx) => {
            const entry = entries[s.stay_id] ?? { status: "present", reason: "" };
            return (
              <div
                key={s.stay_id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {idx + 1}
                      </span>
                      <p className="text-sm font-semibold text-slate-900">
                        {s.full_name}
                        {s.nickname && (
                          <span className="ml-1.5 font-normal text-slate-500">
                            ({s.nickname})
                          </span>
                        )}
                      </p>
                      {s.has_approved_leave && (
                        <Badge variant="info">มีใบลาอนุมัติ</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 pl-8 text-xs text-slate-500">
                      รหัส {s.student_code}
                      {s.classroom ? ` · ชั้น ${s.classroom}` : ""}
                    </p>
                  </div>

                  {/* Mobile-friendly Tap Targets */}
                  <div className="grid grid-cols-5 gap-1.5 sm:flex sm:gap-1.5">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = entry.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateEntry(s.stay_id, { status: opt.value })}
                          className={cn(
                            "h-10 rounded-lg border px-2 text-xs font-semibold transition-all sm:h-9 sm:px-3",
                            active
                              ? opt.activeClass
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {entry.status !== "present" && (
                  <div className="mt-3 pl-0 sm:pl-8">
                    <Input
                      placeholder="ระบุหมายเหตุ / เหตุผล (ถ้ามี)"
                      value={entry.reason}
                      onChange={(e) =>
                        updateEntry(s.stay_id, { reason: e.target.value })
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <label className="mb-1.5 block text-xs font-medium text-slate-600">
              หมายเหตุเพิ่มเติมประจำห้อง (ถ้ามี)
            </label>
            <Input
              placeholder="เช่น ไฟทางเดินดับ 1 ดวง หรือนักเรียนขออ่านหนังสือห้องสมุด"
              value={batchNote}
              onChange={(e) => setBatchNote(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Sticky Bottom Action Bar (Mobile-first) */}
      {stays.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm lg:left-64">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="hidden text-xs text-slate-500 sm:block">
              ทั้งหมด {stays.length} คน · อยู่ {summary.present} · ขาด {summary.absent}
            </p>
            <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="flex-1 sm:flex-none"
              >
                <Save className="h-4 w-4" />
                บันทึกร่าง
              </Button>
              <Button
                variant="primary"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="flex-1 sm:flex-none"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ClipboardCheck className="h-4 w-4" />
                )}
                ยืนยันส่งเช็คชื่อ
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
