-- ============================================================================
-- Add category column to parameters table for ABAC
-- ============================================================================
-- Project: CemLab QC
-- Date: 2025-12-30
-- Description: Adds category column to parameters and updates existing data
-- ============================================================================

-- Step 1: Add category column if not exists
ALTER TABLE public.parameters 
  ADD COLUMN IF NOT EXISTS category text;

-- Step 2: Update existing parameters with category from templates (if matching by code)
UPDATE public.parameters p
SET category = t.category
FROM public.parameter_templates t
WHERE p.code = t.code AND p.category IS NULL;

-- Step 3: For parameters without matching template, infer category from properties
-- Calculated parameters -> 'Calculated'
-- Production parameters -> 'Production'  
-- Others -> 'Manual'
UPDATE public.parameters
SET category = CASE
    WHEN is_calculated = true THEN 'Calculated'
    WHEN parameter_type = 'production_input' THEN 'Production'
    WHEN parameter_type = 'production_calculated' THEN 'Calculated'
    ELSE 'Manual'
END
WHERE category IS NULL;

-- Verification
SELECT 
    category, 
    COUNT(*) as count 
FROM public.parameters 
GROUP BY category 
ORDER BY category;

DO $$
BEGIN
  RAISE NOTICE '✅ Parameters category column added and populated!';
  RAISE NOTICE 'ABAC will now work for analyst role restrictions.';
END $$;
