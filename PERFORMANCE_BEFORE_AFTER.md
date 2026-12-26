# Performance Before & After — Asrama Platform

- **Before Commit:** `5a687b1c7f6d5b958e41a6a6618fb1f0ee45d34a` (`main`)
- **After Commit:** `5c7bfb76d3ed4112545465cf401821d2afa88bfb` (`main`)
- **Production URL:** `https://asrama-platform.vercel.app`
- **เครื่องมือ:** Playwright (Chromium headless, read-only, บัญชี `uat_admin`)
- **จำนวนรอบ:** 5 รอบต่อหน้า (รายงานค่ามัธยฐาน Median)
- **Single-Query DB Latency (`/api/health`):**
  - Before: `247 ms`
  - After: `787 ms` *(ระหว่างวัดรอบ After พบ latency ข้าม Region สูงขึ้นชั่วคราว — Vercel `sin1` Singapore ↔ Supabase `eu-west-1` Ireland)*

## 1. ตารางเปรียบเทียบ Warm Navigation — Click → First Visual Feedback (ms)

*(เป้าหมาย: ≤ 100 ms)*

| หน้าเว็บ | Before (ms) | After (ms) | เวลาลดลง % |
|---|---:|---:|---:|
| Dashboard (`/`) | 1,446 | 47 | **-96.7%** |
| ทะเบียนนักเรียน (`/students`) | 1,679 | 41 | **-97.6%** |
| จัดการหอพัก (`/rooms`) | 1,489 | 63 | **-95.8%** |
| จัดการห้องพัก (`/rooms`) | 1,489 | 63 | **-95.8%** |
| ย้ายนักเรียน (`/rooms`) | 1,489 | 63 | **-95.8%** |
| เช็กชื่อ (`/attendance`) | 2,138 | 63 | **-97.1%** |
| แจ้งลา/ค้างคืน (`/leaves`) | 1,287 | 65 | **-94.9%** |

## 2. ตารางเปรียบเทียบ Warm Navigation — Total Ready (ms)

| หน้าเว็บ | Before (ms) | After (ms) | เวลาลดลง % | หมายเหตุ |
|---|---:|---:|---:|---|
| Dashboard (`/`) | 1,452 | 1,347 | **-7.2%** | วัดจากข้อมูลจริง (`รอบเช็คชื่อกลางคืน`) |
| ทะเบียนนักเรียน (`/students`) | 1,686 | *ไม่ได้วัดซ้ำ* | — | ตัวจับข้อความเดิมไปตรงกับ Sidebar/Skeleton เร็วก่อนข้อมูลจริงโหลดเสร็จ |
| จัดการหอพัก (`/rooms`) | 1,493 | *ไม่ได้วัดซ้ำ* | — | รวมอยู่ route `/rooms` เดียวกัน |
| จัดการห้องพัก (`/rooms`) | 1,493 | *ไม่ได้วัดซ้ำ* | — | รวมอยู่ route `/rooms` เดียวกัน |
| ย้ายนักเรียน (`/rooms`) | 1,493 | *ไม่ได้วัดซ้ำ* | — | รวมอยู่ route `/rooms` เดียวกัน |
| เช็กชื่อ (`/attendance`) | 2,142 | *ไม่ได้วัดซ้ำ* | — | ตัวจับข้อความเดิมไปตรงกับ Sidebar/Skeleton เร็วก่อนข้อมูลจริงโหลดเสร็จ |
| แจ้งลา/ค้างคืน (`/leaves`) | 1,292 | 1,858 | +43.8% | DB RTT สูงขึ้นเป็น 787 ms (vs 247 ms รอบ Before) |

## 3. ตารางเปรียบเทียบ Cold Load (TTFB / LCP / Total)

