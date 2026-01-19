-- ============================================================================
-- RLS POLICIES FOR CONTROL SAMPLE TABLES
-- Migration: 20260119_control_sample_rls_policies
-- ============================================================================

-- Enable RLS
ALTER TABLE public.control_sample_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.control_sample_parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.control_sample_true_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.control_sample_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.control_sample_config ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- CONTROL SAMPLE TYPES
-- ============================================================================
CREATE POLICY "Authenticated users can read control_sample_types" ON public.control_sample_types
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage control_sample_types" ON public.control_sample_types
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- ============================================================================
-- CONTROL SAMPLE PARAMETERS
-- ============================================================================
CREATE POLICY "Authenticated users can read control_sample_parameters" ON public.control_sample_parameters
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage control_sample_parameters" ON public.control_sample_parameters
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- ============================================================================
-- CONTROL SAMPLE TRUE VALUES
-- ============================================================================
CREATE POLICY "Authenticated users can read control_sample_true_values" ON public.control_sample_true_values
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Supervisors can manage control_sample_true_values" ON public.control_sample_true_values
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE id = auth.uid() AND role IN ('admin', 'supervisor')
        )
    );

-- ============================================================================
-- CONTROL SAMPLE RECORDS
-- ============================================================================
CREATE POLICY "Authenticated users can read control_sample_records" ON public.control_sample_records
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can insert control_sample_records" ON public.control_sample_records
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can update control_sample_records" ON public.control_sample_records
    FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "Supervisors can delete control_sample_records" ON public.control_sample_records
    FOR DELETE USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE id = auth.uid() AND role IN ('admin', 'supervisor')
        )
    );

-- ============================================================================
-- CONTROL SAMPLE CONFIG
-- ============================================================================
CREATE POLICY "Authenticated users can read control_sample_config" ON public.control_sample_config
    FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage control_sample_config" ON public.control_sample_config
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM user_profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );
