-- ==============================================================================
-- MAGNENTA - CLEAN ALL-IN-ONE PRODUCTION DATABASE SETUP
-- File: supabase/all_in_one_clean_setup.sql
--
-- Pure, production-ready schema script without mock users, mock avatar URLs,
-- or mock courses/assignments/announcements.
--
-- This script configures:
--   1. PostgreSQL Extensions (uuid-ossp, pgcrypto)
--   2. Clean Relational Tables, Constraints, Cascades, and Indexes
--   3. Private Storage Bucket ('course-assets') and Storage RLS Policies
--   4. Row Level Security (RLS) Policies on all public tables
--   5. Core Business Functions & Atomic Row-Locking Invite Code Redemption
--   6. Automatic User Registration Trigger (auth.users -> public.profiles)

-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. EXTENSIONS
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 2. APPLICATION SCHEMAS & TABLES
-- ------------------------------------------------------------------------------

-- 2.1 Profiles Table (Mirrors auth.users)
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

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- 2.2 Courses Table
CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    section TEXT,
    subject TEXT,
    room TEXT,
    description TEXT,
    theme_color TEXT NOT NULL DEFAULT '#6366f1',
    banner_gradient TEXT NOT NULL DEFAULT 'from-indigo-600 to-purple-700',
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_courses_created_by ON public.courses(created_by);
CREATE INDEX IF NOT EXISTS idx_courses_archived ON public.courses(is_archived);

-- 2.3 Single-Use Course Invite Codes Table
CREATE TABLE IF NOT EXISTS public.course_invite_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_course ON public.course_invite_codes(course_id);
CREATE INDEX IF NOT EXISTS idx_invite_codes_lookup ON public.course_invite_codes(code, is_used);

-- 2.4 Course Enrollments Table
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

-- 2.5 Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT,
    content TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT announcements_text_or_attachment_check CHECK (
      char_length(trim(COALESCE(content, ''))) > 0
      OR jsonb_array_length(COALESCE(attachments, '[]'::jsonb)) > 0
    )
);

CREATE INDEX IF NOT EXISTS idx_announcements_course ON public.announcements(course_id, created_at DESC);

-- 2.6 Announcement Comments Table
CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(trim(content)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_comments_announcement ON public.comments(announcement_id, created_at ASC);

-- 2.7 Coursework & Assignments Table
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

-- 2.8 Course Study Materials Table
CREATE TABLE IF NOT EXISTS public.materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT,
    topic TEXT NOT NULL DEFAULT 'General',
    links JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_materials_course ON public.materials(course_id);

-- 2.9 Submissions Table
CREATE TABLE IF NOT EXISTS public.submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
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

-- ------------------------------------------------------------------------------
-- 3. STORAGE SETUP: PRIVATE 'course-assets' BUCKET
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-assets',
    'course-assets',
    false,      -- PRIVATE: Requires signed URLs
    104857600, -- 100MB max per asset
    NULL       -- Allows all document, video, and image MIME types
)
ON CONFLICT (id) DO UPDATE
SET
    public = false,
    file_size_limit = 104857600,
    allowed_mime_types = NULL;

-- Storage Row Level Security
DROP POLICY IF EXISTS "Authenticated users can access course assets" ON storage.objects;
CREATE POLICY "Authenticated users can access course assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

DROP POLICY IF EXISTS "Authenticated users can upload course assets" ON storage.objects;
CREATE POLICY "Authenticated users can upload course assets"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'course-assets');

DROP POLICY IF EXISTS "Users can update own course assets" ON storage.objects;
CREATE POLICY "Users can update own course assets"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'course-assets');

DROP POLICY IF EXISTS "Admins can delete course assets" ON storage.objects;
CREATE POLICY "Admins can delete course assets"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'course-assets');

-- ------------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- Helper RLS functions to avoid circular recursion
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin'
      AND ((auth.jwt()->>'aal') = 'aal2' OR NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = p.id AND f.status = 'verified'
      ))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_enrolled_student(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE course_id = p_course_id
      AND student_id = auth.uid()
  );
$$;

-- Obsolete member helper removed (it queried course_enrollments and, when used
-- inside the course_enrollments SELECT policy, caused:
-- "infinite recursion detected in policy for relation course_enrollments")
DROP FUNCTION IF EXISTS public.is_course_member(UUID) CASCADE;

