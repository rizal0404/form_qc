-- ============================================================================
-- QUICK FIX: Create Admin User for Current Logged-in User
-- ============================================================================
-- Run this script in Supabase SQL Editor to fix the admin permissions error
-- ============================================================================

-- This will make the FIRST user in auth.users an admin
-- If you have multiple users, modify the WHERE clause below

INSERT INTO user_profiles (id, email, full_name, role)
SELECT 
  id,
  email,
  COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1)) as full_name,
  'admin' as role
FROM auth.users
WHERE email = (SELECT email FROM auth.users ORDER BY created_at ASC LIMIT 1)  -- First user becomes admin
ON CONFLICT (id) 
DO UPDATE SET 
  role = 'admin',
  updated_at = now();

-- Verify the admin was created
SELECT 
  '✅ Admin user created/updated:' as status,
  id,
  email,
  full_name,
  role
FROM user_profiles
WHERE role = 'admin';

-- ============================================================================
-- Alternative: Make ALL existing auth users admins (for testing)
-- ============================================================================

-- Uncomment and run this if you want ALL users to be admins:

/*
INSERT INTO user_profiles (id, email, full_name, role)
SELECT 
  id,
  email,
  COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1)) as full_name,
  'admin' as role
FROM auth.users
ON CONFLICT (id) 
DO UPDATE SET role = 'admin', updated_at = now();
*/

-- ============================================================================
-- After running this:
-- 1. Logout from the application (browser)
-- 2. Login again
-- 3. The error should be gone
-- ============================================================================
