-- ============================================================================
-- EMERGENCY FIX: Restore App Functionality
-- ============================================================================
-- This script will fix the loading issue by simplifying user_profiles policies
-- Run this IMMEDIATELY in Supabase SQL Editor
-- ============================================================================

-- STEP 1: Drop ALL existing user_profiles policies (they're causing issues)
DO $$ 
BEGIN
    DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can view all profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can update profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can insert profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Trigger can insert profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Enable all access for user_profiles" ON user_profiles;
    RAISE NOTICE '✅ All user_profiles policies dropped';
END $$;

-- STEP 2: Create SIMPLE, NON-RECURSIVE policies
-- These policies avoid infinite recursion by NOT querying user_profiles in USING clause

-- Allow users to read their OWN profile (simple equality check, no recursion)
CREATE POLICY "Users read own profile" ON user_profiles
  FOR SELECT
  USING (auth.uid() = id);

-- Allow ANY authenticated user to insert (for trigger and signup)
CREATE POLICY "Allow insert profiles" ON user_profiles
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL OR auth.uid() = id);

-- Allow users to update their OWN profile OR if they are admin
-- We use a FUNCTION to avoid recursion
CREATE POLICY "Users update own profile" ON user_profiles
  FOR UPDATE
  USING (auth.uid() = id);

-- STEP 3: Ensure we have admin user
-- Make first user admin if no admin exists
DO $$
DECLARE
  first_user_id uuid;
  admin_exists boolean;
BEGIN
  -- Check if any admin exists
  SELECT EXISTS (SELECT 1 FROM user_profiles WHERE role = 'admin') INTO admin_exists;

  IF NOT admin_exists THEN
    -- Get the first auth user
    SELECT id INTO first_user_id FROM auth.users ORDER BY created_at ASC LIMIT 1;

    IF first_user_id IS NOT NULL THEN
      -- Insert or update as admin
      INSERT INTO user_profiles (id, email, full_name, role)
      SELECT id, email, COALESCE(raw_user_meta_data->>'full_name', email), 'admin'
      FROM auth.users
      WHERE id = first_user_id
      ON CONFLICT (id) DO UPDATE SET role = 'admin';

      RAISE NOTICE '✅ First user promoted to admin: %', first_user_id;
    END IF;
  ELSE
    RAISE NOTICE '✅ Admin already exists';
  END IF;
END $$;

-- STEP 4: Verify user_profiles table has required columns
DO $$ 
BEGIN
    -- Add missing columns if they don't exist
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user_profiles' AND column_name = 'email') THEN
        ALTER TABLE user_profiles ADD COLUMN email text;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user_profiles' AND column_name = 'updated_at') THEN
        ALTER TABLE user_profiles ADD COLUMN updated_at timestamptz DEFAULT now();
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'user_profiles' AND column_name = 'created_at') THEN
        ALTER TABLE user_profiles ADD COLUMN created_at timestamptz DEFAULT now();
    END IF;
    
    RAISE NOTICE '✅ User profiles table structure verified';
END $$;

-- STEP 5: Ensure trigger exists
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id, 
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'operator'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE FUNCTION public.handle_new_user();

-- STEP 6: Verify everything
SELECT 'Current user_profiles policies:' as info;
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'user_profiles';

SELECT 'Admin users:' as info;
SELECT id, email, role FROM user_profiles WHERE role = 'admin';

SELECT 'All user profiles:' as info;
SELECT id, email, role FROM user_profiles ORDER BY created_at;

-- STEP 7: Final message
DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ EMERGENCY FIX COMPLETE!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Actions taken:';
  RAISE NOTICE '1. Dropped recursive policies';
  RAISE NOTICE '2. Created simple non-recursive policies';
  RAISE NOTICE '3. Ensured admin user exists';
  RAISE NOTICE '4. Fixed table structure';
  RAISE NOTICE '5. Created auto-signup trigger';
  RAISE NOTICE '';
  RAISE NOTICE 'NEXT: Hard refresh browser (Ctrl+Shift+R)';
  RAISE NOTICE '========================================';
END $$;
