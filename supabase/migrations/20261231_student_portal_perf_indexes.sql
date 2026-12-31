-- DutyFlow Student Portal Performance Indexes
-- Safe & idempotent: checks table existence before creating each index.

DO $$
BEGIN
  -- 1. saved_allotments: speeds up institution workspace, seating allocations & PIN lookups
  IF to_regclass('public.saved_allotments') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_saved_allotments_user_created ON public.saved_allotments (user_id, created_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_saved_allotments_user_status ON public.saved_allotments (user_id, status)';
  END IF;

  -- 2. published_timetables: speeds up Time Table & Exam Calendar tab lookups
  IF to_regclass('public.published_timetables') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_published_timetables_inst_published ON public.published_timetables (institution_id, published_at DESC)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_published_timetables_code_published ON public.published_timetables (institution_code, published_at DESC)';
  END IF;

  -- 3. examination_calendar: speeds up academic-year calendar queries
  IF to_regclass('public.examination_calendar') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_exam_calendar_inst_slot ON public.examination_calendar (institution_id, slot_number)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_exam_calendar_code_slot ON public.examination_calendar (institution_code, slot_number)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_exam_calendar_inst_status_dates ON public.examination_calendar (institution_id, publication_status, start_date)';
  END IF;

  -- 4. institution_code_registry: speeds up login institution code resolution
  IF to_regclass('public.institution_code_registry') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_inst_code_registry_code ON public.institution_code_registry (institution_code)';
  END IF;

  -- 5. profiles: speeds up fallback institution code lookup
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_profiles_institution_code ON public.profiles (institution_code)';
  END IF;
END $$;
