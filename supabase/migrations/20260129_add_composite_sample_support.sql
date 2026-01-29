-- Migration: Add composite sample support
-- Description: Add sample_type column to sample_definitions to distinguish hourly vs composite samples

-- Add sample_type column
ALTER TABLE public.sample_definitions 
ADD COLUMN IF NOT EXISTS sample_type text DEFAULT 'hourly' 
CHECK (sample_type IN ('hourly', 'composite'));

-- Add index for efficient filtering
CREATE INDEX IF NOT EXISTS idx_sample_definitions_sample_type 
ON public.sample_definitions(sample_type);

-- Add comment for documentation
COMMENT ON COLUMN public.sample_definitions.sample_type IS 'Type of sample: hourly (regular interval sampling) or composite (24h aggregated daily sampling for XRD/XRF analysis)';
