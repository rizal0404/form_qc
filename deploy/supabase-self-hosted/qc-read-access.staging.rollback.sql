-- Restore the read ACLs and policy from the reviewed Form QC staging snapshot.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

GRANT SELECT ON TABLE public.analysis_records TO anon;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.analysis_records;
CREATE POLICY "Enable read access for all users"
    ON public.analysis_records FOR SELECT TO PUBLIC USING (true);

GRANT EXECUTE ON FUNCTION public.get_aggregated_report(uuid, timestamptz, timestamptz, text, text)
    TO PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_report_for_export(uuid, timestamptz, timestamptz)
    TO PUBLIC, anon;

NOTIFY pgrst, 'reload schema';
COMMIT;
