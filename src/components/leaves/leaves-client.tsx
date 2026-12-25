"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  X,
  Ban,
} from "lucide-react";
import {
  createLeaveRecordAction,
  updateLeaveStatusAction,
} from "@/app/actions/leaves";
import { formatThaiDateTime, getBangkokDateISO } from "@/lib/datetime";
import { formatLeaveStatus, formatLeaveType } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";

interface LeaveRow {
  id: string;
  leave_type: string;
  status: string;
  start_at: string;
  expected_return_at: string;
  actual_return_at: string | null;
  reason: string;
  guardian_contact: string | null;
  student_name: string;
  student_code: string;
  dormitory_name: string;
}

export function LeavesClient({
  leaves,
  stays,
  dormitories,
  statusFilter,
  dormitoryFilter,
  isAdmin,
}: {
  leaves: LeaveRow[];
  stays: Array<{ stay_id: string; student_id: string; dormitory_id: string; label: string }>;
  dormitories: Array<{ id: string; code: string; name: string }>;
  statusFilter: string;
  dormitoryFilter: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [actionLoading, setActionLoading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const today = getBangkokDateISO();
  const [form, setForm] = React.useState({
    stay_id: stays[0]?.stay_id ?? "",
    leave_type: "morning",
    start_at: `${today}T07:00`,
    expected_return_at: `${today}T16:30`,
    reason: "",
    guardian_contact: "",
    auto_approve: isAdmin,
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const stay = stays.find((s) => s.stay_id === form.stay_id);
    if (!stay) {
      setError("กรุณาเลือกนักเรียน");
      return;
    }

    setSaving(true);
    setError(null);
    const res = await createLeaveRecordAction({
      student_id: stay.student_id,
      dormitory_id: stay.dormitory_id,
      student_stay_id: stay.stay_id,
      leave_type: form.leave_type,
      start_at: `${form.start_at}:00+07:00`,
      expected_return_at: `${form.expected_return_at}:00+07:00`,
      reason: form.reason,
      guardian_contact: form.guardian_contact || null,
      auto_approve: form.auto_approve,
    });
    setSaving(false);

    if (!res.ok) {
      setError(res.error || "ไม่สามารถบันทึกการลาได้");
      return;
    }
    setOpen(false);
    setForm((prev) => ({ ...prev, reason: "", guardian_contact: "" }));
    router.refresh();
  }

  async function handleStatus(
    leaveId: string,
    action: "approve" | "reject" | "return" | "cancel"
  ) {
    setActionLoading(`${leaveId}:${action}`);
    await updateLeaveStatusAction({ leaveId, action });
    setActionLoading(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="แจ้งลาช่วงเช้า / ลาค้างคืน"
        description="ระบบตรวจสอบการลาซ้อนทับอัตโนมัติและเชื่อมโยงกับการเช็คชื่อกลางคืน"
        actions={
          <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            สร้างรายการแจ้งลา
          </Button>
        }
      />

      {/* Filter Tabs + Dormitory Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: "all", label: "ทั้งหมด" },
            { key: "pending", label: "รออนุมัติ" },
            { key: "approved", label: "อนุมัติแล้ว" },
            { key: "returned", label: "กลับเข้าหอแล้ว" },
            { key: "cancelled", label: "ยกเลิก" },
          ].map((t) => {
            const q = new URLSearchParams();
            if (t.key !== "all") q.set("status", t.key);
            if (dormitoryFilter !== "all") q.set("dormitoryId", dormitoryFilter);
            const href = q.toString() ? `/leaves?${q.toString()}` : "/leaves";
            return (
              <Button
                key={t.key}
                size="sm"
                variant={statusFilter === t.key ? "default" : "outline"}
                onClick={() => router.push(href)}
              >
                {t.label}
              </Button>
            );
          })}
        </div>
        <Select
          value={dormitoryFilter}
          onChange={(e) => {
            const q = new URLSearchParams();
            if (statusFilter !== "all") q.set("status", statusFilter);
            if (e.target.value !== "all") q.set("dormitoryId", e.target.value);
            router.push(q.toString() ? `/leaves?${q.toString()}` : "/leaves");
          }}
          className="w-full sm:w-60"
          aria-label="กรองตามหอพัก"
        >
          <option value="all">ทุกหอพัก</option>
          {dormitories.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </Select>
      </div>

      {/* Leaves Table */}
      <Card className="overflow-hidden">
        {leaves.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CalendarClock className="h-6 w-6" />}
              title="ไม่พบรายการแจ้งลา"
              description="คลิก 'สร้างรายการแจ้งลา' เพื่อบันทึกการลาช่วงเช้าหรือลาค้างคืน"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">นักเรียน</th>
                  <th className="px-4 py-3">ประเภท</th>
                  <th className="px-4 py-3">ช่วงเวลาที่ลา</th>
                  <th className="px-4 py-3">เหตุผล</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3 text-right">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.map((l) => {
                  const st = formatLeaveStatus(l.status);
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{l.student_name}</p>
                        <p className="text-xs text-slate-500">
                          {l.student_code} · {l.dormitory_name}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {formatLeaveType(l.leave_type)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>เริ่ม: {formatThaiDateTime(l.start_at)}</p>
                        <p>กลับ: {formatThaiDateTime(l.expected_return_at)}</p>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                        {l.reason}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={st.variant}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {l.status === "pending" && (
                            <>
                              <Button
                                size="sm"
                                variant="success"
                                disabled={actionLoading !== null}
                                onClick={() => handleStatus(l.id, "approve")}
                              >
                                <Check className="h-3.5 w-3.5" />
                                อนุมัติ
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={actionLoading !== null}
                                onClick={() => handleStatus(l.id, "reject")}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                          {l.status === "approved" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={actionLoading !== null}
                              onClick={() => handleStatus(l.id, "return")}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              กลับเข้าหอ
                            </Button>
                          )}
                          {(l.status === "pending" || l.status === "approved") && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="ยกเลิกใบลา"
                              disabled={actionLoading !== null}
                              onClick={() => handleStatus(l.id, "cancel")}
                            >
                              <Ban className="h-3.5 w-3.5 text-slate-500" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Leave Modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="สร้างรายการแจ้งลา"
        description="รองรับการลาช่วงเช้าและลาค้างคืน พร้อมตรวจสอบเวลาซ้อนทับอัตโนมัติ"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}
          <div className="space-y-1">
            <Label>นักเรียน *</Label>
            <Select
              required
              value={form.stay_id}
              onChange={(e) => setForm({ ...form, stay_id: e.target.value })}
            >
              {stays.length === 0 && <option value="">ไม่มีนักเรียนที่พักอาศัยอยู่</option>}
              {stays.map((s) => (
                <option key={s.stay_id} value={s.stay_id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label>ประเภทการลา *</Label>
            <Select
              value={form.leave_type}
              onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
            >
              <option value="morning">ลาช่วงเช้า</option>
              <option value="overnight">ลาค้างคืน</option>
              <option value="home">ลากลับบ้าน</option>
              <option value="sick">ลาป่วย</option>
              <option value="activity">ลากิจกรรมโรงเรียน</option>
              <option value="other">อื่นๆ</option>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>วันเวลาเริ่มต้น *</Label>
              <Input
                type="datetime-local"
                required
                value={form.start_at}
                onChange={(e) => setForm({ ...form, start_at: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>คาดว่าจะกลับ *</Label>
              <Input
                type="datetime-local"
                required
                value={form.expected_return_at}
                onChange={(e) =>
                  setForm({ ...form, expected_return_at: e.target.value })
                }
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>เหตุผลการลา *</Label>
            <Textarea
              required
              placeholder="ระบุเหตุผลหรือรายละเอียดการลา"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>เบอร์ติดต่อผู้ปกครอง</Label>
            <Input
              value={form.guardian_contact}
              onChange={(e) =>
                setForm({ ...form, guardian_contact: e.target.value })
              }
            />
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.auto_approve}
                onChange={(e) =>
                  setForm({ ...form, auto_approve: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              อนุมัติทันที
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving || stays.length === 0}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกใบลา
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
