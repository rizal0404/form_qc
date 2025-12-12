-- ============================================================================
-- SECURE RLS POLICIES MIGRATION
-- ============================================================================
-- Purpose: Replace wide-open RLS policies with secure authenticated access
-- Date: 2025-12-11
-- 
-- IMPORTANT: This migration restricts database access to authenticated users
-- Ensure all users have accounts before applying this migration
--
-- Backup Command: pg_dump --schema-only your_db > backup_policies.sql
-- ============================================================================

-- ============================================================================
-- STEP 1: CREATE/UPDATE USER_PROFILES TABLE
-- ============================================================================
-- This table stores user roles and is required for role-based policies

CREATE TABLE IF NOT EXISTS user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  role text NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'supervisor', 'operator')),
  access_rules jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Add missing columns if table already existed (idempotent)
DO $$ 
BEGIN
    -- Add access_rules if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'user_profiles' AND column_name = 'access_rules'
    ) THEN
        ALTER TABLE user_profiles ADD COLUMN access_rules jsonb DEFAULT '{}'::jsonb;
    END IF;

    -- Add updated_at if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'user_profiles' AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE user_profiles ADD COLUMN updated_at timestamptz DEFAULT now();
    END IF;

    -- Add created_at if missing
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'user_profiles' AND column_name = 'created_at'
    ) THEN
        ALTER TABLE user_profiles ADD COLUMN created_at timestamptz DEFAULT now();
    END IF;
END $$;

-- Enable RLS on user_profiles
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email);

-- ============================================================================
-- STEP 2: DROP ALL EXISTING PERMISSIVE POLICIES
-- ============================================================================

