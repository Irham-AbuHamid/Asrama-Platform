"use server";

import { revalidatePath } from "next/cache";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { createUserSchema } from "@/lib/validations";

export async function createManagedUser(
  raw: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; userId?: string }> {
  const ctx = await requireAdmin();
  const parsed = createUserSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ข้อมูลผู้ใช้ไม่ถูกต้อง",
    };
  }

  const d = parsed.data;
  const domain = process.env.AUTH_USERNAME_EMAIL_DOMAIN || "asrama.internal";
  const email = d.email && d.email.trim() ? d.email.trim().toLowerCase() : `${d.username}@${domain}`;

  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: d.temporary_password,
    email_confirm: true,
    user_metadata: {
      username: d.username,
      full_name: d.full_name,
      role: d.role,
      must_change_password: true,
    },
  });

  if (error || !created.user) {
    return { ok: false, error: error?.message ?? "ไม่สามารถสร้างบัญชีผู้ใช้ได้" };
  }

  await admin.from("profiles").upsert({
    id: created.user.id,
    username: d.username,
    email,
    full_name: d.full_name,
    phone: d.phone || null,
    role: d.role,
    is_active: true,
    must_change_password: true,
  });

  if (d.dormitory_ids.length > 0) {
    await admin.from("dormitory_user_assignments").insert(
      d.dormitory_ids.map((dormId, idx) => ({
        dormitory_id: dormId,
        user_id: created.user.id,
        is_primary: idx === 0,
        is_active: true,
        assigned_by: ctx.userId,
      }))
    );
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "user.create",
    entityType: "profiles",
    entityId: created.user.id,
    afterData: {
      username: d.username,
      role: d.role,
      dormitory_ids: d.dormitory_ids,
    },
  });

  revalidatePath("/admin/users");
  return { ok: true, userId: created.user.id };
}

export async function toggleUserActive(
  targetUserId: string,
  isActive: boolean
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  if (targetUserId === ctx.userId && !isActive) {
    return { ok: false, error: "ไม่สามารถปิดใช้งานบัญชีของตัวเองได้" };
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", targetUserId);

  if (error) return { ok: false, error: error.message };

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: isActive ? "user.activate" : "user.deactivate",
    entityType: "profiles",
    entityId: targetUserId,
  });

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function resetUserPassword(
  targetUserId: string,
  newTemporaryPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  if (newTemporaryPassword.length < 8) {
    return { ok: false, error: "รหัสผ่านชั่วคราวต้องมีอย่างน้อย 8 ตัวอักษร" };
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(targetUserId, {
    password: newTemporaryPassword,
  });

  if (error) return { ok: false, error: error.message };

  await admin
    .from("profiles")
    .update({
      must_change_password: true,
      failed_login_attempts: 0,
      locked_until: null,
    })
    .eq("id", targetUserId);

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "user.password_reset",
    entityType: "profiles",
    entityId: targetUserId,
  });

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateUserDormitories(
  targetUserId: string,
  dormitoryIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const admin = createAdminClient();

  await admin
    .from("dormitory_user_assignments")
    .delete()
    .eq("user_id", targetUserId);

  if (dormitoryIds.length > 0) {
    const { error } = await admin.from("dormitory_user_assignments").insert(
      dormitoryIds.map((dormId, idx) => ({
        dormitory_id: dormId,
        user_id: targetUserId,
        is_primary: idx === 0,
        is_active: true,
        assigned_by: ctx.userId,
      }))
    );
    if (error) return { ok: false, error: error.message };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "user.assignments.update",
    entityType: "dormitory_user_assignments",
    entityId: targetUserId,
    afterData: { dormitoryIds },
  });

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function markNotificationRead(
  notificationId: string,
  resolve = false
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAuth();
  const supabase = await createClient();
  const now = new Date().toISOString();

  const { error } = await supabase.from("notification_user_states").upsert(
    {
      notification_id: notificationId,
      user_id: ctx.userId,
      is_read: true,
      read_at: now,
      ...(resolve ? { is_resolved: true, resolved_at: now } : {}),
    },
    { onConflict: "notification_id,user_id" }
  );

  if (error) return { ok: false, error: error.message };
  revalidatePath("/notifications");
  return { ok: true };
}

export async function runBackupMetadataSnapshot(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const ctx = await requireAdmin();
  const admin = createAdminClient();

  const tables = [
    "profiles",
    "dormitories",
    "rooms",
    "dormitory_cycles",
    "students",
    "student_stays",
    "room_transfers",
    "nightly_attendance_sessions",
    "nightly_attendance_records",
    "leave_records",
    "audit_logs",
    "file_metadata",
  ];

  const rowCounts: Record<string, number> = {};
  for (const tbl of tables) {
    const { count } = await admin
      .from(tbl)
      .select("id", { head: true, count: "exact" });
    rowCounts[tbl] = count ?? 0;
  }

  const snapshotPayload = JSON.stringify({
    capturedAt: new Date().toISOString(),
    rowCounts,
  });
  const checksum = crypto
    .createHash("sha256")
    .update(snapshotPayload)
    .digest("hex");

  const { data: run, error } = await admin
    .from("backup_runs")
    .insert({
      backup_type: "metadata_snapshot",
      checksum_sha256: checksum,
      row_counts: rowCounts,
      size_bytes: Buffer.byteLength(snapshotPayload, "utf8"),
      status: "verified",
      completed_at: new Date().toISOString(),
      verified_at: new Date().toISOString(),
      triggered_by: ctx.userId,
      notes: "ตรวจนับจำนวนแถวข้อมูลและสร้าง Checksum SHA-256 สำหรับการตรวจสอบความครบถ้วน",
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "backup.snapshot.create",
    entityType: "backup_runs",
    entityId: run.id,
    afterData: { checksum, rowCounts },
  });

  revalidatePath("/admin/backups");
  revalidatePath("/admin/system-health");
  return { ok: true };
}
