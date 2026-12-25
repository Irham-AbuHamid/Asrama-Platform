import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LeavesClient } from "@/components/leaves/leaves-client";

export const dynamic = "force-dynamic";

export default async function LeavesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; dormitoryId?: string }>;
}) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const supabase = await createClient();
  const statusFilter = params.status || "all";
  const dormitoryFilter = params.dormitoryId || "all";

  let leaveQuery = supabase
    .from("leave_records")
    .select(
      "id, dormitory_id, leave_type, status, start_at, expected_return_at, actual_return_at, reason, guardian_contact, dormitories(code, name), students(student_code, first_name, last_name)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (statusFilter !== "all") {
    leaveQuery = leaveQuery.eq("status", statusFilter);
  }
  if (dormitoryFilter !== "all") {
    leaveQuery = leaveQuery.eq("dormitory_id", dormitoryFilter);
  }

  const [{ data: leaves }, { data: stays }, { data: dormitories }] = await Promise.all([
    leaveQuery,
    supabase
      .from("student_stays")
      .select("id, student_id, dormitory_id, students(student_code, first_name, last_name), dormitories(code, name)")
      .eq("status", "active")
      .limit(500),
    supabase.from("dormitories").select("id, code, name").order("code"),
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
          dormitory_name: dorm ? `${dorm.code} — ${dorm.name}` : "-",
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
            ? `${stu.student_code} - ${stu.first_name} ${stu.last_name} (${dorm?.code ?? ""} ${dorm?.name ?? ""})`
            : s.student_id,
        };
      })}
      dormitories={dormitories ?? []}
      statusFilter={statusFilter}
      dormitoryFilter={dormitoryFilter}
      isAdmin={ctx.isAdmin}
    />
  );
}
