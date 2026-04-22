-- ============================================================================
-- Migration: Add Shift Crew Management Tables (Phase 2A)
-- Purpose : Mendefinisikan regu (A/B/C/D), anggota default per regu,
--           jadwal harian regu ke shift, dan substitusi personil.
-- Caller  : ShiftSetupModal, ShiftCrewConfig (admin), auth flow.
-- Depends : public.user_profiles, public.shifts, public.plants,
--           public.update_updated_at_column().
-- Side effects:
--   - Creates: shift_crews, shift_crew_members, shift_crew_schedule,
--              shift_crew_overrides.
--   - Adds indexes and RLS policies.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. shift_crews: Definisi regu (A, B, C, D) per plant
--    Satu regu default terkait satu plant, namun anggotanya bisa di-assign
--    ke plant lain melalui jadwal/override.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shift_crews (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id     UUID        NOT NULL REFERENCES public.plants(id) ON DELETE CASCADE,
    name         TEXT        NOT NULL,              -- 'Regu A', 'Regu B', ...
    code         TEXT        NOT NULL,              -- 'A', 'B', 'C', 'D'
    is_active    BOOLEAN     NOT NULL DEFAULT true,
    display_order INT         NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(plant_id, code)
);

-- ----------------------------------------------------------------------------
-- 2. shift_crew_members: Anggota default (struktural) per regu
--    role_in_crew: 'operator' | 'analyst_1' | 'analyst_2' | 'other'
--    Satu user hanya boleh memegang satu peran per regu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shift_crew_members (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    crew_id      UUID        NOT NULL REFERENCES public.shift_crews(id) ON DELETE CASCADE,
    user_id      UUID        REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    role_in_crew TEXT        NOT NULL
                             CHECK (role_in_crew IN ('operator', 'analyst_1', 'analyst_2', 'other')),
    name_manual  TEXT,       -- nama manual jika user_id NULL (person belum terdaftar)
    display_order INT         NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(crew_id, role_in_crew),
    -- Minimal salah satu dari user_id atau name_manual harus ada
    CONSTRAINT chk_crew_member_identity CHECK (
        user_id IS NOT NULL OR (name_manual IS NOT NULL AND name_manual <> '')
    )
);

-- ----------------------------------------------------------------------------
-- 3. shift_crew_schedule: Jadwal harian — tanggal X, shift Y = Regu Z
--    Admin set manual. Satu shift per tanggal hanya boleh diisi satu regu.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shift_crew_schedule (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_date DATE        NOT NULL,
    shift_id      UUID        NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
    crew_id       UUID        NOT NULL REFERENCES public.shift_crews(id) ON DELETE CASCADE,
    notes         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(schedule_date, shift_id)
);

-- ----------------------------------------------------------------------------
-- 4. shift_crew_overrides: Substitusi personil untuk tanggal tertentu
--    Jika anggota sakit/cuti, admin set pengganti.
--    Pengganti bisa: user terdaftar (replacement_user_id) atau nama manual.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shift_crew_overrides (
    id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_date        DATE        NOT NULL,
    shift_id             UUID        NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
    crew_id              UUID        NOT NULL REFERENCES public.shift_crews(id) ON DELETE CASCADE,
    role_in_crew         TEXT        NOT NULL
                                     CHECK (role_in_crew IN ('operator', 'analyst_1', 'analyst_2', 'other')),
    original_user_id     UUID        REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    original_name_manual TEXT,       -- nama asli jika original tidak terdaftar
    replacement_user_id  UUID        REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    replacement_name     TEXT,       -- nama manual pengganti jika belum terdaftar
    reason               TEXT,       -- 'sakit', 'cuti', 'tugas luar', dll
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(schedule_date, shift_id, crew_id, role_in_crew),
    CONSTRAINT chk_override_replacement CHECK (
        replacement_user_id IS NOT NULL OR (replacement_name IS NOT NULL AND replacement_name <> '')
    )
);

-- ----------------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_shift_crews_plant
    ON public.shift_crews(plant_id, is_active);

CREATE INDEX IF NOT EXISTS idx_crew_members_crew
    ON public.shift_crew_members(crew_id);

CREATE INDEX IF NOT EXISTS idx_crew_members_user
    ON public.shift_crew_members(user_id);

CREATE INDEX IF NOT EXISTS idx_crew_schedule_date_shift
    ON public.shift_crew_schedule(schedule_date, shift_id);

CREATE INDEX IF NOT EXISTS idx_crew_schedule_crew
    ON public.shift_crew_schedule(crew_id);

CREATE INDEX IF NOT EXISTS idx_crew_overrides_date_shift
    ON public.shift_crew_overrides(schedule_date, shift_id);

-- ----------------------------------------------------------------------------
-- RLS Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.shift_crews           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_crew_members    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_crew_schedule   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_crew_overrides  ENABLE ROW LEVEL SECURITY;

-- shift_crews: semua authenticated bisa baca; hanya admin yang bisa write
DROP POLICY IF EXISTS "Authenticated read shift_crews"        ON public.shift_crews;
DROP POLICY IF EXISTS "Admins manage shift_crews"             ON public.shift_crews;

CREATE POLICY "Authenticated read shift_crews" ON public.shift_crews
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage shift_crews" ON public.shift_crews
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ));

-- shift_crew_members: semua authenticated baca; hanya admin write
DROP POLICY IF EXISTS "Authenticated read shift_crew_members" ON public.shift_crew_members;
DROP POLICY IF EXISTS "Admins manage shift_crew_members"      ON public.shift_crew_members;

CREATE POLICY "Authenticated read shift_crew_members" ON public.shift_crew_members
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage shift_crew_members" ON public.shift_crew_members
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ));

-- shift_crew_schedule: semua authenticated baca; hanya admin write
DROP POLICY IF EXISTS "Authenticated read shift_crew_schedule" ON public.shift_crew_schedule;
DROP POLICY IF EXISTS "Admins manage shift_crew_schedule"      ON public.shift_crew_schedule;

CREATE POLICY "Authenticated read shift_crew_schedule" ON public.shift_crew_schedule
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage shift_crew_schedule" ON public.shift_crew_schedule
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ));

-- shift_crew_overrides: semua authenticated baca; hanya admin write
DROP POLICY IF EXISTS "Authenticated read shift_crew_overrides" ON public.shift_crew_overrides;
DROP POLICY IF EXISTS "Admins manage shift_crew_overrides"      ON public.shift_crew_overrides;

CREATE POLICY "Authenticated read shift_crew_overrides" ON public.shift_crew_overrides
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage shift_crew_overrides" ON public.shift_crew_overrides
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.user_profiles
        WHERE id = auth.uid() AND role IN ('admin', 'manager')
    ));

-- ----------------------------------------------------------------------------
-- Triggers: auto-update updated_at
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS update_shift_crews_updated_at          ON public.shift_crews;
DROP TRIGGER IF EXISTS update_shift_crew_members_updated_at   ON public.shift_crew_members;
DROP TRIGGER IF EXISTS update_shift_crew_schedule_updated_at  ON public.shift_crew_schedule;

CREATE TRIGGER update_shift_crews_updated_at
    BEFORE UPDATE ON public.shift_crews
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_shift_crew_members_updated_at
    BEFORE UPDATE ON public.shift_crew_members
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_shift_crew_schedule_updated_at
    BEFORE UPDATE ON public.shift_crew_schedule
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
