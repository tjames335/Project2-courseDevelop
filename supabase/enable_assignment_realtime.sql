-- ==============================================================================
-- ENABLE SUPABASE REALTIME FOR ASSIGNMENTS AND SUBMISSIONS
-- ==============================================================================
-- Enables real-time Postgres WAL broadcasts for assignments and submissions:
-- 1. Admin uploads assignment -> broadcast to enrolled students
-- 2. Student submits assignment -> broadcast to admin
-- 3. Admin grades submission -> broadcast to student
-- ==============================================================================

-- 1. Ensure supabase_realtime publication exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END $$;

-- 2. Add assignments and submissions to supabase_realtime publication
DO $$
BEGIN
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

-- 3. Set REPLICA IDENTITY FULL for complete payload delivery
ALTER TABLE IF EXISTS public.assignments REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.submissions REPLICA IDENTITY FULL;

-- 4. Verification
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY tablename;
