-- Apply after qc-read-access.staging.sql on the isolated Form QC staging copy.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_policy
        WHERE polrelid = 'public.analysis_records'::regclass
          AND polname = 'Enable read access for all users'
    ) OR has_any_column_privilege('anon', 'public.analysis_records', 'SELECT')
       OR has_function_privilege('anon', 'public.get_aggregated_report(uuid,timestamptz,timestamptz,text,text)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.get_daily_report_for_export(uuid,timestamptz,timestamptz)', 'EXECUTE')
    THEN
        RAISE EXCEPTION 'Apply qc-read-access.staging.sql first';
    END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS form_qc_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA form_qc_private FROM PUBLIC;
GRANT USAGE ON SCHEMA form_qc_private TO authenticated;

CREATE OR REPLACE FUNCTION form_qc_private.can_access_qc_sample(p_sample_id uuid, p_for_write boolean)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_profiles AS profile
        LEFT JOIN public.sample_definitions AS sample ON sample.id = p_sample_id
        LEFT JOIN public.sub_units AS sub_unit ON sub_unit.id = sample.sub_unit_id
        LEFT JOIN public.units AS unit ON unit.id = sub_unit.unit_id
        LEFT JOIN public.plants AS plant ON plant.id = unit.plant_id
        CROSS JOIN LATERAL (
            SELECT coalesce(
                profile.access_rules #> '{permissions,scope,plants}',
                profile.access_rules -> 'allowed_plants',
                profile.access_rules -> 'plants'
            ) AS plant_ids
        ) AS scope
        WHERE profile.id = (SELECT auth.uid())
          AND (
              profile.role = 'admin'
              OR (
                  profile.role IN ('operator', 'analyst', 'manager', 'guest')
                  AND plant.id IS NOT NULL
                  AND jsonb_typeof(scope.plant_ids) = 'array'
                  AND (scope.plant_ids ? '*' OR scope.plant_ids ? plant.id::text)
                  AND (
                      NOT p_for_write
                      OR (profile.role = 'operator' AND sample.sample_type = 'hourly')
                      OR (profile.role = 'analyst' AND sample.sample_type = 'composite')
                  )
              )
          )
    );
$$;
REVOKE ALL ON FUNCTION form_qc_private.can_access_qc_sample(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION form_qc_private.can_access_qc_sample(uuid, boolean) TO authenticated;

-- Scope comes from the profile. GoTrue creates it through the existing trigger.
ALTER POLICY "System can insert profiles" ON public.user_profiles TO service_role;

ALTER POLICY "Authenticated read analysis_records" ON public.analysis_records
    TO authenticated
    USING (form_qc_private.can_access_qc_sample(sample_definition_id, false));
ALTER POLICY "Data entry users can insert" ON public.analysis_records
    TO authenticated
    WITH CHECK (form_qc_private.can_access_qc_sample(sample_definition_id, true));
ALTER POLICY "Data entry users can update" ON public.analysis_records
    TO authenticated
    USING (form_qc_private.can_access_qc_sample(sample_definition_id, true))
    WITH CHECK (form_qc_private.can_access_qc_sample(sample_definition_id, true));

-- Keep the reports' logic, signatures and ACLs. Their reads now obey caller RLS.
ALTER FUNCTION public.get_aggregated_report(uuid, timestamptz, timestamptz, text, text) SECURITY INVOKER;
ALTER FUNCTION public.get_daily_report_for_export(uuid, timestamptz, timestamptz) SECURITY INVOKER;

NOTIFY pgrst, 'reload schema';
COMMIT;
