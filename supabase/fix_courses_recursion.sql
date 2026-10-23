-- ==============================================================================
-- FIX COURSES RECURSION AND PURGE NON-ADMIN ROLES
-- ==============================================================================
-- Fixes: "infinite recursion detected in policy for relation 'courses'"
-- Strict System Role Architecture:
-- 1. Exactly ONE Admin: "admin@gmail.com" ("Ko Gyi") with role = 'admin'.
-- 2. Students: All other users with role = 'student'.
-- (No creator, no instructor. Admin is the sole authority for courses,
--  materials, assignments, enrollments, and grading).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. DROP OBSOLETE OR RECURSIVE FUNCTIONS
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.is_course_instructor(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_course_instructor(UUID, UUID) CASCADE;

-- ------------------------------------------------------------------------------
-- 2. CREATE BULLETPROOF, NON-RECURSIVE SECURITY DEFINER FUNCTIONS
-- SECURITY DEFINER + search_path = public + plpgsql ensures that:
-- a) The function runs with owner (postgres) privileges.
-- b) It CANNOT be inlined by PostgreSQL query optimizer.
-- c) It reads the table directly without invoking that table's RLS policies.
-- ------------------------------------------------------------------------------

-- Helper: Check if current authenticated user is the Admin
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

-- Helper: Check if current authenticated user is an enrolled student in a course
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
-- 3. DROP ALL EXISTING / LEGACY POLICIES (ELIMINATE CYCLES)
-- ------------------------------------------------------------------------------

-- Table: public.courses
DROP POLICY IF EXISTS "Courses viewable by admin or enrolled student" ON public.courses;
DROP POLICY IF EXISTS "Courses viewable by instructor or enrolled" ON public.courses;
DROP POLICY IF EXISTS "Courses are viewable by creator or enrolled students" ON public.courses;
DROP POLICY IF EXISTS "Only admins create courses" ON public.courses;
DROP POLICY IF EXISTS "Only admins can create courses" ON public.courses;
DROP POLICY IF EXISTS "Admin creates courses" ON public.courses;
DROP POLICY IF EXISTS "Creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Only course creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Admin or course creator can update course" ON public.courses;
DROP POLICY IF EXISTS "Admin updates courses" ON public.courses;
DROP POLICY IF EXISTS "Creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Only course creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Admin or course creator can delete course" ON public.courses;
DROP POLICY IF EXISTS "Admin deletes courses" ON public.courses;
DROP POLICY IF EXISTS "Admin manages courses" ON public.courses;

-- Table: public.course_enrollments
DROP POLICY IF EXISTS "Enrollments viewable by instructor or student" ON public.course_enrollments;
DROP POLICY IF EXISTS "Instructors and enrolled students can view enrollments" ON public.course_enrollments;
DROP POLICY IF EXISTS "Enrollments viewable by admin or student" ON public.course_enrollments;
DROP POLICY IF EXISTS "Only instructor adds enrollment directly" ON public.course_enrollments;
DROP POLICY IF EXISTS "Only course instructor can directly add enrollments" ON public.course_enrollments;
DROP POLICY IF EXISTS "Only admin adds enrollment directly" ON public.course_enrollments;
DROP POLICY IF EXISTS "Admin manages enrollments" ON public.course_enrollments;
DROP POLICY IF EXISTS "Instructor or student deletes enrollment" ON public.course_enrollments;
DROP POLICY IF EXISTS "Instructor or student can delete enrollment" ON public.course_enrollments;
DROP POLICY IF EXISTS "Admin or student deletes enrollment" ON public.course_enrollments;

-- Table: public.course_invite_codes
DROP POLICY IF EXISTS "Creator manages invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can view invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can insert invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Course creator can delete invite codes" ON public.course_invite_codes;
DROP POLICY IF EXISTS "Admin manages invite codes" ON public.course_invite_codes;

-- Table: public.announcements
DROP POLICY IF EXISTS "Announcements viewable" ON public.announcements;
DROP POLICY IF EXISTS "Course members can view announcements" ON public.announcements;
DROP POLICY IF EXISTS "Announcements viewable by admin or enrolled student" ON public.announcements;
DROP POLICY IF EXISTS "Instructor posts announcements" ON public.announcements;
DROP POLICY IF EXISTS "Only course instructor can create announcements" ON public.announcements;
DROP POLICY IF EXISTS "Admin posts announcements" ON public.announcements;
DROP POLICY IF EXISTS "Admin manages announcements" ON public.announcements;
DROP POLICY IF EXISTS "Author or instructor deletes announcement" ON public.announcements;
DROP POLICY IF EXISTS "Instructor can delete announcements" ON public.announcements;
DROP POLICY IF EXISTS "Instructor can update own announcements" ON public.announcements;
DROP POLICY IF EXISTS "Author or admin deletes announcement" ON public.announcements;

