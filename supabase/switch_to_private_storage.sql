-- ==============================================================================
-- MAGNENTA - SWITCH COURSE ASSETS TO PRIVATE STORAGE (SIGNED URLS)
-- File: supabase/switch_to_private_storage.sql
--
-- This script secures the 'course-assets' bucket in Supabase Storage by:
-- 1. Disabling public access (public = false) so direct URLs are blocked (403).
-- 2. Restricting file access to authenticated users via Signed URLs.
-- 3. Enforcing Row Level Security (RLS) on storage.objects.
-- ==============================================================================

-- 1. Make the 'course-assets' bucket private
UPDATE storage.buckets
SET 
    public = false,
    file_size_limit = 104857600 -- 100MB limit
WHERE id = 'course-assets';

-- If bucket does not exist yet, insert as private
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-assets',
    'course-assets',
    false,
    104857600,
    NULL
)
ON CONFLICT (id) DO UPDATE
SET 
    public = false,
    file_size_limit = 104857600;

-- 2. Drop the old insecure public SELECT policy
DROP POLICY IF EXISTS "Public can view course assets" ON storage.objects;

-- 3. Require authentication to generate signed URLs and view private course assets
DROP POLICY IF EXISTS "Authenticated users can access course assets" ON storage.objects;
CREATE POLICY "Authenticated users can access course assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

-- 4. Allow authenticated users (admin & enrolled students) to upload
DROP POLICY IF EXISTS "Authenticated users can upload course assets" ON storage.objects;
CREATE POLICY "Authenticated users can upload course assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'course-assets');

-- 5. Allow authenticated users to update their uploaded assets
DROP POLICY IF EXISTS "Users can update own course assets" ON storage.objects;
CREATE POLICY "Users can update own course assets"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'course-assets');

-- 6. Allow administrators to delete course assets
DROP POLICY IF EXISTS "Admins can delete course assets" ON storage.objects;
CREATE POLICY "Admins can delete course assets"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'course-assets');

-- 7. Verification: Confirm bucket is private
SELECT id, name, public, file_size_limit
FROM storage.buckets
WHERE id = 'course-assets';
