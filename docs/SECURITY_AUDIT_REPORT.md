# Security Audit Report — Asrama Platform

**โครงการ:** Asrama Platform (Male Dormitory Management System — โรงเรียนประสานวิทยามูลนิธิ)  
**วันที่ตรวจสอบ:** 24 ธันวาคม 2569  
**Supabase Project:** `esmzbwaqlacjqwaloohx` (Production Schema Verified)

---

## 1. สรุปผลการตรวจสอบ (Executive Summary)

- **ผลการตรวจสอบ RLS และ RPC สดบน Supabase (`scripts/verify-rls.mjs`):** **27 / 27 PASS (0 FAIL)**
- **การรั่วไหลของ Secret ใน Client Bundle (`.next/static/`):** **ไม่พบ** ค่าจริงของ `SUPABASE_SECRET_KEY` (พบเพียง prefix literal `sb_secret_` ซึ่งเป็น validation logic ภายใน `@supabase/supabase-js`)
- **การป้องกัน API และ Security Headers (Playwright E2E):** **14 / 14 PASS** (Desktop Chrome & Mobile Chrome)
- **สถานะความพร้อม:** **พร้อมสำหรับ Staging / UAT และการสร้างบัญชี Admin แรก** (ก่อนนำข้อมูลนักเรียนจริงเข้าใช้ ต้องดำเนินการตามรายการ Manual Steps ด้านล่าง)

---

## 2. ช่องโหว่ที่พบและแก้ไขแล้ว (Findings & Remediations)