-- Table: public.comments
DROP POLICY IF EXISTS "Comments viewable" ON public.comments;
DROP POLICY IF EXISTS "Course members can view comments" ON public.comments;
DROP POLICY IF EXISTS "Comments viewable by admin or enrolled student" ON public.comments;
DROP POLICY IF EXISTS "Enrolled or instructor post comment" ON public.comments;
DROP POLICY IF EXISTS "Course members can add comments" ON public.comments;
DROP POLICY IF EXISTS "Enrolled or admin post comment" ON public.comments;
DROP POLICY IF EXISTS "Enrolled students and admin post comments" ON public.comments;
DROP POLICY IF EXISTS "Author or instructor can delete comment" ON public.comments;
DROP POLICY IF EXISTS "Author or admin can delete comment" ON public.comments;
DROP POLICY IF EXISTS "Author or admin deletes comment" ON public.comments;

-- Table: public.assignments
DROP POLICY IF EXISTS "Assignments viewable" ON public.assignments;
DROP POLICY IF EXISTS "Course members can view assignments" ON public.assignments;
DROP POLICY IF EXISTS "Assignments viewable by admin or enrolled student" ON public.assignments;
DROP POLICY IF EXISTS "Instructor manages assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can create assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can update assignments" ON public.assignments;
DROP POLICY IF EXISTS "Only course instructor can delete assignments" ON public.assignments;
DROP POLICY IF EXISTS "Admin manages assignments" ON public.assignments;

-- Table: public.materials
DROP POLICY IF EXISTS "Materials viewable" ON public.materials;
DROP POLICY IF EXISTS "Course members can view materials" ON public.materials;
DROP POLICY IF EXISTS "Materials viewable by admin or enrolled student" ON public.materials;
DROP POLICY IF EXISTS "Instructor manages materials" ON public.materials;
DROP POLICY IF EXISTS "Only course instructor can manage materials" ON public.materials;
DROP POLICY IF EXISTS "Admin manages materials" ON public.materials;

-- Table: public.submissions
DROP POLICY IF EXISTS "Submissions viewable" ON public.submissions;
DROP POLICY IF EXISTS "Students see own submissions, Instructor sees all for course" ON public.submissions;
DROP POLICY IF EXISTS "Submissions viewable by student or admin" ON public.submissions;
DROP POLICY IF EXISTS "Student inserts own submission" ON public.submissions;
DROP POLICY IF EXISTS "Enrolled students can submit work" ON public.submissions;
DROP POLICY IF EXISTS "Student updates submission or instructor grades" ON public.submissions;
DROP POLICY IF EXISTS "Students can edit own submission; Instructors can grade" ON public.submissions;
DROP POLICY IF EXISTS "Student updates submission or admin grades" ON public.submissions;
DROP POLICY IF EXISTS "Admin or student deletes submission" ON public.submissions;

-- ------------------------------------------------------------------------------
-- 4. CREATE CLEAN, NON-RECURSIVE RLS POLICIES
-- ------------------------------------------------------------------------------

-- Ensure RLS is active on all tables
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- Table 1: COURSES
-- Recursion is eliminated:
-- - Uses is_admin() or is_enrolled_student(id)
-- - NO subquery to course_enrollments in the policy expression!
-- ------------------------------------------------------------------------------
CREATE POLICY "Courses viewable by admin or enrolled student"
ON public.courses FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(id)
);

CREATE POLICY "Admin creates courses"
ON public.courses FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin()
);

CREATE POLICY "Admin updates courses"
ON public.courses FOR UPDATE TO authenticated
USING (
  public.is_admin()
);

CREATE POLICY "Admin deletes courses"
ON public.courses FOR DELETE TO authenticated
USING (
  public.is_admin()
);

-- ------------------------------------------------------------------------------
-- Table 2: COURSE ENROLLMENTS
-- Recursion is eliminated:
-- - NEVER references public.courses table!
-- - Admin can see all enrollments.
-- - Student can see their own enrollment.
-- ------------------------------------------------------------------------------
CREATE POLICY "Enrollments viewable by admin or student"
ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

CREATE POLICY "Admin manages enrollments"
ON public.course_enrollments FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin()
);

CREATE POLICY "Admin or student deletes enrollment"
ON public.course_enrollments FOR DELETE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- ------------------------------------------------------------------------------
-- Table 3: COURSE INVITE CODES (Admin only)
-- ------------------------------------------------------------------------------
CREATE POLICY "Admin manages invite codes"
ON public.course_invite_codes FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Table 4: ANNOUNCEMENTS
-- ------------------------------------------------------------------------------
CREATE POLICY "Announcements viewable by admin or enrolled student"
ON public.announcements FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Admin manages announcements"
ON public.announcements FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Table 5: COMMENTS
-- ------------------------------------------------------------------------------
CREATE POLICY "Comments viewable by admin or enrolled student"
ON public.comments FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.announcements a
    WHERE a.id = comments.announcement_id
      AND (public.is_admin() OR public.is_enrolled_student(a.course_id))
  )
);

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

