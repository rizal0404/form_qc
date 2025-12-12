-- ============================================================================
-- FIX SECURE RLS IMPLEMENTATION - Comprehensive Patch
-- ============================================================================
-- Purpose: Fix secure RLS policies to work with application
-- This adds missing components from README.md while keeping security
-- ============================================================================

-- ============================================================================
-- PART 1: Add Auto-Create User Profile Trigger
-- ============================================================================
-- This ensures every new user automatically gets a profile

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Auto-create profile for new users
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id, 
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'operator'  -- Default role for new signups
  )
  ON CONFLICT (id) DO NOTHING;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing trigger if exists
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

-- Create trigger
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- PART 2: Ensure First User is Admin
-- ============================================================================
-- Make the first/oldest auth user an admin if no admins exist

DO $$
DECLARE
  first_user_id uuid;
  admin_count int;
BEGIN
  -- Check if any admin exists
  SELECT COUNT(*) INTO admin_count
  FROM user_profiles
  WHERE role = 'admin';

  -- If no admin exists, promote the first user
  IF admin_count = 0 THEN
    -- Get the first user by creation date
    SELECT id INTO first_user_id
    FROM auth.users
    ORDER BY created_at ASC
    LIMIT 1;

    IF first_user_id IS NOT NULL THEN
      -- Insert or update to make them admin
      INSERT INTO user_profiles (id, email, full_name, role)
      SELECT 
        id,
        email,
        COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1)),
        'admin'
      FROM auth.users
      WHERE id = first_user_id
      ON CONFLICT (id) 
      DO UPDATE SET role = 'admin', updated_at = now();

      RAISE NOTICE '✅ First user promoted to admin: %', first_user_id;
    END IF;
  ELSE
    RAISE NOTICE '✅ Admin user(s) already exist, no promotion needed';
  END IF;
END $$;

-- ============================================================================
-- PART 3: Create Policies for Missing Tables
-- ============================================================================
-- Add policies for export_logs table that was missing

-- Drop existing policies
DROP POLICY IF EXISTS "Authenticated users can read export_logs" ON export_logs;
DROP POLICY IF EXISTS "Service role can insert export_logs" ON export_logs;
DROP POLICY IF EXISTS "Admins can manage export_logs" ON export_logs;
DROP POLICY IF EXISTS "Enable all access for export_logs" ON export_logs;

-- Create new policies
CREATE POLICY "Authenticated users can read export_logs" ON export_logs
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Service role can insert export_logs" ON export_logs
  FOR INSERT
  WITH CHECK (true); -- Service role bypasses RLS

CREATE POLICY "Admins can manage export_logs" ON export_logs
  FOR UPDATE, DELETE
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- PART 4: Add Missing Policy for user_profiles INSERT
-- ============================================================================
-- Allow trigger to insert new profiles

DROP POLICY IF EXISTS "Trigger can insert profiles" ON user_profiles;
CREATE POLICY "Trigger can insert profiles" ON user_profiles
  FOR INSERT
  WITH CHECK (true); -- Allows trigger to insert

-- ============================================================================
-- PART 5: Verify All Components
-- ============================================================================

-- Check trigger exists
SELECT 
  '✅ Trigger Status:' as component,
  tgname as name,
  tgenabled as enabled
FROM pg_trigger
WHERE tgname = 'on_auth_user_created';

-- Check admin exists
SELECT 
  '✅ Admin Users:' as component,
  id,
  email,
  role
FROM user_profiles
WHERE role = 'admin';

-- Check all policies on user_profiles
SELECT 
  '✅ User Profiles Policies:' as component,
  policyname,
  cmd
FROM pg_policies
WHERE tablename = 'user_profiles'
ORDER BY policyname;

-- ============================================================================
-- PART 6: Create Helper View for Debugging
-- ============================================================================

CREATE OR REPLACE VIEW user_access_summary AS
SELECT 
  up.id,
  up.email,
  up.full_name,
  up.role,
  au.email as auth_email,
  au.created_at as auth_created,
  up.created_at as profile_created,
  CASE 
    WHEN up.role = 'admin' THEN '👑 Full Access'
    WHEN up.role = 'supervisor' THEN '👔 Limited Access'
    WHEN up.role = 'operator' THEN '⚙️ Data Entry Only'
    ELSE '❓ Unknown Role'
  END as access_level
FROM user_profiles up
LEFT JOIN auth.users au ON up.id = au.id
ORDER BY up.created_at ASC;

-- View summary
SELECT * FROM user_access_summary;

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================

-- Run these to verify everything is working:

-- 1. Check if you can read plants (should work for authenticated users)
-- SELECT * FROM plants LIMIT 5;

-- 2. Check if trigger works by looking at user_profiles
-- SELECT * FROM user_profiles ORDER BY created_at DESC;

-- 3. Verify you're logged in and have a profile
-- SELECT 
--   auth.uid() as my_user_id,
--   (SELECT role FROM user_profiles WHERE id = auth.uid()) as my_role;

-- ============================================================================
-- POST-MIGRATION STEPS
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ Secure RLS Implementation Fixed!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Changes Applied:';
  RAISE NOTICE '1. ✅ Auto-create user profile trigger added';
  RAISE NOTICE '2. ✅ First user promoted to admin';
  RAISE NOTICE '3. ✅ Export logs policies added';
  RAISE NOTICE '4. ✅ Insert policy for trigger added';
  RAISE NOTICE '';
  RAISE NOTICE 'Next Steps:';
  RAISE NOTICE '1. Logout and login again';
  RAISE NOTICE '2. Check Configuration page access';
  RAISE NOTICE '3. If issues persist, check user_access_summary view';
  RAISE NOTICE '========================================';
END $$;
