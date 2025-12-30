-- ============================================================================
-- FIX: Optimize RLS Policy for user_profiles to prevent slow queries
-- ============================================================================
-- Date: 2025-12-30
-- Issue: Profile fetch timeout caused by slow is_admin() calls in RLS policies
-- 
-- IMPORTANT: The original is_admin() function causes recursion because it
-- queries user_profiles while RLS is checking user_profiles.
-- 
-- Solution: Create a SECURITY DEFINER function that bypasses RLS, and use
-- a simple "users can see their own profile" policy for non-admin access.
-- ============================================================================

-- Step 1: Create or replace the is_admin function with SECURITY DEFINER
-- This function BYPASSES RLS (runs as definer, not invoker) to prevent recursion
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER
SET search_path = public;

-- Step 2: Drop existing SELECT policies on user_profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Profile access policy" ON public.user_profiles;
DROP POLICY IF EXISTS "Optimized profile select" ON public.user_profiles;

-- Step 3: Create simple, non-recursive policies
-- Policy 1: User can ALWAYS view their own profile (no function call needed)
CREATE POLICY "Users can view own profile" ON public.user_profiles
  FOR SELECT USING (id = auth.uid());

-- Policy 2: Admin can view all profiles (uses SECURITY DEFINER function)
CREATE POLICY "Admins can view all profiles" ON public.user_profiles
  FOR SELECT USING (public.is_admin());

-- Step 4: Add index to speed up role lookups (if not exists)
CREATE INDEX IF NOT EXISTS idx_user_profiles_id_role 
  ON public.user_profiles(id, role);

-- Step 5: Verify the policies were created
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' 
    AND tablename = 'user_profiles'
    AND policyname IN ('Users can view own profile', 'Admins can view all profiles')
  ) THEN
    RAISE NOTICE '✅ Profile SELECT policies created successfully';
    RAISE NOTICE '  - Users can view own profile (no recursion)';
    RAISE NOTICE '  - Admins can view all profiles (uses SECURITY DEFINER is_admin())';
  ELSE
    RAISE EXCEPTION '❌ Failed to create profile SELECT policies';
  END IF;
END $$;

-- ============================================================================
-- ROLLBACK (if needed):
-- DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
-- DROP POLICY IF EXISTS "Admins can view all profiles" ON public.user_profiles;
-- ============================================================================
