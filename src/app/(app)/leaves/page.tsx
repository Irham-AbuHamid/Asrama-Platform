import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LeavesClient } from "@/components/leaves/leaves-client";

export const dynamic = "force-dynamic";

export default async function LeavesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const supabase = await createClient();
  const statusFilter = params.status || "all";

  let leaveQuery = supabase
    .from("leave_records")
    .select(
      "id, leave_type, status, start_at, expected_return_at, actual_return_at, reason, guardian_contact, dormitories(name), students(student_code, first_name, last_name)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (statusFilter !== "all") {
    leaveQuery = leaveQuery.eq("status", statusFilter);
  }

  const [{ data: leaves }, { data: stays }] = await Promise.all([
    leaveQuery,
    supabase
      .from("student_stays")
      .select("id, student_id, dormitory_id, students(student_code, first_name, last_name), dormitories(name)")
      .eq("status", "active")
      .limit(500),
  ]);

  return (
    <LeavesClient
      leaves={(leaves ?? []).map((l) => {
        const stu = Array.isArray(l.students) ? l.students[0] : l.students;
        const dorm = Array.isArray(l.dormitories) ? l.dormitories[0] : l.dormitories;
        return {
          id: l.id,
          leave_type: l.leave_type,
          status: l.status,
          start_at: l.start_at,
          expected_return_at: l.expected_return_at,
          actual_return_at: l.actual_return_at,
          reason: l.reason,
          guardian_contact: l.guardian_contact,
          student_name: stu ? `${stu.first_name} ${stu.last_name}`.trim() : "-",
          student_code: stu?.student_code ?? "-",
          dormitory_name: dorm?.name ?? "-",
        };
      })}
      stays={(stays ?? []).map((s) => {
        const stu = Array.isArray(s.students) ? s.students[0] : s.students;
        const dorm = Array.isArray(s.dormitories) ? s.dormitories[0] : s.dormitories;
        return {
          stay_id: s.id,
          student_id: s.student_id,
          dormitory_id: s.dormitory_id,
          label: stu
            ? `${stu.student_code} - ${stu.first_name} ${stu.last_name} (${dorm?.name ?? ""})`
            : s.student_id,
        };
      })}
      statusFilter={statusFilter}
      isAdmin={ctx.isAdmin}
    />
  );
}
