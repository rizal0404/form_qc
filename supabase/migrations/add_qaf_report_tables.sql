-- ============================================================================
-- QAF REPORT — DATABASE TABLES
-- ============================================================================
-- Migration: add_qaf_report_tables
-- Description: Tables for QAF (Quality Assurance Factor) Report feature
-- ============================================================================

-- 1. qaf_business_units: Unit Kerja for grouping QAF reports
CREATE TABLE IF NOT EXISTS qaf_business_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,                  -- e.g. "RKC 4", "CM 23", "Unit Tambang"
    target_qaf NUMERIC DEFAULT 90,      -- Target QAF for Fulfillment calculation (%)
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. qaf_unit_samples: Mapping sample_definitions to business units
CREATE TABLE IF NOT EXISTS qaf_unit_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_unit_id UUID NOT NULL REFERENCES qaf_business_units(id) ON DELETE CASCADE,
    sample_definition_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(business_unit_id, sample_definition_id)
);

CREATE INDEX IF NOT EXISTS idx_qaf_unit_samples_unit ON qaf_unit_samples(business_unit_id);

-- 3. qaf_attribute_targets: QAF-specific quality targets per sample-parameter
CREATE TABLE IF NOT EXISTS qaf_attribute_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_definition_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    parameter_code TEXT NOT NULL,         -- e.g. "Blaine", "R90", "LSF"
    parameter_name TEXT,                  -- Display name
    min_value NUMERIC,                    -- Lower bound (null = no lower bound)
    max_value NUMERIC,                    -- Upper bound (null = no upper bound)
    target_description TEXT,              -- e.g. "≥ 58", "≤ 14%", "+- 0.70%"
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(sample_definition_id, parameter_code)
);

CREATE INDEX IF NOT EXISTS idx_qaf_attr_targets_sample ON qaf_attribute_targets(sample_definition_id);

-- 4. qaf_production_tonnage: Monthly production tonnage input
CREATE TABLE IF NOT EXISTS qaf_production_tonnage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_definition_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    year INT NOT NULL,
    month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
    tonnage NUMERIC NOT NULL DEFAULT 0,
    entered_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(sample_definition_id, year, month)
);

CREATE INDEX IF NOT EXISTS idx_qaf_tonnage_sample_period ON qaf_production_tonnage(sample_definition_id, year, month);

-- Auto-updated_at triggers
CREATE TRIGGER update_qaf_business_units_updated_at
    BEFORE UPDATE ON qaf_business_units
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_qaf_attribute_targets_updated_at
    BEFORE UPDATE ON qaf_attribute_targets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_qaf_production_tonnage_updated_at
    BEFORE UPDATE ON qaf_production_tonnage
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
