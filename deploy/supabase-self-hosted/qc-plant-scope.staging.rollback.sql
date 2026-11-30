-- Remove the staging scope overlay and retain the earlier anonymous-access hardening.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

ALTER POLICY "System can insert profiles" ON public.user_profiles TO PUBLIC;
ALTER POLICY "Authenticated read analysis_records" ON public.analysis_records
    TO PUBLIC USING (auth.uid() IS NOT NULL);
ALTER POLICY "Data entry users can insert" ON public.analysis_records
    TO PUBLIC WITH CHECK (public.can_entry_data());

-- The staging snapshot had no explicit WITH CHECK. Restore that exact policy.
DROP POLICY "Data entry users can update" ON public.analysis_records;
CREATE POLICY "Data entry users can update" ON public.analysis_records
    FOR UPDATE TO PUBLIC USING (public.can_entry_data());

ALTER FUNCTION public.get_aggregated_report(uuid, timestamptz, timestamptz, text, text) SECURITY DEFINER;
ALTER FUNCTION public.get_daily_report_for_export(uuid, timestamptz, timestamptz) SECURITY DEFINER;
DROP FUNCTION form_qc_private.can_access_qc_sample(uuid, boolean);
DROP SCHEMA form_qc_private;

NOTIFY pgrst, 'reload schema';
COMMIT;
