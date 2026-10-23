-- ==============================================================================
-- MAGNENTA - COMPLETE ALL-IN-ONE SUPABASE SETUP SCRIPT
-- Paste this entire script into your Supabase SQL Editor and click 'Run'.
-- It creates:
--   1. Extensions
--   2. Tables & Indexes
--   3. Row Level Security (RLS) Policies
--   4. Stored Functions (RPC) & Concurrency Row-Locking Single-Use Join logic
--   5. Auth trigger for automatic profile generation
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. TABLES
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

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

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

-- SINGLE USE INVITE CODES TABLE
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

CREATE INDEX IF NOT EXISTS idx_invite_codes_lookup ON public.course_invite_codes(code, is_used);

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

ALTER TABLE IF EXISTS public.announcements ALTER COLUMN content DROP NOT NULL;
ALTER TABLE IF EXISTS public.announcements DROP CONSTRAINT IF EXISTS announcements_content_check;

CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(trim(content)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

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

-- ------------------------------------------------------------------------------
-- 2. ENABLE ROW LEVEL SECURITY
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

-- ------------------------------------------------------------------------------
-- Helper security functions (SECURITY DEFINER with plpgsql avoids RLS recursion)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.is_course_instructor(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_course_instructor(UUID, UUID) CASCADE;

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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.course_enrollments 
    WHERE course_id = p_course_id 
      AND student_id = auth.uid()
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- RLS Policies (Strictly One Admin and Students - Zero Recursion)
-- ------------------------------------------------------------------------------

-- 1. Profiles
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

-- 2. Courses (Admin creates/manages all; Admin and enrolled students view)
DROP POLICY IF EXISTS "Courses viewable by admin or enrolled student" ON public.courses;
DROP POLICY IF EXISTS "Courses viewable by instructor or enrolled" ON public.courses;
DROP POLICY IF EXISTS "Courses are viewable by creator or enrolled students" ON public.courses;
CREATE POLICY "Courses viewable by admin or enrolled student" ON public.courses FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(id)
);

DROP POLICY IF EXISTS "Only admins create courses" ON public.courses;
DROP POLICY IF EXISTS "Only admins can create courses" ON public.courses;
DROP POLICY IF EXISTS "Admin creates courses" ON public.courses;
CREATE POLICY "Admin creates courses" ON public.courses FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin()
);

DROP POLICY IF EXISTS "Creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Only course creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Admin or course creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Admin updates courses" ON public.courses;
CREATE POLICY "Admin updates courses" ON public.courses FOR UPDATE TO authenticated
USING (
  public.is_admin()
);

DROP POLICY IF EXISTS "Creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Only course creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Admin or course creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Admin deletes courses" ON public.courses;
CREATE POLICY "Admin deletes courses" ON public.courses FOR DELETE TO authenticated
USING (
  public.is_admin()
);

-- 3. Course Invite Codes (Admin only)
DROP POLICY IF EXISTS "Creator manages invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can view invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can insert invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can delete invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Admin manages invite codes" ON public.course_invite_codes;
CREATE POLICY "Admin manages invite codes" ON public.course_invite_codes FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4. Course Enrollments (Admin manages, student views own - ZERO RECURSION)
DROP POLICY IF EXISTS "Enrollments viewable by instructor or student" ON public.course_enrollments;
DROP POLICY IF EXISTS "Instructors and enrolled students can view enrollments" ON public.course_enrollments;
DROP POLICY IF EXISTS "Enrollments viewable by admin or student" ON public.course_enrollments;
CREATE POLICY "Enrollments viewable by admin or student" ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

DROP POLICY IF EXISTS "Only instructor adds enrollment directly" ON public.course_enrollments;
DROP POLICY IF EXISTS "Only course instructor can directly add enrollments" ON public.course_enrollments;
DROP POLICY IF EXISTS "Only admin adds enrollment directly" ON public.course_enrollments;
DROP POLICY IF EXISTS "Admin manages enrollments" ON public.course_enrollments;
CREATE POLICY "Admin manages enrollments" ON public.course_enrollments FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin()
);

