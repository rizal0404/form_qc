-- Migration: Add target_category column to quality_targets table
-- Purpose: Support different quality targets for different categories (standard vs clinker_export)

-- Add target_category column with default value 'standard'
ALTER TABLE quality_targets 
ADD COLUMN IF NOT EXISTS target_category varchar(50) DEFAULT 'standard';

-- Drop the existing unique constraint on parameter_id only
ALTER TABLE quality_targets 
DROP CONSTRAINT IF EXISTS quality_targets_parameter_id_key;

-- Create new unique constraint that includes target_category
-- This allows same parameter to have different targets for different categories
ALTER TABLE quality_targets 
ADD CONSTRAINT quality_targets_parameter_category_unique UNIQUE (parameter_id, target_category);

-- Add a check constraint to ensure valid category values
ALTER TABLE quality_targets 
ADD CONSTRAINT quality_targets_category_check 
CHECK (target_category IN ('standard', 'clinker_export'));

-- Update existing records to explicitly set 'standard' category (for clarity)
UPDATE quality_targets 
SET target_category = 'standard' 
WHERE target_category IS NULL;

-- Add comment for documentation
COMMENT ON COLUMN quality_targets.target_category IS 'Category of quality target: standard (default) or clinker_export (for Clinker Export with different thresholds)';
