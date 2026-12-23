-- ==============================================================================
-- DUTYFLOW MIGRATION: Student Portal RLS & Realtime Sync Fix
-- File: supabase/migrations/20261223_student_portal_rls_fix.sql
-- Ensures anon/authenticated Student Portal queries and Realtime subscriptions
-- can read published timetables, seating allocations, hall ticket room sync,
-- examination calendar, and student profiles cleanly.
-- ==============================================================================

-- 1. public.published_timetables — Create table if missing + Read & Manage Policies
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
  ON public.published_timetables(institution_id);

CREATE INDEX IF NOT EXISTS idx_published_timetables_inst_code
  ON public.published_timetables(institution_code);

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

-- 2. public.saved_allotments — Read access for seating allocations & room sync
ALTER TABLE public.saved_allotments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow student read for saved allotments" ON public.saved_allotments;
CREATE POLICY "Allow student read for saved allotments"
  ON public.saved_allotments
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 3. public.examination_calendar — Read access for published exam calendar
ALTER TABLE public.examination_calendar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read examination calendar" ON public.examination_calendar;
CREATE POLICY "Public can read examination calendar"
  ON public.examination_calendar
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 4. public.profiles — Read access for institution resolution
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read profiles for portal sync" ON public.profiles;
CREATE POLICY "Public can read profiles for portal sync"
  ON public.profiles
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 5. Enable Supabase Realtime publication for Student Portal tables (idempotent)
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
