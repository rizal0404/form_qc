-- Migration: Add Quality Targets Table
-- Purpose: Store min/max quality target thresholds for parameters to calculate QAF

-- Create the quality_targets table
CREATE TABLE IF NOT EXISTS quality_targets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    parameter_id uuid REFERENCES analysis_parameters(id) ON DELETE CASCADE,
    min_value numeric,
    max_value numeric,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    UNIQUE(parameter_id)
);

-- Enable RLS
ALTER TABLE quality_targets ENABLE ROW LEVEL SECURITY;

-- Allow read for all authenticated users
CREATE POLICY "Allow read for authenticated users" ON quality_targets
    FOR SELECT TO authenticated USING (true);

-- Allow insert for admins
CREATE POLICY "Allow insert for admins" ON quality_targets
    FOR INSERT TO authenticated WITH CHECK (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Allow update for admins
CREATE POLICY "Allow update for admins" ON quality_targets
    FOR UPDATE TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Allow delete for admins
CREATE POLICY "Allow delete for admins" ON quality_targets
    FOR DELETE TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Create trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_quality_targets_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER quality_targets_updated_at
    BEFORE UPDATE ON quality_targets
    FOR EACH ROW
    EXECUTE FUNCTION update_quality_targets_updated_at();
