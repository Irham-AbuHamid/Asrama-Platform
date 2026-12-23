"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Upload,
  Users,
  Eye,
} from "lucide-react";
import {
  commitStudentImport,
  createOrUpdateStudent,
} from "@/app/actions/students";
import { formatStudentStatus } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";
import type { Student } from "@/types/database";

interface ImportRow {
  student_code: string;
  first_name: string;
  last_name: string;
  nickname?: string;
  grade_level?: string;
  classroom?: string;
  phone?: string;
  parent_name?: string;
  parent_phone?: string;
  room_code?: string;
}

export function StudentsClient({
  students,
  total,
  page,
  pageSize,
  initialQuery,
  initialStatus,
  isAdmin,
  dormitories,
  rooms,
  cycles,
}: {
  students: Student[];
  total: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  initialStatus: string;
  isAdmin: boolean;
  dormitories: Array<{ id: string; code: string; name: string }>;
  rooms: Array<{ id: string; dormitory_id: string; code: string; name: string | null }>;
  cycles: Array<{ id: string; name: string; status: string }>;
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState(initialQuery);
  const [statusFilter, setStatusFilter] = React.useState(initialStatus);

  // Add Student Modal
  const [addOpen, setAddOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({
    student_code: "",
    first_name: "",
    last_name: "",
    nickname: "",
    grade_level: "",
    classroom: "",
    phone: "",
    parent_name: "",
    parent_phone: "",
    address: "",
    medical_notes: "",
    status: "active",
    dormitory_id: dormitories[0]?.id ?? "",
    room_id: "",
    cycle_id: cycles.find((c) => c.status === "active")?.id ?? cycles[0]?.id ?? "",
  });

  // Import CSV/TSV Modal
  const [importOpen, setImportOpen] = React.useState(false);
  const [importRows, setImportRows] = React.useState<ImportRow[]>([]);
  const [importFileName, setImportFileName] = React.useState("");
  const [importDormId, setImportDormId] = React.useState(dormitories[0]?.id ?? "");
  const [importCycleId, setImportCycleId] = React.useState(
    cycles.find((c) => c.status === "active")?.id ?? cycles[0]?.id ?? ""
  );
  const [importing, setImporting] = React.useState(false);
  const [importMsg, setImportMsg] = React.useState<string | null>(null);

  const filteredRooms = rooms.filter((r) => r.dormitory_id === form.dormitory_id);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function applyFilters(nextPage = 1) {
    const q = new URLSearchParams();
    if (search.trim()) q.set("q", search.trim());
    if (statusFilter !== "all") q.set("status", statusFilter);
    q.set("page", String(nextPage));
    router.push(`/students?${q.toString()}`);
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const res = await createOrUpdateStudent({
      ...form,
      dormitory_id: form.dormitory_id || null,
      room_id: form.room_id || null,
      cycle_id: form.cycle_id || null,
    });
    setSaving(false);
    if (!res.ok) {
      setFormError(res.error || "ไม่สามารถบันทึกได้");
      return;
    }
    setAddOpen(false);
    setForm((prev) => ({
      ...prev,
      student_code: "",
      first_name: "",
      last_name: "",
      nickname: "",
      phone: "",
      parent_name: "",
      parent_phone: "",
      address: "",
      medical_notes: "",
      room_id: "",
    }));
    router.refresh();
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setImportRows([]);
        setImportMsg("ไฟล์ต้องมีแถวหัวตารางและข้อมูลอย่างน้อย 1 แถว");
        return;
      }
      const sep = lines[0].includes("\t") ? "\t" : ",";
      const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
      const parsed: ImportRow[] = lines.slice(1).map((line) => {
        const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
        const get = (keys: string[]) => {
          const idx = headers.findIndex((h) => keys.includes(h));
          return idx >= 0 ? cols[idx] : "";
        };
        return {
          student_code: get(["student_code", "code", "รหัสนักเรียน"]) || cols[0] || "",
          first_name: get(["first_name", "firstname", "ชื่อ"]) || cols[1] || "",
          last_name: get(["last_name", "lastname", "นามสกุล"]) || cols[2] || "",
          nickname: get(["nickname", "ชื่อเล่น"]),
          grade_level: get(["grade_level", "grade", "ชั้น"]),
          classroom: get(["classroom", "class", "ห้องเรียน"]),
          phone: get(["phone", "เบอร์โทร"]),
          parent_name: get(["parent_name", "ผู้ปกครอง"]),
          parent_phone: get(["parent_phone", "เบอร์ผู้ปกครอง"]),
          room_code: get(["room_code", "room", "ห้องพัก"]),
        };
      });
      setImportRows(parsed);
    };
    reader.readAsText(file, "utf-8");
  }

  async function handleCommitImport() {
    setImporting(true);
    setImportMsg(null);
    const res = await commitStudentImport({
      fileName: importFileName || "import.csv",
      dormitoryId: importDormId || null,
      cycleId: importCycleId || null,
      rows: importRows,
    });
    setImporting(false);
    if (!res.ok) {
      setImportMsg(res.error || "นำเข้าไม่สำเร็จ");
      return;
    }
    setImportMsg(
      `นำเข้าสำเร็จ: เพิ่มใหม่ ${res.inserted ?? 0} คน · อัปเดต ${res.updated ?? 0} คน`
    );
    setImportRows([]);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="ทะเบียนนักเรียน"
        description={`จำนวนทั้งหมด ${total.toLocaleString()} รายการ`}
        actions={
          <>
            <a href="/api/reports/export?type=students">
              <Button variant="outline" size="sm">
                <FileSpreadsheet className="h-4 w-4" />
                ส่งออก Excel
              </Button>
            </a>
            {isAdmin && (
              <>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="h-4 w-4" />
                  นำเข้า CSV
                </Button>
                <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" />
                  เพิ่มนักเรียน
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Search & Filter */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters(1);
        }}
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="ค้นหาด้วยรหัสนักเรียน, ชื่อ, นามสกุล หรือชื่อเล่น..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sm:w-44"
        >
          <option value="all">ทุกสถานะ</option>
          <option value="active">พักอยู่ปกติ</option>
          <option value="inactive">พักชั่วคราว</option>
          <option value="graduated">สำเร็จการศึกษา</option>
          <option value="transferred">ย้ายออก</option>
          <option value="suspended">ระงับสิทธิ์</option>
        </Select>
        <Button type="submit">ค้นหา</Button>
      </form>

      {/* Table */}
      <Card className="overflow-hidden">
        {students.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="ยังไม่มีข้อมูลนักเรียน"
              description="สามารถเพิ่มนักเรียนรายบุคคลหรือนำเข้าด้วยไฟล์ CSV/Excel"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">รหัส</th>
                  <th className="px-4 py-3">ชื่อ-นามสกุล</th>
                  <th className="px-4 py-3">ระดับชั้น</th>
                  <th className="px-4 py-3">เบอร์ติดต่อ</th>
                  <th className="px-4 py-3">ผู้ปกครอง</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => {
                  const st = formatStudentStatus(s.status);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700">
                        {s.student_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {s.first_name} {s.last_name}
                        </p>
                        {s.nickname && (
                          <p className="text-xs text-slate-500">ชื่อเล่น: {s.nickname}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {[s.grade_level, s.classroom].filter(Boolean).join("/") || "-"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{s.phone || "-"}</td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>{s.parent_name || "-"}</p>
                        {s.parent_phone && (
                          <p className="text-xs text-slate-400">{s.parent_phone}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={st.variant}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/students/${s.id}`}>
                          <Button variant="ghost" size="sm">
                            <Eye className="h-3.5 w-3.5" />
                            ดูประวัติ
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            หน้า {page} จาก {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => applyFilters(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
              ก่อนหน้า
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => applyFilters(page + 1)}
            >
              ถัดไป
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Add Student Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="เพิ่มข้อมูลนักเรียนใหม่"
        description="กรอกรายละเอียดนักเรียนและกำหนดหอพัก/ห้องพัก (ถ้ามี)"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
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
              <Label>ระดับชั้น</Label>
              <Input
                placeholder="เช่น ม.1"
                value={form.grade_level}
                onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>ห้องเรียน</Label>
              <Input
                placeholder="เช่น 1"
                value={form.classroom}
                onChange={(e) => setForm({ ...form, classroom: e.target.value })}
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
            <div className="space-y-1 sm:col-span-2">
              <Label>ชื่อผู้ปกครอง</Label>
              <Input
                value={form.parent_name}
                onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>ที่อยู่ / หมายเหตุสุขภาพ</Label>
              <Textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>หอพัก (ตัวเลือก)</Label>
              <Select
                value={form.dormitory_id}
                onChange={(e) =>
                  setForm({ ...form, dormitory_id: e.target.value, room_id: "" })
                }
              >
                <option value="">ยังไม่กำหนด</option>
                {dormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ห้องพัก (ตัวเลือก)</Label>
              <Select
                value={form.room_id}
                onChange={(e) => setForm({ ...form, room_id: e.target.value })}
              >
                <option value="">ยังไม่กำหนด</option>
                {filteredRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    ห้อง {r.code}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              บันทึกข้อมูล
            </Button>
          </div>
        </form>
      </Modal>

      {/* Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="นำเข้าข้อมูลนักเรียน (CSV)"
        description="คอลัมน์ที่รองรับ: student_code, first_name, last_name, nickname, grade_level, classroom, phone, parent_name, parent_phone, room_code"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>หอพักปลายทาง (ถ้ามี room_code)</Label>
              <Select
                value={importDormId}
                onChange={(e) => setImportDormId(e.target.value)}
              >
                <option value="">ไม่กำหนดอัตโนมัติ</option>
                {dormitories.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>รอบหอพัก</Label>
              <Select
                value={importCycleId}
                onChange={(e) => setImportCycleId(e.target.value)}
              >
                <option value="">ไม่กำหนดอัตโนมัติ</option>
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Input type="file" accept=".csv,.tsv,.txt" onChange={handleCsvFile} />

          {importMsg && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
              {importMsg}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                ตัวอย่างก่อนนำเข้า ({importRows.length} แถว)
              </p>
              <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">รหัส</th>
                      <th className="px-3 py-2">ชื่อ</th>
                      <th className="px-3 py-2">นามสกุล</th>
                      <th className="px-3 py-2">ชั้น</th>
                      <th className="px-3 py-2">ห้องพัก</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.slice(0, 20).map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-mono">{r.student_code}</td>
                        <td className="px-3 py-1.5">{r.first_name}</td>
                        <td className="px-3 py-1.5">{r.last_name}</td>
                        <td className="px-3 py-1.5">{r.grade_level || "-"}</td>
                        <td className="px-3 py-1.5">{r.room_code || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setImportRows([])}>
                  ล้างตัวอย่าง
                </Button>
                <Button
                  variant="primary"
                  disabled={importing}
                  onClick={handleCommitImport}
                >
                  {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                  ยืนยันนำเข้า {importRows.length} รายการ
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
