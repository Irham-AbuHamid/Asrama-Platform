-- =============================================================================
-- Asrama Platform — Migration 004: Add religious_grade to public.students
-- Additive & Idempotent (no DROP, no TRUNCATE)
-- Supports Thai dormitory roster requirement: ชั้นศาสนา (religious grade)
-- =============================================================================

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS religious_grade TEXT;

COMMENT ON COLUMN public.students.religious_grade IS
  'ชั้นศาสนา (เช่น 5/4, 7/3, C1) จากทะเบียนหอพักนักเรียนชาย';
