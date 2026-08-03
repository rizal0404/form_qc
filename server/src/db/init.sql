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
    avatar_url TEXT,
    last_sign_in_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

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
        CHECK (source_type IN ('CEMENT_QC', 'CEMENT_QA', 'FEEDER', 'XRD')),
    source_role TEXT NOT NULL
        CHECK (source_role IN ('CEMENT', 'CLINKER', 'GYPSUM', 'LIMESTONE', 'TRASS', 'CKD', 'FLY_ASH', 'UNKNOWN')),
    source_sample_id UUID REFERENCES sample_definitions(id) ON DELETE RESTRICT,
    source_field TEXT NOT NULL
        CHECK (source_field IN ('values', 'production_values', 'lab_results')),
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
                source_type <> 'CEMENT_QA'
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
-- 15. MONITORING LAINNYA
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

-- ============================================================================
-- DONE ✅
-- ============================================================================
-- Total tables: ~35
-- Default admin: admin@cemlab.local / admin123
-- No RLS policies (handled by Express JWT middleware)
-- ============================================================================