CREATE POLICY "Author or admin deletes comment"
ON public.comments FOR DELETE TO authenticated
USING (
  public.is_admin() OR author_id = auth.uid()
);

-- ------------------------------------------------------------------------------
-- Table 6: ASSIGNMENTS (Strictly Admin and Enrolled Students)
-- Both admin and enrolled students can view assignments according to values in database.
-- Only admin creates, updates, and deletes assignments.
-- ------------------------------------------------------------------------------
CREATE POLICY "Assignments viewable by admin or enrolled student"
ON public.assignments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Admin manages assignments"
ON public.assignments FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Table 7: MATERIALS (Strictly Admin and Enrolled Students)
-- Both admin and enrolled students can view materials according to values in database.
-- Only admin manages materials.
-- ------------------------------------------------------------------------------
CREATE POLICY "Materials viewable by admin or enrolled student"
ON public.materials FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Admin manages materials"
ON public.materials FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Table 8: SUBMISSIONS
-- Student submits work for assignments.
-- Admin views all submissions and enters grades.
-- ------------------------------------------------------------------------------
CREATE POLICY "Submissions viewable by student or admin"
ON public.submissions FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

CREATE POLICY "Student inserts own submission"
ON public.submissions FOR INSERT TO authenticated
WITH CHECK (
  student_id = auth.uid()
);

CREATE POLICY "Student updates submission or admin grades"
ON public.submissions FOR UPDATE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

CREATE POLICY "Admin or student deletes submission"
ON public.submissions FOR DELETE TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- ------------------------------------------------------------------------------
-- 5. UPDATE STORED FUNCTIONS (PURGE LEGACY ROLES & USE STRICT ADMIN CHECK)
-- ------------------------------------------------------------------------------

-- Generate Course Invite Code (Admin Only)
CREATE OR REPLACE FUNCTION public.generate_course_invite_code(p_course_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_new_code TEXT;
  v_invite_id UUID;
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_random_segment1 TEXT := '';
  v_random_segment2 TEXT := '';
  v_i INT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- Verify caller is admin
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only the admin can generate invite codes.' USING ERRCODE = '42501';
  END IF;

  FOR v_i IN 1..4 LOOP
    v_random_segment1 := v_random_segment1 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
    v_random_segment2 := v_random_segment2 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
  END LOOP;
  v_new_code := 'MAG-' || v_random_segment1 || '-' || v_random_segment2;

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

-- Admin Enroll Student by Email (Admin Only)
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
  v_user_id UUID;
  v_student RECORD;
  v_enrollment_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- Verify caller is admin
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only the admin can add students.' USING ERRCODE = '42501';
  END IF;

  SELECT id, full_name, email, role INTO v_student
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_student_email));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No user found with email: %', p_student_email USING ERRCODE = '20010';
  END IF;

  IF v_student.id = v_user_id THEN
    RAISE EXCEPTION 'You cannot enroll yourself as a student.' USING ERRCODE = '20011';
  END IF;

  IF EXISTS (SELECT 1 FROM public.course_enrollments WHERE course_id = p_course_id AND student_id = v_student.id) THEN
    RAISE EXCEPTION 'Student is already enrolled in this course.' USING ERRCODE = '20012';
  END IF;

  INSERT INTO public.course_enrollments (course_id, student_id)
  VALUES (p_course_id, v_student.id)
  RETURNING id INTO v_enrollment_id;

  RETURN jsonb_build_object(
    'id', v_enrollment_id,
    'course_id', p_course_id,
    'student_id', v_student.id,
    'student_name', v_student.full_name,
    'student_email', v_student.email
  );
END;
$$;

-- Grade Assignment Submission (Admin Only)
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
  v_user_id UUID;
  v_submission RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- Verify caller is admin
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only the admin can grade submissions.' USING ERRCODE = '42501';
  END IF;

  SELECT s.id, s.assignment_id, a.points, a.course_id
  INTO v_submission
  FROM public.submissions s
  JOIN public.assignments a ON a.id = s.assignment_id
  WHERE s.id = p_submission_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission not found.' USING ERRCODE = '20020';
  END IF;

  IF p_grade < 0 THEN
    RAISE EXCEPTION 'Grade score cannot be negative.' USING ERRCODE = '20021';
  END IF;

  UPDATE public.submissions
  SET
    grade = p_grade,
    feedback = p_feedback,
    status = 'graded',
    graded_at = now()
  WHERE id = p_submission_id;

  RETURN jsonb_build_object(
    'id', p_submission_id,
    'grade', p_grade,
    'feedback', p_feedback,
    'status', 'graded',
    'graded_at', now()
  );
END;
$$;
