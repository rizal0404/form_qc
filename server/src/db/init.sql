-- ============================================================================
-- CEMLAB QC — CONSOLIDATED DATABASE SCHEMA (init.sql)
-- ============================================================================
-- Consolidated from 49 Supabase migration files.
-- For local PostgreSQL deployment (no RLS, no auth.users dependency).
-- Run this once to initialize the database:
--   psql -U cemlab -d cemlab_qc -f init.sql
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- ============================================================================
-- 1. AUTENTIKASI (replaces Supabase Auth)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_profiles (
    id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'guest'
        CHECK (role IN ('admin', 'manager', 'analyst', 'operator', 'viewer', 'guest')),
    access_rules JSONB DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'suspended', 'deactivated')),
    permission_version BIGINT NOT NULL DEFAULT 1 CHECK (permission_version > 0),
    avatar_url TEXT,
    last_sign_in_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION smart_assistant_bump_permission_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.access_rules IS DISTINCT FROM OLD.access_rules THEN
        NEW.permission_version := OLD.permission_version + 1;
    ELSE
        NEW.permission_version := OLD.permission_version;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS smart_assistant_permission_version_trigger ON user_profiles;
CREATE TRIGGER smart_assistant_permission_version_trigger
BEFORE UPDATE ON user_profiles
FOR EACH ROW EXECUTE FUNCTION smart_assistant_bump_permission_version();

CREATE TABLE IF NOT EXISTS user_login_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    signed_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address TEXT,
    user_agent TEXT,
    provider TEXT DEFAULT 'email',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_history_user_id ON user_login_history(user_id);
CREATE INDEX IF NOT EXISTS idx_login_history_signed_in_at ON user_login_history(signed_in_at DESC);

CREATE TABLE IF NOT EXISTS security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    metadata JSONB DEFAULT '{}',
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_actor ON security_audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_action ON security_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_security_audit_created_at ON security_audit_logs(created_at DESC);

-- ============================================================================
-- 2. STRUKTUR ORGANISASI
-- ============================================================================

