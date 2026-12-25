"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil } from "lucide-react";
import { createOrUpdateStudent } from "@/app/actions/students";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import type { Student } from "@/types/database";

export function StudentEditButton({ student }: { student: Student }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    student_code: student.student_code,
    first_name: student.first_name,
    last_name: student.last_name,
    nickname: student.nickname ?? "",
    religious_grade: student.religious_grade ?? "",
    general_grade: student.general_grade ?? "",
    phone: student.phone ?? "",
    parent_name: student.parent_name ?? "",
    parent_phone: student.parent_phone ?? "",
    address: student.address ?? "",
    medical_notes: student.medical_notes ?? "",
    status: student.status,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createOrUpdateStudent(
      {
        student_code: form.student_code,
        first_name: form.first_name,
        last_name: form.last_name,
        nickname: form.nickname || null,
        religious_grade: form.religious_grade || null,
        general_grade: form.general_grade || null,
        phone: form.phone || null,
        parent_name: form.parent_name || null,
        parent_phone: form.parent_phone || null,
        address: form.address || null,
        medical_notes: form.medical_notes || null,
        status: form.status,
      },
      student.id
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error || "ไม่สามารถบันทึกการแก้ไขได้");
      return;
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="h-4 w-4" />
        แก้ไขข้อมูล
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="แก้ไขข้อมูลนักเรียน"
        description="แยกชั้นศาสนาและชั้นสามัญชัดเจน การจัดหรือย้ายห้องพักให้ดำเนินการที่หน้า หอพักและห้องพัก"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {(student.grade_level || student.classroom) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              ค่าเดิมที่เก็บไว้ตรวจสอบ: ระดับชั้น ={" "}
              <strong>{student.grade_level || "-"}</strong> · ห้องเรียน ={" "}
              <strong>{student.classroom || "-"}</strong>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>รหัสนักเรียน *</Label>
              <Input
                required
                value={form.student_code}
                onChange={(e) => setForm({ ...form, student_code: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชื่อเล่น</Label>
              <Input
                value={form.nickname}
                onChange={(e) => setForm({ ...form, nickname: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชื่อ *</Label>
              <Input
                required
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>นามสกุล *</Label>
              <Input
                required
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชั้นศาสนา</Label>
              <Input
                placeholder="เช่น 3/1"
                value={form.religious_grade}
                onChange={(e) => setForm({ ...form, religious_grade: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชั้นสามัญ</Label>
              <Input
                placeholder="เช่น 2/4"
                value={form.general_grade}
                onChange={(e) => setForm({ ...form, general_grade: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>เบอร์โทรนักเรียน</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>เบอร์ผู้ปกครอง</Label>
              <Input
                value={form.parent_phone}
                onChange={(e) => setForm({ ...form, parent_phone: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ชื่อผู้ปกครอง</Label>
              <Input
                value={form.parent_name}
                onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>สถานะ</Label>
              <Select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as Student["status"] })
                }
              >
                <option value="active">พักอยู่ปกติ</option>
                <option value="inactive">พักชั่วคราว</option>
                <option value="graduated">สำเร็จการศึกษา</option>
                <option value="transferred">ย้ายออก</option>
                <option value="suspended">ระงับสิทธิ์</option>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>ที่อยู่</Label>
              <Textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>หมายเหตุสุขภาพ</Label>
              <Textarea
                rows={2}
                value={form.medical_notes}
                onChange={(e) => setForm({ ...form, medical_notes: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกการแก้ไข
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
