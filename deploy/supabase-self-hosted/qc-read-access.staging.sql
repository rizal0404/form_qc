-- Apply to the isolated Form QC staging copy after snapshot reconciliation.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

REVOKE SELECT ON TABLE public.analysis_records FROM PUBLIC, anon;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.analysis_records;

REVOKE EXECUTE ON FUNCTION public.get_aggregated_report(uuid, timestamptz, timestamptz, text, text)
    FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_daily_report_for_export(uuid, timestamptz, timestamptz)
    FROM PUBLIC, anon;

DO $$
BEGIN
  IF has_any_column_privilege('anon', 'public.analysis_records', 'SELECT')
     OR has_function_privilege('anon', 'public.get_aggregated_report(uuid,timestamptz,timestamptz,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_daily_report_for_export(uuid,timestamptz,timestamptz)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Anonymous access to QC records or QC reporting remains';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.analysis_records', 'SELECT')
     OR NOT has_function_privilege('authenticated', 'public.get_aggregated_report(uuid,timestamptz,timestamptz,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_daily_report_for_export(uuid,timestamptz,timestamptz)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.get_daily_report_for_export(uuid,timestamptz,timestamptz)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'A supported QC read path lost access';
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
