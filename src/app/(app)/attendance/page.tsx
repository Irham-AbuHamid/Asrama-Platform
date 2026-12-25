import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getBangkokDateISO } from "@/lib/datetime";
import { AttendanceBoard } from "@/components/attendance/attendance-board";

export const dynamic = "force-dynamic";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ dormitoryId?: string; roomId?: string; date?: string }>;
}) {
  await requireAuth();
  const params = await searchParams;
  const supabase = await createClient();

  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    ? params.date
    : getBangkokDateISO();

  const [{ data: dormitories }, { data: cycles }] = await Promise.all([
    supabase
      .from("dormitories")
      .select("id, code, name")
      .eq("is_active", true)
      .order("code"),
    supabase
      .from("dormitory_cycles")
      .select("id, name, status")
      .order("start_date", { ascending: false }),
  ]);

  const activeCycle =
    cycles?.find((c) => c.status === "active") ?? cycles?.[0] ?? null;

  const selectedDormId =
    params.dormitoryId && dormitories?.some((d) => d.id === params.dormitoryId)
      ? params.dormitoryId
      : dormitories?.[0]?.id || "";

  const { data: rooms } = selectedDormId
    ? await supabase
        .from("rooms")
        .select("id, code, name, zone, capacity")
        .eq("dormitory_id", selectedDormId)
        .eq("is_active", true)
        .order("code")
    : { data: [] };

  const selectedRoomId =
    params.roomId && rooms?.some((r) => r.id === params.roomId)
      ? params.roomId
      : rooms?.[0]?.id || "";

  let stays: Array<{
    stay_id: string;
    student_id: string;
    student_code: string;
    full_name: string;
    nickname: string | null;
    classroom: string | null;
    existing_status: "present" | "absent" | "late" | "leave" | "sick" | null;
    existing_reason: string;
    has_approved_leave: boolean;
  }> = [];
  let batchVersion: number | null = null;
  let batchStatus: string | null = null;
  let batchSubmittedAt: string | null = null;

  if (selectedDormId && selectedRoomId && activeCycle) {
    const [{ data: staysData }, { data: session }] = await Promise.all([
      supabase
        .from("student_stays")
        .select(
          "id, student_id, students(id, student_code, first_name, last_name, nickname, religious_grade, general_grade, grade_level, classroom)"
        )
        .eq("dormitory_id", selectedDormId)
        .eq("room_id", selectedRoomId)
        .eq("cycle_id", activeCycle.id)
        .eq("status", "active"),
      supabase
        .from("nightly_attendance_sessions")
        .select("id")
        .eq("dormitory_id", selectedDormId)
        .eq("attendance_date", date)
        .maybeSingle(),
    ]);

    const existingRecordsMap = new Map<
      string,
      { status: "present" | "absent" | "late" | "leave" | "sick"; reason: string }
    >();

    if (session?.id) {
      const [{ data: batch }, { data: records }] = await Promise.all([
        supabase
          .from("attendance_room_batches")
          .select("version, status, submitted_at")
          .eq("session_id", session.id)
          .eq("room_id", selectedRoomId)
          .maybeSingle(),
        supabase
          .from("nightly_attendance_records")
          .select("student_stay_id, status, reason")
          .eq("session_id", session.id)
          .eq("room_id", selectedRoomId),
      ]);

      batchVersion = batch?.version ?? null;
      batchStatus = batch?.status ?? null;
      batchSubmittedAt = batch?.submitted_at ?? null;

      for (const r of records ?? []) {
        existingRecordsMap.set(r.student_stay_id, {
          status: r.status,
          reason: r.reason ?? "",
        });
      }
    }

    const windowStart = `${date}T20:00:00+07:00`;
    const windowEnd = `${date}T22:00:00+07:00`;

    const { data: approvedLeaves } = await supabase
      .from("leave_records")
      .select("student_id")
      .eq("dormitory_id", selectedDormId)
      .eq("status", "approved")
      .lte("start_at", windowEnd)
      .gte("expected_return_at", windowStart);

    const leaveSet = new Set((approvedLeaves ?? []).map((l) => l.student_id));

    stays = (staysData ?? []).map((s) => {
      const stu = Array.isArray(s.students) ? s.students[0] : s.students;
      const existing = existingRecordsMap.get(s.id);
      return {
        stay_id: s.id,
        student_id: s.student_id,
        student_code: stu?.student_code ?? "-",
        full_name: stu ? `${stu.first_name} ${stu.last_name}`.trim() : "-",
        nickname: stu?.nickname ?? null,
        classroom:
          [
            stu?.religious_grade ? `ศาสนา ${stu.religious_grade}` : null,
            stu?.general_grade ? `สามัญ ${stu.general_grade}` : null,
          ]
            .filter(Boolean)
            .join(" · ") ||
          [stu?.grade_level, stu?.classroom].filter(Boolean).join("/") ||
          null,
        existing_status: existing?.status ?? null,
        existing_reason: existing?.reason ?? "",
        has_approved_leave: leaveSet.has(s.student_id),
      };
    });
  }

  return (
    <AttendanceBoard
      dormitories={dormitories ?? []}
      rooms={rooms ?? []}
      selectedDormId={selectedDormId}
      selectedRoomId={selectedRoomId}
      selectedDate={date}
      cycleId={activeCycle?.id ?? ""}
      cycleName={activeCycle?.name ?? ""}
      stays={stays}
      initialBatchVersion={batchVersion}
      initialBatchStatus={batchStatus}
      initialBatchSubmittedAt={batchSubmittedAt}
    />
  );
}