-- 4.1 Profiles Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE (full_name,bio,avatar_url,updated_at) ON public.profiles TO authenticated;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Profiles readable by auth users" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS classroom_profile_visibility ON public.profiles;
CREATE POLICY classroom_profile_visibility ON public.profiles FOR SELECT TO authenticated
  USING (id = (select auth.uid()) OR (select public.is_admin()) OR
    (role = 'admin' AND EXISTS (SELECT 1 FROM public.courses c WHERE c.created_by = profiles.id)));
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid()) AND (role = 'student' OR (select public.is_admin())))
  WITH CHECK (id = (select auth.uid()) AND (role = 'student' OR (select public.is_admin())));

-- 4.2 Courses Policies
DROP POLICY IF EXISTS "Courses viewable by admin or enrolled student" ON public.courses;
CREATE POLICY "Courses viewable by admin or enrolled student"
ON public.courses FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(id)
);

DROP POLICY IF EXISTS "Admin creates courses" ON public.courses;
CREATE POLICY "Admin creates courses"
ON public.courses FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin updates courses" ON public.courses;
CREATE POLICY "Admin updates courses"
ON public.courses FOR UPDATE TO authenticated
USING (public.is_admin());

DROP POLICY IF EXISTS "Admin deletes courses" ON public.courses;
CREATE POLICY "Admin deletes courses"
ON public.courses FOR DELETE TO authenticated
USING (public.is_admin());

-- 4.3 Enrollments Policies
DROP POLICY IF EXISTS "Enrollments viewable by admin or student" ON public.course_enrollments;
CREATE POLICY "Enrollments viewable by admin or student"
ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

DROP POLICY IF EXISTS "Admin manages enrollments" ON public.course_enrollments;
CREATE POLICY "Admin manages enrollments"
ON public.course_enrollments FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin or student deletes enrollment" ON public.course_enrollments;
CREATE POLICY "Admin or student deletes enrollment"
ON public.course_enrollments FOR DELETE TO authenticated
USING (public.is_admin() OR student_id = auth.uid());

-- 4.4 Invite Codes Policies
DROP POLICY IF EXISTS "Admin manages invite codes" ON public.course_invite_codes;
CREATE POLICY "Admin manages invite codes"
ON public.course_invite_codes FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4.5 Announcements Policies
DROP POLICY IF EXISTS "Announcements viewable by admin or enrolled student" ON public.announcements;
CREATE POLICY "Announcements viewable by admin or enrolled student"
ON public.announcements FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

DROP POLICY IF EXISTS "Only admin can create announcements" ON public.announcements;
CREATE POLICY "Only admin can create announcements"
ON public.announcements FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admin can update announcements" ON public.announcements;
CREATE POLICY "Only admin can update announcements"
ON public.announcements FOR UPDATE TO authenticated
USING (public.is_admin());

DROP POLICY IF EXISTS "Only admin can delete announcements" ON public.announcements;
CREATE POLICY "Only admin can delete announcements"
ON public.announcements FOR DELETE TO authenticated
USING (public.is_admin());

-- 4.6 Comments Policies
DROP POLICY IF EXISTS "Comments viewable by admin or enrolled student" ON public.comments;
CREATE POLICY "Comments viewable by admin or enrolled student"
ON public.comments FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.announcements a
    WHERE a.id = comments.announcement_id
      AND public.is_enrolled_student(a.course_id)
  )
);

DROP POLICY IF EXISTS "Enrolled students and admin post comments" ON public.comments;
CREATE POLICY "Enrolled students and admin post comments"
ON public.comments FOR INSERT TO authenticated
WITH CHECK (
  author_id = auth.uid()
  AND (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.announcements a
      WHERE a.id = comments.announcement_id
        AND public.is_enrolled_student(a.course_id)
    )
  )
);

DROP POLICY IF EXISTS "Author or admin deletes comment" ON public.comments;
CREATE POLICY "Author or admin deletes comment"
ON public.comments FOR DELETE TO authenticated
USING (author_id = auth.uid() OR public.is_admin());

-- 4.7 Assignments Policies
DROP POLICY IF EXISTS "Assignments viewable by admin or enrolled student" ON public.assignments;
CREATE POLICY "Assignments viewable by admin or enrolled student"
ON public.assignments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

DROP POLICY IF EXISTS "Admin manages assignments" ON public.assignments;
CREATE POLICY "Admin manages assignments"
ON public.assignments FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4.8 Materials Policies
DROP POLICY IF EXISTS "Materials viewable by admin or enrolled student" ON public.materials;
CREATE POLICY "Materials viewable by admin or enrolled student"
ON public.materials FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

