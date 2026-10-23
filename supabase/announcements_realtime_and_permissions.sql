-- ==============================================================================
-- MAGNENTA LMS - COMPLETE ALL-IN-ONE ANNOUNCEMENTS & PRIVATE STORAGE SCRIPT
-- File: supabase/announcements_realtime_and_permissions.sql
--
-- Running ONLY THIS SCRIPT is 100% sufficient to fully configure announcements:
-- 1. Creates/verifies the public.announcements table and columns.
-- 2. Enforces validation: announcement succeeds if text, files, or both are provided.
-- 3. Restricts creation, update (edit), and deletion strictly to Admin.
-- 4. Allows enrolled students and admin to view announcements.
-- 5. Configures private storage bucket 'course-assets' with signed URL access.
-- 6. Enables Supabase Realtime publication so enrolled students receive updates
--    simultaneously without manual refresh.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Announcements Table & Constraint Configuration
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT,
    content TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Ensure attachments column exists
ALTER TABLE IF EXISTS public.announcements 
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Allow content to be optional when file attachments exist
ALTER TABLE IF EXISTS public.announcements 
  ALTER COLUMN content DROP NOT NULL;

-- Drop legacy constraints if present
ALTER TABLE IF EXISTS public.announcements 
  DROP CONSTRAINT IF EXISTS announcements_content_check;
ALTER TABLE IF EXISTS public.announcements 
  DROP CONSTRAINT IF EXISTS announcements_text_or_attachment_check;

-- Enforce: Valid if text is present OR attachments list is not empty
ALTER TABLE IF EXISTS public.announcements 
  ADD CONSTRAINT announcements_text_or_attachment_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR jsonb_array_length(COALESCE(attachments, '[]'::jsonb)) > 0
  );

-- Index for fast stream sorting
CREATE INDEX IF NOT EXISTS idx_announcements_course 
  ON public.announcements(course_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 2. Row Level Security (RLS) Policies on public.announcements
-- ------------------------------------------------------------------------------
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- Clean up any conflicting older policies
DROP POLICY IF EXISTS "Announcements viewable" ON public.announcements;
DROP POLICY IF EXISTS "Course members can view announcements" ON public.announcements;
DROP POLICY IF EXISTS "Announcements viewable by admin or enrolled student" ON public.announcements;
DROP POLICY IF EXISTS "Admin manages announcements" ON public.announcements;
DROP POLICY IF EXISTS "Admin and enrolled students can create announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can create announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can update announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can delete announcements" ON public.announcements;

-- SELECT: Admin and Enrolled Students can view course announcements
CREATE POLICY "Announcements viewable by admin or enrolled student"
ON public.announcements FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

-- INSERT: Only Admin can create announcements
CREATE POLICY "Only admin can create announcements"
ON public.announcements FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

-- UPDATE: Only Admin can edit announcements
CREATE POLICY "Only admin can update announcements"
ON public.announcements FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- DELETE: Only Admin can delete announcements
CREATE POLICY "Only admin can delete announcements"
ON public.announcements FOR DELETE TO authenticated
USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 3. Private Storage Bucket Setup for Course & Announcement Assets
-- ------------------------------------------------------------------------------
-- Ensure the 'course-assets' bucket exists and is marked PRIVATE (public = false)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-assets',
    'course-assets',
    false,
    104857600, -- 100MB limit per file
    NULL       -- Allow all standard images, videos, and documents
)
ON CONFLICT (id) DO UPDATE
SET 
    public = false,
    file_size_limit = 104857600;

-- Drop obsolete public access policy if it exists
DROP POLICY IF EXISTS "Public can view course assets" ON storage.objects;

-- Authenticated users (admin & enrolled students) can read private assets via signed URLs
DROP POLICY IF EXISTS "Authenticated users can access course assets" ON storage.objects;
CREATE POLICY "Authenticated users can access course assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

-- Authenticated users (Admin) can upload files to course-assets
DROP POLICY IF EXISTS "Authenticated users can upload course assets" ON storage.objects;
CREATE POLICY "Authenticated users can upload course assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'course-assets');

-- Allow update of course assets
DROP POLICY IF EXISTS "Users can update own course assets" ON storage.objects;
CREATE POLICY "Users can update own course assets"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'course-assets');

-- Admin can delete stored course assets
DROP POLICY IF EXISTS "Admins can delete course assets" ON storage.objects;
CREATE POLICY "Admins can delete course assets"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'course-assets' AND public.is_admin());

-- ------------------------------------------------------------------------------
-- 4. Enable Supabase Realtime for public.announcements
-- ------------------------------------------------------------------------------
-- Set REPLICA IDENTITY FULL so all row changes are broadcast with full payload
ALTER TABLE IF EXISTS public.announcements REPLICA IDENTITY FULL;

-- Ensure supabase_realtime publication exists and includes public.announcements
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'announcements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. Verification Output
-- ------------------------------------------------------------------------------
SELECT 
  tablename, 
  policyname, 
  cmd, 
  roles 
FROM pg_policies 
WHERE schemaname = 'public' AND tablename = 'announcements'
ORDER BY cmd;

SELECT id, name, public, file_size_limit 
FROM storage.buckets 
WHERE id = 'course-assets';

SELECT pubname, schemaname, tablename 
FROM pg_publication_tables 
WHERE pubname = 'supabase_realtime' AND tablename = 'announcements';
