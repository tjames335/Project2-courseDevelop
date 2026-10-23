-- ==============================================================================
-- MAGNENTA - Admin Bio & Account Settings Migration
-- This script ensures:
-- 1. public.profiles has the 'bio' column.
-- 2. Default admin profile has a standard bio if empty.
-- 3. Row-Level Security (RLS) allows users to update their name and bio.
-- 4. Profile access follows classroom permissions.
-- 5. Automatic trigger on auth.users properly syncs name and bio to public.profiles.
-- ==============================================================================

-- 1. Ensure 'bio' column exists on public.profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio TEXT;

-- 2. Populate default bio for admin account if currently unset
UPDATE public.profiles
SET bio = 'System Administrator'
WHERE role = 'admin' AND (bio IS NULL OR trim(bio) = '');

-- 3. Ensure RLS is active on public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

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



-- 6. Update auth trigger to record bio from metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, avatar_url, bio)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'student',
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NULL),
    COALESCE(NEW.raw_user_meta_data->>'bio', NULL)
  )
  ON CONFLICT (id) DO UPDATE SET 
    email = EXCLUDED.email, 
    full_name = EXCLUDED.full_name,
    bio = COALESCE(EXCLUDED.bio, public.profiles.bio),
    updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created 
AFTER INSERT ON auth.users 
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
