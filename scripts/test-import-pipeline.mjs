import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const envPath = path.resolve(".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const tag = `imp_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;

const { count: beforeCount } = await admin
  .from("students")
  .select("id", { head: true, count: "exact" });

let dormId, roomId, cycleId;
const createdStudentIds = [];

try {
  const { data: dorm } = await admin
    .from("dormitories")
    .insert({ code: `${tag}_D`, name: "Import Test Dorm", type: "male" })
    .select("id")
    .single();
  dormId = dorm.id;

  const { data: room } = await admin
    .from("rooms")
    .insert({ dormitory_id: dormId, code: "A2", zone: "อาคาร A", capacity: 7 })
    .select("id")
    .single();
  roomId = room.id;

  const { data: cycle } = await admin
    .from("dormitory_cycles")
    .insert({ name: `${tag}_CYCLE`, start_date: "2026-11-01", end_date: "2027-03-31", status: "active" })
    .select("id")
    .single();
  cycleId = cycle.id;

  // Synthetic rows including Thai Unicode & religious_grade column (NO real student PII)
  const sampleRows = [
    { student_code: `${tag}_001`, first_name: "นักเรียนทดสอบหนึ่ง", last_name: "นามสกุลสมมติ", grade_level: "5", classroom: "6", religious_grade: "5/4", address: "รามัน" },
    { student_code: `${tag}_002`, first_name: "นักเรียนทดสอบสอง", last_name: "นามสกุลสมมติ", grade_level: "6", classroom: "6", religious_grade: "7/3", address: "สะบ้าย้อย" },
  ];

  for (const r of sampleRows) {
    const { data: s, error } = await admin
      .from("students")
      .insert({ ...r, status: "active" })
      .select("id")
      .single();
    if (error) throw new Error(`Insert failed: ${error.message}`);
    createdStudentIds.push(s.id);

    await admin.from("student_stays").insert({
      student_id: s.id,
      dormitory_id: dormId,
      room_id: roomId,
      cycle_id: cycleId,
      status: "active",
    });
  }

  // Test duplicate student_code rejection
  const { error: dupErr } = await admin
    .from("students")
    .insert({ ...sampleRows[0], status: "active" });

  const { count: afterInsertCount } = await admin
    .from("students")
    .select("id", { head: true, count: "exact" });

  // Verify room grouping + religious_grade persistence
  const { data: stayed } = await admin
    .from("student_stays")
    .select("id, rooms(code), students(student_code, first_name, grade_level, classroom, religious_grade, address)")
    .eq("room_id", roomId)
    .eq("status", "active");

  console.log(
    JSON.stringify(
      {
        beforeCount,
        afterInsertCount,
        insertedDelta: (afterInsertCount ?? 0) - (beforeCount ?? 0),
        duplicateRejected: dupErr?.code === "23505",
        duplicateErrorCode: dupErr?.code ?? null,
        roomGroupingCount: (stayed ?? []).length,
        religiousGradePreserved: (stayed ?? []).every((x) => {
          const st = Array.isArray(x.students) ? x.students[0] : x.students;
          return Boolean(st?.religious_grade);
        }),
      },
      null,
      2
    )
  );
} finally {
  if (dormId) {
    await admin.from("student_stays").delete().eq("dormitory_id", dormId);
    await admin.from("rooms").delete().eq("dormitory_id", dormId);
    await admin.from("dormitories").delete().eq("id", dormId);
  }
  if (createdStudentIds.length > 0) {
    await admin.from("students").delete().in("id", createdStudentIds);
  }
  if (cycleId) {
    await admin.from("dormitory_cycles").delete().eq("id", cycleId);
  }
}
