-- =====================================================
-- NEON DATABASE SETUP FOR CONFIG BACKUP STORAGE
-- =====================================================
-- Run this script in your Neon database to set up
-- the backup tables for configuration data.
--
-- IMPORTANT: Run this BEFORE using backup-config!
-- =====================================================

-- Drop existing tables if they exist
DROP TABLE IF EXISTS plants_backup CASCADE;
DROP TABLE IF EXISTS units_backup CASCADE;
DROP TABLE IF EXISTS sub_units_backup CASCADE;
DROP TABLE IF EXISTS parameter_templates_backup CASCADE;
DROP TABLE IF EXISTS shifts_backup CASCADE;
DROP TABLE IF EXISTS operators_backup CASCADE;
DROP TABLE IF EXISTS sample_categories_backup CASCADE;
DROP TABLE IF EXISTS product_types_backup CASCADE;
DROP TABLE IF EXISTS app_settings_backup CASCADE;
DROP TABLE IF EXISTS user_profiles_backup CASCADE;
DROP TABLE IF EXISTS quality_targets_backup CASCADE;
DROP TABLE IF EXISTS hourly_report_items_backup CASCADE;
DROP TABLE IF EXISTS cement_report_configurations_backup CASCADE;
DROP TABLE IF EXISTS whatsapp_recipients_backup CASCADE;

-- =====================================================
-- STEP 1: Plants Backup
-- =====================================================
CREATE TABLE plants_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 2: Units Backup
-- =====================================================
CREATE TABLE units_backup (
    id UUID PRIMARY KEY,
    plant_id UUID NOT NULL,
    name TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_units_backup_plant ON units_backup(plant_id);

-- =====================================================
-- STEP 3: Sub-Units Backup
-- =====================================================
CREATE TABLE sub_units_backup (
    id UUID PRIMARY KEY,
    unit_id UUID NOT NULL,
    name TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_sub_units_backup_unit ON sub_units_backup(unit_id);

-- =====================================================
-- STEP 4: Parameter Templates Backup
-- =====================================================
CREATE TABLE parameter_templates_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    unit TEXT,
    is_calculated BOOLEAN DEFAULT false,
    formula TEXT,
    category TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 5: Shifts Backup
-- =====================================================
CREATE TABLE shifts_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 6: Operators Backup
-- =====================================================
CREATE TABLE operators_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    employee_code TEXT,
    is_active BOOLEAN DEFAULT true,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 7: Sample Categories Backup
-- =====================================================
CREATE TABLE sample_categories_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 8: Product Types Backup
-- =====================================================
CREATE TABLE product_types_backup (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 9: App Settings Backup
-- =====================================================
CREATE TABLE app_settings_backup (
    key TEXT PRIMARY KEY,
    value TEXT,
    description TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 10: User Profiles Backup
-- =====================================================
CREATE TABLE user_profiles_backup (
    id UUID PRIMARY KEY,
    role TEXT,
    full_name TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 11: Quality Targets Backup
-- =====================================================
CREATE TABLE quality_targets_backup (
    id UUID PRIMARY KEY,
    sample_definition_id UUID,
    parameter_code TEXT,
    target_value NUMERIC,
    min_value NUMERIC,
    max_value NUMERIC,
    target_category TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_qt_backup_sample ON quality_targets_backup(sample_definition_id);

-- =====================================================
-- STEP 12: Hourly Report Items Backup
-- =====================================================
CREATE TABLE hourly_report_items_backup (
    id UUID PRIMARY KEY,
    sample_definition_id UUID,
    parameter_code TEXT,
    display_name TEXT,
    order_index INTEGER DEFAULT 0,
    setpoint NUMERIC,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_hri_backup_sample ON hourly_report_items_backup(sample_definition_id);

-- =====================================================
-- STEP 13: Cement Report Configurations Backup
-- =====================================================
CREATE TABLE cement_report_configurations_backup (
    id UUID PRIMARY KEY,
    unit_id UUID,
    sample_ids UUID[],
    parameter_codes TEXT[],
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 14: WhatsApp Recipients Backup
-- =====================================================
CREATE TABLE whatsapp_recipients_backup (
    id UUID PRIMARY KEY,
    name TEXT,
    phone_number TEXT,
    is_active BOOLEAN DEFAULT true,
    plant_ids UUID[],
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- STEP 15: Backup Metadata Table
-- =====================================================
CREATE TABLE IF NOT EXISTS backup_metadata (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    backup_type TEXT, -- 'config' | 'data' | 'full'
    created_at TIMESTAMPTZ DEFAULT NOW(),
    tables_backed_up TEXT[],
    total_records INT,
    source TEXT DEFAULT 'scheduled' -- 'scheduled' | 'manual' | 'export'
);

-- =====================================================
-- VERIFY SETUP
-- =====================================================
SELECT 
    table_name,
    (SELECT COUNT(*) FROM information_schema.table_constraints 
     WHERE constraint_type = 'PRIMARY KEY' 
     AND table_name = t.table_name) as has_pk
FROM information_schema.tables t
WHERE table_name LIKE '%_backup'
AND table_schema = 'public'
ORDER BY table_name;
