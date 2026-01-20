-- ============================================================================
-- ADD MANAGER ROLE MIGRATION
-- ============================================================================
-- Purpose: Add 'manager' role to user_profiles table
-- Date: 2026-01-20
-- 
-- Manager Role Permissions:
-- - View all menus like admin (reports, analysis, configuration - read only)
-- - Can download, export, and filter data
-- - Can be assigned to specific plants like operator/analyst
-- ============================================================================

-- Step 1: Drop and recreate the role check constraint to include 'manager'
DO $$
BEGIN
    -- Drop existing constraint if exists
    IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'user_profiles_role_check' 
        AND table_name = 'user_profiles'
    ) THEN
        ALTER TABLE user_profiles DROP CONSTRAINT user_profiles_role_check;
    END IF;
END $$;

-- Add new constraint with 'manager' role included
ALTER TABLE user_profiles 
ADD CONSTRAINT user_profiles_role_check 
CHECK (role IN ('admin', 'manager', 'supervisor', 'operator', 'analyst', 'guest'));

-- Step 2: Create helper function to check if user is manager or admin
CREATE OR REPLACE FUNCTION is_manager_or_admin()
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = auth.uid() AND role IN ('admin', 'manager')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Step 3: Update get_user_role function (if not exists)
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS text AS $$
BEGIN
  RETURN (
    SELECT role FROM user_profiles
    WHERE id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Manager Role Migration Complete!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'New role "manager" is now available';
  RAISE NOTICE 'Manager can be assigned to specific plants';
  RAISE NOTICE '========================================';
END $$;
