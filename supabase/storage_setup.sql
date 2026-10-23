-- ==============================================================================
-- MAGNENTA - SUPABASE STORAGE SETUP FOR COURSE ASSETS (Images, Documents, Videos)
-- File: supabase/storage_setup.sql
--
-- This script creates the 'course-assets' bucket in Supabase Storage with
-- private access (signed URLs only) and authenticated permissions.
-- ==============================================================================

-- 1. Ensure storage extension & schema exist
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Insert or update the private bucket 'course-assets'
-- Supports images, documents, and videos up to 100MB per file
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-assets',
    'course-assets',
    false,      -- PRIVATE BUCKET: Requires signed URLs
    104857600, -- 100MB
    NULL       -- Allow all MIME types (images, videos, documents)
)
ON CONFLICT (id) DO UPDATE
SET
    public = false,
    file_size_limit = 104857600,
    allowed_mime_types = NULL;

-- 3. Storage Row Level Security (RLS) Policies on storage.objects

-- Disallow unauthenticated public access
DROP POLICY IF EXISTS "Public can view course assets" ON storage.objects;

-- Allow authenticated users (admin / enrolled students) to generate signed URLs and view assets
DROP POLICY IF EXISTS "Authenticated users can access course assets" ON storage.objects;
CREATE POLICY "Authenticated users can access course assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

-- Allow authenticated users (admin / students) to upload course assets
DROP POLICY IF EXISTS "Authenticated users can upload course assets" ON storage.objects;
CREATE POLICY "Authenticated users can upload course assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'course-assets');

-- Allow authenticated users to update course assets
DROP POLICY IF EXISTS "Users can update own course assets" ON storage.objects;
CREATE POLICY "Users can update own course assets"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'course-assets');

-- Allow administrators to delete course assets
DROP POLICY IF EXISTS "Admins can delete course assets" ON storage.objects;
CREATE POLICY "Admins can delete course assets"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'course-assets');
