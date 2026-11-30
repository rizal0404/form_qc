-- Restore the previously applied plant-only overlay.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

DROP TRIGGER qc_parameter_write_scope ON public.analysis_records;
DROP FUNCTION form_qc_private.check_qc_parameter_write();
DROP FUNCTION form_qc_private.qc_parameter_write_allowed(uuid, uuid, jsonb, jsonb, jsonb, jsonb);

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

COMMIT;
