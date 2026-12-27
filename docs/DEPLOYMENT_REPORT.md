# Deployment Report — Asrama Platform

**โครงการ:** Asrama Platform (`Irham-AbuHamid/Asrama-Platform`)  
**Vercel Project:** `asrama-platform` (`prj_jipk9vt4583vfarB0hKuXj23HNEo`)  
**Team:** `irham-dumidaes-projects` (`team_Lmgb0OVgNHRUkCfLblJU8n34`, Hobby Plan)  
**Branch:** `audit/security-functional`  
**Commit:** `0912f2c05e708483c9206784773db73161cd037f`  
**Region:** `sin1` (Singapore)  
**Target:** **Preview** (ไม่ได้ Deploy ขึ้น Production ตามข้อกำหนด)

---

## 1. สถานะ Preview Deployment (Verified Live)

- **Deployment ID:** `dpl_CJkh9xgkJ8YBvjJXvhrjSfjE92JM`
- **State:** **`READY`** (build เสร็จใน 39 วินาที)
- **Preview URL:** `https://asrama-platform-a82lbb455-irham-dumidaes-projects.vercel.app`
- **Branch Alias URL:** `https://asrama-platform-git-audit-securi-e970c3-irham-dumidaes-projects.vercel.app`
- **SSO Protection:** เปิดใช้งานอยู่ (`all_except_custom_domains`)

## 2. Environment Variables ที่ตั้งค่าแล้ว (Preview & Production)

| Key | Type | Targets | หมายเหตุ |
|-----|------|---------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | `plain` | `preview`, `production` | ชี้ไปยัง `esmzbwaqlacjqwaloohx` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `plain` | `preview`, `production` | Public client key |
| `SUPABASE_SECRET_KEY` | `sensitive` (`secret`) | `preview`, `production` | Server-only, ซ่อนค่า |
| `AUTH_USERNAME_EMAIL_DOMAIN` | `plain` | `preview`, `production` | `asrama.internal` |
| `NEXT_PUBLIC_APP_NAME` | `plain` | `preview`, `production` | `Asrama Platform` |
| `NEXT_PUBLIC_APP_TIMEZONE` | `plain` | `preview`, `production` | `Asia/Bangkok` |
| `CRON_SECRET` | `sensitive` (`secret`) | `preview`, `production` | ป้องกัน `/api/cron/nightly-close` |

## 3. ผลตรวจสอบ Live Endpoint บน Preview URL

- **`GET /api/health`:** **HTTP 200 OK**
  ```json
  {
    "status": "healthy",
    "app": "Asrama Platform",
    "timezone": "Asia/Bangkok",
    "bangkokDate": "2026-12-24",
    "checks": { "database": { "status": "ok", "latencyMs": 1819 } }
  }
  ```
- **`GET /login`:** **HTTP 200 OK** — แสดงแบรนด์ `Asrama Platform`, ชื่อภาษาไทย `ระบบบริหารจัดการหอพักนักเรียนชาย`, **ไม่พบค่า `SUPABASE_SECRET_KEY` รั่วไหล**
- **Security Headers Verified Live:** `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `strict-transport-security: max-age=63072000; includeSubDomains; preload`, `permissions-policy: camera=(), microphone=(), geolocation=()`

## 4. ข้อเสนอแนะเชิงประสิทธิภาพ
- ฟังก์ชัน Vercel รันใน region **`sin1`** (Singapore) แต่ฐานข้อมูล Supabase อยู่ใน **`eu-west-1`** (Ireland) ทำให้ `/api/health` DB latency อยู่ที่ ~`1819 ms` บน cold start แนะนำให้พิจารณาย้าย Production Supabase ไป **`ap-southeast-1`** (Singapore) ในอนาคต
