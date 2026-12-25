-- =============================================================================
-- Asrama Platform — Migration 005: General Grade, Bulk Room Assignment,
-- Dormitory/Room Lifecycle (Deactivate/Reactivate/Permanent Delete)
-- Additive & Idempotent (no DROP, no TRUNCATE, preserves all existing data)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Add general_grade (ชั้นสามัญ) to public.students
--    Keep existing grade_level, classroom, and religious_grade untouched.
-- -----------------------------------------------------------------------------
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS general_grade TEXT;

COMMENT ON COLUMN public.students.general_grade IS
  'ชั้นสามัญ (เช่น 2/4, ม.2/4) แยกจากชั้นศาสนา (religious_grade)';

CREATE INDEX IF NOT EXISTS idx_students_religious_grade ON public.students(religious_grade);
CREATE INDEX IF NOT EXISTS idx_students_general_grade ON public.students(general_grade);

-- -----------------------------------------------------------------------------
-- 2. Atomic RPC: Bulk Initial Room Assignment (assign_students_to_room)
--    Validates: admin, active dorm, active room in dorm, cycle exists,
--    no duplicate active stay in cycle, room capacity not exceeded.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_students_to_room(
  p_student_ids UUID[],
  p_dormitory_id UUID,
  p_room_id UUID,
  p_cycle_id UUID,
  p_start_date DATE DEFAULT (timezone('Asia/Bangkok', now()))::date,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_dorm public.dormitories%ROWTYPE;
  v_room public.rooms%ROWTYPE;
  v_cycle public.dormitory_cycles%ROWTYPE;
  v_current_occ INTEGER;
  v_unique_ids UUID[];
  v_requested_count INTEGER;
  v_duplicate_codes TEXT;
  v_missing_count INTEGER;
  v_sid UUID;
  v_assigned_count INTEGER := 0;
  v_stay_ids UUID[] := '{}';
  v_new_stay_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถจัดนักเรียนเข้าห้องพักได้';
  END IF;

  SELECT ARRAY(SELECT DISTINCT unnest(COALESCE(p_student_ids, '{}'::uuid[]))) INTO v_unique_ids;
  v_requested_count := COALESCE(array_length(v_unique_ids, 1), 0);

  IF v_requested_count = 0 THEN
    RAISE EXCEPTION 'กรุณาเลือกนักเรียนอย่างน้อย 1 คน';
  END IF;

  -- Lock & verify dormitory
  SELECT * INTO v_dorm FROM public.dormitories WHERE id = p_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบข้อมูลหอพักที่เลือก';
  END IF;
  IF NOT v_dorm.is_active THEN
    RAISE EXCEPTION 'ไม่สามารถจัดนักเรียนเข้าหอพัก "%" (%) ได้ เนื่องจากหอพักถูกปิดใช้งาน', v_dorm.name, v_dorm.code;
  END IF;

  -- Lock & verify room belongs to dormitory and is active
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id AND dormitory_id = p_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบห้องพักที่เลือกในหอพัก "%"', v_dorm.name;
  END IF;
  IF NOT v_room.is_active THEN
    RAISE EXCEPTION 'ไม่สามารถจัดนักเรียนเข้าห้อง % ได้ เนื่องจากห้องพักถูกปิดใช้งาน', v_room.code;
  END IF;

  -- Verify cycle
  SELECT * INTO v_cycle FROM public.dormitory_cycles WHERE id = p_cycle_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบรอบการพักอาศัยที่เลือก';
  END IF;
  IF v_cycle.status = 'closed' THEN
    RAISE EXCEPTION 'รอบการพักอาศัย "%" ถูกปิดแล้ว ไม่สามารถจัดนักเรียนเข้าห้องได้', v_cycle.name;
  END IF;

  -- Verify all students exist
  SELECT count(*) INTO v_missing_count
  FROM unnest(v_unique_ids) AS uid
  WHERE NOT EXISTS (SELECT 1 FROM public.students st WHERE st.id = uid);

  IF v_missing_count > 0 THEN
    RAISE EXCEPTION 'พบรายชื่อนักเรียนที่ไม่ถูกต้องจำนวน % คน', v_missing_count;
  END IF;

  -- Check duplicate active stays in this cycle (prevent double assignment)
  SELECT string_agg(st.student_code, ', ' ORDER BY st.student_code) INTO v_duplicate_codes
  FROM public.student_stays ss
  JOIN public.students st ON st.id = ss.student_id
  WHERE ss.student_id = ANY(v_unique_ids)
    AND ss.cycle_id = p_cycle_id
    AND ss.status = 'active';

  IF v_duplicate_codes IS NOT NULL THEN
    RAISE EXCEPTION 'นักเรียนรหัส % มีรายการพักอาศัยอยู่ในรอบนี้แล้ว กรุณาใช้เมนูย้ายห้อง', v_duplicate_codes;
  END IF;

  -- Check room capacity atomically
  SELECT count(*) INTO v_current_occ
  FROM public.student_stays
  WHERE room_id = p_room_id
    AND status = 'active';

  IF (v_current_occ + v_requested_count) > v_room.capacity THEN
    RAISE EXCEPTION 'ความจุห้องไม่เพียงพอ: ห้อง %/% ปัจจุบันมีผู้พัก %/% คน (ว่าง % ที่) แต่เลือก % คน',
      v_dorm.code, v_room.code, v_current_occ, v_room.capacity, GREATEST(0, v_room.capacity - v_current_occ), v_requested_count;
  END IF;

  -- Insert active stays
  FOREACH v_sid IN ARRAY v_unique_ids
  LOOP
    INSERT INTO public.student_stays (
      student_id, dormitory_id, cycle_id, room_id, start_date, status, note, created_by
    )
    VALUES (
      v_sid,
      p_dormitory_id,
      p_cycle_id,
      p_room_id,
      COALESCE(p_start_date, (timezone('Asia/Bangkok', now()))::date),
      'active',
      NULLIF(trim(COALESCE(p_note, '')), ''),
      v_actor
    )
    RETURNING id INTO v_new_stay_id;

    v_stay_ids := array_append(v_stay_ids, v_new_stay_id);
    v_assigned_count := v_assigned_count + 1;
  END LOOP;

  -- Write audit log
  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, after_data, metadata
  ) VALUES (
    v_actor,
    p_dormitory_id,
    'student_stay.bulk_assign',
    'rooms',
    p_room_id::text,
    jsonb_build_object(
      'dormitory_id', p_dormitory_id,
      'dormitory_code', v_dorm.code,
      'room_id', p_room_id,
      'room_code', v_room.code,
      'cycle_id', p_cycle_id,
      'start_date', COALESCE(p_start_date, (timezone('Asia/Bangkok', now()))::date),
      'assigned_count', v_assigned_count,
      'student_ids', v_unique_ids,
      'stay_ids', v_stay_ids,
      'note', NULLIF(trim(COALESCE(p_note, '')), '')
    ),
    jsonb_build_object(
      'occupancy_before', v_current_occ,
      'occupancy_after', v_current_occ + v_assigned_count,
      'capacity', v_room.capacity
    )
  );

  RETURN jsonb_build_object(
    'assigned_count', v_assigned_count,
    'stay_ids', v_stay_ids,
    'occupancy_before', v_current_occ,
    'occupancy_after', v_current_occ + v_assigned_count,
    'capacity', v_room.capacity
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Harden transfer_student_room RPC (active dorm/room & capacity checks)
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
  v_to_dorm public.dormitories%ROWTYPE;
  v_to_room public.rooms%ROWTYPE;
  v_target_occ INTEGER;
  v_transfer_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถย้ายห้องนักเรียนได้';
  END IF;

  SELECT * INTO v_stay FROM public.student_stays WHERE id = p_student_stay_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบรายการพักอาศัยที่เลือก';
  END IF;
  IF v_stay.status <> 'active' THEN
    RAISE EXCEPTION 'ไม่สามารถย้ายห้องได้ เนื่องจากรายการพักอาศัยนี้ไม่ได้ใช้งานอยู่';
  END IF;

  IF v_stay.dormitory_id = p_to_dormitory_id AND v_stay.room_id = p_to_room_id THEN
    RAISE EXCEPTION 'ไม่สามารถย้ายไปยังห้องเดิมได้ กรุณาเลือกห้องปลายทางอื่น';
  END IF;

  SELECT * INTO v_to_dorm FROM public.dormitories WHERE id = p_to_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบหอพักปลายทาง';
  END IF;
  IF NOT v_to_dorm.is_active THEN
    RAISE EXCEPTION 'ไม่สามารถย้ายเข้าหอพัก "%" (%) ได้ เนื่องจากหอพักถูกปิดใช้งาน', v_to_dorm.name, v_to_dorm.code;
  END IF;

  SELECT * INTO v_to_room FROM public.rooms WHERE id = p_to_room_id AND dormitory_id = p_to_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบห้องพักปลายทางในหอพัก "%"', v_to_dorm.name;
  END IF;
  IF NOT v_to_room.is_active THEN
    RAISE EXCEPTION 'ไม่สามารถย้ายเข้าห้อง % ได้ เนื่องจากห้องพักถูกปิดใช้งาน', v_to_room.code;
  END IF;

  SELECT count(*) INTO v_target_occ
  FROM public.student_stays
  WHERE room_id = p_to_room_id
    AND status = 'active';

  IF v_target_occ >= v_to_room.capacity THEN
    RAISE EXCEPTION 'ห้องปลายทาง %/% เต็มแล้ว (%/% คน)', v_to_dorm.code, v_to_room.code, v_target_occ, v_to_room.capacity;
  END IF;

  INSERT INTO public.room_transfers (
    student_id, student_stay_id, from_dormitory_id, from_room_id,
    to_dormitory_id, to_room_id, effective_date, reason, actor_id
  )
  VALUES (
    v_stay.student_id, v_stay.id, v_stay.dormitory_id, v_stay.room_id,
    p_to_dormitory_id, p_to_room_id, COALESCE(p_effective_date, (timezone('Asia/Bangkok', now()))::date),
    NULLIF(trim(COALESCE(p_reason, '')), ''), v_actor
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
    jsonb_build_object('dormitory_id', p_to_dormitory_id, 'room_id', p_to_room_id, 'reason', NULLIF(trim(COALESCE(p_reason, '')), ''))
  );

  RETURN jsonb_build_object('transfer_id', v_transfer_id, 'student_stay_id', v_stay.id);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Atomic RPC: Deactivate / Reactivate Dormitory
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_dormitory_active_status(
  p_dormitory_id UUID,
  p_is_active BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_dorm public.dormitories%ROWTYPE;
  v_active_occ INTEGER := 0;
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้น';
  END IF;

  SELECT * INTO v_dorm FROM public.dormitories WHERE id = p_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบข้อมูลหอพัก';
  END IF;

  IF NOT p_is_active THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'กรุณาระบุเหตุผลในการปิดใช้งานหอพัก';
    END IF;

    SELECT count(*) INTO v_active_occ
    FROM public.student_stays
    WHERE dormitory_id = p_dormitory_id
      AND status = 'active';

    IF v_active_occ > 0 THEN
      RAISE EXCEPTION 'ไม่สามารถปิดใช้งานหอพัก "%" (%) ได้ เนื่องจากยังมีผู้พักปัจจุบัน % คน',
        v_dorm.name, v_dorm.code, v_active_occ;
    END IF;
  END IF;

  UPDATE public.dormitories
  SET is_active = p_is_active
  WHERE id = p_dormitory_id;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, after_data, metadata
  ) VALUES (
    v_actor,
    p_dormitory_id,
    CASE WHEN p_is_active THEN 'dormitory.reactivate' ELSE 'dormitory.deactivate' END,
    'dormitories',
    p_dormitory_id::text,
    jsonb_build_object('code', v_dorm.code, 'name', v_dorm.name, 'is_active', v_dorm.is_active),
    jsonb_build_object('code', v_dorm.code, 'name', v_dorm.name, 'is_active', p_is_active),
    jsonb_build_object('reason', v_reason)
  );

  RETURN jsonb_build_object('id', p_dormitory_id, 'code', v_dorm.code, 'is_active', p_is_active);
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Atomic RPC: Deactivate / Reactivate Room
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_room_active_status(
  p_room_id UUID,
  p_is_active BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_dorm public.dormitories%ROWTYPE;
  v_active_occ INTEGER := 0;
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้น';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบข้อมูลห้องพัก';
  END IF;

  SELECT * INTO v_dorm FROM public.dormitories WHERE id = v_room.dormitory_id;

  IF NOT p_is_active THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'กรุณาระบุเหตุผลในการปิดใช้งานห้องพัก';
    END IF;

    SELECT count(*) INTO v_active_occ
    FROM public.student_stays
    WHERE room_id = p_room_id
      AND status = 'active';

    IF v_active_occ > 0 THEN
      RAISE EXCEPTION 'ไม่สามารถปิดใช้งานห้อง %/% ได้ เนื่องจากยังมีผู้พักปัจจุบัน % คน',
        v_dorm.code, v_room.code, v_active_occ;
    END IF;
  END IF;

  UPDATE public.rooms
  SET is_active = p_is_active
  WHERE id = p_room_id;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, after_data, metadata
  ) VALUES (
    v_actor,
    v_room.dormitory_id,
    CASE WHEN p_is_active THEN 'room.reactivate' ELSE 'room.deactivate' END,
    'rooms',
    p_room_id::text,
    jsonb_build_object('dormitory_code', v_dorm.code, 'code', v_room.code, 'is_active', v_room.is_active),
    jsonb_build_object('dormitory_code', v_dorm.code, 'code', v_room.code, 'is_active', p_is_active),
    jsonb_build_object('reason', v_reason)
  );

  RETURN jsonb_build_object('id', p_room_id, 'code', v_room.code, 'is_active', p_is_active);
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Atomic RPC: Permanent Delete Unused Dormitory
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_unused_dormitory(
  p_dormitory_id UUID,
  p_confirm_code TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_dorm public.dormitories%ROWTYPE;
  v_room_count INTEGER;
  v_stay_count INTEGER;
  v_transfer_count INTEGER;
  v_session_count INTEGER;
  v_leave_count INTEGER;
  v_assign_count INTEGER;
  v_import_count INTEGER;
  v_file_count INTEGER;
  v_notif_count INTEGER;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้น';
  END IF;

  SELECT * INTO v_dorm FROM public.dormitories WHERE id = p_dormitory_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบข้อมูลหอพัก';
  END IF;

  IF trim(COALESCE(p_confirm_code, '')) <> v_dorm.code THEN
    RAISE EXCEPTION 'รหัสยืนยันไม่ตรงกับรหัสหอพัก "%"', v_dorm.code;
  END IF;

  SELECT count(*) INTO v_room_count FROM public.rooms WHERE dormitory_id = p_dormitory_id;
  IF v_room_count > 0 THEN
    RAISE EXCEPTION 'ไม่สามารถลบหอพัก "%" (%) ได้ เนื่องจากยังมีห้องพักภายใน % ห้อง (ห้ามลบห้องทั้งหมดอัตโนมัติ)',
      v_dorm.name, v_dorm.code, v_room_count;
  END IF;

  SELECT count(*) INTO v_stay_count FROM public.student_stays WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_transfer_count FROM public.room_transfers WHERE from_dormitory_id = p_dormitory_id OR to_dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_session_count FROM public.nightly_attendance_sessions WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_leave_count FROM public.leave_records WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_assign_count FROM public.dormitory_user_assignments WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_import_count FROM public.import_jobs WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_file_count FROM public.file_metadata WHERE dormitory_id = p_dormitory_id;
  SELECT count(*) INTO v_notif_count FROM public.notifications WHERE dormitory_id = p_dormitory_id;

  IF (v_stay_count + v_transfer_count + v_session_count + v_leave_count + v_assign_count + v_import_count + v_file_count + v_notif_count) > 0 THEN
    RAISE EXCEPTION 'ไม่สามารถลบถาวรได้ เนื่องจากหอพัก "%" (%) มีประวัติหรือข้อมูลอ้างอิงอยู่แล้ว (การเข้าพัก %, ย้ายห้อง %, เช็กชื่อ %, การลา %, มอบหมายครู %, นำเข้า %, ไฟล์ %, แจ้งเตือน %)',
      v_dorm.name, v_dorm.code, v_stay_count, v_transfer_count, v_session_count, v_leave_count, v_assign_count, v_import_count, v_file_count, v_notif_count;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, metadata
  ) VALUES (
    v_actor,
    NULL,
    'dormitory.delete_permanent',
    'dormitories',
    p_dormitory_id::text,
    jsonb_build_object('code', v_dorm.code, 'name', v_dorm.name, 'type', v_dorm.type, 'is_active', v_dorm.is_active),
    jsonb_build_object('reason', NULLIF(trim(COALESCE(p_reason, '')), ''), 'confirm_code', p_confirm_code)
  );

  DELETE FROM public.dormitories WHERE id = p_dormitory_id;

  RETURN jsonb_build_object('deleted_id', p_dormitory_id, 'code', v_dorm.code);
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. Atomic RPC: Permanent Delete Unused Room
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_unused_room(
  p_room_id UUID,
  p_confirm_code TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_room public.rooms%ROWTYPE;
  v_dorm public.dormitories%ROWTYPE;
  v_stay_count INTEGER;
  v_transfer_count INTEGER;
  v_batch_count INTEGER;
  v_record_count INTEGER;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: เฉพาะผู้ดูแลระบบเท่านั้น';
  END IF;

  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ไม่พบข้อมูลห้องพัก';
  END IF;

  SELECT * INTO v_dorm FROM public.dormitories WHERE id = v_room.dormitory_id;

  IF trim(COALESCE(p_confirm_code, '')) <> v_room.code THEN
    RAISE EXCEPTION 'รหัสยืนยันไม่ตรงกับรหัสห้อง "%"', v_room.code;
  END IF;

  SELECT count(*) INTO v_stay_count FROM public.student_stays WHERE room_id = p_room_id;
  SELECT count(*) INTO v_transfer_count FROM public.room_transfers WHERE from_room_id = p_room_id OR to_room_id = p_room_id;
  SELECT count(*) INTO v_batch_count FROM public.attendance_room_batches WHERE room_id = p_room_id;
  SELECT count(*) INTO v_record_count FROM public.nightly_attendance_records WHERE room_id = p_room_id;

  IF (v_stay_count + v_transfer_count + v_batch_count + v_record_count) > 0 THEN
    RAISE EXCEPTION 'ไม่สามารถลบถาวรได้ เนื่องจากห้อง %/% เคยถูกใช้งานหรือมีประวัติแล้ว (การเข้าพัก %, ย้ายห้อง %, เช็กชื่อ %/% รายการ) แนะนำให้ใช้การปิดใช้งานแทน',
      v_dorm.code, v_room.code, v_stay_count, v_transfer_count, v_batch_count, v_record_count;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, metadata
  ) VALUES (
    v_actor,
    v_room.dormitory_id,
    'room.delete_permanent',
    'rooms',
    p_room_id::text,
    jsonb_build_object(
      'dormitory_id', v_room.dormitory_id,
      'dormitory_code', v_dorm.code,
      'code', v_room.code,
      'name', v_room.name,
      'capacity', v_room.capacity,
      'is_active', v_room.is_active
    ),
    jsonb_build_object('reason', NULLIF(trim(COALESCE(p_reason, '')), ''), 'confirm_code', p_confirm_code)
  );

  DELETE FROM public.rooms WHERE id = p_room_id;

  RETURN jsonb_build_object('deleted_id', p_room_id, 'code', v_room.code, 'dormitory_code', v_dorm.code);
END;
$$;