CREATE TABLE IF NOT EXISTS plants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sub_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT,
    code TEXT,
    start_time TEXT,
    end_time TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operators (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    employee_code TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_shift_assignments (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_shift_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    shift_id UUID NOT NULL REFERENCES shifts(id) ON DELETE RESTRICT,
    selection_mode TEXT NOT NULL CHECK (selection_mode IN ('auto', 'manual')),
    operator_name TEXT NOT NULL,
    analyst_1_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    analyst_1_name TEXT,
    analyst_2_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    analyst_2_name TEXT,
    other_team_member TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_shift_sessions_user_id
    ON user_shift_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sample_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 3. DEFINISI SAMPEL & PARAMETER
-- ============================================================================

CREATE TABLE IF NOT EXISTS sample_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_unit_id UUID REFERENCES sub_units(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT,
    product_type TEXT,
    schedule_interval_hours INT,
    schedule_start_time TEXT,          -- e.g. "02:00"
    is_active BOOLEAN DEFAULT true,
    display_order INT DEFAULT 0,
    sample_type TEXT DEFAULT 'hourly', -- 'hourly' or 'composite'
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parameters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_definition_id UUID REFERENCES sample_definitions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    unit TEXT,
    is_calculated BOOLEAN DEFAULT false,
    formula TEXT,
    order_index INT DEFAULT 0,
    min_valid FLOAT,
    max_valid FLOAT,
    is_displayed_on_card BOOLEAN DEFAULT false,
    parameter_type TEXT DEFAULT 'quality',  -- 'quality', 'production', 'direction'
    category TEXT,
    spreadsheetview_order INT,
    is_visible_in_spreadsheet BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parameter_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT UNIQUE,
    unit TEXT,
    is_calculated BOOLEAN DEFAULT false,
    formula TEXT,
    category TEXT DEFAULT 'Manual',
    main_category TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 4. DATA ANALISIS
-- ============================================================================

CREATE TABLE IF NOT EXISTS analysis_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_definition_id UUID REFERENCES sample_definitions(id) ON DELETE CASCADE,
    scheduled_time TIMESTAMPTZ,
    collected_time TIMESTAMPTZ,
    status TEXT DEFAULT 'scheduled',
    shift TEXT,
    operator TEXT,
    values JSONB DEFAULT '{}',
    production_values JSONB DEFAULT '{}',
    direction_values JSONB DEFAULT '{}',
    notes TEXT,
    entered_by UUID REFERENCES users(id),
    validation_status TEXT DEFAULT 'none',  -- 'none', 'pending', 'validated', 'rejected'
    validated_by UUID REFERENCES users(id),
    validation_notes TEXT,
    validated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_records_sample_time
    ON analysis_records(sample_definition_id, scheduled_time DESC);
CREATE INDEX IF NOT EXISTS idx_records_scheduled_time
    ON analysis_records(scheduled_time DESC);
CREATE INDEX IF NOT EXISTS idx_records_validation_status
    ON analysis_records(validation_status);

-- ============================================================================
-- 5. TARGET KUALITAS
-- ============================================================================

CREATE TABLE IF NOT EXISTS quality_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parameter_id UUID REFERENCES parameters(id) ON DELETE CASCADE,
    min_value NUMERIC,
    max_value NUMERIC,
    target_category VARCHAR(50) DEFAULT 'standard',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(parameter_id, target_category)
);

-- ============================================================================
-- 6. PENGATURAN SISTEM
-- ============================================================================

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Default settings
INSERT INTO app_settings (key, value) VALUES
    ('retention_days', '30'),
    ('timezone', 'Asia/Makassar'),
    ('day_changeover_time', '00:00'),
    ('data_entry_active', 'true'),
    ('last_backup_sync', NULL)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS backup_sync_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status TEXT,
    records_moved INT DEFAULT 0,
    records_deleted INT DEFAULT 0,
    message TEXT,
    duration_ms INT,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS export_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    export_type TEXT,
    status TEXT,
    file_name TEXT,
    records_exported INT DEFAULT 0,
    message TEXT,
    target_date DATE,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS export_run_locks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    export_type TEXT UNIQUE NOT NULL,
    locked_at TIMESTAMPTZ DEFAULT NOW(),
    locked_by TEXT
);

-- ============================================================================
-- 7. LAPORAN HOURLY & WHATSAPP
-- ============================================================================

CREATE TABLE IF NOT EXISTS hourly_report_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hourly_report_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID REFERENCES hourly_report_templates(id) ON DELETE CASCADE,
    sample_id UUID REFERENCES sample_definitions(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    section_header TEXT,
    order_index INT NOT NULL,
    parameters TEXT[],          -- Array of parameter codes
    parameter_labels TEXT,
    show_estimasi_indeks BOOLEAN DEFAULT false,
    show_setpoint BOOLEAN DEFAULT false,
    setpoint_parameters TEXT[],
    setpoint_labels TEXT,
    show_stddev BOOLEAN DEFAULT false,
    stddev_parameters TEXT[],
    stddev_labels TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lims_hourly_recipients (
    id SERIAL PRIMARY KEY,
    phone_e164 TEXT NOT NULL,
    description TEXT,
    plant_ids UUID[],
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wuzapi_webhook_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT,
    payload JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 8. LAPORAN EXECUTIVE
-- ============================================================================

CREATE TABLE IF NOT EXISTS executive_report_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
    section TEXT,
    sample_id UUID REFERENCES sample_definitions(id),
    display_name TEXT,
    display_order INT DEFAULT 0,
    parameters JSONB DEFAULT '[]',
    chart_parameter_ids UUID[] DEFAULT '{}',
    summary_parameter_ids UUID[] DEFAULT '{}',
    qaf_parameter_ids UUID[] DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS executive_report_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE,
    report_date DATE,
    section TEXT,
    shift TEXT,
    plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
    content TEXT,
    author TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 9. SILO & DUST DESTINATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS silo_destinations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    silo_type TEXT,           -- 'cement' or 'rawmeal'
    is_active BOOLEAN DEFAULT true,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dust_destinations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 10. MOISTURE BLOCK CONFIG
-- ============================================================================

CREATE TABLE IF NOT EXISTS moisture_block_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    block_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    material_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    display_label VARCHAR(50) NOT NULL,
    display_order INT DEFAULT 0,
    block_display_label VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(block_sample_id, material_sample_id)
);

CREATE INDEX IF NOT EXISTS idx_moisture_block_materials_block
    ON moisture_block_materials(block_sample_id);

-- ============================================================================
-- 11. SAMPEL KONTROL
-- ============================================================================

CREATE TABLE IF NOT EXISTS control_sample_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID REFERENCES plants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    category TEXT,
    is_active BOOLEAN DEFAULT true,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS control_sample_parameters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id UUID NOT NULL REFERENCES control_sample_types(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    unit TEXT,
    is_active BOOLEAN DEFAULT true,
    order_index INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS control_sample_true_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id UUID NOT NULL REFERENCES control_sample_types(id) ON DELETE CASCADE,
    effective_date DATE NOT NULL,
    end_date DATE,
    values JSONB DEFAULT '{}',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS control_sample_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id UUID NOT NULL REFERENCES control_sample_types(id) ON DELETE CASCADE,
    analysis_date DATE NOT NULL,
    values JSONB DEFAULT '{}',
    true_value_id UUID REFERENCES control_sample_true_values(id),
    analyst TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(control_sample_type_id, analysis_date)
);

CREATE TABLE IF NOT EXISTS control_sample_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id UUID NOT NULL REFERENCES control_sample_types(id) ON DELETE CASCADE,
    parameter_code TEXT NOT NULL,
    lower_limit NUMERIC,
    upper_limit NUMERIC,
    precision_multiplier NUMERIC DEFAULT 3,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(control_sample_type_id, parameter_code)
);

CREATE INDEX IF NOT EXISTS idx_cs_records_type_date
    ON control_sample_records(control_sample_type_id, analysis_date);
CREATE INDEX IF NOT EXISTS idx_cs_config_type
    ON control_sample_config(control_sample_type_id);

-- ============================================================================
-- 12. ABNORMALITY
-- ============================================================================

CREATE TABLE IF NOT EXISTS abnormality_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    description TEXT,
    color TEXT DEFAULT '#ef4444',
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default abnormality categories
INSERT INTO abnormality_categories (name, code, description, color, display_order) VALUES
    ('Start-Stop', 'START_STOP', 'Frekuensi dan durasi berhentinya unit produksi', '#f97316', 1),
    ('Outlier', 'OUTLIER_PCT', 'Persentase outlier dari control sample', '#eab308', 2),
    ('Out of Spec', 'OUT_OF_SPEC', 'Nilai analisis di luar batas valid parameter', '#dc2626', 3),
    ('Catatan Abnormalitas', 'NOTES', 'Abnormalitas yang dicatat dalam notes analysis_records', '#8b5cf6', 4)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS abnormality_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_category TEXT NOT NULL,     -- 'Rawmeal', 'Clinker', 'Cement', 'All'
    kategori TEXT NOT NULL,
    sub_kategori TEXT NOT NULL DEFAULT '',
    abnormal_desc TEXT NOT NULL,
    is_active BOOLEAN DEFAULT true,
    display_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(sample_category, kategori, sub_kategori, abnormal_desc)
);

