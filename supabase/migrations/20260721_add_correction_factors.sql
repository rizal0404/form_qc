-- ============================================================================
-- CORRECTION FACTORS TABLE
-- Stores correction factor config per parameter for display-time adjustment.
-- ============================================================================

CREATE TABLE IF NOT EXISTS correction_factors (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  parameter_id UUID NOT NULL REFERENCES parameters(id) ON DELETE CASCADE,

  -- Correction config
  correction_value NUMERIC NOT NULL DEFAULT 0,
  correction_type TEXT NOT NULL DEFAULT 'additive' CHECK (correction_type IN ('additive', 'multiplicative')),
  is_active BOOLEAN NOT NULL DEFAULT true,

  -- Conditional application (optional)
  condition_enabled BOOLEAN NOT NULL DEFAULT false,
  condition_operator TEXT CHECK (condition_operator IN ('>', '<', '>=', '<=', '=', '!=')),
  condition_value NUMERIC,

  -- Metadata
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),

  -- One correction factor per parameter
  CONSTRAINT uq_correction_factor_parameter UNIQUE (parameter_id)
);

-- Index for fast lookup by parameter_id
CREATE INDEX IF NOT EXISTS idx_correction_factors_parameter ON correction_factors(parameter_id);

-- Enable RLS
ALTER TABLE correction_factors ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Read: all authenticated users can read correction factors
CREATE POLICY "correction_factors_select_authenticated"
  ON correction_factors FOR SELECT
  TO authenticated
  USING (true);

-- Insert: admin and manager only
CREATE POLICY "correction_factors_insert_admin_manager"
  ON correction_factors FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('admin', 'manager')
    )
  );

-- Update: admin and manager only
CREATE POLICY "correction_factors_update_admin_manager"
  ON correction_factors FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('admin', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('admin', 'manager')
    )
  );

-- Delete: admin and manager only
CREATE POLICY "correction_factors_delete_admin_manager"
  ON correction_factors FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role IN ('admin', 'manager')
    )
  );

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_correction_factors_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_correction_factors_updated_at
  BEFORE UPDATE ON correction_factors
  FOR EACH ROW
  EXECUTE FUNCTION update_correction_factors_updated_at();
