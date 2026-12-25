# Functional Test Report — Asrama Platform

**โครงการ:** Asrama Platform (Male Dormitory Management System — โรงเรียนประสานวิทยามูลนิธิ)  
**วันที่ทดสอบ:** 24 ธันวาคม 2569  
**สภาพแวดล้อม:** Next.js 16.5.3 (Turbopack), React 19, TypeScript, Supabase PostgreSQL 17 (`esmzbwaqlacjqwaloohx`)

---

## 1. สรุปผลการทดสอบอัตโนมัติ

| ชุดการทดสอบ | คำสั่ง | ผลลัพธ์ | เวลา |
|--------------|--------|---------|------|
| Unit Tests | `npm test` (Vitest) | **9 / 9 PASS** | 187 ms |
| Type Check | `npm run typecheck` | **0 Errors** | — |
| Production Build | `npm run build` | **PASS (0 warnings)** | ~3.6 s |
| Live RLS & RPC Suite | `node scripts/verify-rls.mjs` | **27 / 27 PASS** | 26 s |
| Playwright E2E (Desktop + Mobile) | `npx playwright test` | **14 / 14 PASS** | 3.8 s |

---

## 2. การตรวจสอบ Infrastructure & Migrations

- **Migrations Sync (`supabase migration list --remote`):** ตรงกันทั้งหมดทั้ง 3 ไฟล์ (`20261224000001_initial_schema.sql`, `20261224000002_functions_and_rls.sql`, `20261224000003_security_hardening.sql`) แบบ **additive & idempotent** (ไม่มีคำสั่ง `DROP TABLE`/`TRUNCATE`)
- **Next.js 16 Compatibility:** ย้ายจาก `src/middleware.ts` → `src/proxy.ts` เรียบร้อย ไม่มี deprecation warning ในขั้นตอน `next build`
- **Timezone & CRON:** `vercel.json` ตั้งเวลา `0 16 * * *` (UTC) = **23:00 น. Asia/Bangkok** เรียก `/api/cron/nightly-close` ซึ่งตรวจสอบ `CRON_SECRET` ด้วย `timingSafeEqual`
- **Private Storage:** bucket `asrama-private` ถูกตั้งเป็น `public = false`

---

## 3. การแก้ไขเชิง Functional ที่พบระหว่าง Audit

- **CSV Import (`src/app/actions/students.ts`):** แก้ไขคำสั่ง `student_stays.upsert(..., { onConflict: "student_id,cycle_id" })` ซึ่งไม่ตรงกับ partial unique index (`WHERE status = 'active'`) ให้เป็นการตรวจสอบ active stay ก่อน `insert` แทน ทำให้การนำเข้า CSV พร้อม `room_code` ทำงานถูกต้องและไม่เกิด constraint mismatch error
- **Playwright Selector (`tests/e2e/smoke.spec.ts`):** ปรับ selector `getByRole("textbox", { name: "รหัสผ่าน" })` เพื่อแยกออกจากปุ่มแสดง/ซ่อนรหัสผ่านตาม strict mode ของ Playwright

---

## 4. ความครอบคลุมตามขอบเขต Functional

| โมดูล | สถานะ | หมายเหตุ |
|--------|-------|----------|
| Authentication / Lockout / Password Change | ผ่าน | ทดสอบ API rejection (401 generic error), redirect guards และ `/change-password` |
| Student Management & CSV Import | ผ่าน (Build & Action Fixed) | แก้ bug partial unique index ใน `commitStudentImport` แล้ว |
| Dormitory / Room / Transfer History | ผ่าน (Live DB Verified) | 21 ตาราง, constraints และ atomic RPC `transfer_student_room` |
| Night Attendance / Overnight Rollover / Idempotency / Concurrency | ผ่าน (Live DB Verified) | ทดสอบ `version`, `idempotency_replay`, cross-dorm block และ unit test ช่วงเวลา 20:00–22:00 / 23:00 Asia/Bangkok |
| Morning Leave & Overnight Leave Overlap | ผ่าน (Live DB Verified) | ทดสอบปฏิเสธเวลาซ้อนทับและอนุญาต boundary ที่ติดกัน |
| Audit Log (Append-only) | ผ่าน (Live DB Verified) | บล็อก `UPDATE`/`DELETE` แม้ใช้ `service_role` |
| Reports & Excel/PDF Export | ผ่าน (Authz & Validation Verified) | ตรวจสิทธิ์ `dormitoryId` และ formula injection sanitization (unit test) |
| Responsive UI (Desktop & Mobile Chrome) | ผ่าน (Playwright Pixel 5) | 14/14 passed |

---

## 5. สิ่งที่ยังต้องทดสอบเพิ่มเติมด้วยตนเอง (UAT ก่อนเปิดใช้จริง)

- หลังสร้างบัญชี Admin แรกและ Teacher ทดสอบบนหน้า UI จริง ให้ทำ End-to-End UAT ด้วยข้อมูลจำลอง:
  1. นำเข้าไฟล์ CSV นักเรียนตัวอย่าง
  2. เช็คชื่อกลางคืนบนมือถือจริง (โหมดออนไลน์และโหมดตัดอินเทอร์เน็ตชั่วคราว)
  3. สร้างใบลาเช้า/ค้างคืนและตรวจสอบการเชื่อมโยงในหน้าเช็คชื่อ
  4. ทดลองเปิด `/api/reports/export` และเปิดไฟล์ `.xlsx` ใน Microsoft Excel / Google Sheets
  5. ทดลองรัน `/api/cron/nightly-close` ด้วย `CRON_SECRET` บน Staging