DO $$ 
BEGIN
    -- User Profiles (drop policies that might exist from previous runs)
    DROP POLICY IF EXISTS "Users can view own profile" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can view all profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can update profiles" ON user_profiles;
    DROP POLICY IF EXISTS "Admins can insert profiles" ON user_profiles;
    
    -- Plants
    DROP POLICY IF EXISTS "Enable all access for plants" ON plants;
    DROP POLICY IF EXISTS "Public Access" ON plants;
    DROP POLICY IF EXISTS "Authenticated users can read plants" ON plants;
    DROP POLICY IF EXISTS "Admins can insert plants" ON plants;
    DROP POLICY IF EXISTS "Admins can update plants" ON plants;
    DROP POLICY IF EXISTS "Admins can delete plants" ON plants;
    
    -- Units
    DROP POLICY IF EXISTS "Enable all access for units" ON units;
    DROP POLICY IF EXISTS "Public Access" ON units;
    DROP POLICY IF EXISTS "Authenticated users can read units" ON units;
    DROP POLICY IF EXISTS "Admins can manage units" ON units;
    
    -- Sub Units
    DROP POLICY IF EXISTS "Enable all access for sub_units" ON sub_units;
    DROP POLICY IF EXISTS "Public Access" ON sub_units;
    DROP POLICY IF EXISTS "Authenticated users can read sub_units" ON sub_units;
    DROP POLICY IF EXISTS "Admins can manage sub_units" ON sub_units;
    
    -- Sample Definitions
    DROP POLICY IF EXISTS "Enable all access for sample_definitions" ON sample_definitions;
    DROP POLICY IF EXISTS "Public Access" ON sample_definitions;
    DROP POLICY IF EXISTS "Authenticated users can read sample_definitions" ON sample_definitions;
    DROP POLICY IF EXISTS "Admins can manage sample_definitions" ON sample_definitions;
    
    -- Parameter Templates
    DROP POLICY IF EXISTS "Enable all access for parameter_templates" ON parameter_templates;
    DROP POLICY IF EXISTS "Public Access" ON parameter_templates;
    DROP POLICY IF EXISTS "Anyone can read parameter_templates" ON parameter_templates;
    DROP POLICY IF EXISTS "Admins can manage parameter_templates" ON parameter_templates;
    
    -- Parameters
    DROP POLICY IF EXISTS "Enable all access for parameters" ON parameters;
    DROP POLICY IF EXISTS "Public Access" ON parameters;
    DROP POLICY IF EXISTS "Authenticated users can read parameters" ON parameters;
    DROP POLICY IF EXISTS "Admins can manage parameters" ON parameters;
    
    -- Analysis Records
    DROP POLICY IF EXISTS "Enable all access for analysis_records" ON analysis_records;
    DROP POLICY IF EXISTS "Public Access" ON analysis_records;
    DROP POLICY IF EXISTS "Authenticated users can read analysis_records" ON analysis_records;
    DROP POLICY IF EXISTS "Authenticated users can insert analysis_records" ON analysis_records;
    DROP POLICY IF EXISTS "Authenticated users can update analysis_records" ON analysis_records;
    DROP POLICY IF EXISTS "Supervisors and admins can delete analysis_records" ON analysis_records;
    
    -- Shifts
    DROP POLICY IF EXISTS "Enable all access for shifts" ON shifts;
    DROP POLICY IF EXISTS "Public Access" ON shifts;
    DROP POLICY IF EXISTS "Authenticated users can read shifts" ON shifts;
    DROP POLICY IF EXISTS "Admins can manage shifts" ON shifts;
    
    -- Operators
    DROP POLICY IF EXISTS "Enable all access for operators" ON operators;
    DROP POLICY IF EXISTS "Public Access" ON operators;
    DROP POLICY IF EXISTS "Authenticated users can read operators" ON operators;
    DROP POLICY IF EXISTS "Admins can manage operators" ON operators;
    
    -- Sample Categories
    DROP POLICY IF EXISTS "Enable all access for sample_categories" ON sample_categories;
    DROP POLICY IF EXISTS "Public Access" ON sample_categories;
    DROP POLICY IF EXISTS "Anyone can read sample_categories" ON sample_categories;
    DROP POLICY IF EXISTS "Admins can manage sample_categories" ON sample_categories;
    
    -- Product Types
    DROP POLICY IF EXISTS "Enable all access for product_types" ON product_types;
    DROP POLICY IF EXISTS "Public Access" ON product_types;
    DROP POLICY IF EXISTS "Anyone can read product_types" ON product_types;
    DROP POLICY IF EXISTS "Admins can manage product_types" ON product_types;
    
    -- App Settings
    DROP POLICY IF EXISTS "Enable all access for app_settings" ON app_settings;
    DROP POLICY IF EXISTS "Read Settings" ON app_settings;
    DROP POLICY IF EXISTS "Update Settings" ON app_settings;
    DROP POLICY IF EXISTS "Authenticated users can read app_settings" ON app_settings;
    DROP POLICY IF EXISTS "Admins can manage app_settings" ON app_settings;
    
    -- Archiving Logs
    DROP POLICY IF EXISTS "Enable all access for archiving_logs" ON archiving_logs;
    DROP POLICY IF EXISTS "Read Logs" ON archiving_logs;
    DROP POLICY IF EXISTS "Insert Logs" ON archiving_logs;
    DROP POLICY IF EXISTS "Authenticated users can read archiving_logs" ON archiving_logs;
    DROP POLICY IF EXISTS "Service role can insert archiving_logs" ON archiving_logs;
    DROP POLICY IF EXISTS "Admins can manage archiving_logs" ON archiving_logs;
    
    RAISE NOTICE 'All existing policies dropped successfully (migration is now idempotent)';
END $$;

-- ============================================================================
-- STEP 3: CREATE SECURE RLS POLICIES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- USER_PROFILES: Users can view their own profile, admins can view all
-- ----------------------------------------------------------------------------

