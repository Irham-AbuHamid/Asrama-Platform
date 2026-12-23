-- =============================================================================
-- Asrama Platform — DEVELOPMENT-ONLY Reference Seed
-- Contains NO real student data. Safe & idempotent.
-- =============================================================================

INSERT INTO public.dormitories (code, name, description, type, is_active)
VALUES
  ('DORM-M1', 'หอพักชายอาคาร 1', 'หอพักนักเรียนชายระดับมัธยมศึกษาตอนต้น', 'male', true),
  ('DORM-M2', 'หอพักชายอาคาร 2', 'หอพักนักเรียนชายระดับมัธยมศึกษาตอนปลาย', 'male', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.dormitory_cycles (name, academic_year, semester, start_date, end_date, status)
VALUES
  ('ภาคเรียนที่ 2/2569', '2569', '2', '2026-11-01', '2027-03-31', 'active')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.rooms (dormitory_id, code, name, zone, floor, capacity, is_active)
SELECT d.id, r.code, r.name, r.zone, r.floor, r.capacity, true
FROM public.dormitories d
CROSS JOIN (
  VALUES
    ('101', 'ห้อง 101', 'ปีก A', 1, 8),
    ('102', 'ห้อง 102', 'ปีก A', 1, 8),
    ('103', 'ห้อง 103', 'ปีก B', 1, 8),
    ('201', 'ห้อง 201', 'ปีก A', 2, 8),
    ('202', 'ห้อง 202', 'ปีก B', 2, 8)
) AS r(code, name, zone, floor, capacity)
WHERE d.code IN ('DORM-M1', 'DORM-M2')
ON CONFLICT (dormitory_id, code) DO NOTHING;
