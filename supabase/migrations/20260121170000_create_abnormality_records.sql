-- Migration: Create abnormality_records table with hierarchical structure
-- This stores the master data for quality and production abnormalities

-- Main table for storing all abnormality definitions
CREATE TABLE IF NOT EXISTS abnormality_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_category TEXT NOT NULL,  -- 'Rawmeal', 'Clinker', 'Cement', 'All'
    kategori TEXT NOT NULL,         -- Level 1: e.g., 'Dev Mutu RawMat antar pile'
    sub_kategori TEXT NOT NULL,     -- Level 2: e.g., 'Deviasi Pile Limestone'
    abnormal_desc TEXT NOT NULL,    -- Level 3: e.g., 'Pindah Ke Pile Selatan'
    is_active BOOLEAN DEFAULT true,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(sample_category, kategori, sub_kategori, abnormal_desc)
);

-- Junction table linking analysis_records to selected abnormalities
CREATE TABLE IF NOT EXISTS analysis_abnormalities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_record_id UUID NOT NULL REFERENCES analysis_records(id) ON DELETE CASCADE,
    abnormality_record_id UUID NOT NULL REFERENCES abnormality_records(id) ON DELETE RESTRICT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(analysis_record_id, abnormality_record_id)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_abnormality_records_sample_category ON abnormality_records(sample_category);
CREATE INDEX IF NOT EXISTS idx_abnormality_records_kategori ON abnormality_records(sample_category, kategori);
CREATE INDEX IF NOT EXISTS idx_abnormality_records_sub_kategori ON abnormality_records(sample_category, kategori, sub_kategori);
CREATE INDEX IF NOT EXISTS idx_analysis_abnormalities_record ON analysis_abnormalities(analysis_record_id);

-- Enable RLS
ALTER TABLE abnormality_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_abnormalities ENABLE ROW LEVEL SECURITY;

-- RLS Policies for abnormality_records
CREATE POLICY "Anyone can view abnormality records"
    ON abnormality_records FOR SELECT
    USING (true);

CREATE POLICY "Admins can manage abnormality records"
    ON abnormality_records FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE user_profiles.id = auth.uid()
            AND user_profiles.role IN ('admin', 'manager')
        )
    );

-- RLS Policies for analysis_abnormalities
CREATE POLICY "Anyone can view analysis abnormalities"
    ON analysis_abnormalities FOR SELECT
    USING (true);

CREATE POLICY "Authenticated users can insert analysis abnormalities"
    ON analysis_abnormalities FOR INSERT
    WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Users can update their own analysis abnormalities"
    ON analysis_abnormalities FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM analysis_records ar
            WHERE ar.id = analysis_abnormalities.analysis_record_id
            AND (ar.entered_by = auth.uid() OR EXISTS (
                SELECT 1 FROM user_profiles
                WHERE user_profiles.id = auth.uid()
                AND user_profiles.role IN ('admin', 'manager', 'analyst')
            ))
        )
    );

CREATE POLICY "Users can delete their own analysis abnormalities"
    ON analysis_abnormalities FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM analysis_records ar
            WHERE ar.id = analysis_abnormalities.analysis_record_id
            AND (ar.entered_by = auth.uid() OR EXISTS (
                SELECT 1 FROM user_profiles
                WHERE user_profiles.id = auth.uid()
                AND user_profiles.role IN ('admin', 'manager', 'analyst')
            ))
        )
    );

-- Seed initial data based on the structure from the image
-- Rawmeal category
INSERT INTO abnormality_records (sample_category, kategori, sub_kategori, abnormal_desc, display_order) VALUES
-- Dev Mutu RawMat antar pile
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Limestone', 'Pindah Ke Pile Selatan', 1),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Limestone', 'Pindah Ke Pile Utara', 2),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Limestone', 'Pindah Ke Pile Timur', 3),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Limestone', 'Pindah Ke Pile Barat', 4),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Clay', 'Pindah Ke Pile Selatan', 5),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Clay', 'Pindah Ke Pile Utara', 6),
('Rawmeal', 'Dev Mutu RawMat antar pile', 'Deviasi Pile Batubara', 'Pindah Ke Pile Selatan', 7),
-- Stok Raw Material
('Rawmeal', 'Stok Raw Material', 'Stockpile Limestone', 'Stockpile kritis', 10),
('Rawmeal', 'Stok Raw Material', 'Stockpile Limestone', 'Pengisian stockpile tidak chevron/windrow', 11),
('Rawmeal', 'Stok Raw Material', 'Stockpile Clay', 'Stockpile kritis', 12),
('Rawmeal', 'Stok Raw Material', 'Stockpile Silica', 'Stockpile kritis', 13),
('Rawmeal', 'Stok Raw Material', 'Stockpile CopperSlag', 'Stockpile kritis', 14),
-- Alat QC
('Rawmeal', 'Alat QC', 'Sampler', 'Kapsul tersangkut', 20),
('Rawmeal', 'Alat QC', 'Sampler', 'Sampel kosong', 21),
('Rawmeal', 'Alat QC', 'XRF', 'XRF error', 22),
('Rawmeal', 'Alat QC', 'Swing Mill', 'Swing Mill Error', 23),
('Rawmeal', 'Alat QC', 'Press Machine', 'Press Machine Error', 24),
('Rawmeal', 'Alat QC', 'Jaw Crusher', 'Jaw Crusher Error', 25),
-- Penggunaan Umpan Loader
('Rawmeal', 'Penggunaan Umpan Loader', 'Umpan Loader Clay', 'Umpan loader kritis', 30),
('Rawmeal', 'Penggunaan Umpan Loader', 'Umpan Loader Clay', 'Material umpan loader habis', 31),
('Rawmeal', 'Penggunaan Umpan Loader', 'Umpan Loader Limestone', 'Umpan loader kritis', 32),
-- Flow/Feeder RM
('Rawmeal', 'Flow/Feeder RM', 'Faktor Feeder Limestone', 'Faktor feeder rendah', 40),
('Rawmeal', 'Flow/Feeder RM', 'Faktor Feeder Limestone', 'Faktor feeder tinggi', 41),
('Rawmeal', 'Flow/Feeder RM', 'Faktor Feeder Clay', 'Faktor feeder rendah', 42),
('Rawmeal', 'Flow/Feeder RM', 'Buntu/Blockage', 'Buntu pada feeder', 43),
-- Problem Reclaimer
('Rawmeal', 'Problem Reclaimer', 'Reclaimer Limestone', 'Chain bucket reclaimer putus', 50),
('Rawmeal', 'Problem Reclaimer', 'Reclaimer Limestone', 'Motor terbakar', 51),
('Rawmeal', 'Problem Reclaimer', 'Reclaimer Clay', 'Chain bucket reclaimer putus', 52),
('Rawmeal', 'Problem Reclaimer', 'Reclaimer Silica', 'Chain bucket reclaimer putus', 53),
-- Mill Start-Stop
('Rawmeal', 'Mill Start-Stop', 'Frekuensi', 'LQ bocor', 60),
('Rawmeal', 'Mill Start-Stop', 'Frekuensi', 'Bucket putus', 61),
('Rawmeal', 'Mill Start-Stop', 'Durasi', 'LQ bocor', 62),
('Rawmeal', 'Mill Start-Stop', 'Durasi', 'Bucket putus', 63),

