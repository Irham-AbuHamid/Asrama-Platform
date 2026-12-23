# API Documentation — Asrama Platform

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/api/health` | Public | Safe health check (DB status & latency, `Asia/Bangkok` date). |
| `POST` | `/api/auth/login` | Public | Username or email login with server-side mapping and lockout protection. |
| `GET` | `/api/reports/export` | Session | Excel `.xlsx` export (`type=attendance\|leaves\|students`, audited). |
| `POST/GET` | `/api/cron/nightly-close` | `Bearer CRON_SECRET` | Calls `auto_mark_absent_for_date` RPC (23:00 Asia/Bangkok rollover). |
| `POST` | `/api/files/signed-url` | Session | Generates short-lived (300s) signed URL from `asrama-private` bucket. |

## PostgreSQL RPC Functions

- `submit_room_attendance(...)` — Atomic check-in with optimistic version lock (`version`), `idempotency_keys`, leave linking, and `audit_logs`.
- `auto_mark_absent_for_date(date, dorm_id?)` — `service_role` only; auto-marks unmarked active stays as `absent` or `leave` and closes the session.
- `transfer_student_room(...)` — Admin-only atomic room transfer updating `student_stays` + inserting `room_transfers` + `audit_logs`.
- `create_leave_record_checked(...)` — Validates no overlapping `pending`/`approved` leave via `tstzrange` before inserting.
