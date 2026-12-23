-- =============================================================================
-- Asrama Platform — Male Dormitory Management System (Prasanwittaya Mulniti School)
-- Migration 002: Security Functions, Business Logic RPCs, RLS & Storage Policies
-- Additive & Idempotent
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper Functions (SECURITY DEFINER with strict search_path)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_dormitory_access(target_dormitory_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.dormitory_user_assignments a
      JOIN public.profiles p ON p.id = a.user_id
      WHERE a.user_id = auth.uid()
        AND a.dormitory_id = target_dormitory_id
        AND a.is_active = true
        AND p.is_active = true
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_student_access(target_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.student_stays s
      WHERE s.student_id = target_student_id
        AND public.has_dormitory_access(s.dormitory_id)
    )
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Append-Only Protection Trigger for audit_logs
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- -----------------------------------------------------------------------------
-- 3. Auto-create Profile on auth.users signup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, username, full_name, role, is_active, must_change_password)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    CASE
      WHEN (NEW.raw_user_meta_data->>'role') = 'admin' THEN 'admin'::public.user_role
      ELSE 'teacher'::public.user_role
    END,
    true,
    COALESCE((NEW.raw_user_meta_data->>'must_change_password')::boolean, false)
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: Submit Room Attendance (Optimistic Concurrency + Idempotency)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_room_attendance(
  p_dormitory_id UUID,
  p_cycle_id UUID,
  p_room_id UUID,
  p_attendance_date DATE,
  p_records JSONB,
  p_expected_version INTEGER DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_batch_note TEXT DEFAULT NULL,
  p_submit BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN;
  v_existing_idem JSONB;
  v_session public.nightly_attendance_sessions%ROWTYPE;
  v_batch public.attendance_room_batches%ROWTYPE;
  v_now TIMESTAMPTZ := timezone('utc', now());
  v_bangkok_start TIMESTAMPTZ;
  v_bangkok_end TIMESTAMPTZ;
  v_bangkok_cutoff TIMESTAMPTZ;
  v_is_late BOOLEAN := false;
  v_item JSONB;
  v_stay_id UUID;
  v_student_id UUID;
  v_status public.attendance_status;
  v_reason TEXT;
  v_leave_id UUID;
  v_count INTEGER := 0;
  v_result JSONB;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_dormitory_access(p_dormitory_id) THEN
    RAISE EXCEPTION 'Forbidden: no access to dormitory %', p_dormitory_id;
  END IF;

  v_is_admin := public.is_admin();

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT response INTO v_existing_idem
    FROM public.idempotency_keys
    WHERE key = p_idempotency_key;
    IF FOUND AND v_existing_idem IS NOT NULL THEN
      RETURN v_existing_idem || jsonb_build_object('idempotent_replay', true);
    END IF;
  END IF;

  -- Ensure session exists for dormitory + date (Asia/Bangkok window 20:00-22:00, cutoff 23:00)
  v_bangkok_start := (p_attendance_date::text || ' 20:00:00+07')::timestamptz;
  v_bangkok_end := (p_attendance_date::text || ' 22:00:00+07')::timestamptz;
  v_bangkok_cutoff := (p_attendance_date::text || ' 23:00:00+07')::timestamptz;

  INSERT INTO public.nightly_attendance_sessions (
    dormitory_id, cycle_id, attendance_date, window_start_at, window_end_at, auto_absent_at, status
  )
  VALUES (
    p_dormitory_id, p_cycle_id, p_attendance_date, v_bangkok_start, v_bangkok_end, v_bangkok_cutoff, 'open'
  )
  ON CONFLICT (dormitory_id, attendance_date) DO NOTHING;

  SELECT * INTO v_session
  FROM public.nightly_attendance_sessions
  WHERE dormitory_id = p_dormitory_id AND attendance_date = p_attendance_date
  FOR UPDATE;

  IF v_session.status = 'locked' AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Attendance session is locked';
  END IF;

  IF v_now > v_session.window_end_at THEN
    v_is_late := true;
  END IF;

  -- Lock or create room batch
  INSERT INTO public.attendance_room_batches (
    session_id, dormitory_id, room_id, version, status
  )
  VALUES (
    v_session.id, p_dormitory_id, p_room_id, 1, 'draft'
  )
  ON CONFLICT (session_id, room_id) DO NOTHING;

  SELECT * INTO v_batch
  FROM public.attendance_room_batches
  WHERE session_id = v_session.id AND room_id = p_room_id
  FOR UPDATE;

  IF v_batch.status = 'locked' AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Room attendance batch is locked';
  END IF;

  -- Optimistic concurrency check
  IF p_expected_version IS NOT NULL AND v_batch.version <> p_expected_version THEN
    RAISE EXCEPTION 'CONFLICT: Room batch was updated by another user (expected %, current %)',
      p_expected_version, v_batch.version;
  END IF;

  -- Upsert records
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_records, '[]'::jsonb))
  LOOP
    v_stay_id := (v_item->>'student_stay_id')::uuid;
    v_status := (v_item->>'status')::public.attendance_status;
    v_reason := NULLIF(trim(COALESCE(v_item->>'reason', '')), '');
    v_leave_id := NULL;

    SELECT s.student_id INTO v_student_id
    FROM public.student_stays s
    WHERE s.id = v_stay_id
      AND s.dormitory_id = p_dormitory_id
      AND s.room_id = p_room_id;

    IF v_student_id IS NULL THEN
      RAISE EXCEPTION 'Invalid student_stay_id % for room %', v_stay_id, p_room_id;
    END IF;

    -- Link active approved leave if applicable
    SELECT l.id INTO v_leave_id
    FROM public.leave_records l
    WHERE l.student_id = v_student_id
      AND l.status = 'approved'
      AND l.start_at <= v_session.window_end_at
      AND l.expected_return_at >= v_session.window_start_at
    ORDER BY l.start_at DESC
    LIMIT 1;

    INSERT INTO public.nightly_attendance_records (
      session_id, batch_id, dormitory_id, room_id, student_stay_id, student_id,
      attendance_date, status, reason, is_late, is_auto_marked, leave_record_id,
      recorded_by, recorded_at
    )
    VALUES (
      v_session.id, v_batch.id, p_dormitory_id, p_room_id, v_stay_id, v_student_id,
      p_attendance_date, v_status, v_reason, (v_is_late OR v_status = 'late'), false, v_leave_id,
      v_actor, v_now
    )
    ON CONFLICT (session_id, student_stay_id) DO UPDATE SET
      status = EXCLUDED.status,
      reason = EXCLUDED.reason,
      is_late = EXCLUDED.is_late,
      is_auto_marked = false,
      leave_record_id = COALESCE(EXCLUDED.leave_record_id, public.nightly_attendance_records.leave_record_id),
      recorded_by = EXCLUDED.recorded_by,
      recorded_at = EXCLUDED.recorded_at,
      updated_at = v_now;

    v_count := v_count + 1;
  END LOOP;

  -- Increment version & update batch
  UPDATE public.attendance_room_batches
  SET
    version = version + 1,
    status = CASE WHEN p_submit THEN 'submitted'::public.attendance_batch_status ELSE 'draft'::public.attendance_batch_status END,
    is_late_submission = v_is_late,
    submitted_by = CASE WHEN p_submit THEN v_actor ELSE submitted_by END,
    submitted_at = CASE WHEN p_submit THEN v_now ELSE submitted_at END,
    last_edited_by = v_actor,
    note = COALESCE(p_batch_note, note)
  WHERE id = v_batch.id
  RETURNING * INTO v_batch;

  -- Audit log
  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, after_data
  ) VALUES (
    v_actor,
    p_dormitory_id,
    CASE WHEN p_submit THEN 'attendance.room.submit' ELSE 'attendance.room.draft' END,
    'attendance_room_batches',
    v_batch.id::text,
    jsonb_build_object(
      'session_id', v_session.id,
      'room_id', p_room_id,
      'attendance_date', p_attendance_date,
      'version', v_batch.version,
      'records_count', v_count,
      'is_late_submission', v_is_late
    )
  );

  v_result := jsonb_build_object(
    'session_id', v_session.id,
    'batch_id', v_batch.id,
    'version', v_batch.version,
    'status', v_batch.status,
    'is_late_submission', v_is_late,
    'records_saved', v_count
  );

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    INSERT INTO public.idempotency_keys (key, scope, actor_id, response)
    VALUES (p_idempotency_key, 'submit_room_attendance', v_actor, v_result)
    ON CONFLICT (key) DO NOTHING;
  END IF;

  RETURN v_result;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Atomic RPC: Overnight Auto-Mark Absent (23:00 Asia/Bangkok Rollover)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_mark_absent_for_date(
  p_attendance_date DATE,
  p_dormitory_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_session RECORD;
  v_stay RECORD;
  v_leave_id UUID;
  v_marked_absent INTEGER := 0;
  v_marked_leave INTEGER := 0;
  v_sessions_processed INTEGER := 0;
  v_now TIMESTAMPTZ := timezone('utc', now());
BEGIN
  FOR v_session IN
    SELECT s.*
    FROM public.nightly_attendance_sessions s
    WHERE s.attendance_date = p_attendance_date
      AND (p_dormitory_id IS NULL OR s.dormitory_id = p_dormitory_id)
      AND s.status IN ('open', 'late')
    FOR UPDATE
  LOOP
    FOR v_stay IN
      SELECT st.*
      FROM public.student_stays st
      WHERE st.dormitory_id = v_session.dormitory_id
        AND st.cycle_id = v_session.cycle_id
        AND st.status = 'active'
        AND st.start_date <= p_attendance_date
        AND (st.end_date IS NULL OR st.end_date >= p_attendance_date)
        AND NOT EXISTS (
          SELECT 1 FROM public.nightly_attendance_records r
          WHERE r.session_id = v_session.id
            AND r.student_stay_id = st.id
        )
    LOOP
      SELECT l.id INTO v_leave_id
      FROM public.leave_records l
      WHERE l.student_id = v_stay.student_id
        AND l.status = 'approved'
        AND l.start_at <= v_session.window_end_at
        AND l.expected_return_at >= v_session.window_start_at
      ORDER BY l.start_at DESC
      LIMIT 1;

      INSERT INTO public.nightly_attendance_records (
        session_id, dormitory_id, room_id, student_stay_id, student_id,
        attendance_date, status, reason, is_late, is_auto_marked, leave_record_id, recorded_at
      )
      VALUES (
        v_session.id,
        v_stay.dormitory_id,
        v_stay.room_id,
        v_stay.id,
        v_stay.student_id,
        p_attendance_date,
        CASE WHEN v_leave_id IS NOT NULL THEN 'leave'::public.attendance_status ELSE 'absent'::public.attendance_status END,
        CASE WHEN v_leave_id IS NOT NULL THEN 'ลาพัก/ลาค้างคืนที่อนุมัติแล้ว (ระบบอัตโนมัติ)' ELSE 'ไม่พบการเช็คชื่อภายในเวลาที่กำหนด (ระบบอัตโนมัติ 23:00 น.)' END,
        false,
        true,
        v_leave_id,
        v_now
      )
      ON CONFLICT (session_id, student_stay_id) DO NOTHING;

      IF v_leave_id IS NOT NULL THEN
        v_marked_leave := v_marked_leave + 1;
      ELSE
        v_marked_absent := v_marked_absent + 1;
      END IF;
    END LOOP;

    UPDATE public.nightly_attendance_sessions
    SET status = 'closed', closed_at = v_now
    WHERE id = v_session.id;

    v_sessions_processed := v_sessions_processed + 1;
  END LOOP;

  INSERT INTO public.system_events (event_type, source, severity, message, details)
  VALUES (
    'attendance.auto_mark_absent',
    'cron',
    CASE WHEN v_marked_absent > 0 THEN 'warning'::public.notification_severity ELSE 'info'::public.notification_severity END,
    format('Auto-closed %s attendance session(s) for %s', v_sessions_processed, p_attendance_date),
    jsonb_build_object(
      'attendance_date', p_attendance_date,
      'sessions_processed', v_sessions_processed,
      'marked_absent', v_marked_absent,
      'marked_leave', v_marked_leave
    )
  );

  RETURN jsonb_build_object(
    'attendance_date', p_attendance_date,
    'sessions_processed', v_sessions_processed,
    'marked_absent', v_marked_absent,
    'marked_leave', v_marked_leave
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Atomic RPC: Transfer Student Room
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transfer_student_room(
  p_student_stay_id UUID,
  p_to_dormitory_id UUID,
  p_to_room_id UUID,
  p_effective_date DATE,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_stay public.student_stays%ROWTYPE;
  v_transfer_id UUID;
  v_to_room public.rooms%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: only admin can transfer student rooms';
  END IF;

  SELECT * INTO v_stay FROM public.student_stays WHERE id = p_student_stay_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student stay not found';
  END IF;

  SELECT * INTO v_to_room FROM public.rooms WHERE id = p_to_room_id AND dormitory_id = p_to_dormitory_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target room not found in specified dormitory';
  END IF;

  INSERT INTO public.room_transfers (
    student_id, student_stay_id, from_dormitory_id, from_room_id,
    to_dormitory_id, to_room_id, effective_date, reason, actor_id
  )
  VALUES (
    v_stay.student_id, v_stay.id, v_stay.dormitory_id, v_stay.room_id,
    p_to_dormitory_id, p_to_room_id, COALESCE(p_effective_date, (timezone('Asia/Bangkok', now()))::date),
    p_reason, v_actor
  )
  RETURNING id INTO v_transfer_id;

  UPDATE public.student_stays
  SET dormitory_id = p_to_dormitory_id, room_id = p_to_room_id
  WHERE id = v_stay.id;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, after_data
  ) VALUES (
    v_actor, p_to_dormitory_id, 'student.room_transfer', 'student_stays', v_stay.id::text,
    jsonb_build_object('dormitory_id', v_stay.dormitory_id, 'room_id', v_stay.room_id),
    jsonb_build_object('dormitory_id', p_to_dormitory_id, 'room_id', p_to_room_id, 'reason', p_reason)
  );

  RETURN jsonb_build_object('transfer_id', v_transfer_id, 'student_stay_id', v_stay.id);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Atomic RPC: Create Leave Record with Overlap Prevention
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_leave_record_checked(
  p_student_id UUID,
  p_dormitory_id UUID,
  p_student_stay_id UUID,
  p_leave_type public.leave_type,
  p_start_at TIMESTAMPTZ,
  p_expected_return_at TIMESTAMPTZ,
  p_reason TEXT,
  p_guardian_contact TEXT DEFAULT NULL,
  p_auto_approve BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_overlap_count INTEGER;
  v_status public.leave_status;
  v_leave_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_dormitory_access(p_dormitory_id) THEN
    RAISE EXCEPTION 'Forbidden: no access to dormitory';
  END IF;

  IF p_expected_return_at <= p_start_at THEN
    RAISE EXCEPTION 'Expected return time must be after start time';
  END IF;

  SELECT count(*) INTO v_overlap_count
  FROM public.leave_records l
  WHERE l.student_id = p_student_id
    AND l.status IN ('pending', 'approved')
    AND tstzrange(l.start_at, l.expected_return_at, '[)') && tstzrange(p_start_at, p_expected_return_at, '[)');

  IF v_overlap_count > 0 THEN
    RAISE EXCEPTION 'OVERLAP: Student already has a pending or approved leave during this period';
  END IF;

  v_status := CASE
    WHEN p_auto_approve AND public.is_admin() THEN 'approved'::public.leave_status
    ELSE 'pending'::public.leave_status
  END;

  INSERT INTO public.leave_records (
    student_id, student_stay_id, dormitory_id, leave_type,
    start_at, expected_return_at, reason, guardian_contact,
    status, requested_by, approved_by, approved_at
  )
  VALUES (
    p_student_id, p_student_stay_id, p_dormitory_id, p_leave_type,
    p_start_at, p_expected_return_at, trim(p_reason), NULLIF(trim(COALESCE(p_guardian_contact, '')), ''),
    v_status, v_actor,
    CASE WHEN v_status = 'approved' THEN v_actor ELSE NULL END,
    CASE WHEN v_status = 'approved' THEN timezone('utc', now()) ELSE NULL END
  )
  RETURNING id INTO v_leave_id;

  INSERT INTO public.leave_record_events (
    leave_record_id, event_type, to_status, note, actor_id
  )
  VALUES (
    v_leave_id, 'created', v_status, trim(p_reason), v_actor
  );

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, after_data
  ) VALUES (
    v_actor, p_dormitory_id, 'leave.create', 'leave_records', v_leave_id::text,
    jsonb_build_object(
      'student_id', p_student_id,
      'leave_type', p_leave_type,
      'start_at', p_start_at,
      'expected_return_at', p_expected_return_at,
      'status', v_status
    )
  );

  RETURN jsonb_build_object('leave_id', v_leave_id, 'status', v_status);
END;
$$;

-- Restrict RPC execute privileges properly
REVOKE ALL ON FUNCTION public.auto_mark_absent_for_date(DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_mark_absent_for_date(DATE, UUID) TO service_role;

-- -----------------------------------------------------------------------------
-- 8. Enable Row Level Security (RLS) on ALL 21 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dormitories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dormitory_user_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dormitory_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_stays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nightly_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_room_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nightly_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_record_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_user_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 9. RLS Policies (idempotent drop-then-create)
-- -----------------------------------------------------------------------------

-- profiles
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR id = auth.uid())
  WITH CHECK (public.is_admin() OR id = auth.uid());

-- dormitories
DROP POLICY IF EXISTS dormitories_select ON public.dormitories;
CREATE POLICY dormitories_select ON public.dormitories FOR SELECT
  TO authenticated
  USING (public.is_admin() OR public.has_dormitory_access(id));

DROP POLICY IF EXISTS dormitories_admin_write ON public.dormitories;
CREATE POLICY dormitories_admin_write ON public.dormitories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- dormitory_user_assignments
DROP POLICY IF EXISTS dorm_assign_select ON public.dormitory_user_assignments;
CREATE POLICY dorm_assign_select ON public.dormitory_user_assignments FOR SELECT
  TO authenticated
  USING (public.is_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS dorm_assign_admin_write ON public.dormitory_user_assignments;
CREATE POLICY dorm_assign_admin_write ON public.dormitory_user_assignments FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- students
DROP POLICY IF EXISTS students_select ON public.students;
CREATE POLICY students_select ON public.students FOR SELECT
  TO authenticated
  USING (public.has_student_access(id));

DROP POLICY IF EXISTS students_admin_write ON public.students;
CREATE POLICY students_admin_write ON public.students FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- rooms
DROP POLICY IF EXISTS rooms_select ON public.rooms;
CREATE POLICY rooms_select ON public.rooms FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS rooms_admin_write ON public.rooms;
CREATE POLICY rooms_admin_write ON public.rooms FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- dormitory_cycles
DROP POLICY IF EXISTS cycles_select ON public.dormitory_cycles;
CREATE POLICY cycles_select ON public.dormitory_cycles FOR SELECT
  TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS cycles_admin_write ON public.dormitory_cycles;
CREATE POLICY cycles_admin_write ON public.dormitory_cycles FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- student_stays
DROP POLICY IF EXISTS stays_select ON public.student_stays;
CREATE POLICY stays_select ON public.student_stays FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS stays_admin_write ON public.student_stays;
CREATE POLICY stays_admin_write ON public.student_stays FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- room_transfers
DROP POLICY IF EXISTS transfers_select ON public.room_transfers;
CREATE POLICY transfers_select ON public.room_transfers FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.has_dormitory_access(to_dormitory_id)
    OR (from_dormitory_id IS NOT NULL AND public.has_dormitory_access(from_dormitory_id))
  );

DROP POLICY IF EXISTS transfers_admin_insert ON public.room_transfers;
CREATE POLICY transfers_admin_insert ON public.room_transfers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- nightly_attendance_sessions
DROP POLICY IF EXISTS sessions_select ON public.nightly_attendance_sessions;
CREATE POLICY sessions_select ON public.nightly_attendance_sessions FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS sessions_write ON public.nightly_attendance_sessions;
CREATE POLICY sessions_write ON public.nightly_attendance_sessions FOR ALL
  TO authenticated
  USING (public.is_admin() OR public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.is_admin() OR public.has_dormitory_access(dormitory_id));

-- attendance_room_batches
DROP POLICY IF EXISTS batches_select ON public.attendance_room_batches;
CREATE POLICY batches_select ON public.attendance_room_batches FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS batches_write ON public.attendance_room_batches;
CREATE POLICY batches_write ON public.attendance_room_batches FOR ALL
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.has_dormitory_access(dormitory_id));

-- nightly_attendance_records
DROP POLICY IF EXISTS records_select ON public.nightly_attendance_records;
CREATE POLICY records_select ON public.nightly_attendance_records FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS records_write ON public.nightly_attendance_records;
CREATE POLICY records_write ON public.nightly_attendance_records FOR ALL
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.has_dormitory_access(dormitory_id));

