import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RoomsClient } from "@/components/rooms/rooms-client";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const ctx = await requireAuth();
  const supabase = await createClient();

  const [
    { data: dormitories },
    { data: rooms },
    { data: cycles },
    { data: activeStaysRaw },
    { data: allStaysRefs },
    { data: transferRefs },
    { data: batchRefs },
    { data: recordRefs },
    { data: sessionRefs },
    { data: leaveRefs },
    { data: assignRefs },
    { data: importRefs },
    { data: fileRefs },
    { data: notifRefs },
    { data: students },
  ] = await Promise.all([
    supabase.from("dormitories").select("id, code, name, description, type, is_active").order("code"),
    supabase.from("rooms").select("id, dormitory_id, code, name, zone, floor, capacity, is_active").order("code"),
    supabase
      .from("dormitory_cycles")
      .select("id, name, academic_year, semester, start_date, end_date, status")
      .order("start_date", { ascending: false }),
    supabase
      .from("student_stays")
      .select(
        "id, student_id, room_id, dormitory_id, cycle_id, students(student_code, first_name, last_name, nickname)"
      )
      .eq("status", "active"),
    supabase.from("student_stays").select("room_id, dormitory_id"),
    supabase
      .from("room_transfers")
      .select("from_room_id, to_room_id, from_dormitory_id, to_dormitory_id"),
    supabase.from("attendance_room_batches").select("room_id"),
    supabase.from("nightly_attendance_records").select("room_id"),
    supabase.from("nightly_attendance_sessions").select("dormitory_id"),
    supabase.from("leave_records").select("dormitory_id"),
    supabase.from("dormitory_user_assignments").select("dormitory_id"),
    supabase.from("import_jobs").select("dormitory_id"),
    supabase.from("file_metadata").select("dormitory_id"),
    supabase.from("notifications").select("dormitory_id"),
    supabase
      .from("students")
      .select(
        "id, student_code, first_name, last_name, nickname, religious_grade, general_grade, grade_level, classroom, status"
      )
      .eq("status", "active")
      .order("student_code"),
  ]);

  const occupancyByRoom: Record<string, number> = {};
  const roomRoster: Record<
    string,
    Array<{ stay_id: string; student_id: string; student_code: string; full_name: string }>
  > = {};

  for (const s of activeStaysRaw ?? []) {
    occupancyByRoom[s.room_id] = (occupancyByRoom[s.room_id] || 0) + 1;
    const stu = Array.isArray(s.students) ? s.students[0] : s.students;
    if (!roomRoster[s.room_id]) roomRoster[s.room_id] = [];
    roomRoster[s.room_id].push({
      stay_id: s.id,
      student_id: s.student_id,
      student_code: stu?.student_code ?? "-",
      full_name: stu ? `${stu.first_name} ${stu.last_name}`.trim() : s.student_id,
    });
  }

  // Reference counts for permanent delete eligibility (UI hint; server RPC re-validates)
  const roomRefCounts: Record<string, number> = {};
  const addRoomRef = (id: string | null | undefined) => {
    if (!id) return;
    roomRefCounts[id] = (roomRefCounts[id] || 0) + 1;
  };
  for (const r of allStaysRefs ?? []) addRoomRef(r.room_id);
  for (const r of transferRefs ?? []) {
    addRoomRef(r.from_room_id);
    addRoomRef(r.to_room_id);
  }
  for (const r of batchRefs ?? []) addRoomRef(r.room_id);
  for (const r of recordRefs ?? []) addRoomRef(r.room_id);

  const dormRefCounts: Record<string, number> = {};
  const addDormRef = (id: string | null | undefined) => {
    if (!id) return;
    dormRefCounts[id] = (dormRefCounts[id] || 0) + 1;
  };
  for (const r of allStaysRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of transferRefs ?? []) {
    addDormRef(r.from_dormitory_id);
    addDormRef(r.to_dormitory_id);
  }
  for (const r of sessionRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of leaveRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of assignRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of importRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of fileRefs ?? []) addDormRef(r.dormitory_id);
  for (const r of notifRefs ?? []) addDormRef(r.dormitory_id);

  return (
    <RoomsClient
      dormitories={dormitories ?? []}
      rooms={rooms ?? []}
      cycles={cycles ?? []}
      occupancyByRoom={occupancyByRoom}
      roomRoster={roomRoster}
      roomRefCounts={roomRefCounts}
      dormRefCounts={dormRefCounts}
      students={students ?? []}
      activeStays={(activeStaysRaw ?? []).map((s) => {
        const stu = Array.isArray(s.students) ? s.students[0] : s.students;
        const dorm = (dormitories ?? []).find((d) => d.id === s.dormitory_id);
        const room = (rooms ?? []).find((r) => r.id === s.room_id);
        return {
          id: s.id,
          student_id: s.student_id,
          room_id: s.room_id,
          dormitory_id: s.dormitory_id,
          cycle_id: s.cycle_id,
          label: stu
            ? `${stu.student_code} - ${stu.first_name} ${stu.last_name} (${dorm?.code ?? "-"} / ห้อง ${room?.code ?? "-"})`
            : s.id,
        };
      })}
      isAdmin={ctx.isAdmin}
    />
  );
}
