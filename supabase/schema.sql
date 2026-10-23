-- ==============================================================================
-- MAGNENTA - Google Classroom-like Learning Management Platform
-- Database Schema Definition for Supabase (PostgreSQL)
-- ==============================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Clean existing schema if resetting (optional / safe)
-- DROP TABLE IF EXISTS submissions CASCADE;
-- DROP TABLE IF EXISTS materials CASCADE;
-- DROP TABLE IF EXISTS assignments CASCADE;
-- DROP TABLE IF EXISTS comments CASCADE;
-- DROP TABLE IF EXISTS announcements CASCADE;
-- DROP TABLE IF EXISTS course_enrollments CASCADE;
-- DROP TABLE IF EXISTS course_invite_codes CASCADE;
-- DROP TABLE IF EXISTS courses CASCADE;
-- DROP TABLE IF EXISTS profiles CASCADE;

-- ------------------------------------------------------------------------------
-- 1. PROFILES TABLE (Mirrors auth.users)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'student')),
    avatar_url TEXT,
    bio TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Index for fast lookup by role and email
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- ------------------------------------------------------------------------------
-- 2. COURSES TABLE
-- Only Admin can create courses.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    section TEXT,
    subject TEXT,
    room TEXT,
    description TEXT,
    theme_color TEXT NOT NULL DEFAULT '#6366f1', -- Default Indigo
    banner_gradient TEXT NOT NULL DEFAULT 'from-indigo-600 to-purple-700',
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_courses_created_by ON public.courses(created_by);
CREATE INDEX IF NOT EXISTS idx_courses_archived ON public.courses(is_archived);

-- ------------------------------------------------------------------------------
-- 3. COURSE SINGLE-USE INVITE CODES TABLE
-- CRITICAL REQUIREMENT:
-- "admin should be able to copy code of respective course and when he sends to student,
-- the only one-student join to that course is allowed. Meaning, when other student joined with that code, he cannot join."
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.course_invite_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ, -- Optional expiration
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_course ON public.course_invite_codes(course_id);
CREATE INDEX IF NOT EXISTS idx_invite_codes_lookup ON public.course_invite_codes(code, is_used);

-- ------------------------------------------------------------------------------
-- 4. COURSE ENROLLMENTS TABLE
-- Tracks students enrolled in courses.
-- Student-to-student adding is NOT allowed.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.course_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    invite_code_id UUID REFERENCES public.course_invite_codes(id) ON DELETE SET NULL,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE(course_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_course ON public.course_enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.course_enrollments(student_id);

-- ------------------------------------------------------------------------------
-- 5. ANNOUNCEMENTS / STREAM TABLE
-- Class stream posts created by admin
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT,
    content TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ id, name, url, type, size, bucket_path, is_private }]
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT announcements_text_or_attachment_check CHECK (
      char_length(trim(COALESCE(content, ''))) > 0
      OR jsonb_array_length(COALESCE(attachments, '[]'::jsonb)) > 0
    )
);

ALTER TABLE IF EXISTS public.announcements ALTER COLUMN content DROP NOT NULL;
ALTER TABLE IF EXISTS public.announcements DROP CONSTRAINT IF EXISTS announcements_content_check;

CREATE INDEX IF NOT EXISTS idx_announcements_course ON public.announcements(course_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 6. COMMENTS TABLE
-- Class comments on announcements (Admin + Enrolled students)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(trim(content)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_comments_announcement ON public.comments(announcement_id, created_at ASC);

-- ------------------------------------------------------------------------------
-- 7. ASSIGNMENTS TABLE
-- Coursework created by admin with due dates, points, attachments
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    instructions TEXT,
    topic TEXT NOT NULL DEFAULT 'General',
    points NUMERIC NOT NULL DEFAULT 100 CHECK (points >= 0),
    due_date TIMESTAMPTZ,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_assignments_course ON public.assignments(course_id, due_date ASC);

-- ------------------------------------------------------------------------------
-- 8. MATERIALS TABLE
-- Resources, lecture slides, syllabus, reference links
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT,
    topic TEXT NOT NULL DEFAULT 'General',
    links JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ title, url, type }]
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_materials_course ON public.materials(course_id);

-- ------------------------------------------------------------------------------
-- 9. SUBMISSIONS TABLE
-- Student submissions for assignments, with grading and feedback
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ name, url, type }]
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('assigned', 'submitted', 'graded', 'unsubmitted', 'returned')),
    grade NUMERIC CHECK (grade IS NULL OR grade >= 0),
    feedback TEXT,
    submitted_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()),
    graded_at TIMESTAMPTZ,
    graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE(assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON public.submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON public.submissions(student_id);
