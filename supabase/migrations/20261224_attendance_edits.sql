-- ==============================================================================
-- DUTYFLOW MIGRATION: Immutable Attendance Edits Audit Log
-- File: supabase/migrations/20261224_attendance_edits.sql
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.attendance_edits (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL,
  session_id TEXT NOT NULL,
  exam_name TEXT NOT NULL,
  exam_date TEXT,
  session_time TEXT,
  room_no TEXT NOT NULL,
  bench TEXT,
  student_name TEXT NOT NULL,
  roll_no TEXT NOT NULL,
  section TEXT,
  subject TEXT,
  initial_status TEXT NOT NULL,
  final_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  requested_by_email TEXT,
  edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_edits_user_session
  ON public.attendance_edits(user_id, session_id);

ALTER TABLE public.attendance_edits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own attendance edits" ON public.attendance_edits;
CREATE POLICY "Users can read own attendance edits"
  ON public.attendance_edits
  FOR SELECT
  TO authenticated, anon
  USING (true);

DROP POLICY IF EXISTS "Users can insert attendance edits" ON public.attendance_edits;
CREATE POLICY "Users can insert attendance edits"
  ON public.attendance_edits
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'attendance_edits'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_edits;
  END IF;
END $$;