DROP POLICY IF EXISTS "Instructor or student deletes enrollment" ON public.course_enrollments;
DROP POLICY IF EXISTS "Instructor or student can delete enrollment" ON public.course_enrollments;
DROP POLICY IF EXISTS "Admin or student deletes enrollment" ON public.course_enrollments;
CREATE POLICY "Admin or student deletes enrollment" ON public.course_enrollments FOR DELETE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- 5. Announcements (Admin creates, updates, deletes; Admin and enrolled students view)
DROP POLICY IF EXISTS "Announcements viewable" ON public.announcements;
DROP POLICY IF EXISTS "Course members can view announcements" ON public.announcements;
DROP POLICY IF EXISTS "Announcements viewable by admin or enrolled student" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can create announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can update announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only admin can delete announcements" ON public.announcements;
DROP POLICY IF EXISTS "Admin manages announcements" ON public.announcements;

CREATE POLICY "Announcements viewable by admin or enrolled student" 
ON public.announcements FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Only admin can create announcements" 
ON public.announcements FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

CREATE POLICY "Only admin can update announcements" 
ON public.announcements FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "Only admin can delete announcements" 
ON public.announcements FOR DELETE TO authenticated
USING (public.is_admin());

-- 6. Comments (Admin and enrolled students)
DROP POLICY IF EXISTS "Comments viewable" ON public.comments;
DROP POLICY IF EXISTS "Course members can view comments" ON public.comments;
DROP POLICY IF EXISTS "Comments viewable by admin or enrolled student" ON public.comments;
CREATE POLICY "Comments viewable by admin or enrolled student" ON public.comments FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.announcements a
    WHERE a.id = comments.announcement_id
      AND (public.is_admin() OR public.is_enrolled_student(a.course_id))
  )
);

DROP POLICY IF EXISTS "Enrolled or instructor post comment" ON public.comments;
DROP POLICY IF EXISTS "Course members can add comments" ON public.comments;
DROP POLICY IF EXISTS "Enrolled or admin post comment" ON public.comments;
DROP POLICY IF EXISTS "Enrolled students and admin post comments" ON public.comments;
CREATE POLICY "Enrolled students and admin post comments" ON public.comments FOR INSERT TO authenticated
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

DROP POLICY IF EXISTS "Author or instructor can delete comment" ON public.comments;
DROP POLICY IF EXISTS "Author or admin can delete comment" ON public.comments;
DROP POLICY IF EXISTS "Author or admin deletes comment" ON public.comments;
CREATE POLICY "Author or admin deletes comment" ON public.comments FOR DELETE TO authenticated
USING (
  public.is_admin() OR author_id = auth.uid()
);

-- 7. Assignments (Admin and Enrolled Students)
DROP POLICY IF EXISTS "Assignments viewable" ON public.assignments;
DROP POLICY IF EXISTS "Course members can view assignments" ON public.assignments;
DROP POLICY IF EXISTS "Assignments viewable by admin or enrolled student" ON public.assignments;
CREATE POLICY "Assignments viewable by admin or enrolled student" ON public.assignments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

DROP POLICY IF EXISTS "Instructor manages assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can create assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can update assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can delete assignments" ON public.assignments;
DROP POLICY IF EXISTS "Admin manages assignments" ON public.assignments;
CREATE POLICY "Admin manages assignments" ON public.assignments FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 8. Materials (Admin and Enrolled Students)
DROP POLICY IF EXISTS "Materials viewable" ON public.materials;
DROP POLICY IF EXISTS "Course members can view materials" ON public.materials;
DROP POLICY IF EXISTS "Materials viewable by admin or enrolled student" ON public.materials;
CREATE POLICY "Materials viewable by admin or enrolled student" ON public.materials FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

DROP POLICY IF EXISTS "Instructor manages materials" ON public.materials;
DROP POLICY IF EXISTS "Only course instructor can manage materials" ON public.materials;
DROP POLICY IF EXISTS "Admin manages materials" ON public.materials;
CREATE POLICY "Admin manages materials" ON public.materials FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 9. Submissions (Student submits/views own, Admin views all & grades)
DROP POLICY IF EXISTS "Submissions viewable" ON public.submissions;
DROP POLICY IF EXISTS "Students see own submissions, Instructor sees all for course" ON public.submissions;
DROP POLICY IF EXISTS "Submissions viewable by student or admin" ON public.submissions;
CREATE POLICY "Submissions viewable by student or admin" ON public.submissions FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

