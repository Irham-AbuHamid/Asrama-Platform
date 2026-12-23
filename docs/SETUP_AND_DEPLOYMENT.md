# Setup, Deployment & Recovery Guide

## 1. Environment Variables (Vercel / Local)

- `NEXT_PUBLIC_SUPABASE_URL` — Public Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Public publishable key
- `SUPABASE_SECRET_KEY` — **Server-only** secret key (NEVER prefix with `NEXT_PUBLIC_`)
- `AUTH_USERNAME_EMAIL_DOMAIN` — Default `asrama.internal`
- `CRON_SECRET` — Strong random string to protect `/api/cron/nightly-close`

## 2. Database Migrations

Migrations in `supabase/migrations/` are strictly **additive and idempotent**.
```bash
supabase link --project-ref esmzbwaqlacjqwaloohx
supabase db push --remote --dry-run
supabase db push --remote
```

## 3. Initial Admin Bootstrap

1. Create the first Admin user in Supabase Auth Dashboard (or Admin script).
2. Set `role = 'admin'` and `username = 'admin'` in `public.profiles`.
3. Log in at `/login` and create Teacher accounts under `/admin/users`.

## 4. Vercel Deployment

- `vercel.json` is pre-configured with region `sin1` (Singapore, low latency to Thailand) and a daily cron schedule `0 16 * * *` (UTC) = `23:00` Asia/Bangkok.
- Set `CRON_SECRET` and all environment variables in Vercel Project Settings before deploying.

## 5. Backup & Recovery Notes

- Use `/admin/backups` to record metadata snapshots and SHA-256 checksums.
- For full SQL backups on Free Tier, run `pg_dump` via scheduled GitHub Action or manual script and store encrypted archives offsite.
- Always test restores on a separate Staging Supabase project first.
