-- ==============================================================================
-- ALLOW STUDENTS TO SEE ENROLLED STUDENTS COUNT AND NAMES (EXCLUDING GMAIL/EMAIL)
-- ==============================================================================
-- 1. Updates RLS policy on public.course_enrollments so that enrolled students 
--    and the admin can view enrollment rows for their courses.
-- 2. Provides RPC function public.get_course_students(p_course_id) that returns
--    enrolled students while strictly redacting email addresses for students.
-- 3. Provides RPC function public.get_course_student_count(p_course_id) to return
--    the exact count of enrolled students.
-- ==============================================================================

-- 1. UPDATE RLS POLICY ON course_enrollments
DROP POLICY IF EXISTS "Enrollments viewable by admin or student" ON public.course_enrollments;
DROP POLICY IF EXISTS "Enrollments viewable by admin or course member" ON public.course_enrollments;

CREATE POLICY "Enrollments viewable by admin or course member"
ON public.course_enrollments FOR SELECT TO authenticated
USING (
  public.is_admin() OR public.is_enrolled_student(course_id)
);

-- 2. SECURE FUNCTION TO RETRIEVE ENROLLED STUDENTS
-- Enforces that students can see classmate names, avatar, and enrollment date,
-- but NOT their email/gmail addresses. Only the admin sees emails.
CREATE OR REPLACE FUNCTION public.get_course_students(p_course_id UUID)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  enrolled_at TIMESTAMPTZ,
  email TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_is_admin BOOLEAN;
BEGIN
  -- Caller must be either admin or an enrolled student in this course
  IF NOT (public.is_admin() OR public.is_enrolled_student(p_course_id)) THEN
    RETURN;
  END IF;

  v_is_admin := public.is_admin();

  RETURN QUERY
  SELECT 
    p.id,
    p.full_name,
    p.avatar_url,
    p.bio,
    e.enrolled_at,
    -- Privacy protection: Only admin sees email. Students do NOT see other students' gmail/email.
    CASE WHEN v_is_admin THEN p.email ELSE NULL END AS email
  FROM public.course_enrollments e
  JOIN public.profiles p ON p.id = e.student_id
  WHERE e.course_id = p_course_id
  ORDER BY e.enrolled_at DESC;
END;
$$;

-- 3. SECURE FUNCTION TO RETRIEVE ACCURATE ENROLLED STUDENT COUNT
CREATE OR REPLACE FUNCTION public.get_course_student_count(p_course_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  -- Caller must be either admin or an enrolled student in this course
  IF NOT (public.is_admin() OR public.is_enrolled_student(p_course_id)) THEN
    RETURN 0;
  END IF;

  RETURN (
    SELECT COUNT(*)::INTEGER
    FROM public.course_enrollments
    WHERE course_id = p_course_id
  );
END;
$$;

-- 4. GRANT PERMISSIONS
GRANT EXECUTE ON FUNCTION public.get_course_students(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_course_student_count(UUID) TO authenticated;