-- leave_records
DROP POLICY IF EXISTS leaves_select ON public.leave_records;
CREATE POLICY leaves_select ON public.leave_records FOR SELECT
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS leaves_insert ON public.leave_records;
CREATE POLICY leaves_insert ON public.leave_records FOR INSERT
  TO authenticated
  WITH CHECK (public.has_dormitory_access(dormitory_id));

DROP POLICY IF EXISTS leaves_update ON public.leave_records;
CREATE POLICY leaves_update ON public.leave_records FOR UPDATE
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.has_dormitory_access(dormitory_id));

-- leave_record_events
DROP POLICY IF EXISTS leave_events_select ON public.leave_record_events;
CREATE POLICY leave_events_select ON public.leave_record_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leave_records l
      WHERE l.id = leave_record_id AND public.has_dormitory_access(l.dormitory_id)
    )
  );

DROP POLICY IF EXISTS leave_events_insert ON public.leave_record_events;
CREATE POLICY leave_events_insert ON public.leave_record_events FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.leave_records l
      WHERE l.id = leave_record_id AND public.has_dormitory_access(l.dormitory_id)
    )
  );

-- notifications
DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR target_user_id = auth.uid()
    OR (
      target_user_id IS NULL
      AND (target_role IS NULL OR target_role = (SELECT role FROM public.profiles WHERE id = auth.uid()))
      AND (dormitory_id IS NULL OR public.has_dormitory_access(dormitory_id))
    )
  );

