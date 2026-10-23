-- ==============================================================================
-- MAGNENTA - Row Level Security (RLS) Policies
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
-- 2. CREATE NON-RECURSIVE SECURITY DEFINER FUNCTIONS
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

-- Table: public.profiles
DROP POLICY IF EXISTS "Profiles readable by auth users" ON public.profiles;
DROP POLICY IF EXISTS "Profiles are readable by authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;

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
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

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

-- 2. Courses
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

-- 3. Course Enrollments
CREATE POLICY "Enrollments viewable by admin or student"
ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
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

-- 4. Course Invite Codes (Admin only)
CREATE POLICY "Admin manages invite codes"
ON public.course_invite_codes FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 5. Announcements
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

-- 6. Comments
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

-- 7. Assignments (Strictly Admin and Enrolled Students)
CREATE POLICY "Assignments viewable by admin or enrolled student"
ON public.assignments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Admin manages assignments"
ON public.assignments FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 8. Materials (Strictly Admin and Enrolled Students)
CREATE POLICY "Materials viewable by admin or enrolled student"
ON public.materials FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

CREATE POLICY "Admin manages materials"
ON public.materials FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 9. Submissions (Student submits/views own, Admin views all & grades)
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
