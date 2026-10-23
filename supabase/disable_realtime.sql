-- ==============================================================================
-- REVERT SUPABASE REALTIME REPLICATION (DISABLE REALTIME)
-- ==============================================================================
-- This script completely reverts the changes made by enable_realtime.sql:
-- 1. Safely removes the 9 platform tables from the supabase_realtime publication
-- 2. Restores REPLICA IDENTITY back to DEFAULT for each table
-- ==============================================================================

-- 1. REMOVE TABLES FROM supabase_realtime PUBLICATION
DO $$
DECLARE
  tbl_name text;
  tables text[] := ARRAY[
    'profiles',
    'courses',
    'course_invite_codes',
    'course_enrollments',
    'announcements',
    'comments',
    'assignments',
    'materials',
    'submissions'
  ];
BEGIN
  -- Check if supabase_realtime publication exists
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl_name IN ARRAY tables LOOP
      -- Drop table from publication if it is currently registered
      IF EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl_name
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', tbl_name);
      END IF;
    END LOOP;
  END IF;
END $$;

-- 2. RESTORE REPLICA IDENTITY TO DEFAULT
-- Resets PostgreSQL WAL logging back to default primary key identification
ALTER TABLE IF EXISTS public.profiles REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.courses REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.course_invite_codes REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.course_enrollments REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.announcements REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.comments REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.assignments REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.materials REPLICA IDENTITY DEFAULT;
ALTER TABLE IF EXISTS public.submissions REPLICA IDENTITY DEFAULT;

-- 3. VERIFICATION
-- Check active publication tables (none of the 9 above should appear)
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY tablename;
