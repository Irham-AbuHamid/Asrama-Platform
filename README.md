# Asrama Platform — Male Dormitory Management System

ระบบบริหารจัดการหอพักนักเรียนชาย **โรงเรียนประสานวิทยามูลนิธิ**  
พัฒนาด้วย **Next.js App Router, TypeScript, Tailwind CSS, Supabase (PostgreSQL / Auth / Storage / RLS)** ตามเอกสาร System Design Specification v2.0

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY

# 3. Apply database migrations (additive & idempotent)
supabase link --project-ref esmzbwaqlacjqwaloohx
supabase db push --remote

# 4. Run development server
npm run dev
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript type checking |
| `npm run lint` | ESLint check |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright E2E smoke tests |

## Documentation

- [ER Diagram](docs/ER_DIAGRAM.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Setup & Deployment](docs/SETUP_AND_DEPLOYMENT.md)
- [Backup & Recovery](docs/BACKUP_AND_RECOVERY.md)
- [Admin User Guide](docs/ADMIN_USER_GUIDE.md)
- [Teacher User Guide](docs/TEACHER_USER_GUIDE.md)
- [Known Issues & Manual Steps](docs/KNOWN_ISSUES_AND_MANUAL_STEPS.md)
