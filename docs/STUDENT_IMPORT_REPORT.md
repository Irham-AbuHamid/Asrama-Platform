# Student Import Preparation Report — Asrama Platform

**ดำเนินการเมื่อ:** 24 ธันวาคม 2569  
**ไฟล์ต้นฉบับที่ตรวจพบ:** `media_1798054719562_1c36eecf.docx` (ในโฟลเดอร์ `.user_uploaded/`)  
**ไฟล์ผลลัพธ์ (Gitignored — ไม่ Commit ข้อมูลส่วนบุคคลลง Git):**
- `data/staging/students_parsed.json`
- `data/staging/students_import_ready.csv` (UTF-8 with BOM สำหรับ Excel)  
**สคริปต์แปลงข้อมูล:** [parse-student-docx.py](file:///Users/irham/Projects/Asrama%20Platform/scripts/parse-student-docx.py)

---

## 1. สรุปตัวเลขจากการอ่านและตรวจสอบไฟล์จริง

| รายการ | จำนวน |
|--------|--------|
| แถวตารางทั้งหมดในไฟล์ต้นฉบับ | 192 แถว |
| จำนวนห้องพักที่พบ | **24 ห้อง** (`A1–A13` และ `B2–B12`) |
| รายชื่อนักเรียนที่สกัดได้ | **133 คน** |
| รายชื่อผู้ดูแลห้อง (`อุสตาซ`) ที่แยกออก | **1 คน** (ห้อง A3) |
| ชื่อ-นามสกุลซ้ำ | **0 กลุ่ม** |
| รายการที่ไม่มี `student_code` (รหัสนักเรียน) | **133 / 133** *(ไม่สร้างรหัสปลอมตามข้อกำหนด)* |

### จำนวนนักเรียนต่อห้อง
- **อาคาร A:** A1 (0), A2 (7), A3 (2), A4 (6), A5 (7), A6 (6), A7 (5), A8 (5), A9 (5), A10 (7), A11 (4), A12 (7), A13 (6)
- **อาคาร B:** B2 (7), B3 (6), B4 (5), B5 (7), B6 (6), B7 (5), B8 (7), B9 (6), B10 (6), B11 (4), B12 (7)

## 2. สรุปรายการข้อมูลที่ต้องตรวจสอบ/แก้ไขก่อนนำเข้าจริง (71 รายการ)

| ประเภทปัญหา | จำนวน | แนวทางจัดการ |
|-------------|-------|--------------|
| `incomplete_academic_grade` (เช่น `3/`, `4/`, `6/`) | 23 | เติมห้องเรียนให้ครบก่อนนำเข้า หรือเก็บเป็นระดับชั้นอย่างเดียว |
| `incomplete_religious_grade` (เช่น `3/`, `4/`, `6/`) | 23 | เติมห้องศาสนาให้ครบ (รองรับด้วยคอลัมน์ใหม่ `religious_grade`) |
| `missing_religious_grade` | 10 | ตรวจสอบและเติมชั้นศาสนา หรือปล่อย `NULL` |
| `missing_academic_grade` | 6 | ตรวจสอบและเติมชั้นสามัญ หรือปล่อย `NULL` |
| `missing_address` | 6 | ตรวจสอบและเติมที่อยู่ หรือปล่อย `NULL` |
| `missing_last_name` | 3 | ตรวจสอบนามสกุลนักเรียนทั้ง 3 รายการในไฟล์ `data/staging/students_parsed.json` |

## 3. การปรับปรุง Schema และผลการทดสอบ Pipeline

- **Migration 004** ([20261224000004_student_religious_grade.sql](file:///Users/irham/Projects/Asrama%20Platform/supabase/migrations/20261224000004_student_religious_grade.sql)): เพิ่มคอลัมน์ `religious_grade TEXT` ใน `public.students` แบบ **additive & idempotent** (pushed สำเร็จแล้ว)
- **Synthetic Import Pipeline Test (`node scripts/test-import-pipeline.mjs`):**
  - `beforeCount: 0` → `afterInsertCount: 2` (`insertedDelta: 2`)
  - `duplicateRejected: true` (PostgreSQL error `23505`)
  - `roomGroupingCount: 2`
  - `religiousGradePreserved: true`
  - ข้อมูลสังเคราะห์ถูกลบทำความสะอาดเรียบร้อยหลังทดสอบ

## 4. สถานะการนำเข้าข้อมูลจริง

- **ยังไม่นำเข้า 133 รายชื่อจริงลงฐานข้อมูล `esmzbwaqlacjqwaloohx`** เนื่องจาก:
  1. เป็นฐานข้อมูล Production เพียงแห่งเดียวของโครงการ (ยังไม่มี Staging DB แยก)
  2. รายชื่อทั้ง 133 คนยังไม่มี `student_code` จากต้นฉบับ (ตามข้อกำหนด **ห้ามสร้างรหัสนักเรียนปลอม** และ `students.student_code` เป็น `NOT NULL UNIQUE`)
- **ขั้นตอนถัดไป:** ให้โรงเรียนเติม `student_code` จริงใน `data/staging/students_import_ready.csv` และตรวจสอบรายการที่ต้องแก้ไขทั้ง 71 จุด จากนั้นอนุมัติเพื่อรันนำเข้าจริง
