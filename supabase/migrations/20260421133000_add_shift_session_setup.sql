-- ============================================================================
-- Migration: Add Shift Session Setup Tables
-- Purpose : Support login-time shift selection and team context for operator and
--           analyst users.
-- Caller  : Frontend auth flow, REST auth routes, Supabase auth service.
-- Depends : public.user_profiles, public.shifts, update_updated_at_column().
-- Side effects:
--   - Creates user_shift_assignments and user_shift_sessions tables.
--   - Adds indexes and RLS policies for authenticated access.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_shift_assignments (
    user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_shift_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE RESTRICT,
    selection_mode TEXT NOT NULL CHECK (selection_mode IN ('auto', 'manual')),
    operator_name TEXT NOT NULL,
    analyst_1_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    analyst_1_name TEXT,
    analyst_2_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    analyst_2_name TEXT,
    other_team_member TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_shift_sessions_user_id
    ON public.user_shift_sessions(user_id, created_at DESC);

ALTER TABLE public.user_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_shift_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own shift assignments" ON public.user_shift_assignments;
CREATE POLICY "Users read own shift assignments" ON public.user_shift_assignments
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Admins manage shift assignments" ON public.user_shift_assignments;
CREATE POLICY "Admins manage shift assignments" ON public.user_shift_assignments
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Users read own shift sessions" ON public.user_shift_sessions;
CREATE POLICY "Users read own shift sessions" ON public.user_shift_sessions
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Operator analyst create own shift sessions" ON public.user_shift_sessions;
CREATE POLICY "Operator analyst create own shift sessions" ON public.user_shift_sessions
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role IN ('operator', 'analyst')
        )
    );

DROP POLICY IF EXISTS "Admins manage shift sessions" ON public.user_shift_sessions;
CREATE POLICY "Admins manage shift sessions" ON public.user_shift_sessions
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP TRIGGER IF EXISTS update_user_shift_assignments_updated_at ON public.user_shift_assignments;
CREATE TRIGGER update_user_shift_assignments_updated_at
    BEFORE UPDATE ON public.user_shift_assignments
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();
