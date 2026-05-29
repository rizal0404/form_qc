-- Migration: Create NCQR Tables and RLS Policies
-- Timestamp: 20260529110000

-- ══════════════════════════════════════════════════════════════
-- TABEL 1: ncqr_config — Konfigurasi durasi threshold per level
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
    minor1_hours INT NOT NULL DEFAULT 3,      -- Minor 1: 3 jam berturut-turut
    minor2_hours INT NOT NULL DEFAULT 6,      -- Minor 2: 6 jam berturut-turut
    mayor_hours  INT NOT NULL DEFAULT 12,     -- Mayor: 12 jam berturut-turut
    eqr_hours    INT NOT NULL DEFAULT 24,     -- EQR: 24 jam berturut-turut
    is_active    BOOLEAN DEFAULT true,
    created_at   TIMESTAMPTZ DEFAULT now(),
    updated_at   TIMESTAMPTZ DEFAULT now(),
    UNIQUE(plant_id)
);

-- ══════════════════════════════════════════════════════════════
-- TABEL 2: ncqr_parameters — Parameter yang di-assign sebagai NCQR
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_parameters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_unit_id UUID NOT NULL REFERENCES sub_units(id) ON DELETE CASCADE,
    parameter_id UUID NOT NULL REFERENCES parameters(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(sub_unit_id, parameter_id)
);

-- ══════════════════════════════════════════════════════════════
-- TABEL 3: ncqr_user_assignments — User pemberi & penerima NCQR
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_user_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
    unit_id UUID REFERENCES units(id) ON DELETE CASCADE,    -- NULL = semua unit di plant
    user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('issuer', 'receiver')),
    -- issuer  = pemberi/verifikator NCQR (QC/Lab)
    -- receiver = penerima/pengisi NCQR (unit produksi)
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(plant_id, unit_id, user_id, role)
);

-- ══════════════════════════════════════════════════════════════
-- TABEL 4: ncqr_incidents — Laporan NCQR utama
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_number TEXT NOT NULL UNIQUE,      -- Format: [seq]/ST/[plant]/[unit]/[sub-unit]
    plant_id UUID NOT NULL REFERENCES plants(id) ON DELETE CASCADE,
    unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    sub_unit_id UUID NOT NULL REFERENCES sub_units(id) ON DELETE CASCADE,
    
    -- NCQR Level & Timing
    ncqr_type TEXT NOT NULL CHECK (ncqr_type IN ('MINOR 1', 'MINOR 2', 'MAYOR', 'EQR')),
    first_outspec_time TIMESTAMPTZ NOT NULL,   -- Waktu pertama kali out-of-spec
    last_outspec_time TIMESTAMPTZ,             -- Waktu terakhir out-of-spec
    consecutive_hours INT NOT NULL,            -- Jumlah jam berturut-turut
    
    -- Status Workflow
    status TEXT NOT NULL DEFAULT 'in_progress' 
        CHECK (status IN ('in_progress', 'resolved', 'closed')),
    
    -- Response dari unit produksi (receiver)
    analisa TEXT,                              -- Analisa penyebab
    tindakan TEXT,                             -- Tindakan koreksi
    pencegahan TEXT,                           -- Langkah pencegahan
    response_by UUID REFERENCES user_profiles(id),
    response_at TIMESTAMPTZ,
    
    -- Verifikasi dari pemberi NCQR (issuer)
    verifikasi TEXT,
    verified_by UUID REFERENCES user_profiles(id),
    verified_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    
    -- Audit
    issued_by UUID REFERENCES user_profiles(id), -- NULL = auto-generated
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- ══════════════════════════════════════════════════════════════
-- TABEL 5: ncqr_incident_details — Detail parameter per jam
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_incident_details (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id UUID NOT NULL REFERENCES ncqr_incidents(id) ON DELETE CASCADE,
    parameter_id UUID NOT NULL REFERENCES parameters(id) ON DELETE CASCADE,
    parameter_name TEXT NOT NULL,              -- Snapshot nama parameter
    component_code TEXT,                       -- Kode komponen
    scheduled_time TIMESTAMPTZ NOT NULL,       -- Waktu sampling
    actual_value NUMERIC,                      -- Nilai aktual
    target_min NUMERIC,                        -- Target minimum
    target_max NUMERIC,                        -- Target maximum
    analysis_record_id UUID REFERENCES analysis_records(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ══════════════════════════════════════════════════════════════
-- TABEL 6: ncqr_escalation_log — Log eskalasi level NCQR
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS ncqr_escalation_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id UUID NOT NULL REFERENCES ncqr_incidents(id) ON DELETE CASCADE,
    from_type TEXT,                            -- NULL (baru) / 'MINOR 1' / 'MINOR 2' / 'MAYOR'
    to_type TEXT NOT NULL,                     -- 'MINOR 1' / 'MINOR 2' / 'MAYOR' / 'EQR'
    escalated_at TIMESTAMPTZ DEFAULT now(),
    consecutive_hours INT NOT NULL
);

-- ══════════════════════════════════════════════════════════════
-- SEQUENCE untuk Auto Numbering NCQR
-- ══════════════════════════════════════════════════════════════
CREATE SEQUENCE IF NOT EXISTS ncqr_incident_seq START 1;

-- ══════════════════════════════════════════════════════════════
-- INDEXES
-- ══════════════════════════════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_ncqr_incidents_plant ON ncqr_incidents(plant_id);
CREATE INDEX IF NOT EXISTS idx_ncqr_incidents_unit ON ncqr_incidents(unit_id);
CREATE INDEX IF NOT EXISTS idx_ncqr_incidents_status ON ncqr_incidents(status);
CREATE INDEX IF NOT EXISTS idx_ncqr_incidents_type ON ncqr_incidents(ncqr_type);
CREATE INDEX IF NOT EXISTS idx_ncqr_incidents_created ON ncqr_incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ncqr_incident_details_incident ON ncqr_incident_details(incident_id);
CREATE INDEX IF NOT EXISTS idx_ncqr_parameters_subunit ON ncqr_parameters(sub_unit_id);

-- ══════════════════════════════════════════════════════════════
-- Enable RLS
-- ══════════════════════════════════════════════════════════════
ALTER TABLE ncqr_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE ncqr_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE ncqr_user_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ncqr_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE ncqr_incident_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE ncqr_escalation_log ENABLE ROW LEVEL SECURITY;

-- ══════════════════════════════════════════════════════════════
-- RLS POLICIES
-- ══════════════════════════════════════════════════════════════

-- 1. Policies for ncqr_config
CREATE POLICY "Allow select config for authenticated users" ON ncqr_config
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow edit config for admins and managers" ON ncqr_config
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'manager'))
    );

