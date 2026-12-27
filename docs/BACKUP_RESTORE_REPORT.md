# Backup & Restore Report — Asrama Platform

**ดำเนินการเมื่อ:** 24 ธันวาคม 2569  
**Supabase Project:** `esmzbwaqlacjqwaloohx`  
**สคริปต์:** [backup-restore-test.mjs](file:///Users/irham/Projects/Asrama%20Platform/scripts/backup-restore-test.mjs)  
**ไฟล์สำรองทดสอบ:** `.backup-test/asrama_backup_1798054904427.json` (gitignored, `chmod 600`)

---

## 1. ผลการสำรองและตรวจสอบการกู้คืน (Logical Export & Isolated Verification)

- **จำนวนตารางที่สำรอง:** ครบ **21 ตาราง** ใน `public` schema
- **ขนาดไฟล์:** `8,912 bytes`
- **SHA-256 Checksum:** `75c64d22b142e55fe52f2b132c3d34830533429f820990d6c5bc3a46f70f283e`
- **Checksum Read-back Verification:** ตรงกัน 100%
- **Row Count Verification (`rowCountMismatchTables`):** `[]` (ตรงครบทุก 21 ตาราง)
- **Referential Integrity (FK) Checks:**
  - `rooms.dormitory_id -> dormitories.id` — **VALID (0 orphans)**
  - `student_stays FKs -> dorms/rooms/students/cycles` — **VALID (0 orphans)**
  - `dormitory_user_assignments.dormitory_id -> dormitories.id` — **VALID (0 orphans)**
- **บันทึกใน `public.backup_runs`:** ID `cce2f366-b629-4fb3-8165-f91334824eea` (`status: verified`)

## 2. ข้อจำกัดของ Supabase Free Tier

- Supabase Free Tier **ไม่รวม automated Point-in-Time Recovery (PITR)** และไม่มีสิทธิ์สร้าง Staging Restore Project อัตโนมัติผ่าน CLI ในรอบนี้
- จึงใช้วิธี **Logical JSON Snapshot + SHA-256 + Isolated In-Memory FK Restore Verification** เพื่อไม่ให้กระทบข้อมูลจริง (ไม่มีการ Restore ทับ Production)
- สำหรับการกู้คืนแบบเต็มรูปแบบ (Full SQL Restore) แนะนำให้ติดตั้ง `pg_dump` / GitHub Action รายสัปดาห์เพื่อเก็บไฟล์เข้ารหัส Offsite และทดสอบ Restore บน Supabase Project แยกต่างหาก
