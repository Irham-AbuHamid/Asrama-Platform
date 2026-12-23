"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Plus, Power, Building2 } from "lucide-react";
import {
  createManagedUser,
  resetUserPassword,
  toggleUserActive,
  updateUserDormitories,
} from "@/app/actions/admin";
import { formatThaiDateTime } from "@/lib/datetime";
import { formatThaiRole } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/stat-card";
import type { Profile } from "@/types/database";

export function UsersClient({
  users,
  dormitories,
  assignmentsByUser,
}: {
  users: Profile[];
  dormitories: Array<{ id: string; code: string; name: string }>;
  assignmentsByUser: Record<string, string[]>;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [resetTarget, setResetTarget] = React.useState<Profile | null>(null);
  const [assignTarget, setAssignTarget] = React.useState<Profile | null>(null);
  const [selectedDorms, setSelectedDorms] = React.useState<string[]>([]);
  const [newPassword, setNewPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    username: "",
    email: "",
    full_name: "",
    phone: "",
    role: "teacher",
    temporary_password: "",
    dormitory_ids: [] as string[],
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createManagedUser(form);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "สร้างบัญชีไม่สำเร็จ");
      return;
    }
    setCreateOpen(false);
    setForm({
      username: "",
      email: "",
      full_name: "",
      phone: "",
      role: "teacher",
      temporary_password: "",
      dormitory_ids: [],
    });
    router.refresh();
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setSaving(true);
    setError(null);
    const res = await resetUserPassword(resetTarget.id, newPassword);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "รีเซ็ตรหัสผ่านไม่สำเร็จ");
      return;
    }
    setResetTarget(null);
    setNewPassword("");
    router.refresh();
  }

  async function handleSaveAssignments(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget) return;
    setSaving(true);
    setError(null);
    const res = await updateUserDormitories(assignTarget.id, selectedDorms);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "บันทึกสิทธิ์ไม่สำเร็จ");
      return;
    }
    setAssignTarget(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="บัญชีครูและสิทธิ์การเข้าถึง"
        description="จัดการบัญชี Admin / Teacher และกำหนดหอพักที่ครูแต่ละคนรับผิดชอบ"
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            สร้างบัญชีใหม่
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">ชื่อผู้ใช้ / ชื่อ</th>
                <th className="px-4 py-3">บทบาท</th>
                <th className="px-4 py-3">หอพักที่ดูแล</th>
                <th className="px-4 py-3">เข้าสู่ระบบล่าสุด</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const userDorms = (assignmentsByUser[u.id] ?? [])
                  .map((id) => dormitories.find((d) => d.id === id)?.code)
                  .filter(Boolean);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {u.full_name || u.username || "-"}
                      </p>
                      <p className="text-xs text-slate-500">
                        @{u.username || "-"} · {u.email || "-"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.role === "admin" ? "brand" : "default"}>
                        {formatThaiRole(u.role)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {u.role === "admin"
                        ? "ทุกหอพัก"
                        : userDorms.length > 0
                        ? userDorms.join(", ")
                        : "ยังไม่มอบหมาย"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {u.last_login_at ? formatThaiDateTime(u.last_login_at) : "ยังไม่เคยเข้าใช้"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={u.is_active ? "success" : "danger"}>
                          {u.is_active ? "ใช้งานอยู่" : "ระงับแล้ว"}
                        </Badge>
                        {u.must_change_password && (
                          <Badge variant="warning">รอเปลี่ยนรหัส</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {u.role !== "admin" && (
                          <Button
                            size="sm"
                            variant="outline"
                            title="กำหนดหอพัก"
                            onClick={() => {
                              setAssignTarget(u);
                              setSelectedDorms(assignmentsByUser[u.id] ?? []);
                              setError(null);
                            }}
                          >
                            <Building2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          title="รีเซ็ตรหัสผ่าน"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword("");
                            setError(null);
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          title={u.is_active ? "ปิดการใช้งาน" : "เปิดการใช้งาน"}
                          onClick={async () => {
                            await toggleUserActive(u.id, !u.is_active);
                            router.refresh();
                          }}
                        >
                          <Power
                            className={`h-3.5 w-3.5 ${
                              u.is_active ? "text-emerald-600" : "text-rose-500"
                            }`}
                          />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="สร้างบัญชีครู / ผู้ดูแลระบบ"
        description="ผู้ใช้จะต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>ชื่อผู้ใช้ (Username) *</Label>
              <Input
                required
                placeholder="เช่น teacher01"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>บทบาท *</Label>
              <Select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="teacher">ครูผู้ดูแลหอพัก</option>
                <option value="admin">ผู้ดูแลระบบ</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label>ชื่อ-นามสกุล *</Label>
            <Input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>อีเมล (ไม่บังคับ)</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>เบอร์โทร</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label>รหัสผ่านชั่วคราว *</Label>
            <Input
              type="text"
              required
              minLength={8}
              placeholder="อย่างน้อย 8 ตัวอักษร"
              value={form.temporary_password}
              onChange={(e) =>
                setForm({ ...form, temporary_password: e.target.value })
              }
            />
          </div>
          {form.role === "teacher" && dormitories.length > 0 && (
            <div className="space-y-1.5">
              <Label>หอพักที่รับผิดชอบ</Label>
              <div className="space-y-1 rounded-lg border border-slate-200 p-3">
                {dormitories.map((d) => (
                  <label key={d.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.dormitory_ids.includes(d.id)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          dormitory_ids: e.target.checked
                            ? [...form.dormitory_ids, d.id]
                            : form.dormitory_ids.filter((id) => id !== d.id),
                        })
                      }
                    />
                    {d.name} ({d.code})
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              สร้างบัญชี
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`รีเซ็ตรหัสผ่าน: ${resetTarget?.full_name || resetTarget?.username || ""}`}
      >
        <form onSubmit={handleReset} className="space-y-4">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-1">
            <Label>รหัสผ่านชั่วคราวใหม่ *</Label>
            <Input
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกรหัสชั่วคราว
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Dormitories Modal */}
      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`กำหนดหอพัก: ${assignTarget?.full_name || assignTarget?.username || ""}`}
      >
        <form onSubmit={handleSaveAssignments} className="space-y-4">
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            {dormitories.map((d) => (
              <label key={d.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedDorms.includes(d.id)}
                  onChange={(e) =>
                    setSelectedDorms((prev) =>
                      e.target.checked
                        ? [...prev, d.id]
                        : prev.filter((id) => id !== d.id)
                    )
                  }
                />
                {d.name} ({d.code})
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกสิทธิ์
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