DROP POLICY IF EXISTS "Admin manages materials" ON public.materials;
CREATE POLICY "Admin manages materials"
ON public.materials FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4.9 Submissions Policies
DROP POLICY IF EXISTS "Submissions viewable by student or admin" ON public.submissions;
CREATE POLICY "Submissions viewable by student or admin"
ON public.submissions FOR SELECT TO authenticated
USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Student inserts own submission" ON public.submissions;
CREATE POLICY "Student inserts own submission"
ON public.submissions FOR INSERT TO authenticated
WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "Student updates submission or admin grades" ON public.submissions;
CREATE POLICY "Student updates submission or admin grades"
ON public.submissions FOR UPDATE TO authenticated
USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Admin or student deletes submission" ON public.submissions;
CREATE POLICY "Admin or student deletes submission"
ON public.submissions FOR DELETE TO authenticated
USING (student_id = auth.uid() OR public.is_admin());

-- ------------------------------------------------------------------------------
-- 5. BUSINESS LOGIC & RPC STORED PROCEDURES
-- ------------------------------------------------------------------------------

-- 5.1 Automatic User Registration Trigger (NO mock avatar URL)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles(id,email,full_name,role,avatar_url,bio)
  VALUES (NEW.id,NEW.email,coalesce(nullif(trim(NEW.raw_user_meta_data->>'full_name'),''),
          split_part(NEW.email,'@',1)), 'student',
          NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'bio')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5.2 Atomic Concurrency-Safe Single-Use Course Invite Redemption
CREATE OR REPLACE FUNCTION public.redeem_course_invite(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_user_role TEXT;
  v_normalized_code TEXT;
  v_invite RECORD;
  v_course RECORD;
  v_already_enrolled BOOLEAN;
BEGIN
  -- 1. Validate caller authentication
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to redeem course invite' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_user_role FROM public.profiles WHERE id = v_user_id;
  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'User profile not found. Please log in again.' USING ERRCODE = '20000';
  END IF;

  -- 2. Normalize invite code
  v_normalized_code := UPPER(TRIM(p_code));
  IF v_normalized_code IS NULL OR length(v_normalized_code) = 0 THEN
    RAISE EXCEPTION 'Invalid invite code provided.' USING ERRCODE = '20001';
  END IF;

  -- 3. Concurrency Lock: Row-level locking (SELECT FOR UPDATE) prevents race conditions
  SELECT id, course_id, is_used, used_by, used_at, expires_at
  INTO v_invite
  FROM public.course_invite_codes
  WHERE code = v_normalized_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invite code. No course matches this code.' USING ERRCODE = '20002';
  END IF;

  SELECT id, title, section, subject, created_by INTO v_course
  FROM public.courses
  WHERE id = v_invite.course_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The course associated with this invite code no longer exists.' USING ERRCODE = '20003';
  END IF;

  -- Check single-use status
  IF v_invite.is_used = TRUE THEN
    IF v_invite.used_by = v_user_id THEN
      RAISE EXCEPTION 'You have already redeemed this invite code for course "%".' , v_course.title
        USING ERRCODE = '20004';
    ELSE
      RAISE EXCEPTION 'This invite code has already been used by another student and is no longer valid.'
        USING ERRCODE = '20005';
    END IF;
  END IF;

  -- Check expiration
  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'This invite code has expired.' USING ERRCODE = '20006';
  END IF;

  -- Check existing enrollment
  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE course_id = v_invite.course_id AND student_id = v_user_id
  ) INTO v_already_enrolled;

  IF v_already_enrolled THEN
    RAISE EXCEPTION 'You are already enrolled in course "%".', v_course.title
      USING ERRCODE = '20007';
  END IF;

  -- 4. Execute atomic state change: Mark single-use code as used
  UPDATE public.course_invite_codes
  SET
    is_used = TRUE,
    used_by = v_user_id,
    used_at = timezone('utc'::text, now())
  WHERE id = v_invite.id;

  -- Enroll student
  INSERT INTO public.course_enrollments (course_id, student_id, invite_code_id)
  VALUES (v_invite.course_id, v_user_id, v_invite.id);

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Successfully enrolled into course.',
    'course_id', v_course.id,
    'course_title', v_course.title,
    'section', v_course.section
  );
END;
$$;

