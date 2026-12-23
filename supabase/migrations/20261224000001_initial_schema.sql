-- =============================================================================
-- Asrama Platform — Male Dormitory Management System (Prasanwittaya Mulniti School)
-- Migration 001: Initial Schema (Additive & Idempotent)
-- Based on System Design Specification v2.0 (SDS v2.0)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- -----------------------------------------------------------------------------
-- 1. Enum Types (idempotent creation)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'teacher');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.dormitory_type AS ENUM ('male', 'female', 'mixed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.student_status AS ENUM ('active', 'inactive', 'graduated', 'transferred', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.cycle_status AS ENUM ('planned', 'active', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.stay_status AS ENUM ('active', 'ended', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_session_status AS ENUM ('open', 'late', 'closed', 'locked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_batch_status AS ENUM ('draft', 'submitted', 'locked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'leave', 'sick');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_type AS ENUM ('morning', 'overnight', 'sick', 'home', 'activity', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_status AS ENUM ('draft', 'pending', 'approved', 'rejected', 'returned', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_severity AS ENUM ('info', 'warning', 'error', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.backup_status AS ENUM ('running', 'success', 'failed', 'verified');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.import_job_status AS ENUM ('pending', 'validated', 'committed', 'failed', 'rolled_back');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 2. updated_at Trigger Function
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Core Tables (21 tables per SDS v2.0)
-- -----------------------------------------------------------------------------

-- 1. profiles (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE,
  email TEXT,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  role public.user_role NOT NULL DEFAULT 'teacher',
  is_active BOOLEAN NOT NULL DEFAULT true,
  must_change_password BOOLEAN NOT NULL DEFAULT false,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 2. dormitories
CREATE TABLE IF NOT EXISTS public.dormitories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  type public.dormitory_type NOT NULL DEFAULT 'male',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 3. dormitory_user_assignments
CREATE TABLE IF NOT EXISTS public.dormitory_user_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (dormitory_id, user_id)
);

-- 4. students
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  nickname TEXT,
  grade_level TEXT,
  classroom TEXT,
  phone TEXT,
  parent_name TEXT,
  parent_phone TEXT,
  address TEXT,
  medical_notes TEXT,
  photo_file_id UUID,
  status public.student_status NOT NULL DEFAULT 'active',
  enrolled_date DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 5. rooms
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT,
  zone TEXT,
  floor INTEGER CHECK (floor IS NULL OR floor >= 0),
  capacity INTEGER NOT NULL DEFAULT 6 CHECK (capacity > 0 AND capacity <= 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (dormitory_id, code)
);

-- 6. dormitory_cycles
CREATE TABLE IF NOT EXISTS public.dormitory_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  academic_year TEXT,
  semester TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status public.cycle_status NOT NULL DEFAULT 'planned',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

-- 7. student_stays
CREATE TABLE IF NOT EXISTS public.student_stays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES public.dormitory_cycles(id) ON DELETE RESTRICT,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL DEFAULT (timezone('Asia/Bangkok', now()))::date,
  end_date DATE,
  status public.stay_status NOT NULL DEFAULT 'active',
  note TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

-- Enforce at most one active stay per student per cycle
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_stays_active_per_cycle
  ON public.student_stays (student_id, cycle_id)
  WHERE status = 'active';

-- 8. room_transfers
CREATE TABLE IF NOT EXISTS public.room_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  student_stay_id UUID REFERENCES public.student_stays(id) ON DELETE SET NULL,
  from_dormitory_id UUID REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  from_room_id UUID REFERENCES public.rooms(id) ON DELETE RESTRICT,
  to_dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  to_room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  effective_date DATE NOT NULL DEFAULT (timezone('Asia/Bangkok', now()))::date,
  reason TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 9. nightly_attendance_sessions
CREATE TABLE IF NOT EXISTS public.nightly_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  cycle_id UUID NOT NULL REFERENCES public.dormitory_cycles(id) ON DELETE RESTRICT,
  attendance_date DATE NOT NULL,
  window_start_at TIMESTAMPTZ NOT NULL,
  window_end_at TIMESTAMPTZ NOT NULL,
  auto_absent_at TIMESTAMPTZ NOT NULL,
  status public.attendance_session_status NOT NULL DEFAULT 'open',
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (dormitory_id, attendance_date),
  CHECK (window_end_at > window_start_at),
  CHECK (auto_absent_at >= window_end_at)
);

-- 10. attendance_room_batches
CREATE TABLE IF NOT EXISTS public.attendance_room_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.nightly_attendance_sessions(id) ON DELETE CASCADE,
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  status public.attendance_batch_status NOT NULL DEFAULT 'draft',
  is_late_submission BOOLEAN NOT NULL DEFAULT false,
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ,
  last_edited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, room_id)
);

-- 11. nightly_attendance_records
CREATE TABLE IF NOT EXISTS public.nightly_attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.nightly_attendance_sessions(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.attendance_room_batches(id) ON DELETE CASCADE,
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  student_stay_id UUID NOT NULL REFERENCES public.student_stays(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  attendance_date DATE NOT NULL,
  status public.attendance_status NOT NULL DEFAULT 'present',
  reason TEXT,
  is_late BOOLEAN NOT NULL DEFAULT false,
  is_auto_marked BOOLEAN NOT NULL DEFAULT false,
  leave_record_id UUID,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, student_stay_id)
);

