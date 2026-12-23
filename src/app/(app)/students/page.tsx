import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StudentsClient } from "@/components/students/students-client";

export const dynamic = "force-dynamic";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const ctx = await requireAuth();
  const params = await searchParams;
  const supabase = await createClient();

  const query = (params.q || "").trim();
  const status = params.status || "all";
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = 20;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = supabase
    .from("students")
    .select("*", { count: "exact" })
    .order("student_code", { ascending: true })
    .range(from, to);

  if (status !== "all") {
    q = q.eq("status", status);
  }
  if (query) {
    const clean = query.replace(/[%_,()]/g, "");
    q = q.or(
      `student_code.ilike.%${clean}%,first_name.ilike.%${clean}%,last_name.ilike.%${clean}%,nickname.ilike.%${clean}%`
    );
  }

  const [{ data: students, count }, { data: dormitories }, { data: rooms }, { data: cycles }] =
    await Promise.all([
      q,
      supabase.from("dormitories").select("id, code, name").eq("is_active", true).order("code"),
      supabase.from("rooms").select("id, dormitory_id, code, name").eq("is_active", true).order("code"),
      supabase.from("dormitory_cycles").select("id, name, status").order("start_date", { ascending: false }),
    ]);

  return (
    <StudentsClient
      students={students ?? []}
      total={count ?? 0}
      page={page}
      pageSize={pageSize}
      initialQuery={query}
      initialStatus={status}
      isAdmin={ctx.isAdmin}
      dormitories={dormitories ?? []}
      rooms={rooms ?? []}
      cycles={cycles ?? []}
    />
  );
}
