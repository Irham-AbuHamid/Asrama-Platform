# Performance Baseline — Asrama Platform

- **Commit:** `5a687b1c7f6d5b958e41a6a6618fb1f0ee45d34a` (`main`)
- **Production URL:** `https://asrama-platform.vercel.app`
- **วันที่วัด:** `2026-12-25T17:30:39Z`
- **เครื่องมือ:** Playwright (Chromium headless, read-only, ใช้บัญชี `uat_admin`)
- **จำนวนรอบ:** 5 รอบต่อหน้า (รายงานค่ามัธยฐาน Median)
- **Supabase DB Latency (`/api/health`):** `247 ms` (single round-trip, Vercel `sin1` Singapore ↔ Supabase `eu-west-1` Ireland)

## ผลวัด Cold Load (Median, 5 รอบ)

| หน้าเว็บ | Total (ms) | TTFB (ms) | LCP (ms) | HTTP Requests |
|---|---:|---:|---:|---:|
| Dashboard (`/`) | 6,340 | 96 | 2,616 | 47 |
| ทะเบียนนักเรียน (`/students`) | 7,793 | 93 | 2,536 | 59 |
| หอพัก/ห้องพัก (`/rooms`) | 5,720 | 104 | 2,392 | 42 |
| เช็กชื่อ (`/attendance`) | 6,058 | 79 | 2,540 | 41 |
| แจ้งลา/ค้างคืน (`/leaves`) | 5,070 | 75 | 1,896 | 41 |

## ผลวัด Warm Navigation (Median, 5 รอบ)

| หน้าเว็บ | Click → First Feedback (ms) | Total Ready (ms) | HTTP Requests |
|---|---:|---:|---:|
| Dashboard (`/`) | 1,446 | 1,452 | 1 |
| ทะเบียนนักเรียน (`/students`) | 1,679 | 1,686 | 1 |
| หอพัก/ห้องพัก (`/rooms`) | 1,489 | 1,493 | 1 |
| เช็กชื่อ (`/attendance`) | 2,138 | 2,142 | 1 |
| แจ้งลา/ค้างคืน (`/leaves`) | 1,287 | 1,292 | 1 |

## คอขวดที่พบจริงจากโค้ดและผลวัด
1. **Cross-Region Latency:** Vercel Function รันใน `sin1` แต่ Supabase อยู่ `eu-west-1` (~247 ms ต่อ 1 round-trip)
2. **Auth Waterfall ซ้ำซ้อน (ไม่มี `React.cache()`):**
   - `proxy.ts` เรียก `supabase.auth.getUser()` 1 ครั้ง
   - `layout.tsx` เรียก `requireAuth()` → `user` → `profile` → `assignments` (3 RTT ต่อเนื่อง)
   - หน้าเว็บแต่ละหน้าเรียก `requireAuth()` ซ้ำอีกรอบ → เสีย **+3 RTT (~750 ms) ฟรีทุกครั้งที่เปลี่ยนหน้า**
3. **Notification Count ใน `layout.tsx` เรียกต่อเนื่อง:** `notifications` → `notification_user_states` (2 RTT ต่อเนื่องแทน `Promise.all`)
4. **ไม่มี `loading.tsx`:** เมื่อกดเมนู หน้าจอนิ่งสนิทจนกว่า Server จะตอบกลับครบทุก query (`firstFeedback ≈ totalReady` ทุกรายการ)
5. **Sequential Query Waterfall ในแต่ละหน้า:**
   - `/students`: โหลด `stays/dorms/rooms/cycles` เสร็จก่อนแล้วจึงโหลด `students`
   - `/attendance`: โหลด 4 ระดับต่อเนื่อง (`dorms/cycles` → `rooms` → `stays/session` → `batch/records` + `approvedLeaves`)
   - `/rooms`: ยิง 15 queries ดึงแถวข้อมูลหลายตารางเพื่อมานับ reference count
6. **ยังไม่มี `prefetch` ชัดเจนบน Sidebar / เมนูหลัก:** หรือไม่ได้แยก loading skeleton ของแต่ละหน้า

*(หมายเหตุ: หน้า "จัดการหอพัก", "จัดการห้องพัก", และ "ย้ายนักเรียน" รวมอยู่ใน route `/rooms` เดียวกัน)*
