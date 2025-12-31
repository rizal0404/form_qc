-- ============================================================================
-- ABAC: Add 'analyst' role and validation workflow
-- ============================================================================
-- Project: CemLab QC
-- Date: 2025-12-30
-- Description: Adds analyst role with category-based access and validation workflow
-- Rollback: Use rollback_analyst_role.sql
-- ============================================================================

-- ============================================================================
-- STEP 1: UPDATE ROLE CONSTRAINT
-- ============================================================================

-- First, update any existing constraint
ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_role_check 
  CHECK (role IN ('admin', 'operator', 'analyst', 'guest'));

RAISE NOTICE '✅ Step 1: Role constraint updated to include analyst';

-- ============================================================================
-- STEP 2: ADD VALIDATION WORKFLOW COLUMNS TO analysis_records
-- ============================================================================

-- Add entered_by to track who entered the data
ALTER TABLE public.analysis_records 
  ADD COLUMN IF NOT EXISTS entered_by uuid REFERENCES auth.users(id);

-- Add validated_by to track who validated the data
ALTER TABLE public.analysis_records 
  ADD COLUMN IF NOT EXISTS validated_by uuid REFERENCES auth.users(id);

-- Add validation_status with constraint
ALTER TABLE public.analysis_records 
  ADD COLUMN IF NOT EXISTS validation_status text DEFAULT 'none';

-- Add constraint for validation_status if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'analysis_records_validation_status_check'
  ) THEN
    ALTER TABLE public.analysis_records 
      ADD CONSTRAINT analysis_records_validation_status_check 
      CHECK (validation_status IN ('none', 'pending', 'validated', 'rejected'));
  END IF;
END $$;

-- Add validation notes and timestamp
ALTER TABLE public.analysis_records 
  ADD COLUMN IF NOT EXISTS validation_notes text,
  ADD COLUMN IF NOT EXISTS validated_at timestamptz;

-- Create index for faster validation queries
CREATE INDEX IF NOT EXISTS idx_analysis_records_validation_status 
  ON public.analysis_records(validation_status);

CREATE INDEX IF NOT EXISTS idx_analysis_records_entered_by 
  ON public.analysis_records(entered_by);

RAISE NOTICE '✅ Step 2: Validation workflow columns added';

-- ============================================================================
-- STEP 3: CREATE HELPER FUNCTIONS
-- ============================================================================

-- Check if current user is an analyst
CREATE OR REPLACE FUNCTION public.is_analyst()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'analyst'
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Check if user can enter data (admin, operator, or analyst)
CREATE OR REPLACE FUNCTION public.can_entry_data()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role IN ('admin', 'operator', 'analyst')
  );
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Get user's assigned plants from access_rules
CREATE OR REPLACE FUNCTION public.get_user_plants()
RETURNS jsonb AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT COALESCE(access_rules->'plants', '[]'::jsonb)
  INTO result
  FROM public.user_profiles
  WHERE id = auth.uid();
  
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

RAISE NOTICE '✅ Step 3: Helper functions created';

-- ============================================================================
-- STEP 4: UPDATE RLS POLICIES FOR analysis_records
-- ============================================================================

-- Drop old policies
DROP POLICY IF EXISTS "Operators can insert analysis_records" ON public.analysis_records;
DROP POLICY IF EXISTS "Operators can update analysis_records" ON public.analysis_records;

-- Create new policies that include analyst
CREATE POLICY "Data entry users can insert" ON public.analysis_records
  FOR INSERT WITH CHECK (public.can_entry_data());

CREATE POLICY "Data entry users can update" ON public.analysis_records
  FOR UPDATE USING (public.can_entry_data());

RAISE NOTICE '✅ Step 4: RLS policies updated for analyst access';

-- ============================================================================
-- STEP 5: ADD allowed_categories TO user_profiles access_rules
-- ============================================================================
-- No schema change needed - access_rules is already jsonb
-- Categories will be stored as: access_rules.allowed_categories = ['Manual', 'XRF']

RAISE NOTICE '✅ Step 5: No schema change needed for allowed_categories (using existing jsonb)';

-- ============================================================================
-- VERIFICATION
-- ============================================================================

SELECT 
  'Roles' as check_type,
  conname as constraint_name
FROM pg_constraint 
WHERE conname = 'user_profiles_role_check';

SELECT 
  'Columns' as check_type,
  column_name
FROM information_schema.columns 
WHERE table_name = 'analysis_records' 
  AND column_name IN ('entered_by', 'validated_by', 'validation_status', 'validation_notes', 'validated_at');

-- ============================================================================
-- COMPLETE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ ABAC MIGRATION COMPLETE!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Changes Applied:';
  RAISE NOTICE '  👤 New role: analyst';
  RAISE NOTICE '  📋 Validation workflow columns added';
  RAISE NOTICE '  🔧 Helper functions: is_analyst(), can_entry_data()';
  RAISE NOTICE '  🔒 RLS policies updated for analyst access';
  RAISE NOTICE '';
  RAISE NOTICE 'To rollback: Run rollback_analyst_role.sql';
  RAISE NOTICE '========================================';
END $$;