DROP POLICY IF EXISTS notifications_admin_write ON public.notifications;
CREATE POLICY notifications_admin_write ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR (dormitory_id IS NOT NULL AND public.has_dormitory_access(dormitory_id)));

-- notification_user_states
DROP POLICY IF EXISTS notif_states_self ON public.notification_user_states;
CREATE POLICY notif_states_self ON public.notification_user_states FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- audit_logs (admin read only; append-only inserts for active users)
DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS audit_logs_insert ON public.audit_logs;
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user() AND (actor_id IS NULL OR actor_id = auth.uid()));

-- system_events (admin only)
DROP POLICY IF EXISTS system_events_admin_all ON public.system_events;
CREATE POLICY system_events_admin_all ON public.system_events FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- backup_runs (admin only)
DROP POLICY IF EXISTS backup_runs_admin_all ON public.backup_runs;
CREATE POLICY backup_runs_admin_all ON public.backup_runs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- file_metadata
DROP POLICY IF EXISTS file_metadata_select ON public.file_metadata;
CREATE POLICY file_metadata_select ON public.file_metadata FOR SELECT
  TO authenticated
  USING (public.is_admin() OR (dormitory_id IS NOT NULL AND public.has_dormitory_access(dormitory_id)));

DROP POLICY IF EXISTS file_metadata_insert ON public.file_metadata;
CREATE POLICY file_metadata_insert ON public.file_metadata FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR (dormitory_id IS NOT NULL AND public.has_dormitory_access(dormitory_id)));

-- idempotency_keys (actor own keys or admin)
DROP POLICY IF EXISTS idem_self ON public.idempotency_keys;
CREATE POLICY idem_self ON public.idempotency_keys FOR ALL
  TO authenticated
  USING (public.is_admin() OR actor_id = auth.uid())
  WITH CHECK (public.is_admin() OR actor_id = auth.uid());

-- import_jobs (admin only)
DROP POLICY IF EXISTS import_jobs_admin_all ON public.import_jobs;
CREATE POLICY import_jobs_admin_all ON public.import_jobs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 10. Private Storage Bucket & Policies
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'asrama-private',
  'asrama-private',
  false,
  10485760, -- 10 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS asrama_private_select ON storage.objects;
CREATE POLICY asrama_private_select ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'asrama-private'
    AND (public.is_admin() OR public.is_active_user())
  );

DROP POLICY IF EXISTS asrama_private_insert ON storage.objects;
CREATE POLICY asrama_private_insert ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'asrama-private'
    AND (public.is_admin() OR public.is_active_user())
  );

DROP POLICY IF EXISTS asrama_private_delete ON storage.objects;
CREATE POLICY asrama_private_delete ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'asrama-private'
    AND public.is_admin()
  );
