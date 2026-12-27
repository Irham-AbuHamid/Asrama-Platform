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

const TABLES = [
  "profiles",
  "dormitories",
  "dormitory_user_assignments",
  "students",
  "rooms",
  "dormitory_cycles",
  "student_stays",
  "room_transfers",
  "nightly_attendance_sessions",
  "attendance_room_batches",
  "nightly_attendance_records",
  "leave_records",
  "leave_record_events",
  "notifications",
  "notification_user_states",
  "audit_logs",
  "system_events",
  "backup_runs",
  "file_metadata",
  "idempotency_keys",
  "import_jobs",
];

const backupDir = path.resolve(".backup-test");
fs.mkdirSync(backupDir, { recursive: true });

const startedAt = new Date().toISOString();
const snapshot = {
  meta: {
    projectRef: "esmzbwaqlacjqwaloohx",
    startedAt,
    backupType: "logical_json_export_non_destructive",
    tablesCount: TABLES.length,
  },
  tables: {},
  rowCounts: {},
};

for (const tbl of TABLES) {
  const { data, error } = await admin.from(tbl).select("*");
  if (error) {
    throw new Error(`Export failed for ${tbl}: ${error.message}`);
  }
  snapshot.tables[tbl] = data ?? [];
  snapshot.rowCounts[tbl] = (data ?? []).length;
}

const payload = JSON.stringify(snapshot, null, 2);
const checksum = crypto.createHash("sha256").update(payload).digest("hex");
const backupFile = path.join(backupDir, `asrama_backup_${Date.now()}.json`);
fs.writeFileSync(backupFile, payload, { mode: 0o600 });

// Simulate isolated Restore verification (read back from disk, verify SHA-256,
// verify referential integrity of foreign keys in isolated in-memory store)
const restoredRaw = fs.readFileSync(backupFile, "utf8");
const restoredChecksum = crypto.createHash("sha256").update(restoredRaw).digest("hex");
if (restoredChecksum !== checksum) {
  throw new Error("Checksum mismatch on restore read-back!");
}

const restored = JSON.parse(restoredRaw);
const fkChecks = [];

const dormIds = new Set(restored.tables.dormitories.map((r) => r.id));
const roomIds = new Set(restored.tables.rooms.map((r) => r.id));
const studentIds = new Set(restored.tables.students.map((r) => r.id));
const cycleIds = new Set(restored.tables.dormitory_cycles.map((r) => r.id));

const badRooms = restored.tables.rooms.filter((r) => !dormIds.has(r.dormitory_id));
fkChecks.push({ relation: "rooms.dormitory_id -> dormitories.id", valid: badRooms.length === 0, orphans: badRooms.length });

const badStays = restored.tables.student_stays.filter(
  (s) => !dormIds.has(s.dormitory_id) || !roomIds.has(s.room_id) || !studentIds.has(s.student_id) || !cycleIds.has(s.cycle_id)
);
fkChecks.push({ relation: "student_stays FKs -> dorms/rooms/students/cycles", valid: badStays.length === 0, orphans: badStays.length });

const badAssign = restored.tables.dormitory_user_assignments.filter((a) => !dormIds.has(a.dormitory_id));
fkChecks.push({ relation: "dormitory_user_assignments.dormitory_id -> dormitories.id", valid: badAssign.length === 0, orphans: badAssign.length });

const badCounts = TABLES.filter(
  (t) => restored.tables[t].length !== snapshot.rowCounts[t]
);

// Record backup run in public.backup_runs
const { data: runRec } = await admin
  .from("backup_runs")
  .insert({
    backup_type: "logical_json_snapshot",
    storage_path: path.basename(backupFile),
    checksum_sha256: checksum,
    row_counts: snapshot.rowCounts,
    size_bytes: Buffer.byteLength(payload, "utf8"),
    status: badCounts.length === 0 && fkChecks.every((c) => c.valid) ? "verified" : "failed",
    completed_at: new Date().toISOString(),
    verified_at: new Date().toISOString(),
    notes: "Backup & isolated logical restore verification (Phase 4)",
  })
  .select("id, status")
  .single();

console.log(
  JSON.stringify(
    {
      backupFile: path.relative(process.cwd(), backupFile),
      sizeBytes: Buffer.byteLength(payload, "utf8"),
      checksumSha256: checksum,
      rowCounts: snapshot.rowCounts,
      rowCountMismatchTables: badCounts,
      fkChecks,
      backupRunId: runRec?.id ?? null,
      backupRunStatus: runRec?.status ?? null,
    },
    null,
    2
  )
);
