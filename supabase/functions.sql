-- ==============================================================================
-- MAGNENTA - Backend Stored Functions & Triggers (PostgreSQL / Supabase)
-- Core Business Logic & Safe Concurrency Handling
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. TRIGGER: Automatic Profile Creation on auth.users Sign Up
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    -- New accounts always start as students.
    'student',
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NULL)
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 2. CORE FUNCTION: REDEEM SINGLE-USE COURSE INVITE CODE
-- Strict Requirement:
-- "admin should be able to copy code of respective course and when he sends to student,
-- the only one-student join to that course is allowed. Meaning, when other student joined with that code, he cannot join."
--
-- Concurrency & Safety Guarantee:
-- Uses Postgres row-level locking (SELECT ... FOR UPDATE) inside a transaction.
-- If 2 students attempt to redeem the exact same code concurrently, the first acquires
-- the exclusive lock and marks is_used = TRUE. The second transaction will either wait
-- and then receive is_used = TRUE (denied), or fail immediately.
-- ------------------------------------------------------------------------------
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

  -- 4. Mark code as USED atomically
  UPDATE public.course_invite_codes
  SET
    is_used = TRUE,
    used_by = v_user_id,
    used_at = now()
  WHERE id = v_invite.id;

  -- 5. Enroll student into course
  INSERT INTO public.course_enrollments (course_id, student_id, invite_code_id)
  VALUES (v_invite.course_id, v_user_id, v_invite.id);

  -- 6. Return success confirmation with course info
  RETURN jsonb_build_object(
    'success', true,
    'message', 'Successfully enrolled into course!',
    'course_id', v_course.id,
    'title', v_course.title,
    'section', v_course.section,
    'subject', v_course.subject
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. FUNCTION: GENERATE NEW SINGLE-USE INVITE CODE
-- Only the admin can generate invite codes for a course.
-- ------------------------------------------------------------------------------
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
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- readable characters, excluding ambiguous 0,O,1,I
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

  -- Generate human-friendly random code: MAG-XXXX-YYYY
  FOR v_i IN 1..4 LOOP
    v_random_segment1 := v_random_segment1 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
    v_random_segment2 := v_random_segment2 || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
  END LOOP;
  v_new_code := 'MAG-' || v_random_segment1 || '-' || v_random_segment2;

  -- Insert invite code record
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

-- ------------------------------------------------------------------------------
-- 4. FUNCTION: ADMIN DIRECT STUDENT ENROLLMENT BY EMAIL
-- Only the admin can directly add a student to a course.
-- Student-to-student adding is strictly prevented.
-- ------------------------------------------------------------------------------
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

  -- Find student by email
  SELECT id, full_name, email, role INTO v_student
  FROM public.profiles
  WHERE LOWER(email) = LOWER(TRIM(p_student_email));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No user found with email: %', p_student_email USING ERRCODE = '20010';
  END IF;

  IF v_student.id = v_user_id THEN
    RAISE EXCEPTION 'You cannot enroll yourself as a student.' USING ERRCODE = '20011';
  END IF;

  -- Check if already enrolled
  IF EXISTS (SELECT 1 FROM public.course_enrollments WHERE course_id = p_course_id AND student_id = v_student.id) THEN
    RAISE EXCEPTION 'Student is already enrolled in this course.' USING ERRCODE = '20012';
  END IF;

  -- Insert enrollment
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

-- ------------------------------------------------------------------------------
-- 5. FUNCTION: ADMIN GRADE SUBMISSION
-- Admin enters grade & feedback for a student submission.
-- ------------------------------------------------------------------------------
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
  v_max_points NUMERIC;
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

  -- Update submission
  UPDATE public.submissions
  SET
    grade = p_grade,
    feedback = p_feedback,
    status = 'graded',
    graded_at = now(),
    graded_by = v_user_id,
    updated_at = now()
  WHERE id = p_submission_id;

  RETURN jsonb_build_object(
    'success', true,
    'submission_id', p_submission_id,
    'grade', p_grade,
    'status', 'graded'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. FUNCTION: ATOMIC COURSE DELETION BY ADMIN
-- Permanently deletes a course and all associated enrollments, invite codes,
-- assignments, submissions, materials, announcements, and comments.
-- ------------------------------------------------------------------------------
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
    IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = p_course_id AND created_by = v_user_id) THEN
      RAISE EXCEPTION 'Access Denied: Only administrators can delete courses.' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT title INTO v_title FROM public.courses WHERE id = p_course_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course not found or already deleted.' USING ERRCODE = '20001';
  END IF;

  DELETE FROM public.comments
  WHERE announcement_id IN (SELECT id FROM public.announcements WHERE course_id = p_course_id);

  DELETE FROM public.announcements WHERE course_id = p_course_id;

  DELETE FROM public.submissions
  WHERE assignment_id IN (SELECT id FROM public.assignments WHERE course_id = p_course_id);

  DELETE FROM public.assignments WHERE course_id = p_course_id;

  DELETE FROM public.materials WHERE course_id = p_course_id;

  DELETE FROM public.course_enrollments WHERE course_id = p_course_id;

  DELETE FROM public.course_invite_codes WHERE course_id = p_course_id;

  DELETE FROM public.courses WHERE id = p_course_id;

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Course and all related records deleted successfully.',
    'course_id', p_course_id,
    'deleted_title', v_title
  );
END;
$$;

