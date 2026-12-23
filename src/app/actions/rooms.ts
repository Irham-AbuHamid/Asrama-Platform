"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import {
  cycleSchema,
  dormitorySchema,
  roomSchema,
  transferRoomSchema,
} from "@/lib/validations";

export async function createDormitory(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const parsed = dormitorySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dormitories")
    .insert(parsed.data)
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: data.id,
    action: "dormitory.create",
    entityType: "dormitories",
    entityId: data.id,
    afterData: parsed.data,
  });

  revalidatePath("/rooms");
  revalidatePath("/");
  return { ok: true };
}

export async function createRoom(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const parsed = roomSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลห้องพักไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rooms")
    .insert(parsed.data)
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `รหัสห้อง ${parsed.data.code} มีอยู่ในหอพักนี้แล้ว` };
    }
    return { ok: false, error: error.message };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: parsed.data.dormitory_id,
    action: "room.create",
    entityType: "rooms",
    entityId: data.id,
    afterData: parsed.data,
  });

  revalidatePath("/rooms");
  revalidatePath("/attendance");
  return { ok: true };
}

export async function createDormitoryCycle(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const parsed = cycleSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลรอบหอพักไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dormitory_cycles")
    .insert({ ...parsed.data, created_by: ctx.userId })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "cycle.create",
    entityType: "dormitory_cycles",
    entityId: data.id,
    afterData: parsed.data,
  });

  revalidatePath("/rooms");
  revalidatePath("/");
  return { ok: true };
}

export async function transferStudentRoom(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = transferRoomSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลการย้ายห้องไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("transfer_student_room", {
    p_student_stay_id: parsed.data.student_stay_id,
    p_to_dormitory_id: parsed.data.to_dormitory_id,
    p_to_room_id: parsed.data.to_room_id,
    p_effective_date: parsed.data.effective_date,
    p_reason: parsed.data.reason || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  return { ok: true };
}
