-- ==============================================================================
-- DUTYFLOW MIGRATION: Scoped SECURITY DEFINER RPC for Student Portal PIN Updates
-- File: supabase/migrations/20261227_save_student_pin_rpc.sql
-- Allows /api/student-portal/update-pin and /api/student-portal/reset-pin
-- to save a student's custom SHA-256 PIN hash even when running without
-- SUPABASE_SERVICE_ROLE_KEY — without opening write access to any other
-- saved_allotments rows.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.save_student_portal_pin(
  p_institution_id UUID,
  p_register_no TEXT,
  p_pin_hash TEXT,
  p_salt TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_reg TEXT := UPPER(TRIM(COALESCE(p_register_no, '')));
  v_doc_id TEXT := 'dutyflow_student_pins_' || p_institution_id::TEXT;
  v_existing_pins JSONB := '{}'::JSONB;
  v_new_record JSONB;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF p_institution_id IS NULL OR v_clean_reg = '' OR COALESCE(p_pin_hash, '') = '' OR COALESCE(p_salt, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Missing required PIN fields.');
  END IF;

  -- Read existing PIN map (if any) strictly for this institution's PIN doc
  SELECT COALESCE(assignments->'pins', '{}'::JSONB)
  INTO v_existing_pins
  FROM public.saved_allotments
  WHERE id = v_doc_id
  LIMIT 1;

  IF v_existing_pins IS NULL THEN
    v_existing_pins := '{}'::JSONB;
  END IF;

  v_new_record := jsonb_build_object(
    'registerNumber', v_clean_reg,
    'institutionId', p_institution_id::TEXT,
    'pinHash', p_pin_hash,
    'salt', p_salt,
    'isCustomPin', true,
    'updatedAt', v_now
  );

  INSERT INTO public.saved_allotments (
    id,
    user_id,
    institution_id,
    name,
    status,
    invigilators,
    examinations,
    assignments,
    created_at,
    updated_at
  )
  VALUES (
    v_doc_id,
    p_institution_id,
    p_institution_id,
    'Student Portal PINs',
    'Published',
    '[]'::JSONB,
    '[]'::JSONB,
    jsonb_build_object(
      '_record_type', 'StudentPins',
      'pins', v_existing_pins || jsonb_build_object(v_clean_reg, v_new_record),
      'updatedAt', v_now
    ),
    v_now,
    v_now
  )
  ON CONFLICT (id) DO UPDATE SET
    assignments = jsonb_build_object(
      '_record_type', 'StudentPins',
      'pins', COALESCE(public.saved_allotments.assignments->'pins', '{}'::JSONB) || jsonb_build_object(v_clean_reg, v_new_record),
      'updatedAt', v_now
    ),
    updated_at = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'registerNumber', v_clean_reg,
    'updatedAt', v_now
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_student_portal_pin(UUID, TEXT, TEXT, TEXT)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
