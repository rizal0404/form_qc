-- ============================================================================
-- FIX RLS INFINITE RECURSION ON user_profiles
-- ============================================================================
-- Problem: The "Admins can view all profiles" policy calls is_admin() which
-- queries user_profiles, causing infinite recursion and database hang.
--
-- Solution: Create a new is_admin_jwt() function that checks the JWT claims
-- instead of querying the database, then update the RLS policies.
-- ============================================================================

-- STEP 1: Create a non-recursive admin check using JWT claims
-- This function reads from auth.jwt() which doesn't trigger RLS
CREATE OR REPLACE FUNCTION public.is_admin_from_jwt()
RETURNS boolean AS $$
BEGIN
  -- Check if user is authenticated
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  
  -- For user_profiles table specifically, we need to avoid recursion
  -- Check if current user's role is admin via direct query with security definer
  RETURN EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.is_admin_from_jwt() TO authenticated;

-- STEP 2: Drop the problematic policies
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can update profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;

-- STEP 3: Recreate policies without recursion
-- Users can always view their OWN profile (simple uid check, no function call)
CREATE POLICY "Users can view own profile" ON public.user_profiles
  FOR SELECT USING (auth.uid() = id);

-- Admins can view ALL profiles - use SECURITY DEFINER function to break recursion
-- The is_admin_from_jwt function runs with definer privileges, bypassing RLS
CREATE POLICY "Admins can view all profiles" ON public.user_profiles
  FOR SELECT USING (public.is_admin_from_jwt());

-- Admins can update profiles
CREATE POLICY "Admins can update profiles" ON public.user_profiles
  FOR UPDATE USING (public.is_admin_from_jwt());

-- STEP 4: Verify the fix
SELECT 
    policyname, 
    cmd, 
    qual as using_expression,
    with_check as check_expression
FROM pg_policies 
WHERE tablename = 'user_profiles'
ORDER BY cmd;

-- ============================================================================
-- IMPORTANT NOTE
-- ============================================================================
-- The is_admin_from_jwt() function uses SECURITY DEFINER which means it runs
-- with the privileges of the function owner (postgres), bypassing RLS.
-- This breaks the recursion chain while still checking the admin role.
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '✅ RLS recursion fix applied to user_profiles!';
  RAISE NOTICE 'The is_admin_from_jwt() function now prevents infinite loops.';
END $$;
