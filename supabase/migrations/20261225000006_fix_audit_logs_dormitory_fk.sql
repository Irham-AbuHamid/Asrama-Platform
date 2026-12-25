-- =============================================================================
-- Asrama Platform — Migration 006: Decouple audit_logs.dormitory_id FK
-- Root cause fix for:
--   "audit_logs is append-only; UPDATE and DELETE are forbidden"
-- When deleting an unused dormitory that had prior audit_logs entries
-- (e.g., dormitory.create / dormitory.deactivate), PostgreSQL's FK
-- ON DELETE SET NULL attempted to UPDATE public.audit_logs, which is blocked
-- by the append-only trigger trg_audit_logs_immutable.
--
-- Fix: Drop only the FK constraint so audit_logs remains strictly append-only
-- and preserves original historical dormitory_id values without ever being
-- updated or deleted.
-- =============================================================================

ALTER TABLE public.audit_logs
  DROP CONSTRAINT IF EXISTS audit_logs_dormitory_id_fkey;

COMMENT ON COLUMN public.audit_logs.dormitory_id IS
  'Immutable historical dormitory reference (no FK so deleting unused dormitories never triggers UPDATE on append-only audit_logs)';

-- Update delete_unused_dormitory RPC so the permanent-delete log retains the
-- original dormitory_id (no longer needs NULL workaround).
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
    RAISE EXCEPTION 'ไม่สามารถลบหอพัก "%" (%) ได้ เนื่องจากยังมีห้องพักภายใน % ห้อง กรุณาลบหรือย้ายห้องพักออกก่อน',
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
    RAISE EXCEPTION 'ไม่สามารถลบถาวรได้ เนื่องจากหอพัก "%" (%) มีประวัติหรือข้อมูลอ้างอิงอยู่แล้ว (การเข้าพัก %, ย้ายห้อง %, เช็กชื่อ %, การลา %, มอบหมายครู %, นำเข้า %, ไฟล์ %, แจ้งเตือน %) แนะนำให้ใช้การปิดใช้งานแทน',
      v_dorm.name, v_dorm.code, v_stay_count, v_transfer_count, v_session_count, v_leave_count, v_assign_count, v_import_count, v_file_count, v_notif_count;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id, dormitory_id, action, entity_type, entity_id, before_data, metadata
  ) VALUES (
    v_actor,
    p_dormitory_id,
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