DROP POLICY IF EXISTS "Student inserts own submission" ON public.submissions;
DROP POLICY IF EXISTS "Enrolled students can submit work" ON public.submissions;
CREATE POLICY "Student inserts own submission" ON public.submissions FOR INSERT TO authenticated
WITH CHECK (
  student_id = auth.uid()
);

DROP POLICY IF EXISTS "Student updates submission or instructor grades" ON public.submissions;
DROP POLICY IF EXISTS "Students can edit own submission; Instructors can grade" ON public.submissions;
DROP POLICY IF EXISTS "Student updates submission or admin grades" ON public.submissions;
CREATE POLICY "Student updates submission or admin grades" ON public.submissions FOR UPDATE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

DROP POLICY IF EXISTS "Admin or student deletes submission" ON public.submissions;
CREATE POLICY "Admin or student deletes submission" ON public.submissions FOR DELETE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- ------------------------------------------------------------------------------
-- 3. STORED FUNCTIONS & RPCs
-- ------------------------------------------------------------------------------

-- Auth trigger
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
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- SINGLE USE INVITE REDEMPTION WITH STRICT ROW LOCKING
CREATE OR REPLACE FUNCTION public.redeem_course_invite(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_normalized_code TEXT;
  v_invite RECORD;
  v_course RECORD;
  v_already_enrolled BOOLEAN;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  v_normalized_code := UPPER(TRIM(p_code));
  IF v_normalized_code IS NULL OR length(v_normalized_code) = 0 THEN
    RAISE EXCEPTION 'Please provide a valid invite code.' USING ERRCODE = '20001';
  END IF;

  -- Lock row exclusively
  SELECT id, course_id, is_used, used_by, used_at, expires_at
  INTO v_invite
  FROM public.course_invite_codes
  WHERE code = v_normalized_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invite code. No matching course found.' USING ERRCODE = '20002';
  END IF;

  SELECT id, title, section, subject, created_by INTO v_course FROM public.courses WHERE id = v_invite.course_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Associated course no longer exists.' USING ERRCODE = '20005';
  END IF;

  IF v_course.created_by = v_user_id OR public.is_admin() THEN
    RAISE EXCEPTION 'The admin cannot enroll in their own course as a student.' USING ERRCODE = '20006';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.course_enrollments WHERE course_id = v_invite.course_id AND student_id = v_user_id) INTO v_already_enrolled;
  IF v_already_enrolled THEN
    RAISE EXCEPTION 'You are already enrolled in this course.' USING ERRCODE = '20007';
  END IF;

  IF v_invite.is_used THEN
    IF v_invite.used_by = v_user_id THEN
      -- Student formerly enrolled with this code but was subsequently removed by admin
      RAISE EXCEPTION 'This invite code was once used by you and cannot be reused. Each code is single-use only. Please contact the admin for a new code.' USING ERRCODE = '20003';
    ELSE
      RAISE EXCEPTION 'This invite code has already been redeemed by another student. Each code can only be used once.' USING ERRCODE = '20003';
    END IF;
  END IF;

  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'This invite code has expired.' USING ERRCODE = '20004';
  END IF;

  -- Ensure student profile exists in public.profiles to satisfy foreign key constraint
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
    INSERT INTO public.profiles (id, email, full_name, role)
    SELECT
      u.id,
      u.email,
      COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
      'student'
    FROM auth.users u
    WHERE u.id = v_user_id
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- Atomic claim
  UPDATE public.course_invite_codes
  SET is_used = TRUE, used_by = v_user_id, used_at = now()
  WHERE id = v_invite.id;

  INSERT INTO public.course_enrollments (course_id, student_id, invite_code_id)
  VALUES (v_invite.course_id, v_user_id, v_invite.id);

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Enrolled successfully!',
    'course_id', v_course.id,
    'title', v_course.title,
    'section', v_course.section
  );
END;
$$;