CREATE TABLE IF NOT EXISTS analysis_abnormalities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_record_id UUID NOT NULL REFERENCES analysis_records(id) ON DELETE CASCADE,
    abnormality_record_id UUID NOT NULL REFERENCES abnormality_records(id) ON DELETE CASCADE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analysis_abnormalities_record
    ON analysis_abnormalities(analysis_record_id);
CREATE INDEX IF NOT EXISTS idx_abnormality_records_category
    ON abnormality_records(sample_category);

CREATE TABLE IF NOT EXISTS abnormality_spider_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id UUID NOT NULL,
    parameter_code TEXT NOT NULL,
    parameter_name TEXT,
    weight NUMERIC DEFAULT 1,
    target_value NUMERIC,
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    quality_parameters JSONB DEFAULT '[]',
    target_per_day NUMERIC,
    min_qaf NUMERIC,
    max_stddev NUMERIC,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS abnormality_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT,
    entity_id UUID,
    log_type TEXT,
    data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 13. REPORT KONFIGURASI LAINNYA
-- ============================================================================

CREATE TABLE IF NOT EXISTS cement_report_conf (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    hidden_param_codes TEXT[] DEFAULT '{}',
    moisture_sample_ids TEXT[] DEFAULT '{}',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES users(id),
    UNIQUE(sample_id)
);

CREATE TABLE IF NOT EXISTS lab_results (
    id BIGSERIAL PRIMARY KEY,
    date DATE NOT NULL,
    day INT,
    unit TEXT NOT NULL,
    parameter_uji TEXT NOT NULL,
    value NUMERIC,
    source_file TEXT,
    imported_at TIMESTAMPTZ DEFAULT NOW(),
    batch_id UUID
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lab_results
    ON lab_results(date, unit, parameter_uji);

-- ============================================================================
-- 14. EVALUASI MUTU SEMEN
-- ============================================================================

CREATE TABLE IF NOT EXISTS cement_evaluation_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cement_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    qa_unit TEXT NOT NULL CHECK (btrim(qa_unit) <> ''),
    xrd_sample_id UUID REFERENCES sample_definitions(id) ON DELETE RESTRICT,
    timezone_override TEXT,
    xrd_lag_method TEXT NOT NULL DEFAULT 'CANDIDATE_WINDOW'
        CHECK (xrd_lag_method IN ('NONE', 'CANDIDATE_WINDOW', 'WEIGHTED_WINDOW', 'MASS_BALANCE')),
    xrd_lag_config JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(xrd_lag_config) = 'object'),
    is_active BOOLEAN NOT NULL DEFAULT true,
    effective_from DATE NOT NULL,
    effective_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_profiles_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_profiles_xrd_source_check
        CHECK (
            (xrd_lag_method = 'NONE' AND xrd_sample_id IS NULL)
            OR (xrd_lag_method <> 'NONE' AND xrd_sample_id IS NOT NULL)
        ),
    CONSTRAINT cement_evaluation_profiles_no_active_overlap
        EXCLUDE USING gist (
            cement_sample_id WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (is_active)
);

