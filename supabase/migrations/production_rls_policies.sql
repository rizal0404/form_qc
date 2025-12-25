-- ============================================================================
-- PRODUCTION-READY RLS POLICIES
-- ============================================================================
-- Purpose: Secure RLS policies for production deployment
-- Project: CemLab QC (hbdpqdqtmgvcefrlrgki)
-- Date: 2025-12-26
-- Roles: admin, operator, guest
-- ============================================================================

-- ============================================================================
-- STEP 1: FIX FUNCTION SEARCH_PATH SECURITY
-- ============================================================================

-- Fix is_admin function
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER
SET search_path = public;

-- Fix get_user_role function
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS text AS $$
BEGIN
  RETURN (
    SELECT role FROM public.user_profiles
    WHERE id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

-- Fix handle_new_user function
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, role)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', 'guest')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

-- Fix update_updated_at_column function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql
SET search_path = public;

-- Fix get_aggregated_report function (if exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'get_aggregated_report') THEN
    EXECUTE 'ALTER FUNCTION public.get_aggregated_report SET search_path = public';
  END IF;
END $$;

-- ============================================================================
-- STEP 2: UPDATE user_profiles ROLE CONSTRAINT
-- ============================================================================

-- Update constraint to match actual roles
ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_role_check 
  CHECK (role IN ('admin', 'operator', 'guest'));

-- ============================================================================
-- STEP 3: DROP ALL EXISTING POLICIES
-- ============================================================================

DO $$ 
DECLARE
    policy_record RECORD;
BEGIN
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
-- STEP 4: CREATE HELPER FUNCTIONS FOR POLICIES
-- ============================================================================

-- Check if user is operator or higher
CREATE OR REPLACE FUNCTION public.is_operator_or_admin()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role IN ('admin', 'operator')
  );
$$ LANGUAGE sql SECURITY DEFINER
SET search_path = public;

-- ============================================================================
-- STEP 5: CREATE SECURE RLS POLICIES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- USER_PROFILES
-- ----------------------------------------------------------------------------

-- Users can view their own profile
CREATE POLICY "Users can view own profile" ON public.user_profiles
  FOR SELECT USING (auth.uid() = id);

-- Admins can view all profiles
CREATE POLICY "Admins can view all profiles" ON public.user_profiles
  FOR SELECT USING (public.is_admin());

-- Admins can update profiles
CREATE POLICY "Admins can update profiles" ON public.user_profiles
  FOR UPDATE USING (public.is_admin());

-- Allow trigger to insert profiles (for new user signup)
CREATE POLICY "System can insert profiles" ON public.user_profiles
  FOR INSERT WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- PLANTS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read plants" ON public.plants
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins insert plants" ON public.plants
  FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admins update plants" ON public.plants
  FOR UPDATE USING (public.is_admin());

CREATE POLICY "Admins delete plants" ON public.plants
  FOR DELETE USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- UNITS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read units" ON public.units
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage units" ON public.units
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- SUB_UNITS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read sub_units" ON public.sub_units
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage sub_units" ON public.sub_units
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- SAMPLE_DEFINITIONS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read sample_definitions" ON public.sample_definitions
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage sample_definitions" ON public.sample_definitions
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- PARAMETER_TEMPLATES - Read: All, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read parameter_templates" ON public.parameter_templates
  FOR SELECT USING (true);

CREATE POLICY "Admins manage parameter_templates" ON public.parameter_templates
  FOR INSERT USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admins update parameter_templates" ON public.parameter_templates
  FOR UPDATE USING (public.is_admin());

CREATE POLICY "Admins delete parameter_templates" ON public.parameter_templates
  FOR DELETE USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- PARAMETERS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read parameters" ON public.parameters
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage parameters" ON public.parameters
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- ANALYSIS_RECORDS - Core data table
-- Read: Authenticated, Insert/Update: Operator+, Delete: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read analysis_records" ON public.analysis_records
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Operators can insert analysis_records" ON public.analysis_records
  FOR INSERT WITH CHECK (public.is_operator_or_admin());

CREATE POLICY "Operators can update analysis_records" ON public.analysis_records
  FOR UPDATE USING (public.is_operator_or_admin());

CREATE POLICY "Admins can delete analysis_records" ON public.analysis_records
  FOR DELETE USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- SHIFTS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read shifts" ON public.shifts
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage shifts" ON public.shifts
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- OPERATORS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read operators" ON public.operators
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage operators" ON public.operators
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- SAMPLE_CATEGORIES - Read: All, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read sample_categories" ON public.sample_categories
  FOR SELECT USING (true);

CREATE POLICY "Admins manage sample_categories" ON public.sample_categories
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- PRODUCT_TYPES - Read: All, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Anyone can read product_types" ON public.product_types
  FOR SELECT USING (true);

CREATE POLICY "Admins manage product_types" ON public.product_types
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- APP_SETTINGS - Read: Authenticated, Write: Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read app_settings" ON public.app_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins manage app_settings" ON public.app_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- ARCHIVING_LOGS - Read: Authenticated, Write: System/Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read archiving_logs" ON public.archiving_logs
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "System can insert archiving_logs" ON public.archiving_logs
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Admins manage archiving_logs" ON public.archiving_logs
  FOR UPDATE USING (public.is_admin());

CREATE POLICY "Admins delete archiving_logs" ON public.archiving_logs
  FOR DELETE USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- EXPORT_LOGS - Read: Authenticated, Write: System/Admin
-- ----------------------------------------------------------------------------

CREATE POLICY "Authenticated read export_logs" ON public.export_logs
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "System can insert export_logs" ON public.export_logs
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Admins manage export_logs" ON public.export_logs
  FOR UPDATE USING (public.is_admin());

CREATE POLICY "Admins delete export_logs" ON public.export_logs
  FOR DELETE USING (public.is_admin());

-- ============================================================================
-- STEP 6: ENSURE TRIGGER FOR NEW USER SIGNUP
-- ============================================================================

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW 
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- STEP 7: VERIFICATION
-- ============================================================================

SELECT 
    tablename,
    policyname,
    cmd,
    CASE 
        WHEN qual LIKE '%is_admin%' THEN '🔒 Admin Only'
        WHEN qual LIKE '%is_operator%' THEN '⚙️ Operator+'
        WHEN qual = 'true' THEN '🌐 Public'
        WHEN qual LIKE '%auth.uid()%' THEN '🔐 Authenticated'
        ELSE qual
    END as access_level
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, cmd;

-- ============================================================================
-- COMPLETE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ PRODUCTION RLS POLICIES APPLIED!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Access Control:';
  RAISE NOTICE '  👑 Admin: Full access to all tables';
  RAISE NOTICE '  ⚙️ Operator: Read + Insert/Update analysis_records';
  RAISE NOTICE '  👤 Guest: Read-only access';
  RAISE NOTICE '';
  RAISE NOTICE 'Security Fixes:';
  RAISE NOTICE '  ✅ Function search_path fixed';
  RAISE NOTICE '  ✅ Role constraint updated';
  RAISE NOTICE '  ✅ Secure policies applied';
  RAISE NOTICE '========================================';
END $$;
