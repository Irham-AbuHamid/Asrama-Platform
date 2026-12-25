import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  Users,
  ArrowRight,
  Clock,
} from "lucide-react";
import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  formatThaiDate,
  formatThaiTime,
  getAttendanceWindowLabel,
  getAttendanceWindowState,
  getBangkokDateISO,
} from "@/lib/datetime";
import {
  formatLeaveStatus,
  formatLeaveType,
  formatThaiRole,
} from "@/lib/utils";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireAuth();
  const supabase = await createClient();
  const today = getBangkokDateISO();
  const windowState = getAttendanceWindowState();
  const windowInfo = getAttendanceWindowLabel(windowState);

  const [
    { count: totalStudents },
    { count: totalRooms },
    { count: activeStays },
    { data: todayRecords },
    { count: pendingLeaves },
    { data: recentLeaves },
    { data: dormitories },
    { data: lastBackup },
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id", { head: true, count: "exact" })
      .eq("status", "active"),
    supabase
      .from("rooms")
      .select("id", { head: true, count: "exact" })
      .eq("is_active", true),
    supabase
      .from("student_stays")
      .select("id", { head: true, count: "exact" })
      .eq("status", "active"),
    supabase
      .from("nightly_attendance_records")
      .select("status")
      .eq("attendance_date", today),
    supabase
      .from("leave_records")
      .select("id", { head: true, count: "exact" })
      .eq("status", "pending"),
    supabase
      .from("leave_records")
      .select(
        "id, leave_type, status, start_at, expected_return_at, students(student_code, first_name, last_name)"
      )
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("dormitories")
      .select("id, code, name, is_active")
      .order("code"),
    ctx.isAdmin
      ? supabase
          .from("backup_runs")
          .select("id, status, completed_at")
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const counts = {
    present: 0,
    absent: 0,
    late: 0,
    leave: 0,
    sick: 0,
  };
  for (const r of todayRecords ?? []) {
    if (r.status in counts) {
      counts[r.status as keyof typeof counts]++;
    }
  }
  const checkedTotal = Object.values(counts).reduce((a, b) => a + b, 0);
  const expectedTotal = activeStays ?? 0;
  const checkRate =
    expectedTotal > 0 ? Math.round((checkedTotal / expectedTotal) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`สวัสดี, ${ctx.profile.full_name || ctx.profile.username || "ผู้ใช้งาน"}`}
        description={`${formatThaiRole(ctx.profile.role)} · ประจำวันที่ ${formatThaiDate(today, { fullMonth: true })}`}
        actions={
          <>
            <Link href="/attendance">
              <Button variant="primary">
                <ClipboardCheck className="h-4 w-4" />
                เช็คชื่อกลางคืน
              </Button>
            </Link>
            <Link href="/leaves">
              <Button variant="outline">
                <CalendarClock className="h-4 w-4" />
                แจ้งลา / ค้างคืน
              </Button>
            </Link>
          </>
        }
      />

      {/* Attendance Window Hero Banner (Dashboard Layered Accent) */}
      <div className="surface-dashboard-hero flex flex-col gap-4 p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-blue-100 ring-1 ring-white/25 shadow-[var(--shadow-xs)]">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-base font-semibold text-white">
                รอบเช็คชื่อกลางคืน (Asia/Bangkok)
              </p>
              <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
                {windowInfo.label}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-blue-100/90">
              {windowInfo.description}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/20 sm:justify-end">
          <div className="sm:text-right">
            <p className="text-xs text-blue-100/85">ความคืบหน้าวันนี้</p>
            <p className="text-base font-bold tabular-nums text-white">
              {checkedTotal} / {expectedTotal} คน ({checkRate}%)
            </p>
          </div>
          <div className="h-2.5 w-24 shrink-0 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${Math.min(100, checkRate)}%` }}
            />
          </div>
        </div>
      </div>

      {/* KPI Cards (Interactive Layered Cards) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        <StatCard
          title="นักเรียนที่พักอยู่"
          value={totalStudents ?? 0}
          subtitle={`พักอาศัยในรอบปัจจุบัน ${expectedTotal} คน`}
          icon={<Users className="h-5 w-5" />}
          tone="info"
          href="/students"
        />
        <StatCard
          title="อยู่หอพักคืนนี้"
          value={counts.present}
          subtitle={`มาสาย ${counts.late} · ลา/ป่วย ${counts.leave + counts.sick}`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="success"
          href="/attendance"
        />
        <StatCard
          title="ขาดเช็คชื่อคืนนี้"
          value={counts.absent}
          subtitle={`เช็คแล้ว ${checkedTotal} จาก ${expectedTotal} คน`}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone={counts.absent > 0 ? "danger" : "default"}
          href="/attendance"
        />
        <StatCard
          title="ใบลารออนุมัติ"
          value={pendingLeaves ?? 0}
          subtitle={`จำนวนห้องพักทั้งหมด ${totalRooms ?? 0} ห้อง`}
          icon={<CalendarClock className="h-5 w-5" />}
          tone={(pendingLeaves ?? 0) > 0 ? "warning" : "default"}
          href="/leaves?status=pending"
        />
      </div>

      {/* Middle Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        {/* Recent Leaves */}
        <Card elevated className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>รายการแจ้งลาล่าสุด</CardTitle>
              <CardDescription>ติดตามการลาช่วงเช้าและลาค้างคืน</CardDescription>
            </div>
            <Link
              href="/leaves"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              ดูทั้งหมด
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent>
            {!recentLeaves || recentLeaves.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-5 w-5" />}
                title="ยังไม่มีรายการแจ้งลา"
                description="เมื่อครูบันทึกการลาช่วงเช้าหรือลาค้างคืน รายการจะแสดงที่นี่"
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {recentLeaves.map((leave) => {
                  const student = Array.isArray(leave.students)
                    ? leave.students[0]
                    : leave.students;
                  const st = formatLeaveStatus(leave.status);
                  return (
                    <div
                      key={leave.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {student
                            ? `${student.first_name} ${student.last_name}`
                            : "ไม่ทราบชื่อ"}
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            {student?.student_code}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatLeaveType(leave.leave_type)} · เริ่ม{" "}
                          {formatThaiDate(leave.start_at)}{" "}
                          {formatThaiTime(leave.start_at)}
                        </p>
                      </div>
                      <Badge variant={st.variant}>{st.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Dormitories & System Status */}
        <div className="space-y-4 lg:space-y-6">
          <Card elevated>
            <CardHeader>
              <CardTitle>หอพักในความดูแล</CardTitle>
              <CardDescription>
                ข้อมูลถูกจำกัดตามสิทธิ์ (Row Level Security)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {!dormitories || dormitories.length === 0 ? (
                <p className="text-sm text-slate-500">
                  ยังไม่มีหอพักในระบบ{" "}
                  {ctx.isAdmin && (
                    <Link href="/rooms" className="text-blue-600 hover:underline">
                      เพิ่มหอพัก
                    </Link>
                  )}
                </p>
              ) : (
                dormitories.map((d) => (
                  <Link
                    key={d.id}
                    href={`/attendance?dormitoryId=${d.id}`}
                    className="btn-press flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-white px-3.5 py-2.5 shadow-[var(--shadow-xs)] hover:border-blue-300 hover:bg-[var(--color-primary-soft)]/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Building2 className="h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {d.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{d.code}</p>
                      </div>
                    </div>
                    <Badge variant={d.is_active ? "success" : "muted"}>
                      {d.is_active ? "เปิดใช้งาน" : "ปิด"}
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          {ctx.isAdmin && (
            <Card elevated>
              <CardHeader>
                <CardTitle>สถานะผู้ดูแลระบบ</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-600">
                    <DatabaseBackup className="h-4 w-4 text-slate-400" />
                    การสำรองข้อมูลล่าสุด
                  </span>
                  <span className="text-xs font-medium text-slate-800">
                    {lastBackup?.completed_at
                      ? formatThaiDate(lastBackup.completed_at)
                      : "ยังไม่เคยบันทึก"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link href="/reports">
                    <Button variant="outline" size="sm" className="w-full">
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      ส่งออก Excel
                    </Button>
                  </Link>
                  <Link href="/admin/system-health">
                    <Button variant="outline" size="sm" className="w-full">
                      สถานะระบบ
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
