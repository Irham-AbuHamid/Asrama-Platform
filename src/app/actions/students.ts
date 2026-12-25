"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { studentSchema } from "@/lib/validations";

export async function createOrUpdateStudent(
  raw: Record<string, unknown>,
  studentId?: string
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const ctx = await requireAdmin();

  const parsed = studentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "ข้อมูลนักเรียนไม่ถูกต้อง",
    };
  }

  const d = parsed.data;
  const supabase = await createClient();

  const payload: Record<string, unknown> = {
    student_code: d.student_code,
    first_name: d.first_name,
    last_name: d.last_name,
    nickname: d.nickname || null,
    religious_grade: d.religious_grade || null,
    general_grade: d.general_grade || null,
    phone: d.phone || null,
    parent_name: d.parent_name || null,
    parent_phone: d.parent_phone || null,
    address: d.address || null,
    medical_notes: d.medical_notes || null,
    status: d.status,
    updated_by: ctx.userId,
  };

  // Preserve legacy grade_level / classroom on update unless explicitly provided
  if ("grade_level" in raw) {
    payload.grade_level = d.grade_level || null;
  }
  if ("classroom" in raw) {
    payload.classroom = d.classroom || null;
  }

  if (studentId) {
    const { error } = await supabase
      .from("students")
      .update(payload)
      .eq("id", studentId);

    if (error) {
      return { ok: false, error: error.message };
    }

    await writeAuditLog({
      actorId: ctx.userId,
      actorRole: ctx.profile.role,
      action: "student.update",
      entityType: "students",
      entityId: studentId,
      afterData: payload,
    });

    revalidatePath("/students");
    revalidatePath(`/students/${studentId}`);
    return { ok: true, id: studentId };
  }

  const { data: created, error } = await supabase
    .from("students")
    .insert({ ...payload, created_by: ctx.userId })
    .select("id")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return { ok: false, error: `รหัสนักเรียน ${d.student_code} มีอยู่ในระบบแล้ว` };
    }
    return { ok: false, error: error?.message ?? "ไม่สามารถเพิ่มนักเรียนได้" };
  }

  // Optional initial stay assignment (validated atomically via RPC)
  let stayWarning: string | undefined;
  if (d.dormitory_id && d.room_id && d.cycle_id) {
    const { error: stayErr } = await supabase.rpc("assign_students_to_room", {
      p_student_ids: [created.id],
      p_dormitory_id: d.dormitory_id,
      p_room_id: d.room_id,
      p_cycle_id: d.cycle_id,
    });
    if (stayErr) {
      stayWarning = `เพิ่มนักเรียนสำเร็จ แต่จัดห้องไม่สำเร็จ: ${stayErr.message}`;
    }
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: d.dormitory_id || null,
    action: "student.create",
    entityType: "students",
    entityId: created.id,
    afterData: payload,
  });

  revalidatePath("/students");
  revalidatePath("/rooms");
  revalidatePath("/attendance");
  revalidatePath("/");
  return { ok: true, id: created.id, error: stayWarning };
}

