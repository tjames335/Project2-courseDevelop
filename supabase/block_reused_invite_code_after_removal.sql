-- ==============================================================================
-- MIGRATION: ENFORCE SINGLE-USE INVITE CODE & BLOCK RE-ENROLLMENT AFTER REMOVAL
-- ==============================================================================
-- If a student that has been removed from the course joins again with the same code
-- that caused the student to enroll formerly, failure of enrollment must occur
-- because it was once used by that student.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.redeem_course_invite(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_user_role TEXT;
  v_normalized_code TEXT;
  v_invite RECORD;
  v_course RECORD;
  v_already_enrolled BOOLEAN;
BEGIN
  -- 1. Validate authenticated caller
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to redeem course invite' USING ERRCODE = '42501';
  END IF;

  -- Verify user exists and check role
  SELECT role INTO v_user_role FROM public.profiles WHERE id = v_user_id;
  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'User profile not found. Please log in again.' USING ERRCODE = '20000';
  END IF;

  -- 2. Normalize invite code format (uppercase, trimmed)
  v_normalized_code := UPPER(TRIM(p_code));
  IF v_normalized_code IS NULL OR length(v_normalized_code) = 0 THEN
    RAISE EXCEPTION 'Invalid invite code provided.' USING ERRCODE = '20001';
  END IF;

  -- 3. Lock the invite row for update to guarantee strictly atomic single-use
  SELECT id, course_id, is_used, used_by, used_at, expires_at
  INTO v_invite
  FROM public.course_invite_codes
  WHERE code = v_normalized_code
  FOR UPDATE;

  -- Check existence
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invite code. No course matches this code.' USING ERRCODE = '20002';
  END IF;

  -- Fetch course details
  SELECT id, title, section, subject, created_by INTO v_course
  FROM public.courses
  WHERE id = v_invite.course_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Associated course no longer exists.' USING ERRCODE = '20005';
  END IF;

  -- Prevent admin from enrolling as student
  IF v_course.created_by = v_user_id OR public.is_admin() THEN
    RAISE EXCEPTION 'The admin cannot enroll in a course as a student.' USING ERRCODE = '20006';
  END IF;

  -- Check if student is already currently enrolled in this course
  SELECT EXISTS (
    SELECT 1 FROM public.course_enrollments
    WHERE course_id = v_invite.course_id AND student_id = v_user_id
  ) INTO v_already_enrolled;

  IF v_already_enrolled THEN
    RAISE EXCEPTION 'You are already enrolled in this course.' USING ERRCODE = '20007';
  END IF;

  -- Check if already redeemed
  -- If code was used previously by the same student (who was removed), block reuse!
  IF v_invite.is_used THEN
    IF v_invite.used_by = v_user_id THEN
      -- Student formerly enrolled with this code but was subsequently removed by admin
      RAISE EXCEPTION 'This invite code was once used by you and cannot be reused. Each code is single-use only. Please contact the admin for a new code.'
        USING ERRCODE = '20003';
    ELSE
      -- Blocked: Another student has already claimed this code!
      RAISE EXCEPTION 'This invite code has already been claimed by another student. Each code is single-use only. Please contact the admin for a new code.'
        USING ERRCODE = '20003';
    END IF;
  END IF;

  -- Check if code is expired (if expiration was set)
  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < now() THEN
    RAISE EXCEPTION 'This invite code has expired. Please request a new code from the admin.' USING ERRCODE = '20004';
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

  -- ATOMICALLY CLAIM THE CODE
  UPDATE public.course_invite_codes
  SET
    is_used = TRUE,
    used_by = v_user_id,
    used_at = now()
  WHERE id = v_invite.id;

  -- ENROLL THE STUDENT
  INSERT INTO public.course_enrollments (course_id, student_id, invite_code_id, enrolled_at)
  VALUES (v_invite.course_id, v_user_id, v_invite.id, now())
  ON CONFLICT (course_id, student_id) DO NOTHING;

  -- Return course details
  RETURN jsonb_build_object(
    'success', true,
    'message', 'Successfully enrolled!',
    'course_id', v_course.id,
    'title', v_course.title,
    'section', v_course.section
  );
END;
$$;
