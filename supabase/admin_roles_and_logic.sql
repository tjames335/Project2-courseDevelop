-- ==============================================================================
-- FILE 2: ADMIN ROLES, ACCESS CONTROL & CREDENTIAL UPDATE LOGIC
-- (admin_roles_and_logic.sql)
--
-- Contains:
--   1. Functions checking whether role is admin or not.
--   2. Strict enforcement allowing only admin to manage courses, assignments, and materials.
--   3. Trigger guaranteeing public signups are strictly students only.

-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. ROLE CHECK FUNCTIONS
-- ------------------------------------------------------------------------------

-- Returns true if current authenticated user has 'admin' role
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

-- Strict assertion that raises exception if caller is not admin
CREATE OR REPLACE FUNCTION public.check_is_admin()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access Denied: Administrator privileges required.' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. PUBLIC SIGNUP RESTRICTION TRIGGER
-- Guarantees that only the designated admin can ever have the 'admin' role.
-- Any public signup is strictly forced to 'student'.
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
    -- Admin is strictly one person. All other accounts are forced to 'student':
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
-- Create users through Supabase Auth. Assign the admin role by verified user ID
-- using a trusted database administrator. Never provision passwords in SQL.

-- Apply harden_auth.sql after legacy setup scripts.
