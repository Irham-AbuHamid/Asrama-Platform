import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StudentsClient } from "@/components/students/students-client";
import type { StudentWithStay } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    dormitoryId?: string;
    religiousGrade?: string;
    generalGrade?: string;
    page?: string;
  }>;
}) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const supabase = await createClient();

  const query = (params.q || "").trim();
  const status = params.status || "all";
  const dormitoryId = params.dormitoryId || "all";
  const religiousGrade = (params.religiousGrade || "").trim();
  const generalGrade = (params.generalGrade || "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = 20;

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = supabase
    .from("students")
    .select(
      "id, student_code, first_name, last_name, nickname, religious_grade, general_grade, grade_level, classroom, phone, parent_name, parent_phone, address, medical_notes, status, created_at",
      { count: "exact" }
    )
    .order("student_code", { ascending: true });

  if (status !== "all") {
    q = q.eq("status", status);
  }
  if (religiousGrade) {
    q = q.ilike("religious_grade", `%${religiousGrade.replace(/[%_,()]/g, "")}%`);
  }
  if (generalGrade) {
    q = q.ilike("general_grade", `%${generalGrade.replace(/[%_,()]/g, "")}%`);
  }
  if (query) {
    const clean = query.replace(/[%_,()]/g, "");
    q = q.or(
      `student_code.ilike.%${clean}%,first_name.ilike.%${clean}%,last_name.ilike.%${clean}%,nickname.ilike.%${clean}%,religious_grade.ilike.%${clean}%,general_grade.ilike.%${clean}%`
    );
  }

  // Parallelize students query with metadata & active stays (saves 1 DB RTT)
  const [
    { data: activeStaysRaw },
    { data: dormitories },
    { data: rooms },
    { data: cycles },
    studentsResult,
  ] = await Promise.all([
    supabase
      .from("student_stays")
      .select(
        "id, student_id, dormitory_id, room_id, cycle_id, start_date, dormitories(code, name), rooms(code)"
      )
      .eq("status", "active"),
    supabase.from("dormitories").select("id, code, name, is_active").order("code"),
    supabase.from("rooms").select("id, dormitory_id, code, name, capacity, is_active").order("code"),
    supabase
      .from("dormitory_cycles")
      .select("id, name, status")
      .order("start_date", { ascending: false }),
    dormitoryId === "all" ? q.range(from, to) : q,
  ]);

  const stayByStudent = new Map<
    string,
    {
      stay_id: string;
      dormitory_id: string;
      dormitory_code: string;
      dormitory_name: string;
      room_id: string;
      room_code: string;
      cycle_id: string;
      start_date: string;
    }
  >();
  for (const s of activeStaysRaw ?? []) {
    const dorm = Array.isArray(s.dormitories) ? s.dormitories[0] : s.dormitories;
    const room = Array.isArray(s.rooms) ? s.rooms[0] : s.rooms;
    if (!stayByStudent.has(s.student_id)) {
      stayByStudent.set(s.student_id, {
        stay_id: s.id,
        dormitory_id: s.dormitory_id,
        dormitory_code: dorm?.code ?? "-",
        dormitory_name: dorm?.name ?? "-",
        room_id: s.room_id,
        room_code: room?.code ?? "-",
        cycle_id: s.cycle_id,
        start_date: s.start_date,
      });
    }
  }

  // Apply dormitory filter using active stay map
  let students: StudentWithStay[] = [];
  let total = 0;

  if (dormitoryId === "all") {
    total = studentsResult.count ?? 0;
    students = (studentsResult.data ?? []).map((st) => ({
      ...st,
      active_stay: stayByStudent.get(st.id) ?? null,
    }));
  } else {
    const filtered = (studentsResult.data ?? []).filter((st) => {
      const stay = stayByStudent.get(st.id);
      if (dormitoryId === "unassigned") return !stay;
      return stay?.dormitory_id === dormitoryId;
    });
    total = filtered.length;
    students = filtered.slice(from, from + pageSize).map((st) => ({
      ...st,
      active_stay: stayByStudent.get(st.id) ?? null,
    }));
  }

  return (
    <StudentsClient
      students={students}
      total={total}
      page={page}
      pageSize={pageSize}
      initialQuery={query}
      initialStatus={status}
      initialDormitoryId={dormitoryId}
      initialReligiousGrade={religiousGrade}
      initialGeneralGrade={generalGrade}
      isAdmin={ctx.isAdmin}
      dormitories={(dormitories ?? []).filter((d) => d.is_active)}
      allDormitories={dormitories ?? []}
      rooms={(rooms ?? []).filter((r) => r.is_active)}
      cycles={cycles ?? []}
    />
  );
}
