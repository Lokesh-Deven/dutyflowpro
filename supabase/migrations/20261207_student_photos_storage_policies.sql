-- Ensure dutyflow-files bucket allows student passport photo MIME types
-- and authenticated users can upload, update, and read their own folder (${auth.uid()}/student-photos/*).
INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES (
  'dutyflow-files',
  'dutyflow-files',
  false,
  ARRAY[
    'application/pdf',
    'application/zip',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/octet-stream',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/octet-stream',
  'image/jpeg',
  'image/png',
  'image/webp'
];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dutyflow_files_user_insert'
  ) THEN
    CREATE POLICY dutyflow_files_user_insert
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'dutyflow-files'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dutyflow_files_user_update'
  ) THEN
    CREATE POLICY dutyflow_files_user_update
      ON storage.objects FOR UPDATE TO authenticated
      USING (
        bucket_id = 'dutyflow-files'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'dutyflow_files_user_select'
  ) THEN
    CREATE POLICY dutyflow_files_user_select
      ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'dutyflow-files'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;
END $$;
