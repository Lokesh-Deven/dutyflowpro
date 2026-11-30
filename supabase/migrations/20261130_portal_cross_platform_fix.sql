-- ==============================================================================
-- DUTYFLOW MIGRATION: Permanent Cross-Platform Student & Invigilator Portal Sync
-- Run this once in the Supabase SQL Editor to enable cross-device portal login
-- on dutyflow.in (Vercel), mobile, tablet, and desktop.
-- ==============================================================================

-- 1. Ensure public read-only SELECT access for portal synchronization
DROP POLICY IF EXISTS "Allow student read for saved allotments" ON public.saved_allotments;
CREATE POLICY "Allow student read for saved allotments"
  ON public.saved_allotments
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can read profiles for portal sync" ON public.profiles;
CREATE POLICY "Public can read profiles for portal sync"
  ON public.profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public can read examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can read examination calendar"
  ON public.examination_calendar
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 2. Published Timetables table (if not yet created)
CREATE TABLE IF NOT EXISTS public.published_timetables (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  institution_code TEXT NOT NULL DEFAULT '001',
  institution_name TEXT NOT NULL DEFAULT 'Institution',
  examination_name TEXT NOT NULL,
  timetable_data JSONB NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.published_timetables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published timetables" ON public.published_timetables;
CREATE POLICY "Public can read published timetables"
  ON public.published_timetables
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can manage published timetables" ON public.published_timetables;
CREATE POLICY "Authenticated users can manage published timetables"
  ON public.published_timetables
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 3. Security Definer RPC for Student Portal Synchronization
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

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb ORDER BY c.exam_date ASC), '[]'::JSONB)
  INTO v_calendar_items
  FROM public.examination_calendar c
  WHERE (c.user_id = v_inst_id OR c.institution_code = v_inst_code)
    AND c.is_published = true;

  SELECT assignments->'workspace'
  INTO v_workspace
  FROM public.saved_allotments
  WHERE user_id = v_inst_id
    AND id = ('dutyflow_workspace_' || v_inst_id::TEXT)
  LIMIT 1;

  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN assignments ? 'seatingAllocation' THEN assignments->'seatingAllocation'
      ELSE row_to_json(sa)::jsonb
    END
  ), '[]'::JSONB)
  INTO v_allocations
  FROM public.saved_allotments sa
  WHERE sa.user_id = v_inst_id
    AND sa.id <> ('dutyflow_workspace_' || v_inst_id::TEXT)
    AND (
      sa.status = 'Published'
      OR (sa.assignments->'seatingAllocation'->>'isPublished')::BOOLEAN = true
      OR (sa.assignments->'seatingAllocation'->>'status') = 'Published'
    )
    AND (
      sa.assignments->>'_record_type' = 'SeatingAllocation'
      OR sa.assignments ? 'seatingAllocation'
      OR sa.id LIKE 'alloc-%'
    );

  RETURN jsonb_build_object(
    'success', true,
    'institutionId', v_inst_id,
    'institutionCode', v_inst_code,
    'institutionName', v_inst_name,
    'calendar', v_calendar_items,
    'workspace', v_workspace,
    'allocations', v_allocations
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_portal_sync_data(TEXT, TEXT) TO anon, authenticated;

-- 4. Security Definer RPC for Invigilator Portal Synchronization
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
  WHERE sa.user_id = v_inst_id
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

GRANT EXECUTE ON FUNCTION public.get_invigilator_portal_sync_data(TEXT, TEXT) TO anon, authenticated;
