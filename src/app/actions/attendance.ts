"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { attendanceBatchSubmitSchema } from "@/lib/validations";

export async function submitRoomAttendanceAction(
  raw: Record<string, unknown>
): Promise<{
  ok: boolean;
  error?: string;
  conflict?: boolean;
  result?: Record<string, unknown>;
}> {
  await requireAuth();

  const parsed = attendanceBatchSubmitSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ข้อมูลเช็คชื่อไม่ถูกต้อง",
    };
  }

  const d = parsed.data;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("submit_room_attendance", {
    p_dormitory_id: d.dormitory_id,
    p_cycle_id: d.cycle_id,
    p_room_id: d.room_id,
    p_attendance_date: d.attendance_date,
    p_records: d.records,
    p_expected_version: d.expected_version ?? null,
    p_idempotency_key: d.idempotency_key ?? null,
    p_batch_note: d.batch_note ?? null,
    p_submit: d.submit,
  });

  if (error) {
    const isConflict = error.message.includes("CONFLICT:");
    return {
      ok: false,
      conflict: isConflict,
      error: isConflict
        ? "ข้อมูลห้องนี้ถูกแก้ไขโดยผู้อื่นก่อนหน้า กรุณาโหลดข้อมูลล่าสุดแล้วตรวจสอบอีกครั้ง"
        : error.message,
    };
  }

  revalidatePath("/attendance");
  revalidatePath("/");
  return { ok: true, result: data as Record<string, unknown> };
}
