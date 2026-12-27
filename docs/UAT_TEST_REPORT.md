# UAT Test Report — Asrama Platform

**ดำเนินการเมื่อ:** 24 ธันวาคม 2569  
**สภาพแวดล้อมทดสอบ:** Local Next.js Production Build (`http://127.0.0.1:3000`) เชื่อมต่อ Supabase `esmzbwaqlacjqwaloohx` (region `eu-west-1`)  
**หมายเหตุ:** ยังไม่ได้ Deploy ขึ้น Vercel Preview เนื่องจาก `vercel-plugin` รอการ Sign-in จากผู้ใช้

---

## 1. สรุปผลการทดสอบอัตโนมัติ (Executed Results)

| ชุดทดสอบ | คำสั่ง | ผลลัพธ์ |
|----------|--------|---------|
| Unit Tests (Vitest) | `npm test` | **9 / 9 PASS** |
| TypeScript Check | `npm run typecheck` | **0 errors** |
| Next.js Production Build | `npm run build` | **PASS (0 warnings)** |
| Live RLS & RPC Audit | `node scripts/verify-rls.mjs` | **27 / 27 PASS** |
| Synthetic Import Pipeline | `node scripts/test-import-pipeline.mjs` | **PASS (delta=2, dup=23505, religious_grade OK)** |
| Backup & Isolated Restore Test | `node scripts/backup-restore-test.mjs` | **VERIFIED (21 tables, 0 orphan FKs)** |
| Playwright Smoke + UAT (Desktop & Mobile Chrome) | `npx playwright test --workers=2` | **17 / 20 PASS** *(3 tests timed out waiting on remote `eu-west-1` Supabase latency > 5s / 30s default timeout)* |

## 2. รายละเอียดผล Playwright UAT

### ผ่านแล้ว (17 / 20)
- `smoke.spec.ts` (Chromium Desktop & Mobile Chrome Pixel 5): **14 / 14 PASS**
  - `/api/health` ตอบ `healthy`, `Asia/Bangkok`, ไม่เปิดเผย Secret
  - Redirect `/login` ครบทุกหน้าที่มีการป้องกัน
  - Login API คืน 401 generic error (ไม่เกิด account enumeration)
  - APIs ป้องกันด้วย 401 เมื่อยังไม่ Login
  - Security headers (`nosniff`, `DENY`, ไม่มี `X-Powered-By`)
  - หน้า `/privacy` แสดงผลถูกต้องทั้ง Desktop และ Mobile
- `uat.spec.ts` (Chromium Desktop):
  - **Teacher A RBAC PASS (18.1s):** Login สำเร็จ, ถูกบล็อก `/admin/users`, `/admin/audit-logs`, `/admin/backups` (`?error=forbidden`), Export Excel ข้ามหอพักคืน **403**, Export หอตัวเองคืน **200**
  - **Teacher B Force Password Change PASS (2.5s Desktop, 3.6s Mobile):** `must_change_password = true` ถูกบังคับไป `/change-password` ทันทีหลัง Login

### ติด Timeout บน `eu-west-1` (3 / 20)
1. `[chromium]` Admin full tour: ผ่านการ Login, เยี่ยมชมทุก 10 หน้า, และ Export `attendance` Excel (200) แล้วมาชน test timeout 30s ระหว่างเรียก Export `students` ไฟล์ที่สอง
2. `[mobile-chrome]` Admin & Teacher A: รอ redirect `/login` → `/` เกิน default 5s timeout ของ Playwright ขณะเชื่อมต่อ Supabase ข้ามทวีป (`eu-west-1`)

**ข้อเสนอแนะเชิงประสิทธิภาพ:** แนะนำให้พิจารณาสร้าง Production Supabase Project ใน region **`ap-southeast-1` (Singapore)** เพื่อให้ใกล้ประเทศไทยและ Vercel region `sin1` มากที่สุด ลด latency จาก ~300–500ms เหลือ <50ms

## 3. สิ่งที่ควรทดสอบเพิ่มเติมด้วยตนเองหลังได้ Vercel Preview URL
- Flow สร้าง/แก้ไขนักเรียน, ย้ายห้อง, บันทึกเช็คชื่อกลางคืน (ออนไลน์และออฟไลน์ Draft), และอนุมัติใบลา ผ่านหน้า UI จริง
