-- ============================================================================
-- ROLLBACK: Remove analyst role and validation workflow
-- ============================================================================
-- Project: CemLab QC
-- Date: 2025-12-30
-- Description: Rollback script for add_analyst_role_abac.sql
-- ============================================================================

-- ============================================================================
-- STEP 1: RESTORE ORIGINAL RLS POLICIES
-- ============================================================================

-- Drop new policies
DROP POLICY IF EXISTS "Data entry users can insert" ON public.analysis_records;
DROP POLICY IF EXISTS "Data entry users can update" ON public.analysis_records;

-- Restore original policies
CREATE POLICY "Operators can insert analysis_records" ON public.analysis_records
  FOR INSERT WITH CHECK (public.is_operator_or_admin());

CREATE POLICY "Operators can update analysis_records" ON public.analysis_records
  FOR UPDATE USING (public.is_operator_or_admin());

RAISE NOTICE '✅ Step 1: RLS policies restored';

-- ============================================================================
-- STEP 2: REMOVE HELPER FUNCTIONS
-- ============================================================================

DROP FUNCTION IF EXISTS public.is_analyst();
DROP FUNCTION IF EXISTS public.can_entry_data();
DROP FUNCTION IF EXISTS public.get_user_plants();

RAISE NOTICE '✅ Step 2: Helper functions removed';

-- ============================================================================
-- STEP 3: REMOVE VALIDATION COLUMNS
-- ============================================================================

-- Drop indexes first
DROP INDEX IF EXISTS idx_analysis_records_validation_status;
DROP INDEX IF EXISTS idx_analysis_records_entered_by;

-- Drop constraint
ALTER TABLE public.analysis_records 
  DROP CONSTRAINT IF EXISTS analysis_records_validation_status_check;

-- Drop columns
ALTER TABLE public.analysis_records 
  DROP COLUMN IF EXISTS entered_by,
  DROP COLUMN IF EXISTS validated_by,
  DROP COLUMN IF EXISTS validation_status,
  DROP COLUMN IF EXISTS validation_notes,
  DROP COLUMN IF EXISTS validated_at;

RAISE NOTICE '✅ Step 3: Validation columns removed';

-- ============================================================================
-- STEP 4: RESTORE ORIGINAL ROLE CONSTRAINT
-- ============================================================================

-- Update any analyst users to guest before removing the role option
UPDATE public.user_profiles 
SET role = 'guest' 
WHERE role = 'analyst';

-- Restore original constraint
ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_role_check 
  CHECK (role IN ('admin', 'operator', 'guest'));

RAISE NOTICE '✅ Step 4: Role constraint restored (analysts converted to guests)';

-- ============================================================================
-- COMPLETE
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE '✅ ROLLBACK COMPLETE!';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Changes Reverted:';
  RAISE NOTICE '  👤 Analyst role removed (converted to guest)';
  RAISE NOTICE '  📋 Validation workflow columns removed';
  RAISE NOTICE '  🔧 Helper functions removed';
  RAISE NOTICE '  🔒 RLS policies restored to original';
  RAISE NOTICE '========================================';
END $$;
