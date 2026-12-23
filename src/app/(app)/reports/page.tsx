import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getBangkokDateISO } from "@/lib/datetime";
import { ReportsClient } from "@/components/reports/reports-client";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  await requireAuth();
  const supabase = await createClient();
  const today = getBangkokDateISO();

  const [{ data: dormitories }, { count: attendanceCount }, { count: leaveCount }, { count: studentCount }] =
    await Promise.all([
      supabase.from("dormitories").select("id, code, name").order("code"),
      supabase.from("nightly_attendance_records").select("id", { head: true, count: "exact" }),
      supabase.from("leave_records").select("id", { head: true, count: "exact" }),
      supabase.from("students").select("id", { head: true, count: "exact" }),
    ]);

  return (
    <ReportsClient
      dormitories={dormitories ?? []}
      defaultDate={today}
      totals={{
        attendance: attendanceCount ?? 0,
        leaves: leaveCount ?? 0,
        students: studentCount ?? 0,
      }}
    />
  );
}
