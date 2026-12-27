-- ==============================================================================
-- DUTYFLOW COMBINED MIGRATION: Student Portal Fix (Tables, RPCs, RLS & Realtime)
-- File: supabase/migrations/20261227_combined_student_portal_fix.sql
-- Safe to run multiple times (100% idempotent) in Supabase SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Ensure public.saved_allotments & public.profiles have required columns
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS institution_code TEXT,
  ADD COLUMN IF NOT EXISTS institution_id UUID,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'institution_admin';

UPDATE public.profiles
SET institution_id = id
WHERE institution_id IS NULL;

ALTER TABLE IF EXISTS public.saved_allotments
  ADD COLUMN IF NOT EXISTS institution_id UUID;

UPDATE public.saved_allotments
SET institution_id = user_id
WHERE institution_id IS NULL AND user_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Create public.examination_calendar (if missing) + RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.examination_calendar (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id TEXT NOT NULL,
  institution_code TEXT,
  slot_number INT NOT NULL,
  exam_name TEXT NOT NULL,
  start_date DATE,
  end_date DATE,
  total_marks INT,
  date_type TEXT NOT NULL DEFAULT 'tentative' CHECK (date_type IN ('tentative', 'final')),
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft', 'tentative_published', 'final_published')),
  tentative_start_date DATE,
  tentative_end_date DATE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_exam_calendar_inst_slot UNIQUE (institution_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_exam_calendar_inst_id
  ON public.examination_calendar (institution_id);

CREATE INDEX IF NOT EXISTS idx_exam_calendar_inst_code
  ON public.examination_calendar (institution_code);

CREATE INDEX IF NOT EXISTS idx_exam_calendar_status
  ON public.examination_calendar (publication_status);

ALTER TABLE public.examination_calendar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can read examination calendar"
  ON public.examination_calendar
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can insert examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can insert examination calendar"
  ON public.examination_calendar
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can update examination calendar"
  ON public.examination_calendar
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public can delete examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can delete examination calendar"
  ON public.examination_calendar
  FOR DELETE
  TO anon, authenticated
  USING (true);

-- ------------------------------------------------------------------------------
-- 3. Create public.published_timetables (if missing) + RLS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.published_timetables (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  institution_code TEXT,
  institution_name TEXT NOT NULL DEFAULT 'Institution',
  examination_name TEXT NOT NULL,
  timetable_data JSONB NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_published_timetables_inst_id
  ON public.published_timetables (institution_id);

CREATE INDEX IF NOT EXISTS idx_published_timetables_inst_code
  ON public.published_timetables (institution_code);

ALTER TABLE public.published_timetables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published timetables" ON public.published_timetables;
DROP POLICY IF EXISTS "Public can view published timetables" ON public.published_timetables;
CREATE POLICY "Public can read published timetables"
  ON public.published_timetables
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can manage published timetables" ON public.published_timetables;
DROP POLICY IF EXISTS "Public can insert published timetables" ON public.published_timetables;
DROP POLICY IF EXISTS "Public can update published timetables" ON public.published_timetables;
DROP POLICY IF EXISTS "Public can delete published timetables" ON public.published_timetables;
CREATE POLICY "Authenticated users can manage published timetables"
  ON public.published_timetables
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 4. RLS Read Policies for Portal Synchronization
-- ------------------------------------------------------------------------------
ALTER TABLE public.institution_code_registry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can lookup institution codes" ON public.institution_code_registry;
CREATE POLICY "Public can lookup institution codes"
  ON public.institution_code_registry
  FOR SELECT
  TO anon, authenticated
  USING (true);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read profiles for portal sync" ON public.profiles;
CREATE POLICY "Public can read profiles for portal sync"
  ON public.profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

ALTER TABLE public.saved_allotments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow student read for saved allotments" ON public.saved_allotments;
CREATE POLICY "Allow student read for saved allotments"
  ON public.saved_allotments
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- ------------------------------------------------------------------------------
-- 5. RPC: public.resolve_institution_by_code(p_code TEXT)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_institution_by_code(
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_code TEXT := LPAD(REGEXP_REPLACE(COALESCE(p_code, ''), '\D', '', 'g'), 3, '0');
  v_rec RECORD;
BEGIN
  IF v_clean_code = '000' OR v_clean_code = '' THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  SELECT institution_code, institution_id, institution_name, institution_email
  INTO v_rec
  FROM public.institution_code_registry
  WHERE institution_code = v_clean_code
  LIMIT 1;

  IF v_rec.institution_code IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', true,
      'institution_code', v_rec.institution_code,
      'institution_id', v_rec.institution_id,
      'institution_name', COALESCE(v_rec.institution_name, 'Institution'),
      'institution_email', v_rec.institution_email
    );
  END IF;

  -- Fallback to profiles table
  SELECT id, institution_code, institution_name
  INTO v_rec
  FROM public.profiles
  WHERE institution_code = v_clean_code
  LIMIT 1;

  IF v_rec.institution_code IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', true,
      'institution_code', v_rec.institution_code,
      'institution_id', v_rec.id,
      'institution_name', COALESCE(v_rec.institution_name, 'Institution')
    );
  END IF;

  RETURN jsonb_build_object('valid', false);
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_institution_by_code(TEXT)
  TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. RPC: public.get_student_portal_sync_data(p_institution_code, p_institution_id)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_student_portal_sync_data(
  p_institution_code TEXT,
  p_institution_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_code TEXT := LPAD(REGEXP_REPLACE(COALESCE(p_institution_code, ''), '\D', '', 'g'), 3, '0');
  v_inst_id UUID := NULL;
  v_inst_code TEXT := NULL;
  v_inst_name TEXT := 'Institution';
  v_calendar_items JSONB := '[]'::JSONB;
  v_workspace JSONB := NULL;
  v_allocations JSONB := '[]'::JSONB;
BEGIN
  -- 1. Resolve institution from code registry
  IF v_clean_code <> '000' THEN
    SELECT institution_id, institution_code, institution_name
    INTO v_inst_id, v_inst_code, v_inst_name
    FROM public.institution_code_registry
    WHERE institution_code = v_clean_code
    LIMIT 1;
  END IF;

  -- Fallback to profiles table if not found in registry
  IF v_inst_id IS NULL AND v_clean_code <> '000' THEN
    SELECT id, institution_code, COALESCE(institution_name, 'Institution')
    INTO v_inst_id, v_inst_code, v_inst_name
    FROM public.profiles
    WHERE institution_code = v_clean_code
    LIMIT 1;
  END IF;

  -- Fallback to passed institution_id if UUID is valid
  IF v_inst_id IS NULL AND p_institution_id IS NOT NULL THEN
    BEGIN
      v_inst_id := p_institution_id::UUID;
      SELECT institution_code, COALESCE(institution_name, 'Institution')
      INTO v_inst_code, v_inst_name
      FROM public.profiles
      WHERE id = v_inst_id
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_inst_id := NULL;
    END;
  END IF;

  IF v_inst_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Institution not found with code ' || COALESCE(p_institution_code, '')
    );
  END IF;

  -- 2. Fetch published examination calendar items
  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.slot_number ASC), '[]'::JSONB)
  INTO v_calendar_items
  FROM public.examination_calendar c
  WHERE (c.institution_id = v_inst_id::TEXT OR c.institution_code = v_inst_code)
    AND c.publication_status IN ('tentative_published', 'final_published');

  -- 3. Fetch workspace (subjects, studentsBySubject, seatingRooms)
  SELECT assignments->'workspace'
  INTO v_workspace
  FROM public.saved_allotments
  WHERE id = 'dutyflow_workspace_' || v_inst_id::TEXT
  LIMIT 1;

  -- 4. Fetch seating allocations
  SELECT COALESCE(
    jsonb_agg(
      COALESCE(assignments->'seatingAllocation', to_jsonb(s))
      ORDER BY created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_allocations
  FROM public.saved_allotments s
  WHERE (user_id = v_inst_id OR institution_id = v_inst_id)
    AND id <> ('dutyflow_workspace_' || v_inst_id::TEXT)
    AND (
      assignments->>'_record_type' = 'SeatingAllocation'
      OR assignments ? 'seatingAllocation'
      OR id LIKE 'alloc-%'
    );

  RETURN jsonb_build_object(
    'success', true,
    'institutionId', v_inst_id::TEXT,
    'institutionCode', COALESCE(v_inst_code, v_clean_code),
    'institutionName', v_inst_name,
    'calendar', v_calendar_items,
    'workspace', v_workspace,
    'allocations', v_allocations,
    'syncedAt', NOW()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_sync_data(TEXT, TEXT)
  TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. RPC: public.get_invigilator_portal_sync_data(p_institution_code, p_institution_id)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_invigilator_portal_sync_data(
  p_institution_code TEXT,
  p_institution_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_code TEXT := LPAD(REGEXP_REPLACE(COALESCE(p_institution_code, ''), '\D', '', 'g'), 3, '0');
  v_inst_id UUID := NULL;
  v_inst_code TEXT := NULL;
  v_inst_name TEXT := 'Institution';
  v_dir JSONB := '[]'::JSONB;
  v_allotments JSONB := '[]'::JSONB;
BEGIN
  IF v_clean_code <> '000' THEN
    SELECT institution_id, institution_code, institution_name
    INTO v_inst_id, v_inst_code, v_inst_name
    FROM public.institution_code_registry
    WHERE institution_code = v_clean_code
    LIMIT 1;
  END IF;

  IF v_inst_id IS NULL AND v_clean_code <> '000' THEN
    SELECT id, institution_code, COALESCE(institution_name, 'Institution')
    INTO v_inst_id, v_inst_code, v_inst_name
    FROM public.profiles
    WHERE institution_code = v_clean_code
    LIMIT 1;
  END IF;

  IF v_inst_id IS NULL AND p_institution_id IS NOT NULL THEN
    BEGIN
      v_inst_id := p_institution_id::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_inst_id := NULL;
    END;
  END IF;

  IF v_inst_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Institution not found');
  END IF;

  SELECT COALESCE(invigilator_directory, '[]'::JSONB), COALESCE(institution_name, v_inst_name)
  INTO v_dir, v_inst_name
  FROM public.profiles
  WHERE id = v_inst_id
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', sa.id,
    'name', sa.name,
    'invigilators', sa.invigilators,
    'examinations', sa.examinations,
    'assignments', sa.assignments,
    'createdAt', sa.created_at,
    'status', sa.status
  ) ORDER BY sa.created_at DESC), '[]'::JSONB)
  INTO v_allotments
  FROM public.saved_allotments sa
  WHERE (sa.user_id = v_inst_id OR sa.institution_id = v_inst_id)
    AND sa.id <> ('dutyflow_workspace_' || v_inst_id::TEXT)
    AND COALESCE(sa.assignments->>'_record_type', '') <> 'SeatingAllocation';

  RETURN jsonb_build_object(
    'success', true,
    'institutionId', v_inst_id,
    'institutionCode', v_inst_code,
    'institutionName', v_inst_name,
    'invigilatorDirectory', v_dir,
    'savedAllotments', v_allotments
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_invigilator_portal_sync_data(TEXT, TEXT)
  TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 8. Enable Supabase Realtime publication (idempotent)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'published_timetables'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.published_timetables;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'saved_allotments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.saved_allotments;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'examination_calendar'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.examination_calendar;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 9. Reload PostgREST schema cache so RPCs and tables are immediately visible
-- ------------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
