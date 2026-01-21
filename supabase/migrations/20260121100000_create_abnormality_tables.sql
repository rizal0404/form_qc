-- Tabel kategori abnormalitas untuk Pareto dan Spider chart
CREATE TABLE IF NOT EXISTS abnormality_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,                           -- Nama kategori (e.g., "Start-Stop", "Outlier", "Out of Spec")
    code TEXT NOT NULL UNIQUE,                    -- Kode unik (e.g., "START_STOP", "OUTLIER")
    description TEXT,                             -- Deskripsi kategori
    color TEXT,                                   -- Warna untuk chart (hex)
    display_order INTEGER DEFAULT 0,              -- Urutan tampilan
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Konfigurasi parameter spider chart per unit/sample
CREATE TABLE IF NOT EXISTS abnormality_spider_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('unit', 'sub_unit', 'sample')),
    entity_id UUID NOT NULL,                      -- unit_id, sub_unit_id, atau sample_definition_id
    parameter_code TEXT NOT NULL,                 -- Kode parameter (e.g., "START_STOP_PCT", "START_STOP_FREQ", "OUTLIER_PCT", "QAF", "STDDEV")
    parameter_name TEXT NOT NULL,                 -- Nama display
    weight NUMERIC DEFAULT 1,                     -- Bobot untuk scoring
    target_value NUMERIC,                         -- Target value untuk perbandingan
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(entity_type, entity_id, parameter_code)
);

-- Log abnormalitas (agregasi untuk historis)
CREATE TABLE IF NOT EXISTS abnormality_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_start TIMESTAMPTZ NOT NULL,
    period_end TIMESTAMPTZ NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('unit', 'sub_unit', 'sample')),
    entity_id UUID NOT NULL,
    category_id UUID REFERENCES abnormality_categories(id),
    count INTEGER DEFAULT 0,                       -- Jumlah kejadian
    duration_hours NUMERIC DEFAULT 0,              -- Total durasi (untuk start-stop)
    percentage NUMERIC,                            -- Persentase (e.g., outlier %)
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- RLS Policies
ALTER TABLE abnormality_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE abnormality_spider_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE abnormality_logs ENABLE ROW LEVEL SECURITY;

-- Policies for abnormality_categories
CREATE POLICY "Anyone can view abnormality categories"
    ON abnormality_categories FOR SELECT
    USING (true);

CREATE POLICY "Admins can manage abnormality categories"
    ON abnormality_categories FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('admin', 'manager')
        )
    );

-- Policies for abnormality_spider_config
CREATE POLICY "Anyone can view spider config"
    ON abnormality_spider_config FOR SELECT
    USING (true);

CREATE POLICY "Admins can manage spider config"
    ON abnormality_spider_config FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('admin', 'manager')
        )
    );

-- Policies for abnormality_logs
CREATE POLICY "Anyone can view abnormality logs"
    ON abnormality_logs FOR SELECT
    USING (true);

CREATE POLICY "System can insert abnormality logs"
    ON abnormality_logs FOR INSERT
    WITH CHECK (true);

-- Insert default categories
INSERT INTO abnormality_categories (name, code, description, color, display_order) VALUES
    ('Start-Stop Produksi', 'START_STOP', 'Frekuensi start-stop unit dan durasi berhenti', '#ef4444', 1),
    ('Outlier Sampel Kontrol', 'CONTROL_OUTLIER', 'Nilai di luar batas kontrol pada sampel kontrol', '#f59e0b', 2),
    ('Nilai Di Luar Spec', 'OUT_OF_SPEC', 'Nilai analisis di luar batas valid parameter', '#dc2626', 3),
    ('Catatan Abnormalitas', 'NOTES', 'Abnormalitas yang dicatat dalam notes analysis_records', '#8b5cf6', 4)
ON CONFLICT (code) DO NOTHING;