-- 12. leave_records
CREATE TABLE IF NOT EXISTS public.leave_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  student_stay_id UUID REFERENCES public.student_stays(id) ON DELETE SET NULL,
  dormitory_id UUID NOT NULL REFERENCES public.dormitories(id) ON DELETE RESTRICT,
  leave_type public.leave_type NOT NULL DEFAULT 'morning',
  start_at TIMESTAMPTZ NOT NULL,
  expected_return_at TIMESTAMPTZ NOT NULL,
  actual_return_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  guardian_contact TEXT,
  status public.leave_status NOT NULL DEFAULT 'pending',
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (expected_return_at > start_at)
);

-- Add deferred FK from nightly_attendance_records to leave_records
DO $$ BEGIN
  ALTER TABLE public.nightly_attendance_records
    ADD CONSTRAINT fk_attendance_leave_record
    FOREIGN KEY (leave_record_id) REFERENCES public.leave_records(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 13. leave_record_events
CREATE TABLE IF NOT EXISTS public.leave_record_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  leave_record_id UUID NOT NULL REFERENCES public.leave_records(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  from_status public.leave_status,
  to_status public.leave_status,
  note TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 14. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dormitory_id UUID REFERENCES public.dormitories(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity public.notification_severity NOT NULL DEFAULT 'info',
  category TEXT NOT NULL DEFAULT 'general',
  target_role public.user_role,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  entity_type TEXT,
  entity_id UUID,
  action_url TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 15. notification_user_states
CREATE TABLE IF NOT EXISTS public.notification_user_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (notification_id, user_id)
);

-- 16. audit_logs (append-only)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.user_role,
  dormitory_id UUID REFERENCES public.dormitories(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  request_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  before_data JSONB,
  after_data JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 17. system_events
CREATE TABLE IF NOT EXISTS public.system_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'app',
  severity public.notification_severity NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 18. backup_runs
CREATE TABLE IF NOT EXISTS public.backup_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL DEFAULT 'metadata_snapshot',
  storage_path TEXT,
  checksum_sha256 TEXT,
  row_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  size_bytes BIGINT,
  status public.backup_status NOT NULL DEFAULT 'running',
  started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  completed_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  error_message TEXT
);

-- 19. file_metadata
CREATE TABLE IF NOT EXISTS public.file_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id TEXT NOT NULL DEFAULT 'asrama-private',
  storage_path TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  checksum_sha256 TEXT,
  dormitory_id UUID REFERENCES public.dormitories(id) ON DELETE SET NULL,
  entity_type TEXT,
  entity_id UUID,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

DO $$ BEGIN
  ALTER TABLE public.students
    ADD CONSTRAINT fk_students_photo_file
    FOREIGN KEY (photo_file_id) REFERENCES public.file_metadata(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 20. idempotency_keys
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc', now()) + interval '48 hours')
);

-- 21. import_jobs
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL DEFAULT 'students',
  dormitory_id UUID REFERENCES public.dormitories(id) ON DELETE SET NULL,
  cycle_id UUID REFERENCES public.dormitory_cycles(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  inserted_rows INTEGER NOT NULL DEFAULT 0,
  updated_rows INTEGER NOT NULL DEFAULT 0,
  status public.import_job_status NOT NULL DEFAULT 'pending',
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  committed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 4. Indexes (per SDS v2.0 Section 5.2)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role_active ON public.profiles(role, is_active);
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_dorm_assignments_user ON public.dormitory_user_assignments(user_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_dorm_assignments_dorm ON public.dormitory_user_assignments(dormitory_id) WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_students_code ON public.students(student_code);
CREATE INDEX IF NOT EXISTS idx_students_name ON public.students(first_name, last_name);
CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);
CREATE INDEX IF NOT EXISTS idx_students_grade ON public.students(grade_level, classroom);

CREATE INDEX IF NOT EXISTS idx_rooms_dormitory ON public.rooms(dormitory_id, is_active);
CREATE INDEX IF NOT EXISTS idx_stays_student ON public.student_stays(student_id);
CREATE INDEX IF NOT EXISTS idx_stays_dorm_room ON public.student_stays(dormitory_id, room_id, status);
CREATE INDEX IF NOT EXISTS idx_stays_cycle ON public.student_stays(cycle_id, status);

CREATE INDEX IF NOT EXISTS idx_transfers_student ON public.room_transfers(student_id, effective_date DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_date ON public.nightly_attendance_sessions(attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_dorm_date ON public.nightly_attendance_sessions(dormitory_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_batches_session ON public.attendance_room_batches(session_id, room_id);
CREATE INDEX IF NOT EXISTS idx_records_date ON public.nightly_attendance_records(attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_records_dorm_date ON public.nightly_attendance_records(dormitory_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_records_student ON public.nightly_attendance_records(student_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_records_status ON public.nightly_attendance_records(status);

CREATE INDEX IF NOT EXISTS idx_leaves_student ON public.leave_records(student_id);
CREATE INDEX IF NOT EXISTS idx_leaves_dorm_status ON public.leave_records(dormitory_id, status);
CREATE INDEX IF NOT EXISTS idx_leaves_dates ON public.leave_records(start_at, expected_return_at);
CREATE INDEX IF NOT EXISTS idx_leave_events_record ON public.leave_record_events(leave_record_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_created ON public.notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_dorm ON public.notifications(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_notif_states_user ON public.notification_user_states(user_id, is_read);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_system_events_created ON public.system_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backup_runs_started ON public.backup_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_file_metadata_dorm ON public.file_metadata(dormitory_id);
CREATE INDEX IF NOT EXISTS idx_import_jobs_created ON public.import_jobs(created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Attach updated_at Triggers
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'dormitories',
    'dormitory_user_assignments',
    'students',
    'rooms',
    'dormitory_cycles',
    'student_stays',
    'nightly_attendance_sessions',
    'attendance_room_batches',
    'nightly_attendance_records',
    'leave_records',
    'notification_user_states',
    'import_jobs'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;