CREATE TABLE IF NOT EXISTS cement_evaluation_parameter_map (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES cement_evaluation_profiles(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL
        CHECK (source_type IN ('CEMENT_QC', 'CEMENT_QA', 'FEEDER', 'XRD', 'PSD')),
    source_role TEXT NOT NULL
        CHECK (source_role IN ('CEMENT', 'CLINKER', 'GYPSUM', 'LIMESTONE', 'TRASS', 'CKD', 'FLY_ASH', 'UNKNOWN')),
    source_sample_id UUID REFERENCES sample_definitions(id) ON DELETE RESTRICT,
    source_field TEXT NOT NULL
        CHECK (source_field IN ('values', 'production_values', 'lab_results', 'psd_metrics', 'result_sizes')),
    source_parameter TEXT NOT NULL CHECK (btrim(source_parameter) <> ''),
    canonical_code TEXT NOT NULL CHECK (btrim(canonical_code) <> ''),
    display_name TEXT NOT NULL CHECK (btrim(display_name) <> ''),
    unit TEXT,
    conversion_factor NUMERIC NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
    aggregation_method TEXT NOT NULL DEFAULT 'MEAN'
        CHECK (aggregation_method IN ('MEAN', 'LAST', 'SUM', 'MIN', 'MAX')),
    valid_min NUMERIC,
    valid_max NUMERIC,
    include_zero BOOLEAN NOT NULL DEFAULT true,
    is_active BOOLEAN NOT NULL DEFAULT true,
    effective_from DATE NOT NULL,
    effective_to DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_parameter_map_source_sample_check
        CHECK (
            (source_type = 'CEMENT_QA' AND source_sample_id IS NULL AND source_field = 'lab_results')
            OR (
                source_type = 'PSD'
                AND source_sample_id IS NOT NULL
                AND source_field IN ('psd_metrics', 'result_sizes')
            )
            OR (
                source_type NOT IN ('CEMENT_QA', 'PSD')
                AND source_sample_id IS NOT NULL
                AND source_field IN ('values', 'production_values')
            )
        ),
    CONSTRAINT cement_evaluation_parameter_map_valid_range_check
        CHECK (valid_min IS NULL OR valid_max IS NULL OR valid_min <= valid_max),
    CONSTRAINT cement_evaluation_parameter_map_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_parameter_map_no_active_overlap
        EXCLUDE USING gist (
            profile_id WITH =,
            source_type WITH =,
            source_role WITH =,
            source_field WITH =,
            source_parameter WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (is_active)
);

CREATE TABLE IF NOT EXISTS cement_evaluation_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cement_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE CASCADE,
    canonical_code TEXT NOT NULL CHECK (btrim(canonical_code) <> ''),
    min_value NUMERIC,
    max_value NUMERIC,
    nominal_value NUMERIC,
    warn_min NUMERIC,
    warn_max NUMERIC,
    unit TEXT NOT NULL CHECK (btrim(unit) <> ''),
    effective_from DATE NOT NULL,
    effective_to DATE,
    specification_ref TEXT NOT NULL CHECK (btrim(specification_ref) <> ''),
    approval_status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (approval_status IN ('DRAFT', 'APPROVED', 'RETIRED')),
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT cement_evaluation_targets_has_reference_value_check
        CHECK (min_value IS NOT NULL OR max_value IS NOT NULL OR nominal_value IS NOT NULL),
    CONSTRAINT cement_evaluation_targets_range_check
        CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
    CONSTRAINT cement_evaluation_targets_warn_range_check
        CHECK (warn_min IS NULL OR warn_max IS NULL OR warn_min <= warn_max),
    CONSTRAINT cement_evaluation_targets_effective_dates_check
        CHECK (effective_to IS NULL OR effective_to >= effective_from),
    CONSTRAINT cement_evaluation_targets_approval_check
        CHECK (approval_status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT cement_evaluation_targets_no_approved_overlap
        EXCLUDE USING gist (
            cement_sample_id WITH =,
            canonical_code WITH =,
            daterange(effective_from, effective_to, '[]') WITH &&
        )
        WHERE (approval_status = 'APPROVED')
);

CREATE INDEX IF NOT EXISTS idx_cement_evaluation_profiles_sample
    ON cement_evaluation_profiles(cement_sample_id, effective_from);
CREATE INDEX IF NOT EXISTS idx_cement_evaluation_parameter_map_profile
    ON cement_evaluation_parameter_map(profile_id, canonical_code);
CREATE INDEX IF NOT EXISTS idx_cement_evaluation_parameter_map_source
    ON cement_evaluation_parameter_map(source_sample_id, source_type, source_role, source_field, source_parameter);
CREATE INDEX IF NOT EXISTS idx_cement_evaluation_targets_lookup
    ON cement_evaluation_targets(cement_sample_id, canonical_code, effective_from)
    WHERE approval_status = 'APPROVED';

-- ============================================================================
-- 15. PSD CEMENT ANALYSIS
-- ============================================================================

CREATE OR REPLACE FUNCTION is_valid_psd_result_sizes(payload JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    WITH expected(size_key) AS (
        VALUES
            ('0.1'), ('0.2'), ('0.3'), ('0.4'), ('0.5'), ('0.6'),
            ('0.7'), ('0.8'), ('1'), ('1.5'), ('2'), ('2.5'),
            ('3'), ('3.5'), ('4'), ('4.5'), ('5'), ('7'), ('8'),
            ('10'), ('15'), ('20'), ('25'), ('30'), ('35'), ('45'),
            ('50'), ('55'), ('60'), ('75'), ('90'), ('100'), ('125'),
            ('150'), ('180'), ('200'), ('205'), ('210'), ('215'),
            ('220'), ('225'), ('250')
    ),
    actual AS (
        SELECT entry.key AS size_key, entry.value
        FROM jsonb_each(
            CASE
                WHEN jsonb_typeof(payload) = 'object' THEN payload
                ELSE '{}'::JSONB
            END
        ) AS entry
    ),
    numeric_values AS (
        SELECT
            size_key,
            jsonb_typeof(value) AS value_type,
            CASE
                WHEN jsonb_typeof(value) = 'number'
                THEN (value #>> '{}')::NUMERIC
                ELSE NULL
            END AS numeric_value
        FROM actual
    )
    SELECT
        jsonb_typeof(payload) = 'object'
        AND (SELECT count(*) FROM actual) = 42
        AND NOT EXISTS (
            SELECT size_key FROM expected
            EXCEPT
            SELECT size_key FROM actual
        )
        AND NOT EXISTS (
            SELECT size_key FROM actual
            EXCEPT
            SELECT size_key FROM expected
        )
        AND NOT EXISTS (
            SELECT 1
            FROM numeric_values
            WHERE value_type <> 'number'
               OR numeric_value < 0
               OR numeric_value > 100
        )
        AND COALESCE(
            (SELECT sum(numeric_value) FROM numeric_values),
            0
        ) BETWEEN 99.5 AND 100.5;
$$;

CREATE OR REPLACE FUNCTION are_finite_psd_numerics(input_values NUMERIC[])
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT NOT EXISTS (
        SELECT 1
        FROM unnest(input_values) AS input_value
        WHERE input_value IS NOT NULL
          AND input_value::TEXT IN ('NaN', 'Infinity', '-Infinity')
    );
$$;

CREATE TABLE IF NOT EXISTS psd_cement_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_manifest_id TEXT NOT NULL CHECK (btrim(external_manifest_id) <> ''),
    manifest_hash TEXT NOT NULL UNIQUE
        CHECK (manifest_hash ~ '^[0-9a-f]{64}$'),
    source_workbook_name TEXT NOT NULL CHECK (btrim(source_workbook_name) <> ''),
    source_file_sha256 TEXT NOT NULL UNIQUE
        CHECK (source_file_sha256 ~ '^[0-9a-f]{64}$'),
    period_year SMALLINT NOT NULL CHECK (period_year BETWEEN 2000 AND 2100),
    period_month SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    timezone TEXT NOT NULL CHECK (btrim(timezone) <> ''),
    mapping_evidence JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(mapping_evidence) = 'array'),
    review_manifest JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(review_manifest) = 'object'),
    status TEXT NOT NULL DEFAULT 'COMMITTED'
        CHECK (status IN ('COMMITTED', 'RETIRED')),
    inserted_count INTEGER NOT NULL DEFAULT 0 CHECK (inserted_count >= 0),
    skipped_count INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
    superseded_count INTEGER NOT NULL DEFAULT 0 CHECK (superseded_count >= 0),
    reviewed_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reviewed_at TIMESTAMPTZ NOT NULL,
    committed_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    committed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS psd_cements_analysis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_batch_id UUID NOT NULL
        REFERENCES psd_cement_import_batches(id) ON DELETE RESTRICT,
    cement_sample_id UUID NOT NULL
        REFERENCES sample_definitions(id) ON DELETE RESTRICT,
    sample_date DATE NOT NULL,
    source_day SMALLINT NOT NULL,
    source_sample_name TEXT NOT NULL CHECK (btrim(source_sample_name) <> ''),
    normalized_sample_name TEXT,
    source_sheet_name TEXT NOT NULL CHECK (btrim(source_sheet_name) <> ''),
    source_excel_row SMALLINT NOT NULL CHECK (source_excel_row BETWEEN 2 AND 32767),
    source_workbook_name TEXT NOT NULL CHECK (btrim(source_workbook_name) <> ''),
    source_file_sha256 TEXT NOT NULL CHECK (source_file_sha256 ~ '^[0-9a-f]{64}$'),
    record_hash TEXT NOT NULL CHECK (record_hash ~ '^[0-9a-f]{64}$'),
    validation_issues JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(validation_issues) = 'array'),
    source_kt_3d NUMERIC,
    source_kt_7d NUMERIC,
    source_kt_28d NUMERIC,
    source_residue_45_um_pct NUMERIC,
    source_blaine NUMERIC,
    source_btl NUMERIC,
    source_loi NUMERIC,
    dx_10_um NUMERIC NOT NULL,
    dx_50_um NUMERIC NOT NULL,
    dx_90_um NUMERIC NOT NULL,
    below_3_um_pct NUMERIC NOT NULL,
    below_30_um_pct NUMERIC NOT NULL,
    range_3_30_formula_pct NUMERIC NOT NULL,
    above_45_um_pct NUMERIC NOT NULL,
    span NUMERIC NOT NULL,
    weighted_residual_pct NUMERIC NOT NULL,
    d_4_3_um NUMERIC NOT NULL,
    laser_obscuration_pct NUMERIC NOT NULL,
    asd_3_um NUMERIC NOT NULL,
    gsd_3 NUMERIC NOT NULL,
    result_in_range_3_30_pct NUMERIC NOT NULL,
    span_30_3 NUMERIC NOT NULL,
    specific_surface_area NUMERIC NOT NULL,
    uniformity NUMERIC NOT NULL,
    d_3_2_um NUMERIC NOT NULL,
    result_sizes JSONB NOT NULL,
    record_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (record_status IN ('ACTIVE', 'SUPERSEDED')),
    supersedes_id UUID REFERENCES psd_cements_analysis(id) ON DELETE RESTRICT,
    superseded_by_id UUID REFERENCES psd_cements_analysis(id) ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    updated_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT psd_cements_analysis_source_day_check
        CHECK (
            source_day BETWEEN 1 AND 31
            AND extract(day FROM sample_date) = source_day
        ),
    CONSTRAINT psd_cements_analysis_finite_values_check
        CHECK (are_finite_psd_numerics(ARRAY[
            source_kt_3d, source_kt_7d, source_kt_28d,
            source_residue_45_um_pct, source_blaine, source_btl, source_loi,
            dx_10_um, dx_50_um, dx_90_um, below_3_um_pct, below_30_um_pct,
            range_3_30_formula_pct, above_45_um_pct, span,
            weighted_residual_pct, d_4_3_um, laser_obscuration_pct,
            asd_3_um, gsd_3, result_in_range_3_30_pct, span_30_3,
            specific_surface_area, uniformity, d_3_2_um
        ])),
    CONSTRAINT psd_cements_analysis_dx_order_check
        CHECK (dx_10_um >= 0 AND dx_10_um < dx_50_um AND dx_50_um < dx_90_um),
    CONSTRAINT psd_cements_analysis_percent_range_check
        CHECK (
            source_residue_45_um_pct BETWEEN 0 AND 100
            AND below_3_um_pct BETWEEN 0 AND 100
            AND below_30_um_pct BETWEEN 0 AND 100
            AND range_3_30_formula_pct BETWEEN 0 AND 100
            AND above_45_um_pct BETWEEN 0 AND 100
            AND weighted_residual_pct BETWEEN 0 AND 100
            AND laser_obscuration_pct BETWEEN 0 AND 100
            AND result_in_range_3_30_pct BETWEEN 0 AND 100
        ),
    CONSTRAINT psd_cements_analysis_below_order_check
        CHECK (below_3_um_pct < below_30_um_pct),
    CONSTRAINT psd_cements_analysis_range_formula_check
        CHECK (abs(range_3_30_formula_pct - (below_30_um_pct - below_3_um_pct)) <= 0.02),
    CONSTRAINT psd_cements_analysis_in_range_check
        CHECK (abs(result_in_range_3_30_pct - range_3_30_formula_pct) <= 0.02),
    CONSTRAINT psd_cements_analysis_span_check
        CHECK (abs(span - ((dx_90_um - dx_10_um) / dx_50_um)) <= 0.001),
    CONSTRAINT psd_cements_analysis_result_sizes_check
        CHECK (is_valid_psd_result_sizes(result_sizes)),
    CONSTRAINT psd_cements_analysis_supersede_status_check
        CHECK (
            (record_status = 'ACTIVE' AND superseded_by_id IS NULL)
            OR (record_status = 'SUPERSEDED' AND superseded_by_id IS NOT NULL)
        ),
    CONSTRAINT psd_cements_analysis_no_self_supersede_check
        CHECK (supersedes_id IS DISTINCT FROM id AND superseded_by_id IS DISTINCT FROM id)
);

