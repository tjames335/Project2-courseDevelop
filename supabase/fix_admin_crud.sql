-- ==============================================================================
-- MAGNENTA - FIX ADMIN CRUD & PERMANENT COURSE DELETION
-- File: supabase/fix_admin_crud.sql
-- ==============================================================================

-- 1. Helper function: verify caller is administrator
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

-- 2. Helper function: verify caller is enrolled student
CREATE OR REPLACE FUNCTION public.is_enrolled_student(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE course_id = p_course_id AND student_id = auth.uid()
  );
END;
$$;

DROP FUNCTION IF EXISTS public.is_course_instructor(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_course_instructor(UUID, UUID) CASCADE;

-- 3. ATOMIC STORED PROCEDURE: DELETE COURSE BY ADMIN
CREATE OR REPLACE FUNCTION public.delete_course_by_admin(p_course_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_is_admin BOOLEAN;
  v_title TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT public.is_admin() INTO v_is_admin;
  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Access Denied: Only the admin can delete courses.' USING ERRCODE = '42501';
  END IF;

  SELECT title INTO v_title FROM public.courses WHERE id = p_course_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course not found.' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.comments WHERE announcement_id IN (SELECT id FROM public.announcements WHERE course_id = p_course_id);
  DELETE FROM public.announcements WHERE course_id = p_course_id;
  DELETE FROM public.submissions WHERE assignment_id IN (SELECT id FROM public.assignments WHERE course_id = p_course_id);
  DELETE FROM public.assignments WHERE course_id = p_course_id;
  DELETE FROM public.materials WHERE course_id = p_course_id;
  DELETE FROM public.course_enrollments WHERE course_id = p_course_id;
  DELETE FROM public.course_invite_codes WHERE course_id = p_course_id;
  DELETE FROM public.courses WHERE id = p_course_id;

  RETURN jsonb_build_object(
    'success', true,
    'message', format('Course "%s" and all related resources permanently deleted.', v_title),
    'deleted_course_id', p_course_id,
    'deleted_course_title', v_title
  );
END;
$$;
