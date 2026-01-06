-- =====================================================
-- NEON DATABASE SETUP FOR REDUNDANT BACKUP STORAGE
-- =====================================================
-- Run this script in your Neon database to set up
-- the backup tables for redundant storage.
--
-- IMPORTANT: Run this BEFORE using the replicator!
-- =====================================================

-- STEP 1: Handle existing archive table
-- =====================================================

-- Drop old table if exists and recreate with proper constraints
DROP TABLE IF EXISTS analysis_records_archive CASCADE;
DROP TABLE IF EXISTS analysis_records_backup CASCADE;
DROP TABLE IF EXISTS sample_definitions_backup CASCADE;
DROP TABLE IF EXISTS parameters_backup CASCADE;

-- STEP 2: Create analysis_records_backup
-- =====================================================
CREATE TABLE analysis_records_backup (
    id UUID PRIMARY KEY,
    sample_definition_id UUID NOT NULL,
    scheduled_time TIMESTAMPTZ NOT NULL,
    collected_time TIMESTAMPTZ,
    status TEXT,
    shift TEXT,
    operator TEXT,
    values JSONB,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_arb_sample_time ON analysis_records_backup (sample_definition_id, scheduled_time);

-- STEP 3: Create sample_definitions_backup
-- =====================================================
CREATE TABLE sample_definitions_backup (
    id UUID PRIMARY KEY,
    sub_unit_id UUID NOT NULL,
    name TEXT NOT NULL,
    category TEXT,
    product_type TEXT,
    schedule_interval_hours INTEGER DEFAULT 1,
    is_active BOOLEAN DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- STEP 4: Create parameters_backup
-- =====================================================
CREATE TABLE parameters_backup (
    id UUID PRIMARY KEY,
    sample_definition_id UUID NOT NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    unit TEXT,
    is_calculated BOOLEAN DEFAULT false,
    formula TEXT,
    order_index INTEGER DEFAULT 0,
    min_valid NUMERIC,
    max_valid NUMERIC,
    is_displayed_on_card BOOLEAN DEFAULT false,
    parameter_type TEXT DEFAULT 'analysis',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pb_sample ON parameters_backup (sample_definition_id);

-- STEP 5: Verify setup
-- =====================================================
SELECT 
    table_name,
    (SELECT COUNT(*) FROM information_schema.table_constraints 
     WHERE constraint_type = 'PRIMARY KEY' 
     AND table_name = t.table_name) as has_pk
FROM information_schema.tables t
WHERE table_name IN ('analysis_records_backup', 'sample_definitions_backup', 'parameters_backup')
AND table_schema = 'public';
