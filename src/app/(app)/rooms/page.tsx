import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RoomsClient } from "@/components/rooms/rooms-client";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const ctx = await requireAuth();
  const supabase = await createClient();

  const [{ data: dormitories }, { data: rooms }, { data: cycles }, { data: stays }] =
    await Promise.all([
      supabase.from("dormitories").select("*").order("code"),
      supabase.from("rooms").select("*").order("code"),
      supabase
        .from("dormitory_cycles")
        .select("*")
        .order("start_date", { ascending: false }),
      supabase
        .from("student_stays")
        .select("id, room_id, dormitory_id, students(student_code, first_name, last_name)")
        .eq("status", "active"),
    ]);

  const occupancyByRoom: Record<string, number> = {};
  for (const s of stays ?? []) {
    occupancyByRoom[s.room_id] = (occupancyByRoom[s.room_id] || 0) + 1;
  }

  return (
    <RoomsClient
      dormitories={dormitories ?? []}
      rooms={rooms ?? []}
      cycles={cycles ?? []}
      occupancyByRoom={occupancyByRoom}
      activeStays={(stays ?? []).map((s) => {
        const stu = Array.isArray(s.students) ? s.students[0] : s.students;
        return {
          id: s.id,
          room_id: s.room_id,
          dormitory_id: s.dormitory_id,
          label: stu
            ? `${stu.student_code} - ${stu.first_name} ${stu.last_name}`
            : s.id,
        };
      })}
      isAdmin={ctx.isAdmin}
    />
  );
}
