-- ==============================================================================
-- MAGNENTA - COMPLETE DATABASE PURGE SCRIPT
-- File: supabase/delete_all_users_and_data.sql
--
-- DESCRIPTION:
--   Permanently deletes all users, administrators, and all corresponding
--   associated records across public application tables and Supabase auth tables.
--
-- NOTE ON SUPABASE STORAGE:
--   Supabase strictly prevents direct SQL deletion from storage tables
--   (storage.objects / storage.buckets) via the internal trigger storage.protect_delete()
--   to prevent orphaned file binaries in the underlying S3-compatible cloud storage.
--   To delete uploaded files, either:
--     1. Run: npm run purge-storage (or node scripts/purge_storage.js)
--     2. In Supabase Dashboard: Storage -> course-assets -> select all -> Delete
-- ==============================================================================

DO $$
DECLARE
  v_subs_count INT := 0;
  v_mats_count INT := 0;
  v_assigns_count INT := 0;
  v_comms_count INT := 0;
  v_announces_count INT := 0;
  v_enrolls_count INT := 0;
  v_invites_count INT := 0;
  v_courses_count INT := 0;
  v_profiles_count INT := 0;
  v_users_count INT := 0;
  v_identities_count INT := 0;
  v_sessions_count INT := 0;
BEGIN
  -- 1. Safely disassociate any existing storage objects from auth users
  --    This prevents foreign key constraint conflicts when auth.users are deleted.
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'owner'
    ) THEN
      EXECUTE 'UPDATE storage.objects SET owner = NULL WHERE owner IS NOT NULL';
    END IF;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'storage' AND table_name = 'objects' AND column_name = 'owner_id'
    ) THEN
      EXECUTE 'UPDATE storage.objects SET owner_id = NULL WHERE owner_id IS NOT NULL';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Handled safely if permissions restrict updating storage schema
    NULL;
  END;

  -- 2. Purge coursework & submissions
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'submissions') THEN
    DELETE FROM public.submissions;
    GET DIAGNOSTICS v_subs_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'materials') THEN
    DELETE FROM public.materials;
    GET DIAGNOSTICS v_mats_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'assignments') THEN
    DELETE FROM public.assignments;
    GET DIAGNOSTICS v_assigns_count = ROW_COUNT;
  END IF;

  -- 3. Purge social stream: comments & announcements
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'comments') THEN
    DELETE FROM public.comments;
    GET DIAGNOSTICS v_comms_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'announcements') THEN
    DELETE FROM public.announcements;
    GET DIAGNOSTICS v_announces_count = ROW_COUNT;
  END IF;

  -- 4. Purge enrollments, invite codes, and courses
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'course_enrollments') THEN
    DELETE FROM public.course_enrollments;
    GET DIAGNOSTICS v_enrolls_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'course_invite_codes') THEN
    DELETE FROM public.course_invite_codes;
    GET DIAGNOSTICS v_invites_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'courses') THEN
    DELETE FROM public.courses;
    GET DIAGNOSTICS v_courses_count = ROW_COUNT;
  END IF;

  -- 5. Purge application profiles
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    DELETE FROM public.profiles;
    GET DIAGNOSTICS v_profiles_count = ROW_COUNT;
  END IF;

  -- 6. Purge Supabase Auth credentials, sessions, and user records
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'refresh_tokens') THEN
    DELETE FROM auth.refresh_tokens;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'sessions') THEN
    DELETE FROM auth.sessions;
    GET DIAGNOSTICS v_sessions_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'mfa_amr_claims') THEN
    DELETE FROM auth.mfa_amr_claims;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'mfa_challenges') THEN
    DELETE FROM auth.mfa_challenges;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'mfa_factors') THEN
    DELETE FROM auth.mfa_factors;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'identities') THEN
    DELETE FROM auth.identities;
    GET DIAGNOSTICS v_identities_count = ROW_COUNT;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DELETE FROM auth.users;
    GET DIAGNOSTICS v_users_count = ROW_COUNT;
  END IF;

  -- Summary report in Supabase Postgres Log Output
  RAISE NOTICE '=======================================================';
  RAISE NOTICE '       DATABASE PURGE COMPLETED SUCCESSFULLY           ';
  RAISE NOTICE '=======================================================';
  RAISE NOTICE 'Deleted auth.users:               %', v_users_count;
  RAISE NOTICE 'Deleted auth.identities:          %', v_identities_count;
  RAISE NOTICE 'Deleted auth.sessions:            %', v_sessions_count;
  RAISE NOTICE 'Deleted public.profiles:          %', v_profiles_count;
  RAISE NOTICE 'Deleted public.courses:           %', v_courses_count;
  RAISE NOTICE 'Deleted public.course_enrollments:%', v_enrolls_count;
  RAISE NOTICE 'Deleted public.course_invite_codes:%', v_invites_count;
  RAISE NOTICE 'Deleted public.announcements:     %', v_announces_count;
  RAISE NOTICE 'Deleted public.comments:          %', v_comms_count;
  RAISE NOTICE 'Deleted public.assignments:       %', v_assigns_count;
  RAISE NOTICE 'Deleted public.submissions:       %', v_subs_count;
  RAISE NOTICE 'Deleted public.materials:         %', v_mats_count;
  RAISE NOTICE '=======================================================';
END $$;

-- Post-purge verification query: Every count should return 0
SELECT
  (SELECT count(*) FROM auth.users) AS remaining_auth_users,
  (SELECT count(*) FROM public.profiles) AS remaining_profiles,
  (SELECT count(*) FROM public.courses) AS remaining_courses,
  (SELECT count(*) FROM public.course_enrollments) AS remaining_enrollments,
  (SELECT count(*) FROM public.course_invite_codes) AS remaining_invite_codes,
  (SELECT count(*) FROM public.announcements) AS remaining_announcements,
  (SELECT count(*) FROM public.comments) AS remaining_comments,
  (SELECT count(*) FROM public.assignments) AS remaining_assignments,
  (SELECT count(*) FROM public.submissions) AS remaining_submissions,
  (SELECT count(*) FROM public.materials) AS remaining_materials;
