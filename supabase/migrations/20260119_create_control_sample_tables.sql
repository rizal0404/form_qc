-- ============================================================================
-- CONTROL SAMPLE (SAMPEL KONTROL) TABLES
-- Migration: 20260119_create_control_sample_tables
-- ============================================================================

-- 1. Control Sample Types (Jenis Sampel Kontrol)
-- Contoh: Rawmeal/Kilnfeed, Clinker, Cement PCC, Cement OPC, Limestone, Clay
CREATE TABLE IF NOT EXISTS public.control_sample_types (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id uuid REFERENCES public.plants(id) ON DELETE CASCADE,
    name text NOT NULL,
    code text NOT NULL,
    category text,
    is_active boolean DEFAULT true,
    display_order integer DEFAULT 0,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    UNIQUE(plant_id, code)
);

-- 2. Control Sample Parameters (Parameter per Jenis Sampel)
CREATE TABLE IF NOT EXISTS public.control_sample_parameters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id uuid REFERENCES public.control_sample_types(id) ON DELETE CASCADE,
    name text NOT NULL,
    code text NOT NULL,
    unit text DEFAULT '%',
    is_calculated boolean DEFAULT false,
    formula text,
    order_index integer DEFAULT 0,
    is_active boolean DEFAULT true,
    created_at timestamptz DEFAULT now()
);

-- 3. True Values (Nilai Referensi dari Sertifikat/Initial Test)
CREATE TABLE IF NOT EXISTS public.control_sample_true_values (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id uuid REFERENCES public.control_sample_types(id) ON DELETE CASCADE,
    effective_date date NOT NULL,
    end_date date,
    values jsonb NOT NULL DEFAULT '{}',
    loi_value numeric,
    notes text,
    created_by uuid REFERENCES auth.users(id),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- 4. Control Sample Records (Data Harian)
CREATE TABLE IF NOT EXISTS public.control_sample_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id uuid REFERENCES public.control_sample_types(id) ON DELETE CASCADE,
    true_value_id uuid REFERENCES public.control_sample_true_values(id),
    analysis_date date NOT NULL,
    analyst text,
    values jsonb NOT NULL DEFAULT '{}',
    notes text,
    created_by uuid REFERENCES auth.users(id),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    UNIQUE(control_sample_type_id, analysis_date)
);

-- 5. Control Sample Configuration (Konfigurasi Chart & Limits)
CREATE TABLE IF NOT EXISTS public.control_sample_config (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    control_sample_type_id uuid REFERENCES public.control_sample_types(id) ON DELETE CASCADE,
    parameter_code text NOT NULL,
    target_value numeric,
    lower_limit numeric,
    upper_limit numeric,
    precision_multiplier numeric DEFAULT 3,
    chart_min numeric,
    chart_max numeric,
    show_in_report boolean DEFAULT true,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    UNIQUE(control_sample_type_id, parameter_code)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cs_types_plant ON public.control_sample_types(plant_id);
CREATE INDEX IF NOT EXISTS idx_cs_params_type ON public.control_sample_parameters(control_sample_type_id);
CREATE INDEX IF NOT EXISTS idx_cs_true_values_type ON public.control_sample_true_values(control_sample_type_id);
CREATE INDEX IF NOT EXISTS idx_cs_records_type_date ON public.control_sample_records(control_sample_type_id, analysis_date);
CREATE INDEX IF NOT EXISTS idx_cs_config_type ON public.control_sample_config(control_sample_type_id);

-- Comment on tables
COMMENT ON TABLE public.control_sample_types IS 'Jenis sampel kontrol: Rawmeal, Clinker, Cement PCC, etc.';
COMMENT ON TABLE public.control_sample_parameters IS 'Parameter analisis per jenis sampel kontrol';
COMMENT ON TABLE public.control_sample_true_values IS 'Nilai referensi dari sertifikat/initial test';
COMMENT ON TABLE public.control_sample_records IS 'Data analisis sampel kontrol harian';
COMMENT ON TABLE public.control_sample_config IS 'Konfigurasi chart dan control limits per parameter';
