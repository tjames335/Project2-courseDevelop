-- ==============================================================================
-- EMERGENCY REPAIR: Purge the recursive is_course_member() helper
-- ==============================================================================
-- Fixes: "infinite recursion detected in policy for relation 'course_enrollments'"
--
-- Root cause:
-- The SELECT policy on public.course_enrollments referenced
-- public.is_course_member(course_id), and is_course_member() itself queries
-- public.course_enrollments. Evaluating the policy re-enters the same table's
-- policy, so every SELECT (including the read-after-write INSERT used when an
-- admin creates a course) aborts with:
--   "infinite recursion detected in policy for relation course_enrollments".
--
-- Strategy (non-recursive canonical design, idempotent):
--   1. Recreate helper functions as SECURITY DEFINER + fixed search_path.
--   2. Recreate the member-related SELECT policies using is_enrolled_student()
--      instead of is_course_member(). The enrollments SELECT policy must NEVER
--      call a function that reads course_enrollments.
--   3. Drop is_course_member() CASCADE as a final sweep of stragglers.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Helper functions
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
END;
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
-- 2. Replace policies that referenced is_course_member()
-- ------------------------------------------------------------------------------

-- Courses
DROP POLICY IF EXISTS "Courses viewable by admin or enrolled student" ON public.courses;
CREATE POLICY "Courses viewable by admin or enrolled student"
ON public.courses FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(id)
);

-- Course enrollments (CRITICAL: no function that reads course_enrollments here!)
DROP POLICY IF EXISTS "Enrollments viewable by admin or student" ON public.course_enrollments;
CREATE POLICY "Enrollments viewable by admin or student"
ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- Announcements
DROP POLICY IF EXISTS "Announcements viewable by admin or enrolled student" ON public.announcements;
CREATE POLICY "Announcements viewable by admin or enrolled student"
ON public.announcements FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

-- Comments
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

-- Assignments
DROP POLICY IF EXISTS "Assignments viewable by admin or enrolled student" ON public.assignments;
CREATE POLICY "Assignments viewable by admin or enrolled student"
ON public.assignments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

-- Materials
DROP POLICY IF EXISTS "Materials viewable by admin or enrolled student" ON public.materials;
CREATE POLICY "Materials viewable by admin or enrolled student"
ON public.materials FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

-- Submissions
DROP POLICY IF EXISTS "Submissions viewable by student or admin" ON public.submissions;
CREATE POLICY "Submissions viewable by student or admin"
ON public.submissions FOR SELECT TO authenticated
USING (
  public.is_admin() OR student_id = auth.uid()
);

-- ------------------------------------------------------------------------------
-- 3. Final sweep: drop the function; CASCADE removes any remaining references.
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.is_course_member(UUID) CASCADE;