| # | ความรุนแรง | ปัญหาที่พบ | การแก้ไข | สถานะ |
|---|------------|-----------|----------|--------|
| 1 | **Critical** | ผู้ใช้ทั่วไปที่มีสิทธิ์ `UPDATE` บน `public.profiles` ของตัวเองอาจพยายามแก้ไขคอลัมน์ `role`, `is_active`, `failed_login_attempts`, หรือ `locked_until` เพื่อยกระดับสิทธิ์ได้ | เพิ่ม trigger `trg_profiles_protect_privileged` ใน [20261224000003_security_hardening.sql](file:///Users/irham/Projects/Asrama%20Platform/supabase/migrations/20261224000003_security_hardening.sql) บล็อกการแก้ไขคอลัมน์สำคัญโดย non-admin | **แก้ไขแล้ว & ทดสอบผ่าน** |
| 2 | **High** | นโยบาย `FOR ALL` บน `nightly_attendance_sessions`, `attendance_room_batches`, `nightly_attendance_records` เปิดให้ Teacher ทำ `DELETE` ได้ | แยกนโยบายเป็น `INSERT`, `UPDATE`, และจำกัด `DELETE` เฉพาะ `is_admin()` เท่านั้น | **แก้ไขแล้ว & ทดสอบผ่าน** |
| 3 | **High** | `/api/files/signed-url` ยอมรับ `storagePath` ตรงจาก Client โดยไม่บังคับตรวจสอบกับ `file_metadata` ทุกครั้ง | บังคับตรวจสอบผ่าน `file_metadata` ภายใต้ RLS, บล็อก path traversal (`..`, `/`), ตรวจ `uploaded_by` / `assignedDormitoryIds` และบันทึก Audit Log | **แก้ไขแล้ว** |
| 4 | **Medium** | ผู้ใช้ที่ authenticated ทั่วไปสามารถ `INSERT` ลง `audit_logs` ได้โดยตรง (เสี่ยงปลอมแปลง Log) | จำกัด `INSERT` โดยตรงบน `audit_logs` เฉพาะ `is_admin()` (Server Actions ใช้ `service_role` และ RPC ใช้ `SECURITY DEFINER`) | **แก้ไขแล้ว & ทดสอบผ่าน** |
| 5 | **Medium** | นโยบาย Storage bucket `asrama-private` เดิมอนุญาตให้ active user ทุกคนอ่าน/อัปโหลดได้กว้างเกินไป | ปรับ RLS บน `storage.objects` ให้อ้างอิง `file_metadata` และ `has_dormitory_access(dormitory_id)` และจำกัด path ขึ้นต้นด้วย `auth.uid()` | **แก้ไขแล้ว** |
| 6 | **Medium** | `/api/cron/nightly-close` เปรียบเทียบ `CRON_SECRET` แบบ string equality ธรรมดา และไม่ตรวจสอบรูปแบบวันที่ | เปลี่ยนเป็น `crypto.timingSafeEqual` และตรวจสอบ regex `YYYY-MM-DD` | **แก้ไขแล้ว** |
| 7 | **Medium** | `/api/reports/export` ยังไม่ validate `type`, รูปแบบวันที่ และ UUID ของ `dormitoryId` | เพิ่ม strict validation และตรวจสิทธิ์ `assignedDormitoryIds` ก่อน query | **แก้ไขแล้ว** |
| 8 | **Low** | Redirect หลัง Login (`next` query param) ตรวจเพียง `startsWith("/")` ซึ่งอาจถูกใช้เป็น protocol-relative redirect (`//evil.com`) | เพิ่มเงื่อนไข `!nextPath.startsWith("//") && !nextPath.includes("://")` | **แก้ไขแล้ว** |
| 9 | **Low** | `submit_room_attendance` RPC ยังไม่ได้บังคับตรวจ `cycle_id`, `rooms.dormitory_id` และ `status = 'active'` ของ `student_stays` | อัปเกรด RPC ใน Migration 003 ให้ตรวจสอบครบทั้ง 4 เงื่อนไขพร้อมผูก `idempotency_keys` กับ `actor_id` | **แก้ไขแล้ว & ทดสอบผ่าน** |

---

## 3. หลักฐานการทดสอบสด (Live Security Verification Log)

รันด้วย `node scripts/verify-rls.mjs` (ใช้บัญชีทดสอบชั่วคราว และลบข้อมูลทดสอบทั้งหมดหลังเสร็จสิ้น ยกเว้น `audit_logs` ซึ่ง immutable):

```text
PASS | anon blocked on profiles — rows=0
PASS | anon blocked on students — rows=0
PASS | anon blocked on dormitories — rows=0
PASS | anon blocked on audit_logs — rows=0
PASS | anon blocked on leave_records — rows=0
PASS | anon blocked on nightly_attendance_records — rows=0
PASS | anon blocked on backup_runs — rows=0
PASS | anon blocked on system_events — rows=0
PASS | teacher_a sees ONLY Dorm A
PASS | teacher_a sees ONLY Student A (no cross-dorm leak) — count=1
PASS | teacher_b sees ONLY Student B (no cross-dorm leak) — count=1
PASS | admin sees BOTH Student A and Student B — count=2
PASS | teacher_a CANNOT escalate own role to admin — Forbidden: cannot modify role
PASS | teacher_a CANNOT modify own is_active — Forbidden: cannot modify is_active
PASS | teacher_a CANNOT read audit_logs — rows=0
PASS | teacher_a CANNOT forge audit_logs insert — new row violates row-level security policy
PASS | teacher_a CANNOT read backup_runs — rows=0
PASS | teacher_a submits room A attendance via RPC — version=2
PASS | idempotency replay prevents duplicate submit — idempotent_replay:true
PASS | optimistic concurrency rejects stale version — CONFLICT
PASS | teacher_a CANNOT submit attendance for Dorm B — Forbidden
PASS | teacher_a CANNOT delete attendance records — deleted=0
PASS | teacher_a creates valid leave record
PASS | overlap leave is rejected by RPC — OVERLAP
PASS | adjacent non-overlapping leave is allowed
PASS | audit_logs UPDATE blocked even for service_role
PASS | audit_logs DELETE blocked even for service_role

SUMMARY: 27/27 passed, 0 failed
```

---

## 4. รายการที่ยังต้องดำเนินการด้วยตนเองก่อน Go-Live

1. **Rotate `SUPABASE_SECRET_KEY`** ใน Supabase Project Settings ก่อนเปิดใช้งานจริง (เนื่องจาก key ถูกแชร์ในแชทระหว่างพัฒนา)
2. **ตั้งค่า `CRON_SECRET`** และ Environment Variables ทั้งหมดใน Vercel Project Settings
3. **สร้างบัญชี Admin แรก** ใน Supabase Auth Dashboard แล้วตั้ง `role = 'admin'` ใน `public.profiles`
4. **ตั้งค่า Offsite Backup (`pg_dump`)** ตามคู่มือใน `docs/SETUP_AND_DEPLOYMENT.md`
5. **ตรวจสอบเปิดใช้งาน Rate Limit / CAPTCHA** ใน Supabase Auth Dashboard สำหรับหน้า Login เพิ่มเติมหากเปิดสู่สาธารณะ