-- GENERATE NEW SINGLE-USE INVITE CODE
CREATE OR REPLACE FUNCTION public.generate_course_invite_code(p_course_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_is_admin BOOLEAN;
  v_new_code TEXT;
  v_invite_id UUID;
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_p1 TEXT := '';
  v_p2 TEXT := '';
  v_i INT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.courses c
    JOIN public.profiles p ON p.id = v_user_id
    WHERE c.id = p_course_id AND (c.created_by = v_user_id OR p.role = 'admin')
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Only the admin can generate invite codes.' USING ERRCODE = '42501';
  END IF;

  FOR v_i IN 1..4 LOOP
    v_p1 := v_p1 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
    v_p2 := v_p2 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
  END LOOP;
  v_new_code := 'MAG-' || v_p1 || '-' || v_p2;

  INSERT INTO public.course_invite_codes (course_id, code, created_by, is_used)
  VALUES (p_course_id, v_new_code, v_user_id, FALSE)
  RETURNING id INTO v_invite_id;

  RETURN jsonb_build_object(
    'id', v_invite_id,
    'course_id', p_course_id,
    'code', v_new_code,
    'is_used', false,
    'created_at', now()
  );
END;
$$;

-- ADMIN DIRECT ADD STUDENT
CREATE OR REPLACE FUNCTION public.admin_enroll_student_by_email(p_course_id UUID, p_student_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_student RECORD;
  v_enrollment_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = p_course_id AND created_by = v_user_id) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the admin can add students.' USING ERRCODE = '42501';
  END IF;

  SELECT id, full_name, email, role INTO v_student
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_student_email));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No user found with email: %', p_student_email USING ERRCODE = '20010';
  END IF;

  IF EXISTS (SELECT 1 FROM public.course_enrollments WHERE course_id = p_course_id AND student_id = v_student.id) THEN
    RAISE EXCEPTION 'Student is already enrolled.' USING ERRCODE = '20012';
  END IF;

  INSERT INTO public.course_enrollments (course_id, student_id)
  VALUES (p_course_id, v_student.id)
  RETURNING id INTO v_enrollment_id;

  RETURN jsonb_build_object('id', v_enrollment_id, 'student_id', v_student.id, 'student_name', v_student.full_name);
END;
$$;

-- GRADE SUBMISSION (ADMIN ONLY)
CREATE OR REPLACE FUNCTION public.grade_assignment_submission(p_submission_id UUID, p_grade NUMERIC, p_feedback TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF NOT EXISTS (
    SELECT 1 FROM public.submissions s
    JOIN public.assignments a ON a.id = s.assignment_id
    JOIN public.courses c ON c.id = a.course_id
    WHERE s.id = p_submission_id AND (c.created_by = v_user_id OR public.is_admin())
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only the admin can grade submissions.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.submissions
  SET grade = p_grade, feedback = p_feedback, status = 'graded', graded_at = now(), graded_by = v_user_id, updated_at = now()
  WHERE id = p_submission_id;

  RETURN jsonb_build_object('success', true, 'grade', p_grade, 'status', 'graded');
END;
$$;

-- ------------------------------------------------------------------------------
-- Create users through Supabase Auth. Assign the admin role by verified user ID
-- using a trusted database administrator. Never provision passwords in SQL.
-- 6. PRIVATE STORAGE BUCKET FOR COURSE ASSETS (Images, Videos, Documents)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'course-assets',
    'course-assets',
    false,
    104857600, -- 100MB
    NULL       -- Allow all MIME types (images, videos, documents)
)
ON CONFLICT (id) DO UPDATE
SET
    public = false,
    file_size_limit = 104857600,
    allowed_mime_types = NULL;

DROP POLICY IF EXISTS "Public can view course assets" ON storage.objects;

-- Authenticated users (admin & enrolled students) can read private assets via signed URLs
DROP POLICY IF EXISTS "Authenticated users can access course assets" ON storage.objects;
CREATE POLICY "Authenticated users can access course assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'course-assets');

-- Authenticated users can upload course assets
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
USING (bucket_id = 'course-assets' AND public.is_admin());

-- ------------------------------------------------------------------------------
-- 7. REALTIME PUBLICATION SETUP (Instant syncing without manual refresh)
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.announcements REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.assignments REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.submissions REPLICA IDENTITY FULL;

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

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.assignments;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'submissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.submissions;
  END IF;
END $$;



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
