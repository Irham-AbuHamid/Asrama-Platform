import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, CalendarClock, ClipboardCheck, Phone } from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime";
import {
  formatAttendanceStatus,
  formatLeaveStatus,
  formatLeaveType,
  formatStudentStatus,
} from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/stat-card";
import { StudentEditButton } from "@/components/students/student-edit-button";

export const dynamic = "force-dynamic";

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireAuth();
  const { id } = await params;
  const supabase = await createClient();

  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", id)
    .single();

  if (!student) notFound();

  const [{ data: stays }, { data: transfers }, { data: attendance }, { data: leaves }] =
    await Promise.all([
      supabase
        .from("student_stays")
        .select("*, dormitories(name), rooms(code), dormitory_cycles(name)")
        .eq("student_id", id)
        .order("start_date", { ascending: false }),
      supabase
        .from("room_transfers")
        .select(
          "id, effective_date, reason, from_room:rooms!room_transfers_from_room_id_fkey(code), to_room:rooms!room_transfers_to_room_id_fkey(code)"
        )
        .eq("student_id", id)
        .order("effective_date", { ascending: false }),
      supabase
        .from("nightly_attendance_records")
        .select("id, attendance_date, status, reason, is_late, is_auto_marked")
        .eq("student_id", id)
        .order("attendance_date", { ascending: false })
        .limit(30),
      supabase
        .from("leave_records")
        .select("id, leave_type, status, start_at, expected_return_at, reason")
        .eq("student_id", id)
        .order("start_at", { ascending: false })
        .limit(20),
    ]);

  const st = formatStudentStatus(student.status);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Link href="/students">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            กลับไปทะเบียนนักเรียน
          </Button>
        </Link>
      </div>

      <PageHeader
        title={`${student.first_name} ${student.last_name}`}
        description={`รหัสนักเรียน ${student.student_code}${student.nickname ? ` · ชื่อเล่น ${student.nickname}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={st.variant}>{st.label}</Badge>
            {ctx.isAdmin && <StudentEditButton student={student} />}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Profile Card */}
        <Card>
          <CardHeader>
            <CardTitle>ข้อมูลพื้นฐานและการติดต่อ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">ชั้นศาสนา</span>
              <span className="font-medium text-slate-900">
                {student.religious_grade || "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ชั้นสามัญ</span>
              <span className="font-medium text-slate-900">
                {student.general_grade || "-"}
              </span>
            </div>
            {(student.grade_level || student.classroom) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                ค่าเดิม (รอตรวจสอบ):{" "}
                {[student.grade_level, student.classroom].filter(Boolean).join(" / ")}
              </div>
            )}
            <div className="flex justify-between">
              <span className="flex items-center gap-1 text-slate-500">
                <Phone className="h-3.5 w-3.5" /> เบอร์นักเรียน
              </span>
              <span className="font-medium text-slate-900">{student.phone || "-"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">ผู้ปกครอง</span>
              <span className="font-medium text-slate-900">{student.parent_name || "-"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">เบอร์ผู้ปกครอง</span>
              <span className="font-medium text-slate-900">{student.parent_phone || "-"}</span>
            </div>
            <div className="border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-500">ที่อยู่</p>
              <p className="mt-1 text-slate-800">{student.address || "-"}</p>
            </div>
            {student.medical_notes && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-800">หมายเหตุสุขภาพ</p>
                <p className="mt-0.5 text-xs text-amber-900">{student.medical_notes}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Stays & Transfers */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-500" />
              ประวัติการพักอาศัยและการย้ายห้อง
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">รายการพักอาศัย</p>
              {!stays || stays.length === 0 ? (
                <p className="text-sm text-slate-400">ยังไม่มีประวัติการพักอาศัย</p>
              ) : (
                stays.map((stay) => {
                  const dorm = Array.isArray(stay.dormitories) ? stay.dormitories[0] : stay.dormitories;
                  const room = Array.isArray(stay.rooms) ? stay.rooms[0] : stay.rooms;
                  const cycle = Array.isArray(stay.dormitory_cycles) ? stay.dormitory_cycles[0] : stay.dormitory_cycles;
                  return (
                    <div
                      key={stay.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {dorm?.name ?? "-"} · ห้อง {room?.code ?? "-"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {cycle?.name ?? "-"} · เริ่ม {formatThaiDate(stay.start_date)}
                        </p>
                      </div>
                      <Badge variant={stay.status === "active" ? "success" : "muted"}>
                        {stay.status === "active" ? "พักอยู่ปัจจุบัน" : stay.status}
                      </Badge>
                    </div>
                  );
                })
              )}
              {(!stays || stays.every((s) => s.status !== "active")) && (
                <p className="text-xs text-amber-700">
                  ขณะนี้ยังไม่ได้จัดห้องพัก — สามารถจัดเข้าห้องได้ที่หน้า{" "}
                  <Link href="/rooms" className="underline font-medium">
                    หอพักและห้องพัก
                  </Link>
                </p>
              )}
            </div>

            {transfers && transfers.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold text-slate-500">ประวัติการย้ายห้อง</p>
                {transfers.map((tr) => {
                  const fromR = Array.isArray(tr.from_room) ? tr.from_room[0] : tr.from_room;
                  const toR = Array.isArray(tr.to_room) ? tr.to_room[0] : tr.to_room;
                  return (
                    <div
                      key={tr.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700"
                    >
                      <span>
                        ห้อง {fromR?.code ?? "-"} → ห้อง {toR?.code ?? "-"}
                        {tr.reason ? ` (${tr.reason})` : ""}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatThaiDate(tr.effective_date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Attendance */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-slate-500" />
              ประวัติเช็คชื่อล่าสุด (30 วัน)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!attendance || attendance.length === 0 ? (
              <p className="text-sm text-slate-400">ยังไม่มีประวัติเช็คชื่อ</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {attendance.map((r) => {
                  const ast = formatAttendanceStatus(r.status);
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-slate-800">
                          {formatThaiDate(r.attendance_date)}
                        </p>
                        {r.reason && (
                          <p className="text-xs text-slate-500">{r.reason}</p>
                        )}
                      </div>
                      <Badge variant={ast.variant}>
                        {ast.label}
                        {r.is_auto_marked ? " (อัตโนมัติ)" : ""}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Leaves */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-slate-500" />
              ประวัติการลาล่าสุด
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!leaves || leaves.length === 0 ? (
              <p className="text-sm text-slate-400">ยังไม่มีประวัติการลา</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {leaves.map((l) => {
                  const lst = formatLeaveStatus(l.status);
                  return (
                    <div
                      key={l.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800">
                          {formatLeaveType(l.leave_type)}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {formatThaiDateTime(l.start_at)} · {l.reason}
                        </p>
                      </div>
                      <Badge variant={lst.variant}>{lst.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