export async function assignStudentStay(input: {
  student_id: string;
  dormitory_id: string;
  room_id: string;
  cycle_id: string;
  note?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requireAdmin();
  const supabase = await createClient();

  // Check if active stay already exists in this cycle
  const { data: existing } = await supabase
    .from("student_stays")
    .select("id")
    .eq("student_id", input.student_id)
    .eq("cycle_id", input.cycle_id)
    .eq("status", "active")
    .maybeSingle();

  if (existing) {
    return {
      ok: false,
      error: "นักเรียนมีรายการพักอาศัยอยู่ในรอบหอพักนี้แล้ว กรุณาใช้เมนูย้ายห้อง",
    };
  }

  const { error } = await supabase.from("student_stays").insert({
    student_id: input.student_id,
    dormitory_id: input.dormitory_id,
    room_id: input.room_id,
    cycle_id: input.cycle_id,
    status: "active",
    note: input.note || null,
    created_by: ctx.userId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: input.dormitory_id,
    action: "student_stay.create",
    entityType: "student_stays",
    entityId: input.student_id,
    afterData: input,
  });

  revalidatePath(`/students/${input.student_id}`);
  revalidatePath("/students");
  revalidatePath("/rooms");
  return { ok: true };
}

export async function commitStudentImport(input: {
  fileName: string;
  dormitoryId?: string | null;
  cycleId?: string | null;
  rows: Array<{
    student_code: string;
    first_name: string;
    last_name: string;
    nickname?: string;
    religious_grade?: string;
    general_grade?: string;
    grade_level?: string;
    classroom?: string;
    phone?: string;
    parent_name?: string;
    parent_phone?: string;
    room_code?: string;
  }>;
}): Promise<{
  ok: boolean;
  error?: string;
  inserted?: number;
  updated?: number;
  jobId?: string;
}> {
  const ctx = await requireAdmin();
  const admin = createAdminClient();

  if (!input.rows.length) {
    return { ok: false, error: "ไม่มีข้อมูลสำหรับนำเข้า" };
  }

  const { data: job, error: jobErr } = await admin
    .from("import_jobs")
    .insert({
      job_type: "students",
      dormitory_id: input.dormitoryId || null,
      cycle_id: input.cycleId || null,
      file_name: input.fileName,
      total_rows: input.rows.length,
      status: "pending",
      created_by: ctx.userId,
    })
    .select("id")
    .single();

  if (jobErr || !job) {
    return { ok: false, error: jobErr?.message ?? "ไม่สามารถสร้างงานนำเข้าได้" };
  }

  let roomMap = new Map<string, string>();
  if (input.dormitoryId) {
    const { data: rooms } = await admin
      .from("rooms")
      .select("id, code")
      .eq("dormitory_id", input.dormitoryId);
    for (const r of rooms ?? []) {
      roomMap.set(r.code.trim().toLowerCase(), r.id);
    }
  }

  let inserted = 0;
  let updated = 0;
  const errors: Array<{ row: number; code: string; message: string }> = [];

  for (let i = 0; i < input.rows.length; i++) {
    const r = input.rows[i];
    const code = r.student_code?.trim();
    if (!code || !r.first_name?.trim() || !r.last_name?.trim()) {
      errors.push({
        row: i + 1,
        code: code || "-",
        message: "ต้องระบุรหัสนักเรียน ชื่อ และนามสกุล",
      });
      continue;
    }

    const { data: existing } = await admin
      .from("students")
      .select("id")
      .eq("student_code", code)
      .maybeSingle();

    let studentId: string | null = existing?.id ?? null;

    if (existing) {
      const { error } = await admin
        .from("students")
        .update({
          first_name: r.first_name.trim(),
          last_name: r.last_name.trim(),
          nickname: r.nickname?.trim() || null,
          ...(r.religious_grade !== undefined ? { religious_grade: r.religious_grade?.trim() || null } : {}),
          ...(r.general_grade !== undefined ? { general_grade: r.general_grade?.trim() || null } : {}),
          ...(r.grade_level ? { grade_level: r.grade_level.trim() } : {}),
          ...(r.classroom ? { classroom: r.classroom.trim() } : {}),
          phone: r.phone?.trim() || null,
          parent_name: r.parent_name?.trim() || null,
          parent_phone: r.parent_phone?.trim() || null,
          updated_by: ctx.userId,
        })
        .eq("id", existing.id);
      if (error) {
        errors.push({ row: i + 1, code, message: error.message });
        continue;
      }
      updated++;
    } else {
      const { data: ins, error } = await admin
        .from("students")
        .insert({
          student_code: code,
          first_name: r.first_name.trim(),
          last_name: r.last_name.trim(),
          nickname: r.nickname?.trim() || null,
          religious_grade: r.religious_grade?.trim() || null,
          general_grade: r.general_grade?.trim() || null,
          grade_level: r.grade_level?.trim() || null,
          classroom: r.classroom?.trim() || null,
          phone: r.phone?.trim() || null,
          parent_name: r.parent_name?.trim() || null,
          parent_phone: r.parent_phone?.trim() || null,
          status: "active",
          created_by: ctx.userId,
          updated_by: ctx.userId,
        })
        .select("id")
        .single();
      if (error || !ins) {
        errors.push({
          row: i + 1,
          code,
          message: error?.message ?? "insert failed",
        });
        continue;
      }
      studentId = ins.id;
      inserted++;
    }

    // Assign stay if dorm + cycle + matching room_code
    if (
      studentId &&
      input.dormitoryId &&
      input.cycleId &&
      r.room_code &&
      roomMap.has(r.room_code.trim().toLowerCase())
    ) {
      const roomId = roomMap.get(r.room_code.trim().toLowerCase())!;
      const { data: existingStay } = await admin
        .from("student_stays")
        .select("id")
        .eq("student_id", studentId)
        .eq("cycle_id", input.cycleId)
        .eq("status", "active")
        .maybeSingle();

      if (!existingStay) {
        await admin.from("student_stays").insert({
          student_id: studentId,
          dormitory_id: input.dormitoryId,
          cycle_id: input.cycleId,
          room_id: roomId,
          status: "active",
          created_by: ctx.userId,
        });
      }
    }
  }

  await admin
    .from("import_jobs")
    .update({
      valid_rows: inserted + updated,
      error_rows: errors.length,
      inserted_rows: inserted,
      updated_rows: updated,
      status: errors.length === input.rows.length ? "failed" : "committed",
      validation_errors: errors,
      committed_at: new Date().toISOString(),
    })
    .eq("id", job.id);

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: input.dormitoryId || null,
    action: "student.import.commit",
    entityType: "import_jobs",
    entityId: job.id,
    afterData: { inserted, updated, errors: errors.length },
  });

  revalidatePath("/students");
  revalidatePath("/");
  return { ok: true, inserted, updated, jobId: job.id };
}

export async function getStudentsPageData(params: {
  query?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  await requireAuth();
  const supabase = await createClient();
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, params.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let q = supabase
    .from("students")
    .select("*", { count: "exact" })
    .order("student_code", { ascending: true })
    .range(from, to);

  if (params.status && params.status !== "all") {
    q = q.eq("status", params.status);
  }

  if (params.query?.trim()) {
    const term = params.query.trim().replace(/[%_,()]/g, "");
    q = q.or(
      `student_code.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%,nickname.ilike.%${term}%`
    );
  }

  const { data, count, error } = await q;
  return {
    students: data ?? [],
    total: count ?? 0,
    page,
    pageSize,
    error: error?.message ?? null,
  };
}
