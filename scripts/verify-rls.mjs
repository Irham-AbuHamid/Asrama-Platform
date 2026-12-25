import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Load .env.local
const envPath = path.resolve(".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SEC_KEY = process.env.SUPABASE_SECRET_KEY;

if (!URL || !PUB_KEY || !SEC_KEY) {
  console.error("Missing required env vars in .env.local");
  process.exit(1);
}

const adminClient = createClient(URL, SEC_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const anonClient = createClient(URL, PUB_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const tag = `audit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
const pwd = `AuditP@ss_${crypto.randomBytes(6).toString("hex")}`;

const results = [];
function assertTest(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? ` — ${detail}` : ""}`);
}

const createdUserIds = [];
let dormAId, dormBId, roomAId, roomBId, cycleId, studentAId, studentBId, stayAId, stayBId;

try {
  // 1. Anon isolation checks
  for (const tbl of [
    "profiles",
    "students",
    "dormitories",
    "audit_logs",
    "leave_records",
    "nightly_attendance_records",
    "backup_runs",
    "system_events",
  ]) {
    const { data, error } = await anonClient.from(tbl).select("id").limit(5);
    const blocked = Boolean(error) || (data && data.length === 0);
    assertTest(`anon blocked on ${tbl}`, blocked, error ? error.message : `rows=${data?.length ?? 0}`);
  }

  // 2. Create ephemeral users
  const createUser = async (role, label) => {
    const email = `${tag}_${label}@asrama.audit`;
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password: pwd,
      email_confirm: true,
      user_metadata: { username: `${tag}_${label}`, full_name: `Audit ${label}`, role },
    });
    if (error || !data.user) throw new Error(`Create ${label} failed: ${error?.message}`);
    createdUserIds.push(data.user.id);
    await adminClient.from("profiles").upsert({
      id: data.user.id,
      username: `${tag}_${label}`,
      email,
      full_name: `Audit ${label}`,
      role,
      is_active: true,
      must_change_password: false,
    });
    return { id: data.user.id, email };
  };

  const userAdmin = await createUser("admin", "admin");
  const userTeacherA = await createUser("teacher", "teachera");
  const userTeacherB = await createUser("teacher", "teacherb");

  // Sign in clients
  const signIn = async (email) => {
    const c = createClient(URL, PUB_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const { error } = await c.auth.signInWithPassword({ email, password: pwd });
    if (error) throw new Error(`SignIn ${email} failed: ${error.message}`);
    return c;
  };

  const cAdmin = await signIn(userAdmin.email);
  const cTeacherA = await signIn(userTeacherA.email);
  const cTeacherB = await signIn(userTeacherB.email);

  // 3. Create ephemeral dorms, rooms, cycle, students, stays
  const { data: dormA } = await adminClient
    .from("dormitories")
    .insert({ code: `${tag}_DA`, name: `Audit Dorm A`, type: "male" })
    .select("id")
    .single();
  const { data: dormB } = await adminClient
    .from("dormitories")
    .insert({ code: `${tag}_DB`, name: `Audit Dorm B`, type: "male" })
    .select("id")
    .single();
  dormAId = dormA.id;
  dormBId = dormB.id;

  await adminClient.from("dormitory_user_assignments").insert([
    { dormitory_id: dormAId, user_id: userTeacherA.id, is_primary: true, is_active: true },
    { dormitory_id: dormBId, user_id: userTeacherB.id, is_primary: true, is_active: true },
  ]);

  const { data: roomA } = await adminClient
    .from("rooms")
    .insert({ dormitory_id: dormAId, code: "A101", capacity: 8 })
    .select("id")
    .single();
  const { data: roomB } = await adminClient
    .from("rooms")
    .insert({ dormitory_id: dormBId, code: "B101", capacity: 8 })
    .select("id")
    .single();
  roomAId = roomA.id;
  roomBId = roomB.id;

  const { data: cycle } = await adminClient
    .from("dormitory_cycles")
    .insert({
      name: `${tag}_CYCLE`,
      start_date: "2026-11-01",
      end_date: "2027-03-31",
      status: "active",
    })
    .select("id")
    .single();
  cycleId = cycle.id;

  const { data: sA } = await adminClient
    .from("students")
    .insert({ student_code: `${tag}_SA`, first_name: "Audit", last_name: "StudentA", status: "active" })
    .select("id")
    .single();
  const { data: sB } = await adminClient
    .from("students")
    .insert({ student_code: `${tag}_SB`, first_name: "Audit", last_name: "StudentB", status: "active" })
    .select("id")
    .single();
  studentAId = sA.id;
  studentBId = sB.id;

  const { data: stA } = await adminClient
    .from("student_stays")
    .insert({ student_id: studentAId, dormitory_id: dormAId, cycle_id: cycleId, room_id: roomAId, status: "active" })
    .select("id")
    .single();
  const { data: stB } = await adminClient
    .from("student_stays")
    .insert({ student_id: studentBId, dormitory_id: dormBId, cycle_id: cycleId, room_id: roomBId, status: "active" })
    .select("id")
    .single();
  stayAId = stA.id;
  stayBId = stB.id;

  // 4. Cross-dormitory RLS isolation tests
  const { data: tADorms } = await cTeacherA.from("dormitories").select("id").in("id", [dormAId, dormBId]);
  assertTest(
    "teacher_a sees ONLY Dorm A",
    tADorms?.length === 1 && tADorms[0].id === dormAId,
    `ids=${JSON.stringify(tADorms?.map((d) => d.id))}`
  );

  const { data: tAStudents } = await cTeacherA.from("students").select("id").in("id", [studentAId, studentBId]);
  assertTest(
    "teacher_a sees ONLY Student A (no cross-dorm leak)",
    tAStudents?.length === 1 && tAStudents[0].id === studentAId,
    `count=${tAStudents?.length}`
  );

  const { data: tBStudents } = await cTeacherB.from("students").select("id").in("id", [studentAId, studentBId]);
  assertTest(
    "teacher_b sees ONLY Student B (no cross-dorm leak)",
    tBStudents?.length === 1 && tBStudents[0].id === studentBId,
    `count=${tBStudents?.length}`
  );

  const { data: adminStudents } = await cAdmin.from("students").select("id").in("id", [studentAId, studentBId]);
  assertTest("admin sees BOTH Student A and Student B", adminStudents?.length === 2, `count=${adminStudents?.length}`);

  // 5. Privilege escalation & admin-only table tests
  const { error: escErr } = await cTeacherA
    .from("profiles")
    .update({ role: "admin" })
    .eq("id", userTeacherA.id);
  assertTest("teacher_a CANNOT escalate own role to admin", Boolean(escErr), escErr?.message);

  const { error: activeErr } = await cTeacherA
    .from("profiles")
    .update({ is_active: false })
    .eq("id", userTeacherA.id);
  assertTest("teacher_a CANNOT modify own is_active", Boolean(activeErr), activeErr?.message);

  const { data: tAAudit } = await cTeacherA.from("audit_logs").select("id").limit(5);
  assertTest("teacher_a CANNOT read audit_logs", (tAAudit?.length ?? 0) === 0, `rows=${tAAudit?.length ?? 0}`);

  const { error: tAInsertAuditErr } = await cTeacherA.from("audit_logs").insert({
    action: "forged.event",
    entity_type: "fake",
  });
  assertTest("teacher_a CANNOT forge audit_logs insert", Boolean(tAInsertAuditErr), tAInsertAuditErr?.message);

  const { data: tABackups } = await cTeacherA.from("backup_runs").select("id").limit(5);
  assertTest("teacher_a CANNOT read backup_runs", (tABackups?.length ?? 0) === 0, `rows=${tABackups?.length ?? 0}`);

  // 6. Attendance atomic RPC + idempotency + concurrency + cross-dorm block + DELETE block
  const idemKey = `${tag}_idem_1`;
  const { data: attRes1, error: attErr1 } = await cTeacherA.rpc("submit_room_attendance", {
    p_dormitory_id: dormAId,
    p_cycle_id: cycleId,
    p_room_id: roomAId,
    p_attendance_date: "2026-12-24",
    p_records: [{ student_stay_id: stayAId, status: "present" }],
    p_expected_version: null,
    p_idempotency_key: idemKey,
    p_submit: true,
  });
  assertTest("teacher_a submits room A attendance via RPC", !attErr1 && attRes1?.version === 2, attErr1?.message || JSON.stringify(attRes1));

  const { data: attReplay, error: attReplayErr } = await cTeacherA.rpc("submit_room_attendance", {
    p_dormitory_id: dormAId,
    p_cycle_id: cycleId,
    p_room_id: roomAId,
    p_attendance_date: "2026-12-24",
    p_records: [{ student_stay_id: stayAId, status: "absent" }],
    p_expected_version: 2,
    p_idempotency_key: idemKey,
    p_submit: true,
  });
  assertTest("idempotency replay prevents duplicate submit", !attReplayErr && attReplay?.idempotent_replay === true, JSON.stringify(attReplay));

  const { error: staleErr } = await cTeacherA.rpc("submit_room_attendance", {
    p_dormitory_id: dormAId,
    p_cycle_id: cycleId,
    p_room_id: roomAId,
    p_attendance_date: "2026-12-24",
    p_records: [{ student_stay_id: stayAId, status: "late" }],
    p_expected_version: 1,
    p_idempotency_key: `${tag}_idem_stale`,
    p_submit: true,
  });
  assertTest("optimistic concurrency rejects stale version", Boolean(staleErr && staleErr.message.includes("CONFLICT")), staleErr?.message);

  const { error: crossDormRpcErr } = await cTeacherA.rpc("submit_room_attendance", {
    p_dormitory_id: dormBId,
    p_cycle_id: cycleId,
    p_room_id: roomBId,
    p_attendance_date: "2026-12-24",
    p_records: [{ student_stay_id: stayBId, status: "present" }],
  });
  assertTest("teacher_a CANNOT submit attendance for Dorm B", Boolean(crossDormRpcErr && crossDormRpcErr.message.includes("Forbidden")), crossDormRpcErr?.message);

  const { data: delAtt } = await cTeacherA
    .from("nightly_attendance_records")
    .delete()
    .eq("student_id", studentAId)
    .select("id");
  assertTest("teacher_a CANNOT delete attendance records", (delAtt?.length ?? 0) === 0, `deleted=${delAtt?.length ?? 0}`);

  // 7. Leave overlap prevention
  const { data: leave1, error: leaveErr1 } = await cTeacherA.rpc("create_leave_record_checked", {
    p_student_id: studentAId,
    p_dormitory_id: dormAId,
    p_student_stay_id: stayAId,
    p_leave_type: "morning",
    p_start_at: "2026-12-24T08:00:00+07:00",
    p_expected_return_at: "2026-12-24T12:00:00+07:00",
    p_reason: "Audit test leave",
  });
  assertTest("teacher_a creates valid leave record", !leaveErr1 && Boolean(leave1?.leave_id), leaveErr1?.message || leave1?.leave_id);

  const { error: overlapErr } = await cTeacherA.rpc("create_leave_record_checked", {
    p_student_id: studentAId,
    p_dormitory_id: dormAId,
    p_student_stay_id: stayAId,
    p_leave_type: "morning",
    p_start_at: "2026-12-24T11:00:00+07:00",
    p_expected_return_at: "2026-12-24T15:00:00+07:00",
    p_reason: "Overlapping test",
  });
  assertTest("overlap leave is rejected by RPC", Boolean(overlapErr && overlapErr.message.includes("OVERLAP")), overlapErr?.message);

  const { error: adjErr } = await cTeacherA.rpc("create_leave_record_checked", {
    p_student_id: studentAId,
    p_dormitory_id: dormAId,
    p_student_stay_id: stayAId,
    p_leave_type: "overnight",
    p_start_at: "2026-12-24T12:00:00+07:00",
    p_expected_return_at: "2026-12-25T08:00:00+07:00",
    p_reason: "Adjacent boundary test",
  });
  assertTest("adjacent non-overlapping leave is allowed", !adjErr, adjErr?.message);

  // 8. Audit log immutability (append-only trigger)
  const { data: someAudit } = await adminClient.from("audit_logs").select("id").limit(1).single();
  if (someAudit?.id) {
    const { error: mutErr } = await adminClient
      .from("audit_logs")
      .update({ action: "tampered" })
      .eq("id", someAudit.id);
    assertTest("audit_logs UPDATE blocked even for service_role", Boolean(mutErr), mutErr?.message);

    const { error: delAuditErr } = await adminClient
      .from("audit_logs")
      .delete()
      .eq("id", someAudit.id);
    assertTest("audit_logs DELETE blocked even for service_role", Boolean(delAuditErr), delAuditErr?.message);
  }
} finally {
  // Cleanup ephemeral synthetic test records (audit_logs intentionally immutable)
  if (dormAId || dormBId) {
    const dormIds = [dormAId, dormBId].filter(Boolean);
    await adminClient.from("nightly_attendance_records").delete().in("dormitory_id", dormIds);
    await adminClient.from("attendance_room_batches").delete().in("dormitory_id", dormIds);
    await adminClient.from("nightly_attendance_sessions").delete().in("dormitory_id", dormIds);
    await adminClient.from("leave_records").delete().in("dormitory_id", dormIds);
    await adminClient.from("room_transfers").delete().in("to_dormitory_id", dormIds);
    await adminClient.from("student_stays").delete().in("dormitory_id", dormIds);
    await adminClient.from("dormitory_user_assignments").delete().in("dormitory_id", dormIds);
    await adminClient.from("rooms").delete().in("dormitory_id", dormIds);
  }
  if (studentAId || studentBId) {
    await adminClient.from("students").delete().in("id", [studentAId, studentBId].filter(Boolean));
  }
  if (cycleId) {
    await adminClient.from("dormitory_cycles").delete().eq("id", cycleId);
  }
  if (dormAId || dormBId) {
    await adminClient.from("dormitories").delete().in("id", [dormAId, dormBId].filter(Boolean));
  }
  for (const uid of createdUserIds) {
    await adminClient.from("idempotency_keys").delete().eq("actor_id", uid);
    await adminClient.auth.admin.deleteUser(uid);
  }
}

const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok).length;
console.log(`\nSUMMARY: ${passed}/${results.length} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