CREATE POLICY "Users can view own profile" ON user_profiles
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Admins can view all profiles" ON user_profiles
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can update profiles" ON user_profiles
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can insert profiles" ON user_profiles
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- PLANTS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read plants" ON plants
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can insert plants" ON plants
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can update plants" ON plants
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can delete plants" ON plants
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- UNITS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read units" ON units
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage units" ON units
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- SUB_UNITS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read sub_units" ON sub_units
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage sub_units" ON sub_units
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- SAMPLE_DEFINITIONS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read sample_definitions" ON sample_definitions
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage sample_definitions" ON sample_definitions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- PARAMETER_TEMPLATES: Public read (library), Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read parameter_templates" ON parameter_templates
  FOR SELECT
  USING (true);

CREATE POLICY "Admins can manage parameter_templates" ON parameter_templates
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- PARAMETERS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read parameters" ON parameters
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage parameters" ON parameters
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- ANALYSIS_RECORDS: Authenticated users can read and write their own data
-- Operators can insert/update, Supervisors+ can delete
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read analysis_records" ON analysis_records
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert analysis_records" ON analysis_records
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update analysis_records" ON analysis_records
  FOR UPDATE
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Supervisors and admins can delete analysis_records" ON analysis_records
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role IN ('admin', 'supervisor')
    )
  );

-- ----------------------------------------------------------------------------
-- SHIFTS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read shifts" ON shifts
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage shifts" ON shifts
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- OPERATORS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read operators" ON operators
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage operators" ON operators
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- SAMPLE_CATEGORIES: Public read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read sample_categories" ON sample_categories
  FOR SELECT
  USING (true);

CREATE POLICY "Admins can manage sample_categories" ON sample_categories
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- PRODUCT_TYPES: Public read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read product_types" ON product_types
  FOR SELECT
  USING (true);

CREATE POLICY "Admins can manage product_types" ON product_types
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- APP_SETTINGS: Authenticated read, Admin write
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read app_settings" ON app_settings
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage app_settings" ON app_settings
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- ARCHIVING_LOGS: Authenticated read, System insert
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated users can read archiving_logs" ON archiving_logs
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Allow service role to insert logs (for Edge Functions)
CREATE POLICY "Service role can insert archiving_logs" ON archiving_logs
  FOR INSERT
  WITH CHECK (true); -- Service role bypasses RLS anyway

CREATE POLICY "Admins can manage archiving_logs" ON archiving_logs
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- STEP 4: CREATE HELPER FUNCTIONS
-- ============================================================================

-- Function to check if user is admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get current user role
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
-- STEP 5: CREATE TRIGGER FOR user_profiles.updated_at
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_profiles_updated_at ON user_profiles;
CREATE TRIGGER update_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- STEP 6: INSERT DEFAULT ADMIN USER (Optional - for initial setup)
-- ============================================================================

-- IMPORTANT: Replace with your actual admin user ID from Supabase Auth
-- You can get this from: SELECT id FROM auth.users WHERE email = 'your-email@example.com';

-- Example (commented out - uncomment and update with actual UUID):
-- INSERT INTO user_profiles (id, email, full_name, role)
-- VALUES (
--   'your-supabase-auth-user-uuid-here',
--   'admin@cemlab.com',
--   'System Administrator',
--   'admin'
-- )
-- ON CONFLICT (id) DO UPDATE SET role = 'admin';

-- ============================================================================
-- STEP 7: VERIFICATION QUERIES
-- ============================================================================

-- Run these queries to verify the policies are in place:
-- 
-- SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
-- FROM pg_policies
-- WHERE schemaname = 'public'
-- ORDER BY tablename, policyname;
--
-- Expected: Each table should have secure policies, not "allow all"

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Secure RLS Policies Migration Complete!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Next Steps:';
  RAISE NOTICE '1. Create admin user in user_profiles table';
  RAISE NOTICE '2. Test authentication with admin account';
  RAISE NOTICE '3. Verify policies with: SELECT * FROM pg_policies WHERE schemaname = ''public'';';
  RAISE NOTICE '4. Test with different user roles';
  RAISE NOTICE '========================================';
END $$;