ALTER TABLE psd_cements_analysis
    ALTER COLUMN source_kt_3d DROP NOT NULL,
    ALTER COLUMN source_kt_7d DROP NOT NULL,
    ALTER COLUMN source_kt_28d DROP NOT NULL,
    ALTER COLUMN source_residue_45_um_pct DROP NOT NULL,
    ALTER COLUMN source_blaine DROP NOT NULL,
    ALTER COLUMN source_btl DROP NOT NULL,
    ALTER COLUMN source_loi DROP NOT NULL;

ALTER TABLE psd_cements_analysis
    DROP CONSTRAINT IF EXISTS psd_cements_analysis_source_excel_row_check;
ALTER TABLE psd_cements_analysis
    ADD CONSTRAINT psd_cements_analysis_source_excel_row_check
    CHECK (source_excel_row BETWEEN 2 AND 32767);

CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_sample_date
    ON psd_cements_analysis(cement_sample_id, sample_date DESC);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_date
    ON psd_cements_analysis(sample_date DESC);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_file
    ON psd_cements_analysis(source_file_sha256);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_batch
    ON psd_cements_analysis(import_batch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_psd_cements_analysis_active_business_key
    ON psd_cements_analysis(cement_sample_id, sample_date, source_sample_name)
    WHERE record_status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_psd_cements_analysis_active_file_row
    ON psd_cements_analysis(source_file_sha256, source_sheet_name, source_excel_row)
    WHERE record_status = 'ACTIVE';

CREATE OR REPLACE FUNCTION set_psd_cement_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_psd_cements_analysis_updated_at ON psd_cements_analysis;
CREATE TRIGGER set_psd_cements_analysis_updated_at
    BEFORE UPDATE ON psd_cements_analysis
    FOR EACH ROW EXECUTE FUNCTION set_psd_cement_updated_at();

CREATE OR REPLACE FUNCTION audit_psd_cement_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    actor_id UUID := NULLIF(current_setting('app.user_id', true), '')::UUID;
    changed_row JSONB;
    old_row JSONB;
    new_row JSONB;
BEGIN
    old_row := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
    new_row := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
    changed_row := COALESCE(new_row, old_row);

    INSERT INTO security_audit_logs (
        actor_user_id,
        action,
        target_type,
        target_id,
        metadata
    ) VALUES (
        actor_id,
        'psd_cement.' || lower(TG_OP),
        TG_TABLE_NAME,
        changed_row ->> 'id',
        jsonb_build_object(
            'old_status', old_row ->> 'record_status',
            'new_status', new_row ->> 'record_status',
            'old_record_hash', old_row ->> 'record_hash',
            'new_record_hash', new_row ->> 'record_hash',
            'import_batch_id', changed_row ->> 'import_batch_id',
            'manifest_hash', changed_row ->> 'manifest_hash'
        )
    );

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS audit_psd_cement_import_batches ON psd_cement_import_batches;
CREATE TRIGGER audit_psd_cement_import_batches
    AFTER INSERT OR UPDATE OR DELETE ON psd_cement_import_batches
    FOR EACH ROW EXECUTE FUNCTION audit_psd_cement_change();

DROP TRIGGER IF EXISTS audit_psd_cements_analysis ON psd_cements_analysis;
CREATE TRIGGER audit_psd_cements_analysis
    AFTER INSERT OR UPDATE OR DELETE ON psd_cements_analysis
    FOR EACH ROW EXECUTE FUNCTION audit_psd_cement_change();

-- ============================================================================
-- 16. MONITORING LAINNYA
-- ============================================================================

CREATE TABLE IF NOT EXISTS database_storage_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service TEXT NOT NULL DEFAULT 'database',
    recorded_date DATE NOT NULL DEFAULT CURRENT_DATE,
    total_bytes BIGINT NOT NULL DEFAULT 0,
    table_sizes JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_service_date UNIQUE (service, recorded_date)
);