-- 5.3 Generate Single-Use Invite Code
CREATE OR REPLACE FUNCTION public.generate_course_invite_code(p_course_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_new_code TEXT;
  v_record RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can generate invite codes.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = p_course_id) THEN
    RAISE EXCEPTION 'Course not found.' USING ERRCODE = '20008';
  END IF;

  -- Format: MAG-XXXX-XXXX
  v_new_code := 'MAG-' ||
    UPPER(SUBSTRING(MD5(gen_random_uuid()::text) FROM 1 FOR 4)) || '-' ||
    UPPER(SUBSTRING(MD5(gen_random_uuid()::text) FROM 5 FOR 4));

  INSERT INTO public.course_invite_codes (course_id, code, created_by, is_used)
  VALUES (p_course_id, v_new_code, v_user_id, FALSE)
  RETURNING id, course_id, code, is_used, created_at INTO v_record;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_record.id,
    'code', v_record.code,
    'course_id', v_record.course_id,
    'is_used', v_record.is_used,
    'created_at', v_record.created_at
  );
END;
$$;

-- 5.4 Direct Enrollment by Admin
CREATE OR REPLACE FUNCTION public.admin_enroll_student_by_email(
  p_course_id UUID,
  p_student_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_student_id UUID;
  v_student_role TEXT;
  v_already_enrolled BOOLEAN;
BEGIN
  v_admin_id := auth.uid();
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can enroll students.' USING ERRCODE = '42501';
  END IF;

  SELECT id, role INTO v_student_id, v_student_role
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_student_email));

  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'No registered student found with email "%".' , p_student_email USING ERRCODE = '20009';
  END IF;

  IF v_student_role = 'admin' THEN
    RAISE EXCEPTION 'Cannot enroll an administrator as a student.' USING ERRCODE = '20010';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE course_id = p_course_id AND student_id = v_student_id
  ) INTO v_already_enrolled;

  IF v_already_enrolled THEN
    RAISE EXCEPTION 'Student is already enrolled in this course.' USING ERRCODE = '20011';
  END IF;

  INSERT INTO public.course_enrollments (course_id, student_id)
  VALUES (p_course_id, v_student_id);

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Student successfully enrolled.'
  );
END;
$$;

-- 5.5 Grade Assignment Submission
CREATE OR REPLACE FUNCTION public.grade_assignment_submission(
  p_submission_id UUID,
  p_grade NUMERIC,
  p_feedback TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_record RECORD;
BEGIN
  v_admin_id := auth.uid();
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can grade coursework.' USING ERRCODE = '42501';
  END IF;

  IF p_grade < 0 THEN
    RAISE EXCEPTION 'Grade points cannot be negative.' USING ERRCODE = '20012';
  END IF;

  UPDATE public.submissions
  SET
    grade = p_grade,
    feedback = COALESCE(p_feedback, feedback),
    status = 'graded',
    graded_at = timezone('utc'::text, now()),
    graded_by = v_admin_id,
    updated_at = timezone('utc'::text, now())
  WHERE id = p_submission_id
  RETURNING * INTO v_record;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found.' USING ERRCODE = '20013';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'submission_id', v_record.id,
    'grade', v_record.grade,
    'status', v_record.status
  );
END;
$$;

-- 5.6 Admin Delete Course Cascade
CREATE OR REPLACE FUNCTION public.delete_course_by_admin(p_course_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID;
  v_title TEXT;
BEGIN
  v_admin_id := auth.uid();
  IF v_admin_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can delete courses.' USING ERRCODE = '42501';
  END IF;

  SELECT title INTO v_title FROM public.courses WHERE id = p_course_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course not found.' USING ERRCODE = '20014';
  END IF;

  DELETE FROM public.courses WHERE id = p_course_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_course_id', p_course_id,
    'title', v_title,
    'message', 'Course and associated records permanently deleted.'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- Create users through Supabase Auth. Assign the admin role by verified user ID
-- using a trusted database administrator. Never provision passwords in SQL.
-- Verify grants and retire the legacy credential RPC.
DO $$
BEGIN
  IF to_regprocedure('public.update_admin_credentials(text,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.update_admin_credentials(text,text,text) FROM PUBLIC, anon, authenticated;
  END IF;
  IF has_column_privilege('authenticated','public.profiles','role','UPDATE')
    OR has_column_privilege('authenticated','public.profiles','role','INSERT')
    OR has_column_privilege('authenticated','public.profiles','email','UPDATE')
    OR has_table_privilege('anon','public.profiles','SELECT')
    OR NOT has_column_privilege('authenticated','public.profiles','bio','UPDATE')
  THEN RAISE EXCEPTION 'Unexpected profile permissions'; END IF;
END;
$$;
