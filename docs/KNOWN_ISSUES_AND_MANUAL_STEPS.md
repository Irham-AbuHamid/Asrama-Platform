# Known Issues & Manual Steps Required

## Completed Automatically
- Next.js App Router + TypeScript + Tailwind CSS v4 full-stack project scaffolded.
- All **21 tables** from SDS v2.0 + enums + indexes + triggers + RPC functions + **RLS policies** + private bucket `asrama-private` pushed cleanly to Supabase project `Asrama Platform` (`esmzbwaqlacjqwaloohx`).
- All core UI pages, Server Actions, API routes, Excel export, audit logging, and Thai Buddhist Era (`Asia/Bangkok`) formatting implemented.

## Manual Steps Required Before Production Go-Live
1. **Create First Admin User**: No default/hardcoded admin credentials were seeded into production. Create the first Admin user in Supabase Dashboard → Authentication → Users, then update `public.profiles` (`role = 'admin'`, `username = 'admin'`).
2. **Initial Reference Data**: Create your dormitories, active cycle (`dormitory_cycles`), and rooms via `/rooms` (or selectively run `supabase/seed.sql` only in Development).
3. **Set `CRON_SECRET` on Vercel**: Generate a strong random secret and add `CRON_SECRET` + `SUPABASE_SECRET_KEY` to Vercel Environment Variables so `/api/cron/nightly-close` runs at 23:00 Asia/Bangkok.
4. **Rotate Secret Key if Needed**: Because `SUPABASE_SECRET_KEY` was shared in the prompt transcript, consider rotating it in Supabase Settings before final production launch.
5. **External Offsite Backup**: Configure a scheduled `pg_dump` job to encrypted offsite storage (Free Tier Supabase does not include automated PITR).
6. **Playwright Browsers**: Run `npx playwright install chromium` once before executing `npm run test:e2e`.