CREATE TABLE IF NOT EXISTS restore_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status TEXT,
    message TEXT,
    records_restored INT DEFAULT 0,
    restore_type TEXT,
    executed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restore_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_type TEXT,
    table_name TEXT,
    record_count INT DEFAULT 0,
    data JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- 15. STORED FUNCTION: get_aggregated_report
-- ============================================================================

CREATE OR REPLACE FUNCTION get_aggregated_report(
    p_sample_id UUID,
    p_start_date TIMESTAMPTZ,
    p_end_date TIMESTAMPTZ,
    p_interval TEXT DEFAULT 'hourly',
    p_changeover TEXT DEFAULT '07:00'
)
RETURNS TABLE (
    period_start TIMESTAMPTZ,
    period_end TIMESTAMPTZ,
    record_count BIGINT,
    avg_values JSONB,
    min_values JSONB,
    max_values JSONB
) AS $$
DECLARE
    v_interval INTERVAL;
BEGIN
    -- Determine interval
    v_interval := CASE p_interval
        WHEN 'hourly' THEN '1 hour'::INTERVAL
        WHEN 'daily' THEN '1 day'::INTERVAL
        WHEN 'monthly' THEN '1 month'::INTERVAL
        ELSE '1 hour'::INTERVAL
    END;

    RETURN QUERY
    WITH periods AS (
        SELECT
            generate_series(p_start_date, p_end_date, v_interval) AS period_start
    ),
    period_ranges AS (
        SELECT
            p.period_start,
            p.period_start + v_interval AS period_end
        FROM periods p
        WHERE p.period_start < p_end_date
    ),
    record_data AS (
        SELECT
            pr.period_start,
            pr.period_end,
            ar.values AS vals
        FROM period_ranges pr
        JOIN analysis_records ar
            ON ar.sample_definition_id = p_sample_id
            AND ar.scheduled_time >= pr.period_start
            AND ar.scheduled_time < pr.period_end
    )
    SELECT
        rd.period_start,
        rd.period_end,
        COUNT(*)::BIGINT AS record_count,
        '{}'::JSONB AS avg_values,
        '{}'::JSONB AS min_values,
        '{}'::JSONB AS max_values
    FROM period_ranges rd
    LEFT JOIN record_data rrd ON rd.period_start = rrd.period_start
    GROUP BY rd.period_start, rd.period_end
    ORDER BY rd.period_start;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 16. TRIGGER: auto-update updated_at
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to tables with updated_at
DO $$
DECLARE
    t TEXT;
