-- =============================================================================
-- Asrama Platform — Migration 003: Security Hardening (Additive & Idempotent)
-- Fixes findings from Comprehensive Security & Functional Audit:
--   1. Prevent non-admin privilege escalation on public.profiles
--   2. Prevent non-admin DELETE on attendance sessions, batches, and records
--   3. Restrict direct authenticated INSERT on public.audit_logs to admins only
--   4. Scope private Storage bucket SELECT/INSERT policies to dormitory/owner
--   5. Harden submit_room_attendance RPC to verify cycle_id and active stay
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Trigger: Protect privileged columns on public.profiles
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow service_role / postgres (no auth.uid()) and active admins
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Forbidden: cannot modify role';
  END IF;

  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    RAISE EXCEPTION 'Forbidden: cannot modify is_active';
  END IF;

  IF NEW.username IS DISTINCT FROM OLD.username THEN
    RAISE EXCEPTION 'Forbidden: cannot modify username';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Forbidden: cannot modify email';
  END IF;

  IF NEW.failed_login_attempts IS DISTINCT FROM OLD.failed_login_attempts THEN
    RAISE EXCEPTION 'Forbidden: cannot modify failed_login_attempts';
  END IF;

  IF NEW.locked_until IS DISTINCT FROM OLD.locked_until THEN
    RAISE EXCEPTION 'Forbidden: cannot modify locked_until';
  END IF;

  -- Users may only clear must_change_password (true -> false), not set it
  IF OLD.must_change_password = false AND NEW.must_change_password = true THEN
    RAISE EXCEPTION 'Forbidden: cannot set must_change_password';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_privileged ON public.profiles;
CREATE TRIGGER trg_profiles_protect_privileged
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- -----------------------------------------------------------------------------
-- 2. Split Attendance FOR ALL policies (prevent DELETE by teachers)
-- -----------------------------------------------------------------------------

-- nightly_attendance_sessions
DROP POLICY IF EXISTS sessions_write ON public.nightly_attendance_sessions;
DROP POLICY IF EXISTS sessions_insert ON public.nightly_attendance_sessions;
DROP POLICY IF EXISTS sessions_update ON public.nightly_attendance_sessions;
DROP POLICY IF EXISTS sessions_delete_admin ON public.nightly_attendance_sessions;

CREATE POLICY sessions_insert ON public.nightly_attendance_sessions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR public.has_dormitory_access(dormitory_id));

CREATE POLICY sessions_update ON public.nightly_attendance_sessions FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.is_admin() OR public.has_dormitory_access(dormitory_id));

CREATE POLICY sessions_delete_admin ON public.nightly_attendance_sessions FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- attendance_room_batches
DROP POLICY IF EXISTS batches_write ON public.attendance_room_batches;
DROP POLICY IF EXISTS batches_insert ON public.attendance_room_batches;
DROP POLICY IF EXISTS batches_update ON public.attendance_room_batches;
DROP POLICY IF EXISTS batches_delete_admin ON public.attendance_room_batches;

CREATE POLICY batches_insert ON public.attendance_room_batches FOR INSERT
  TO authenticated
  WITH CHECK (public.has_dormitory_access(dormitory_id));

CREATE POLICY batches_update ON public.attendance_room_batches FOR UPDATE
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.has_dormitory_access(dormitory_id));

CREATE POLICY batches_delete_admin ON public.attendance_room_batches FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- nightly_attendance_records
DROP POLICY IF EXISTS records_write ON public.nightly_attendance_records;
DROP POLICY IF EXISTS records_insert ON public.nightly_attendance_records;
DROP POLICY IF EXISTS records_update ON public.nightly_attendance_records;
DROP POLICY IF EXISTS records_delete_admin ON public.nightly_attendance_records;

CREATE POLICY records_insert ON public.nightly_attendance_records FOR INSERT
  TO authenticated
  WITH CHECK (public.has_dormitory_access(dormitory_id));

CREATE POLICY records_update ON public.nightly_attendance_records FOR UPDATE
  TO authenticated
  USING (public.has_dormitory_access(dormitory_id))
  WITH CHECK (public.has_dormitory_access(dormitory_id));

CREATE POLICY records_delete_admin ON public.nightly_attendance_records FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. Restrict direct authenticated INSERT on audit_logs to admins only
--    (Server actions use service_role; SECURITY DEFINER RPCs append internally)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_insert ON public.audit_logs;
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. Tighten private Storage bucket RLS to file_metadata / dormitory access
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS asrama_private_select ON storage.objects;
CREATE POLICY asrama_private_select ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'asrama-private'
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.file_metadata fm
        WHERE fm.storage_path = storage.objects.name
          AND (
            fm.uploaded_by = auth.uid()
            OR (fm.dormitory_id IS NOT NULL AND public.has_dormitory_access(fm.dormitory_id))
          )
      )
    )
  );

DROP POLICY IF EXISTS asrama_private_insert ON storage.objects;
CREATE POLICY asrama_private_insert ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'asrama-private'
    AND (
      public.is_admin()
      OR (
        public.is_active_user()
        AND split_part(name, '/', 1) = auth.uid()::text
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 5. Harden submit_room_attendance RPC (verify cycle_id and active stay)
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
    WHERE key = p_idempotency_key
      AND (actor_id = v_actor OR v_is_admin);
    IF FOUND AND v_existing_idem IS NOT NULL THEN
      RETURN v_existing_idem || jsonb_build_object('idempotent_replay', true);
    END IF;
  END IF;

  -- Ensure room belongs to dormitory
  IF NOT EXISTS (
    SELECT 1 FROM public.rooms
    WHERE id = p_room_id AND dormitory_id = p_dormitory_id
  ) THEN
    RAISE EXCEPTION 'Invalid room % for dormitory %', p_room_id, p_dormitory_id;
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

  -- Upsert records (strictly verify dormitory, room, cycle, and active stay)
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
      AND s.room_id = p_room_id
      AND s.cycle_id = p_cycle_id
      AND s.status = 'active';

    IF v_student_id IS NULL THEN
      RAISE EXCEPTION 'Invalid active student_stay_id % for room % / cycle %', v_stay_id, p_room_id, p_cycle_id;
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