-- Clinker category
('Clinker', 'Alat QC', 'Sampler', 'Sampler buntu', 100),
('Clinker', 'Alat QC', 'Sampler', 'XRF error', 101),
('Clinker', 'Alat QC', 'XRF', 'Swing Mill Error', 102),
('Clinker', 'Alat QC', 'Swing Mill', 'Swing Mill Error', 103),
('Clinker', 'Alat QC', 'Press Machine', 'Press Machine Error', 104),
('Clinker', 'Alat QC', 'Jaw Crusher', 'Jaw Crusher Error', 105),
-- Mutu RM/KF
('Clinker', 'Mutu RM/KF', 'LSF', 'LSF tinggi/rendah', 110),
('Clinker', 'Mutu RM/KF', 'SM', 'SM tinggi/rendah', 111),
('Clinker', 'Mutu RM/KF', 'AM', 'AM tinggi/rendah', 112),
('Clinker', 'Mutu RM/KF', 'NaEq', 'NaEq tinggi/rendah', 113),
-- Batu Bara
('Clinker', 'Batu Bara', 'Pindah Pile', 'Pindah ke Pile Barat', 120),
('Clinker', 'Batu Bara', 'Pindah Pile', 'Pindah Ke Pile Selatan', 121),
-- AFR
('Clinker', 'AFR', 'Stop', 'Ada yang mengganjal', 130),
('Clinker', 'AFR', 'Stop', 'Vibrating buntu', 131),
('Clinker', 'AFR', 'Kurang', 'Vibrating buntu', 132),
('Clinker', 'AFR', 'Tidak Lancar', 'Ada yang mengganjal', 133),
-- Stacking BB
('Clinker', 'Stacking BB', 'Stacker', 'Pengisian cone/tidak chevron', 140),
('Clinker', 'Stacking BB', 'Stacker', 'Isi gudang kritis', 141),
-- Level Silo RM
('Clinker', 'Level Silo RM', 'Level CF Silo rendah', 'Level silo rendah', 150),
-- Kondisi Operasi Kiln
('Clinker', 'Kondisi Operasi Kiln', 'NOx', 'NOx rendah', 160),
('Clinker', 'Kondisi Operasi Kiln', 'CO', 'CO tinggi', 161),
('Clinker', 'Kondisi Operasi Kiln', 'Derajat Kalsinasi', 'Finecoal kurang', 162),

-- Cement category
('Cement', 'Material', 'Krisis Filler', 'Filler kosong', 200),
('Cement', 'Material', 'Krisis Trass', 'Trass habis', 201),
('Cement', 'Material', 'CKD', 'CKD tidak lancar', 202),
('Cement', 'Material', 'Fly Ash', 'Fly Ash kosong', 203),
-- Flow/Feeder CM
('Cement', 'Flow/Feeder CM', 'Faktor Feeder Limestone', 'Faktor feeder rendah', 210),
('Cement', 'Flow/Feeder CM', 'Faktor Feeder Clay', 'Faktor feeder tinggi', 211),
('Cement', 'Flow/Feeder CM', 'Buntu/Blockage', 'Buntu pada feeder', 212),
-- Mill Start-Stop
('Cement', 'Mill Start-Stop', 'Frekuensi', 'LQ bocor', 220),
('Cement', 'Mill Start-Stop', 'Frekuensi', 'Bucket putus', 221),
('Cement', 'Mill Start-Stop', 'Durasi', 'LQ bocor', 222),
-- Alat QC
('Cement', 'Alat QC', 'Sampler', 'Kapsul tersangkut', 230),
('Cement', 'Alat QC', 'Sampler', 'Sampel kosong', 231),
('Cement', 'Alat QC', 'XRF', 'XRF error', 232),
('Cement', 'Alat QC', 'Swing Mill', 'Swing Mill Error', 233),

-- All Sample category (applies to all)
('All', 'Lainnya', 'Lainnya', 'Abnormalitas lainnya yang belum ada dalam database', 999)
ON CONFLICT (sample_category, kategori, sub_kategori, abnormal_desc) DO NOTHING;
