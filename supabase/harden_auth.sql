-- Incremental migration. No user, course or enrollment rows are modified.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles(id,email,full_name,role,avatar_url,bio)
  VALUES (NEW.id,NEW.email,coalesce(nullif(trim(NEW.raw_user_meta_data->>'full_name'),''),
          split_part(NEW.email,'@',1)), 'student',
          NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'bio')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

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

DO $$
BEGIN
  IF to_regprocedure('public.update_admin_credentials(text,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.update_admin_credentials(text,text,text) FROM PUBLIC, anon, authenticated;
  END IF;
  IF has_column_privilege('authenticated','public.profiles','role','UPDATE')
    OR has_column_privilege('authenticated','public.profiles','role','INSERT')
    OR has_column_privilege('authenticated','public.profiles','email','UPDATE')
    OR has_table_privilege('anon','public.profiles','SELECT')
    OR NOT has_column_privilege('authenticated','public.profiles','bio','UPDATE')
  THEN RAISE EXCEPTION 'Unexpected profile permissions'; END IF;
END;
$$;
COMMIT;
