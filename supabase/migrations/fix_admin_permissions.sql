-- ============================================================================
-- TROUBLESHOOTING: Admin Permissions Error Fix
-- ============================================================================
-- Error: "Could not load all configuration data. Ensure you have admin permissions."
-- 
-- This script will:
-- 1. Check if your user exists in user_profiles
-- 2. Create admin profile if missing
-- 3. Update role to admin if needed
-- ============================================================================

-- STEP 1: Check current authenticated user
-- Run this to see who you're logged in as
SELECT 
  id,
  email,
  created_at,
  email_confirmed_at
FROM auth.users
ORDER BY created_at DESC
LIMIT 5;

-- Copy the 'id' value of your logged-in user from above results

-- ============================================================================
-- STEP 2: Check if user exists in user_profiles
-- ============================================================================

-- Replace 'your-email@example.com' with your actual email
SELECT 
  id,
  email,
  full_name,
  role,
  created_at
FROM user_profiles
WHERE email = 'your-email@example.com';  -- CHANGE THIS!

-- If no results, user doesn't exist in user_profiles (proceed to STEP 3)
-- If results show role != 'admin', user exists but not admin (proceed to STEP 4)

-- ============================================================================
-- STEP 3: Create admin profile (if user doesn't exist)
-- ============================================================================

-- Get your user ID from auth.users first, then run:
INSERT INTO user_profiles (id, email, full_name, role)
VALUES (
  'YOUR-USER-ID-HERE',  -- Replace with id from STEP 1
  'your-email@example.com',  -- Replace with your email
  'Admin User',  -- Replace with your name
  'admin'
)
ON CONFLICT (id) DO UPDATE SET role = 'admin';

-- ============================================================================
-- STEP 4: Update existing user to admin (if user exists but not admin)
-- ============================================================================

-- Replace email with your actual email
UPDATE user_profiles
SET role = 'admin'
WHERE email = 'your-email@example.com';  -- CHANGE THIS!

-- ============================================================================
-- STEP 5: Create admin for ALL existing auth users (Quick Fix)
-- ============================================================================

-- WARNING: This makes ALL existing users admins!
-- Only use this if you're the only user or for testing

INSERT INTO user_profiles (id, email, full_name, role)
SELECT 
  id,
  email,
  COALESCE(raw_user_meta_data->>'full_name', email) as full_name,
  'admin' as role
FROM auth.users
ON CONFLICT (id) DO UPDATE SET role = 'admin';

-- ============================================================================
-- STEP 6: Verify admin access
-- ============================================================================

-- Check all users in user_profiles
SELECT 
  id,
  email,
  full_name,
  role,
  created_at
FROM user_profiles
ORDER BY created_at DESC;

-- ============================================================================
-- STEP 7: Test RLS policies work correctly
-- ============================================================================

-- This should return all plants (if you're admin)
SELECT * FROM plants LIMIT 5;

-- This should return all user profiles (if you're admin)
SELECT * FROM user_profiles;

-- If you get "permission denied" errors, check:
SELECT tablename, policyname FROM pg_policies 
WHERE schemaname = 'public' AND tablename = 'user_profiles';

-- ============================================================================
-- QUICK FIX: Run this if still having issues
-- ============================================================================

-- Get your current user ID
DO $$
DECLARE
  current_user_id uuid;
BEGIN
  -- Get the first user from auth
  SELECT id INTO current_user_id FROM auth.users LIMIT 1;
  
  -- Insert/update as admin
  INSERT INTO user_profiles (id, email, full_name, role)
  SELECT id, email, email, 'admin'
  FROM auth.users
  WHERE id = current_user_id
  ON CONFLICT (id) DO UPDATE SET role = 'admin';
  
  RAISE NOTICE 'Admin user created/updated for user ID: %', current_user_id;
END $$;

-- ============================================================================
-- VERIFICATION
-- ============================================================================

-- After running the fix, verify:
-- 1. Logout from the application
-- 2. Login again
-- 3. Try to access Configuration page
-- 4. Error should be gone

-- If still getting errors, check browser console for specific RLS errors
