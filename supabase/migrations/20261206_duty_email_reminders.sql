-- Automated Invigilator Duty Email Reminders Migration (Asia/Kolkata / IST)
-- 1. Add reminder tracking columns to saved_allotments
ALTER TABLE IF EXISTS public.saved_allotments
  ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_status text,
  ADD COLUMN IF NOT EXISTS reminder_error text;

-- 2. Per-duty reminder log table for granular invigilator/reliever tracking
CREATE TABLE IF NOT EXISTS public.duty_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL,
  allotment_id text NOT NULL,
  exam_id text NOT NULL,
  invigilator_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('Invigilator', 'Reliever')),
  room_no text,
  exam_date text,
  session_time text,
  recipient_email text,
  reminder_sent_at timestamptz,
  reminder_status text,
  reminder_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institution_id, allotment_id, exam_id, invigilator_id, role)
);

CREATE INDEX IF NOT EXISTS idx_duty_reminder_logs_inst_pending
  ON public.duty_reminder_logs (institution_id, reminder_sent_at)
  WHERE reminder_sent_at IS NULL;

-- 3. Trigger function to reset reminder_sent_at & reminder_status to NULL
--    whenever room_no, exam_date, or session_time changes after a reminder was sent
CREATE OR REPLACE FUNCTION public.reset_duty_reminder_on_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'duty_reminder_logs' THEN
    IF OLD.reminder_sent_at IS NOT NULL AND (
      NEW.room_no IS DISTINCT FROM OLD.room_no OR
      NEW.exam_date IS DISTINCT FROM OLD.exam_date OR
      NEW.session_time IS DISTINCT FROM OLD.session_time
    ) THEN
      NEW.reminder_sent_at := NULL;
      NEW.reminder_status := NULL;
      NEW.reminder_error := NULL;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'saved_allotments' THEN
    IF OLD.reminder_sent_at IS NOT NULL AND (
      NEW.examinations IS DISTINCT FROM OLD.examinations OR
      NEW.assignments IS DISTINCT FROM OLD.assignments
    ) THEN
      NEW.reminder_sent_at := NULL;
      NEW.reminder_status := NULL;
      NEW.reminder_error := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reset_duty_reminder_logs ON public.duty_reminder_logs;
CREATE TRIGGER trg_reset_duty_reminder_logs
  BEFORE UPDATE ON public.duty_reminder_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_duty_reminder_on_change();

DROP TRIGGER IF EXISTS trg_reset_saved_allotment_reminder ON public.saved_allotments;
CREATE TRIGGER trg_reset_saved_allotment_reminder
  BEFORE UPDATE ON public.saved_allotments
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_duty_reminder_on_change();

-- 4. Enable pg_cron & pg_net if available and schedule IST reminder check every 15 minutes
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove any existing job with the same name before scheduling
SELECT cron.unschedule('dutyflow-ist-duty-reminders')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'dutyflow-ist-duty-reminders'
);

-- Runs every 15 minutes; Edge Function enforces strict Asia/Kolkata (IST) lead-time windows
-- (Evening Before at 6:00 PM IST, 2 Hours Before Session, or Both)
SELECT cron.schedule(
  'dutyflow-ist-duty-reminders',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url', true) || '/functions/v1/send-duty-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := jsonb_build_object(
      'trigger', 'pg_cron',
      'timezone', 'Asia/Kolkata',
      'ist_now', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS')
    )
  );
  $$
);
