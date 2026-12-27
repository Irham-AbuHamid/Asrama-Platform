# Test Accounts & RBAC Report — Asrama Platform

**สร้างเมื่อ:** 24 ธันวาคม 2569  
**Supabase Project:** `esmzbwaqlacjqwaloohx`  
**ที่จัดเก็บรหัสผ่าน:** `.test-accounts.local.json` (`chmod 600`, **ถูก Git Ignore แล้ว — ห้าม Commit และห้ามแสดงรหัสผ่านในรายงาน**)

---

## 1. บัญชีทดสอบที่สร้างเรียบร้อยแล้ว

| Username | Role | หอพักที่มอบหมาย | `must_change_password` | สถานะ |
|----------|------|------------------|------------------------|--------|
| `uat_admin` | `admin` | ทุกหอพัก | `false` | Active |
| `uat_teacher_a` | `teacher` | `UAT-DORM-A` | `false` | Active |
| `uat_teacher_b` | `teacher` | `UAT-DORM-B` | `true` (ทดสอบบังคับเปลี่ยนรหัสครั้งแรก) | Active |

สร้างผ่าน Supabase Admin API ฝั่ง Server ด้วยสคริปต์ [provision-test-accounts.mjs](file:///Users/irham/Projects/Asrama%20Platform/scripts/provision-test-accounts.mjs) โดยไม่เปิดเผย `SUPABASE_SECRET_KEY` หรือรหัสผ่านใน Terminal/Git

## 2. ผลตรวจสอบ RBAC และ RLS

- **Live RLS & RPC Audit (`scripts/verify-rls.mjs`):** **27 / 27 PASS**
  - Anon ถูกบล็อกทุกตารางหลัก
  - Teacher A เห็นเฉพาะข้อมูลหอ A (ไม่รั่วข้ามไปหอ B)
  - Teacher B เห็นเฉพาะข้อมูลหอ B
  - Teacher ไม่สามารถแก้ `role` หรือ `is_active` ของตัวเอง (`trg_profiles_protect_privileged`)
  - Teacher ไม่สามารถลบรายการเช็คชื่อ หรือปลอมแปลง/อ่าน `audit_logs`
  - Teacher ไม่สามารถส่งออก Excel ข้ามหอพัก (คืน HTTP **403 Forbidden**)
- **Playwright RBAC Check:**
  - Teacher A เข้า `/admin/users`, `/admin/audit-logs`, `/admin/backups` → ถูก redirect ไป `/?error=forbidden`
  - Teacher B ที่ติด `must_change_password: true` → ถูกบังคับไป `/change-password`
