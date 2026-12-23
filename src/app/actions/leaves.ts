"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { leaveRecordSchema } from "@/lib/validations";

export async function createLeaveRecordAction(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; leaveId?: string }> {
  await requireAuth();

  const parsed = leaveRecordSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ข้อมูลการลาไม่ถูกต้อง",
    };
  }

  const d = parsed.data;
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("create_leave_record_checked", {
    p_student_id: d.student_id,
    p_dormitory_id: d.dormitory_id,
    p_student_stay_id: d.student_stay_id || null,
    p_leave_type: d.leave_type,
    p_start_at: new Date(d.start_at).toISOString(),
    p_expected_return_at: new Date(d.expected_return_at).toISOString(),
    p_reason: d.reason,
    p_guardian_contact: d.guardian_contact || null,
    p_auto_approve: Boolean(d.auto_approve),
  });

  if (error) {
    if (error.message.includes("OVERLAP:")) {
      return {
        ok: false,
        error: "นักเรียนมีรายการลาที่รออนุมัติหรืออนุมัติแล้วในช่วงเวลาเดียวกัน",
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/leaves");
  revalidatePath("/attendance");
  revalidatePath("/");
  return { ok: true, leaveId: (data as { leave_id?: string })?.leave_id };
}

export async function updateLeaveStatusAction(input: {
  leaveId: string;
  action: "approve" | "reject" | "return" | "cancel";
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuth();
  const supabase = await createClient();

  const { data: leave, error: fetchErr } = await supabase
    .from("leave_records")
    .select("id, status, dormitory_id")
    .eq("id", input.leaveId)
    .single();

  if (fetchErr || !leave) {
    return { ok: false, error: "ไม่พบรายการลาหรือไม่มีสิทธิ์เข้าถึง" };
  }

  const now = new Date().toISOString();
  let updatePayload: Record<string, unknown> = {};
  let nextStatus = leave.status;

  switch (input.action) {
    case "approve":
      nextStatus = "approved";
      updatePayload = {
        status: "approved",
        approved_by: ctx.userId,
        approved_at: now,
      };
      break;
    case "reject":
      nextStatus = "rejected";
      updatePayload = { status: "rejected" };
      break;
    case "return":
      nextStatus = "returned";
      updatePayload = { status: "returned", actual_return_at: now };
      break;
    case "cancel":
      nextStatus = "cancelled";
      updatePayload = {
        status: "cancelled",
        cancelled_by: ctx.userId,
        cancelled_at: now,
        cancel_reason: input.note || null,
      };
      break;
  }

  const { error } = await supabase
    .from("leave_records")
    .update(updatePayload)
    .eq("id", input.leaveId);

  if (error) return { ok: false, error: error.message };

  await supabase.from("leave_record_events").insert({
    leave_record_id: input.leaveId,
    event_type: input.action,
    from_status: leave.status,
    to_status: nextStatus,
    note: input.note || null,
    actor_id: ctx.userId,
  });

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: leave.dormitory_id,
    action: `leave.${input.action}`,
    entityType: "leave_records",
    entityId: input.leaveId,
    beforeData: { status: leave.status },
    afterData: { status: nextStatus, note: input.note || null },
  });

  revalidatePath("/leaves");
  revalidatePath("/attendance");
  revalidatePath("/");
  return { ok: true };
}