BEGIN
    FOR t IN SELECT unnest(ARRAY[
        'user_profiles', 'user_shift_assignments', 'hourly_report_templates', 'executive_report_config',
        'executive_report_notes', 'quality_targets', 'control_sample_types',
        'control_sample_parameters', 'control_sample_true_values',
        'control_sample_records', 'control_sample_config',
        'abnormality_records', 'cement_report_conf'
    ])
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS update_%s_updated_at ON %I; 
             CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();',
            t, t, t, t
        );
    END LOOP;
END;
$$;

-- ============================================================================
-- 17. DEFAULT ADMIN USER
-- ============================================================================
-- Password: admin123 (bcrypt hash)
-- CHANGE THIS in production!

INSERT INTO users (id, email, password_hash) VALUES
    ('00000000-0000-0000-0000-000000000001', 'admin@cemlab.local',
     '$2a$12$e1hKmylpx/QHWgcUDVTeQeHppGvEf3nvec5vbbofFoIEQosGXcQTe')
ON CONFLICT (email) DO NOTHING;

INSERT INTO user_profiles (id, full_name, role) VALUES
    ('00000000-0000-0000-0000-000000000001', 'Administrator', 'admin')
ON CONFLICT (id) DO NOTHING;

-- Optional PSD supporting evidence for Cement Evaluation. Units that are not
-- stated by a controlled source intentionally remain NULL.
ALTER TABLE cement_evaluation_parameter_map
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_type_check,
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_field_check,
    DROP CONSTRAINT IF EXISTS cement_evaluation_parameter_map_source_sample_check;