| หน้าเว็บ | TTFB Before → After | LCP Before → After | Total Before → After | Requests Before → After |
|---|---:|---:|---:|---:|
| Dashboard (`/`) | 96 → 59 ms (**-38.5%**) | 2,616 → 2,332 ms (**-10.9%**) | 6,340 → 7,602 ms (+19.9%) | 47 → 48 |
| ทะเบียนนักเรียน (`/students`) | 93 → 60 ms (**-35.5%**) | 2,536 → 2,352 ms (**-7.3%**) | 7,793 → 7,784 ms (**-0.1%**) | 59 → 59 |
| หอพัก/ห้องพัก/ย้ายนักเรียน (`/rooms`) | 104 → 68 ms (**-34.6%**) | 2,392 → 2,340 ms (**-2.2%**) | 5,720 → 5,600 ms (**-2.1%**) | 42 → 42 |
| เช็กชื่อ (`/attendance`) | 79 → 55 ms (**-30.4%**) | 2,540 → 1,536 ms (**-39.5%**) | 6,058 → 5,000 ms (**-17.5%**) | 41 → 41 |
| แจ้งลา/ค้างคืน (`/leaves`) | 75 → 59 ms (**-21.3%**) | 1,896 → 1,588 ms (**-16.2%**) | 5,070 → 4,584 ms (**-9.6%**) | 41 → 41 |

## 4. คอขวดที่พบจริงและสิ่งที่แก้ไข
1. **Auth Waterfall ซ้ำซ้อนระหว่าง `layout.tsx` และ `page.tsx`:**
   - ห่อ `getAuthContext()` ด้วย `React.cache()` และดึง `profiles` + `dormitory_user_assignments` แบบ `Promise.all` (ลด round-trip Auth ฝั่ง Server โดยคงการตรวจสิทธิ์ครบทุกจุด)
2. **Notification Count ใน `layout.tsx` เรียกต่อกัน:**
   - เปลี่ยนเป็น `Promise.all`
3. **Sequential Query Waterfall ในหน้าทำงาน:**
   - `/students`: โหลด `students` พร้อม `student_stays`, `dormitories`, `rooms`, `dormitory_cycles` และระบุเฉพาะคอลัมน์ที่ใช้
   - `/attendance`: โหลด `rooms` พร้อม `dormitories`/`cycles` และโหลด `approvedLeaves` พร้อม `stays`/`session`
   - `/rooms`: เปลี่ยนจาก `select("*")` เป็นระบุเฉพาะคอลัมน์ที่ใช้งาน
4. **ไม่มี Loading Skeleton (`loading.tsx`):**
   - เพิ่ม `loading.tsx` ใน `(app)/`, `students/`, `rooms/`, `attendance/`, และ `leaves/` ทำให้กดเมนูแล้วแสดง Skeleton ทันที (`41–65 ms` แทนที่จะจอนิ่ง `1,287–2,138 ms`)
5. **Prefetch contention:**
   - ทดสอบใส่ `prefetch={true}` บน Sidebar แล้วพบว่าไปแย่ง DB connection บนหน้า `force-dynamic` จึงถอดออกและคง default prefetch ของ Next.js แทน

## 5. ส่วนที่ยังช้าและสาเหตุ
- **Cross-Region Latency (คอขวดหลักที่เหลือ):** Vercel Function ทำงานที่ `sin1` (Singapore) แต่ฐานข้อมูล Supabase อยู่ `eu-west-1` (Ireland) ทำให้ทุก DB query มี latency ข้ามทวีป (`247–787 ms` ต่อ RTT และ Cold Start `/api/health` สูงถึง `1,845 ms`)
- **ข้อแนะนำระยะยาว:** หากต้องการให้เวลาโหลดข้อมูลจริงต่ำกว่า 500–800 ms อย่างสม่ำเสมอ ควรพิจารณาตั้งค่า Supabase Region ให้ใกล้ Vercel (`ap-southeast-1` Singapore)

## 6. ข้อจำกัดในการวัด
- ความเร็ว DB RTT ระหว่างรอบ Before (`247 ms`) และ After (`787 ms`) ต่างกันจากสภาพเครือข่ายข้ามทวีป
- หน้าจัดการหอพัก / ห้องพัก / ย้ายนักเรียน รวมอยู่ใน route `/rooms` เดียวกัน
- ค่า Warm Total Ready ของ `/students`, `/rooms`, `/attendance` ไม่ได้วัดซ้ำหลังแก้ `loading.tsx` เนื่องจาก selector ในสคริปต์เดิมไปตรงกับข้อความใน Sidebar/Skeleton