-- 2. Policies for ncqr_parameters
CREATE POLICY "Allow select parameters for authenticated users" ON ncqr_parameters
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow edit parameters for admins and managers" ON ncqr_parameters
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'manager'))
    );

-- 3. Policies for ncqr_user_assignments
CREATE POLICY "Allow select user assignments for authenticated users" ON ncqr_user_assignments
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow edit user assignments for admins and managers" ON ncqr_user_assignments
    FOR ALL TO authenticated USING (
        EXISTS (SELECT 1 FROM user_profiles WHERE id = auth.uid() AND role IN ('admin', 'manager'))
    );

-- 4. Policies for ncqr_incidents
CREATE POLICY "Allow select incidents for authenticated users" ON ncqr_incidents
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow insert incidents for all authenticated users" ON ncqr_incidents
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow update incidents for all authenticated users" ON ncqr_incidents
    FOR UPDATE TO authenticated USING (true);

-- 5. Policies for ncqr_incident_details
CREATE POLICY "Allow select incident details for authenticated users" ON ncqr_incident_details
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow insert incident details for all authenticated users" ON ncqr_incident_details
    FOR INSERT TO authenticated WITH CHECK (true);

-- 6. Policies for ncqr_escalation_log
CREATE POLICY "Allow select escalation log for authenticated users" ON ncqr_escalation_log
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow insert escalation log for all authenticated users" ON ncqr_escalation_log
    FOR INSERT TO authenticated WITH CHECK (true);

-- ══════════════════════════════════════════════════════════════
-- Triggers to auto-update updated_at
-- ══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION update_ncqr_timestamp_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_ncqr_config_updated_at
    BEFORE UPDATE ON ncqr_config
    FOR EACH ROW EXECUTE FUNCTION update_ncqr_timestamp_column();

CREATE TRIGGER update_ncqr_incidents_updated_at
    BEFORE UPDATE ON ncqr_incidents
    FOR EACH ROW EXECUTE FUNCTION update_ncqr_timestamp_column();

-- ══════════════════════════════════════════════════════════════
-- Database function to safely fetch the next sequence value
-- ══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION get_next_ncqr_sequence()
RETURNS INT AS $$
BEGIN
    RETURN nextval('ncqr_incident_seq');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

