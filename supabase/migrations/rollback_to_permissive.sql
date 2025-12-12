-- ============================================================================
-- ROLLBACK TO PERMISSIVE POLICIES (README.md Original)
-- ============================================================================
-- This script reverts ALL RLS policies to the original "Allow All" state
-- as documented in README.md for development/demo purposes
-- ============================================================================

-- ============================================================================
-- STEP 1: DROP ALL SECURE POLICIES
-- ============================================================================

DO $$ 
DECLARE
    policy_record RECORD;
BEGIN
    -- Drop ALL policies from public schema tables
    FOR policy_record IN 
        SELECT schemaname, tablename, policyname 
        FROM pg_policies 
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', 
            policy_record.policyname, 
            policy_record.schemaname, 
            policy_record.tablename);
    END LOOP;
    
    RAISE NOTICE '✅ All existing policies dropped';
END $$;

-- ============================================================================
-- STEP 2: CREATE PERMISSIVE POLICIES (FROM README.md)
-- ============================================================================

-- Plants
CREATE POLICY "Enable all access for plants" ON plants 
    FOR ALL USING (true) WITH CHECK (true);

-- Units
CREATE POLICY "Enable all access for units" ON units 
    FOR ALL USING (true) WITH CHECK (true);

-- Sub Units
CREATE POLICY "Enable all access for sub_units" ON sub_units 
    FOR ALL USING (true) WITH CHECK (true);

-- Sample Definitions
CREATE POLICY "Enable all access for sample_definitions" ON sample_definitions 
    FOR ALL USING (true) WITH CHECK (true);

-- Parameter Templates
CREATE POLICY "Enable all access for parameter_templates" ON parameter_templates 
    FOR ALL USING (true) WITH CHECK (true);

-- Parameters
CREATE POLICY "Enable all access for parameters" ON parameters 
    FOR ALL USING (true) WITH CHECK (true);

-- Analysis Records
CREATE POLICY "Enable all access for analysis_records" ON analysis_records 
    FOR ALL USING (true) WITH CHECK (true);

-- Shifts
CREATE POLICY "Enable all access for shifts" ON shifts 
    FOR ALL USING (true) WITH CHECK (true);

-- Operators
CREATE POLICY "Enable all access for operators" ON operators 
    FOR ALL USING (true) WITH CHECK (true);

-- Sample Categories
CREATE POLICY "Enable all access for sample_categories" ON sample_categories 
    FOR ALL USING (true) WITH CHECK (true);

-- Product Types
CREATE POLICY "Enable all access for product_types" ON product_types 
    FOR ALL USING (true) WITH CHECK (true);

-- App Settings
CREATE POLICY "Enable all access for app_settings" ON app_settings 
    FOR ALL USING (true) WITH CHECK (true);

-- Archiving Logs
CREATE POLICY "Enable all access for archiving_logs" ON archiving_logs 
    FOR ALL USING (true) WITH CHECK (true);

-- Export Logs
CREATE POLICY "Enable all access for export_logs" ON export_logs 
    FOR ALL USING (true) WITH CHECK (true);

-- User Profiles (FROM README.md Section 19)
CREATE POLICY "Enable all access for user_profiles" ON user_profiles 
    FOR ALL USING (true) WITH CHECK (true);

-- ============================================================================
-- STEP 3: KEEP USEFUL FUNCTIONS (From README.md Section 19)
-- ============================================================================

-- Helper function to check admin (kept for compatibility)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- ============================================================================
-- STEP 4: ENSURE TRIGGER EXISTS (For New User Signup)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, role)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', 'guest')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE PROCEDURE public.handle_new_user();

-- ============================================================================
-- STEP 5: DROP DEBUG VIEW (Not needed for permissive mode)
-- ============================================================================

DROP VIEW IF EXISTS user_access_summary;

-- ============================================================================
-- STEP 6: VERIFY ROLLBACK
-- ============================================================================

SELECT 
    tablename,
    policyname,
    CASE WHEN qual = 'true' THEN '✅ PERMISSIVE' ELSE '❌ RESTRICTIVE' END as status
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename;

-- ============================================================================
-- STEP 7: FINAL MESSAGE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ ROLLBACK TO PERMISSIVE COMPLETE!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'All tables now have "Enable all access" policies';
  RAISE NOTICE 'as per README.md original configuration.';
  RAISE NOTICE '';
  RAISE NOTICE 'Security Status: DEVELOPMENT MODE (Open Access)';
  RAISE NOTICE '';
  RAISE NOTICE 'NEXT STEPS:';
  RAISE NOTICE '1. Clear browser localStorage';
  RAISE NOTICE '2. Hard refresh (Ctrl+Shift+R)';
  RAISE NOTICE '3. App should work without restrictions';
  RAISE NOTICE '========================================';
  RAISE NOTICE '';
  RAISE NOTICE '⚠️  WARNING: This is NOT production-ready!';
  RAISE NOTICE 'Anyone can read/write/delete ALL data.';
  RAISE NOTICE 'Implement proper RLS before going live.';
  RAISE NOTICE '========================================';
END $$;