ALTER TABLE cement_evaluation_parameter_map
    ADD CONSTRAINT cement_evaluation_parameter_map_source_type_check
        CHECK (source_type IN ('CEMENT_QC', 'CEMENT_QA', 'FEEDER', 'XRD', 'PSD')),
    ADD CONSTRAINT cement_evaluation_parameter_map_source_field_check
        CHECK (source_field IN ('values', 'production_values', 'lab_results', 'psd_metrics', 'result_sizes')),
    ADD CONSTRAINT cement_evaluation_parameter_map_source_sample_check
        CHECK (
            (source_type = 'CEMENT_QA' AND source_sample_id IS NULL AND source_field = 'lab_results')
            OR (source_type = 'PSD' AND source_sample_id IS NOT NULL AND source_field IN ('psd_metrics', 'result_sizes'))
            OR (source_type NOT IN ('CEMENT_QA', 'PSD') AND source_sample_id IS NOT NULL AND source_field IN ('values', 'production_values'))
        );

WITH default_psd_mapping (
    canonical_code, display_name, unit, source_parameter
) AS (
    VALUES
        ('PSD_DX10', 'Dx10', 'µm', 'dx10Um'),
        ('PSD_DX50', 'Dx50', 'µm', 'dx50Um'),
        ('PSD_DX90', 'Dx90', 'µm', 'dx90Um'),
        ('PSD_BELOW_3', 'Di bawah 3 µm', '%', 'below3UmPct'),
        ('PSD_RANGE_3_30', 'Rentang 3–30 µm', '%', 'range3To30FormulaPct'),
        ('PSD_ABOVE_45', 'Di atas 45 µm', '%', 'above45UmPct'),
        ('PSD_SPAN', 'Span', NULL, 'span'),
        ('PSD_SSA', 'Specific surface area', NULL, 'specificSurfaceArea'),
        ('PSD_UNIFORMITY', 'Uniformity', NULL, 'uniformity')
)
INSERT INTO cement_evaluation_parameter_map (
    profile_id, source_type, source_role, source_sample_id, source_field,
    source_parameter, canonical_code, display_name, unit, conversion_factor,
    aggregation_method, include_zero, is_active, effective_from, effective_to
)
SELECT
    profile.id, 'PSD', 'CEMENT', profile.cement_sample_id, 'psd_metrics',
    default_map.source_parameter, default_map.canonical_code,
    default_map.display_name, default_map.unit, 1, 'MEAN', true, true,
    GREATEST(profile.effective_from, DATE '2026-06-01'), profile.effective_to
FROM cement_evaluation_profiles profile
CROSS JOIN default_psd_mapping default_map
WHERE profile.is_active
  AND (profile.effective_to IS NULL OR profile.effective_to >= DATE '2026-06-01')
  AND NOT EXISTS (
      SELECT 1
      FROM cement_evaluation_parameter_map existing
      WHERE existing.profile_id = profile.id
        AND existing.source_type = 'PSD'
        AND existing.source_field = 'psd_metrics'
        AND existing.source_parameter = default_map.source_parameter
        AND existing.canonical_code = default_map.canonical_code
        AND existing.is_active
  );

-- ============================================================================
-- DONE ✅
-- ============================================================================
-- Total tables: ~35
-- Default admin: admin@cemlab.local / admin123
-- No RLS policies (handled by Express JWT middleware)
-- ============================================================================
