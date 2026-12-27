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
const SEC_KEY = process.env.SUPABASE_SECRET_KEY;
if (!URL || !SEC_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY");
  process.exit(1);
}

const admin = createClient(URL, SEC_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const domain = process.env.AUTH_USERNAME_EMAIL_DOMAIN || "asrama.internal";
const outFile = path.resolve(".test-accounts.local.json");

function genPassword() {
  return `Asr!${crypto.randomBytes(9).toString("base64url")}`;
}

async function ensureDorm(code, name, description) {
  const { data: existing } = await admin
    .from("dormitories")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  if (existing) return existing.id;

  const { data: created, error } = await admin
    .from("dormitories")
    .insert({ code, name, description, type: "male", is_active: true })
    .select("id")
    .single();
  if (error) throw new Error(`Dorm ${code}: ${error.message}`);
  return created.id;
}

async function ensureCycle() {
  const name = "ภาคเรียนที่ 2/2569 (UAT)";
  const { data: existing } = await admin
    .from("dormitory_cycles")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (existing) return existing.id;

  const { data: created, error } = await admin
    .from("dormitory_cycles")
    .insert({
      name,
      academic_year: "2569",
      semester: "2",
      start_date: "2026-11-01",
      end_date: "2027-03-31",
      status: "active",
    })
    .select("id")
    .single();
  if (error) throw new Error(`Cycle: ${error.message}`);
  return created.id;
}

async function upsertAccount({ username, fullName, role, mustChangePassword, dormitoryIds }) {
  const email = `${username}@${domain}`;
  const password = genPassword();

  const { data: listData } = await admin.auth.admin.listUsers({ perPage: 200 });
  const existing = (listData?.users || []).find((u) => u.email === email);

  let userId;
  if (existing) {
    userId = existing.id;
    await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { username, full_name: fullName, role, must_change_password: mustChangePassword },
    });
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, full_name: fullName, role, must_change_password: mustChangePassword },
    });
    if (error || !created.user) throw new Error(`Create ${username}: ${error?.message}`);
    userId = created.user.id;
  }

  await admin.from("profiles").upsert({
    id: userId,
    username,
    email,
    full_name: fullName,
    role,
    is_active: true,
    must_change_password: mustChangePassword,
    failed_login_attempts: 0,
    locked_until: null,
  });

  await admin.from("dormitory_user_assignments").delete().eq("user_id", userId);
  if (dormitoryIds.length > 0) {
    await admin.from("dormitory_user_assignments").insert(
      dormitoryIds.map((dormId, i) => ({
        dormitory_id: dormId,
        user_id: userId,
        is_primary: i === 0,
        is_active: true,
      }))
    );
  }

  return { userId, username, email, role, mustChangePassword, dormitoryIds, password };
}

const dormAId = await ensureDorm("UAT-DORM-A", "หอพักทดสอบอาคาร A", "หอพักสำหรับ UAT และทดสอบ RBAC");
const dormBId = await ensureDorm("UAT-DORM-B", "หอพักทดสอบอาคาร B", "หอพักสำหรับ UAT และทดสอบ RBAC");
const cycleId = await ensureCycle();

const accounts = [
  await upsertAccount({
    username: "uat_admin",
    fullName: "ผู้ดูแลระบบทดสอบ (Admin)",
    role: "admin",
    mustChangePassword: false,
    dormitoryIds: [],
  }),
  await upsertAccount({
    username: "uat_teacher_a",
    fullName: "ครูผู้ดูแลหอพัก A (UAT)",
    role: "teacher",
    mustChangePassword: false,
    dormitoryIds: [dormAId],
  }),
  await upsertAccount({
    username: "uat_teacher_b",
    fullName: "ครูผู้ดูแลหอพัก B (UAT)",
    role: "teacher",
    mustChangePassword: true,
    dormitoryIds: [dormBId],
  }),
];

fs.writeFileSync(
  outFile,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      projectRef: "esmzbwaqlacjqwaloohx",
      dormAId,
      dormBId,
      cycleId,
      accounts,
    },
    null,
    2
  ),
  { mode: 0o600 }
);

// Print ONLY non-secret metadata
console.log("Provisioned test accounts saved to .test-accounts.local.json (chmod 600, gitignored)");
console.log(
  JSON.stringify(
    accounts.map(({ password, ...safe }) => safe),
    null,
    2
  )
);
