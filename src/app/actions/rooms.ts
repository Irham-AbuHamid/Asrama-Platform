"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import {
  bulkAssignRoomSchema,
  cycleSchema,
  dormitorySchema,
  permanentDeleteSchema,
  roomSchema,
  toggleActiveSchema,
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

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `รหัสหอพัก ${parsed.data.code} มีอยู่ในระบบแล้ว` };
    }
    return { ok: false, error: error.message };
  }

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
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function updateDormitory(
  id: string,
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const parsed = dormitorySchema.omit({ is_active: true }).safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลหอพักไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("dormitories")
    .select("code, name, description, type")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase
    .from("dormitories")
    .update(parsed.data)
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `รหัสหอพัก ${parsed.data.code} มีอยู่ในระบบแล้ว` };
    }
    return { ok: false, error: error.message };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: id,
    action: "dormitory.update",
    entityType: "dormitories",
    entityId: id,
    beforeData: before ?? undefined,
    afterData: parsed.data,
  });

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function updateRoom(
  id: string,
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const parsed = roomSchema.omit({ is_active: true }).safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลห้องพักไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("rooms")
    .select("dormitory_id, code, name, zone, floor, capacity")
    .eq("id", id)
    .maybeSingle();

  const { count: currentOcc } = await supabase
    .from("student_stays")
    .select("id", { head: true, count: "exact" })
    .eq("room_id", id)
    .eq("status", "active");

  if ((currentOcc ?? 0) > parsed.data.capacity) {
    return {
      ok: false,
      error: `ไม่สามารถลดความจุต่ำกว่าผู้พักปัจจุบัน (${currentOcc} คน) ได้`,
    };
  }

  const { error } = await supabase
    .from("rooms")
    .update({
      code: parsed.data.code,
      name: parsed.data.name,
      zone: parsed.data.zone,
      floor: parsed.data.floor,
      capacity: parsed.data.capacity,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `รหัสห้อง ${parsed.data.code} มีอยู่ในหอพักนี้แล้ว` };
    }
    return { ok: false, error: error.message };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: before?.dormitory_id ?? parsed.data.dormitory_id,
    action: "room.update",
    entityType: "rooms",
    entityId: id,
    beforeData: before ?? undefined,
    afterData: parsed.data,
  });

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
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
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function bulkAssignStudentsToRoom(
  raw: Record<string, unknown>
): Promise<{
  ok: boolean;
  error?: string;
  assigned_count?: number;
  occupancy_after?: number;
  capacity?: number;
}> {
  await requireAdmin();
  const parsed = bulkAssignRoomSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลการจัดห้องไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assign_students_to_room", {
    p_student_ids: parsed.data.student_ids,
    p_dormitory_id: parsed.data.dormitory_id,
    p_room_id: parsed.data.room_id,
    p_cycle_id: parsed.data.cycle_id,
    p_start_date: parsed.data.start_date,
    p_note: parsed.data.note || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");

  const result = (data ?? {}) as {
    assigned_count?: number;
    occupancy_after?: number;
    capacity?: number;
  };
  return { ok: true, ...result };
}

export async function toggleDormitoryActive(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = toggleActiveSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  if (!parsed.data.is_active && !parsed.data.reason?.trim()) {
    return { ok: false, error: "กรุณาระบุเหตุผลในการปิดใช้งานหอพัก" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_dormitory_active_status", {
    p_dormitory_id: parsed.data.id,
    p_is_active: parsed.data.is_active,
    p_reason: parsed.data.reason || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function toggleRoomActive(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = toggleActiveSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  if (!parsed.data.is_active && !parsed.data.reason?.trim()) {
    return { ok: false, error: "กรุณาระบุเหตุผลในการปิดใช้งานห้องพัก" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_room_active_status", {
    p_room_id: parsed.data.id,
    p_is_active: parsed.data.is_active,
    p_reason: parsed.data.reason || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteDormitoryPermanent(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = permanentDeleteSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_unused_dormitory", {
    p_dormitory_id: parsed.data.id,
    p_confirm_code: parsed.data.confirm_code,
    p_reason: parsed.data.reason || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteRoomPermanent(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const parsed = permanentDeleteSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_unused_room", {
    p_room_id: parsed.data.id,
    p_confirm_code: parsed.data.confirm_code,
    p_reason: parsed.data.reason || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath("/rooms");
  revalidatePath("/students");
  revalidatePath("/attendance");
  revalidatePath("/leaves");
  revalidatePath("/reports");
  revalidatePath("/");
  return { ok: true };
}
