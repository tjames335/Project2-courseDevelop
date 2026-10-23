-- ==============================================================================
-- MAGNENTA LMS - ALLOW ANNOUNCEMENT FILE UPLOADS WITHOUT ANNOUNCEMENT TEXT
-- File: supabase/allow_empty_announcement_text_with_attachments.sql
--
-- Running this script ensures that:
-- 1. Announcements can be posted with files only, text only, or both.
-- 2. Legacy NOT NULL or announcements_content_check constraints are safely dropped.
-- 3. The check constraint permits empty text when at least 1 file attachment exists.
-- 4. Storage bucket 'course-assets' is ensured with proper RLS policies for private uploads.
-- ==============================================================================

-- 1. Ensure content column is nullable so text is optional when files are provided
ALTER TABLE IF EXISTS public.announcements 
  ALTER COLUMN content DROP NOT NULL;

-- 2. Ensure attachments JSONB column exists with empty array default
ALTER TABLE IF EXISTS public.announcements 
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Drop legacy check constraints requiring non-empty text
ALTER TABLE IF EXISTS public.announcements 
  DROP CONSTRAINT IF EXISTS announcements_content_check;
ALTER TABLE IF EXISTS public.announcements 
  DROP CONSTRAINT IF EXISTS announcements_text_or_attachment_check;

-- 4. Add constraint: Must have non-empty text OR at least 1 file attachment
ALTER TABLE IF EXISTS public.announcements 
  ADD CONSTRAINT announcements_text_or_attachment_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR jsonb_array_length(COALESCE(attachments, '[]'::jsonb)) > 0
  );

-- 5. Ensure private storage bucket 'course-assets' exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('course-assets', 'course-assets', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for course-assets bucket
DROP POLICY IF EXISTS "Authenticated users can upload course assets" ON storage.objects;
DROP POLICY IF EXISTS "Course assets accessible by authenticated users" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update course assets" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete course assets" ON storage.objects;

CREATE POLICY "Authenticated users can upload course assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'course-assets');

CREATE POLICY "Course assets accessible by authenticated users"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

CREATE POLICY "Authenticated users can update course assets"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'course-assets');

CREATE POLICY "Authenticated users can delete course assets"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'course-assets');
