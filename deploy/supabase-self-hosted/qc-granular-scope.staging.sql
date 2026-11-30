-- Requires qc-plant-scope.staging.sql on the isolated Form QC staging copy.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE postgres;

DO $guard$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_policy
        WHERE polrelid = 'public.analysis_records'::regclass
          AND polname = 'Authenticated read analysis_records'
          AND pg_catalog.pg_get_expr(polqual, polrelid) LIKE '%can_access_qc_sample%'
    ) THEN
        RAISE EXCEPTION 'Apply qc-plant-scope.staging.sql first';
    END IF;
END;
$guard$;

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
            ) AS plant_ids,
                profile.access_rules #> '{permissions,scope,units}' AS unit_ids,
                profile.access_rules #> '{permissions,scope,sub_units}' AS sub_unit_ids
        ) AS scope
        WHERE profile.id = (SELECT auth.uid())
          AND (
              profile.role = 'admin'
              OR (
                  profile.role IN ('operator', 'analyst', 'manager', 'guest')
                  AND plant.id IS NOT NULL
                  AND jsonb_typeof(scope.plant_ids) = 'array'
                  AND (scope.plant_ids ? '*' OR scope.plant_ids ? plant.id::text)
                  AND CASE jsonb_typeof(scope.unit_ids)
                        WHEN 'array' THEN scope.unit_ids = '[]'::jsonb
                            OR scope.unit_ids ? '*' OR scope.unit_ids ? unit.id::text
                        ELSE scope.unit_ids IS NULL
                      END
                  AND CASE jsonb_typeof(scope.sub_unit_ids)
                        WHEN 'array' THEN scope.sub_unit_ids = '[]'::jsonb
                            OR scope.sub_unit_ids ? '*' OR scope.sub_unit_ids ? sub_unit.id::text
                        ELSE scope.sub_unit_ids IS NULL
                      END
                  AND (
                      NOT p_for_write
                      OR (profile.role = 'operator' AND sample.sample_type = 'hourly')
                      OR (profile.role = 'analyst' AND sample.sample_type = 'composite')
                  )
              )
          )
    );
$$;

CREATE FUNCTION form_qc_private.qc_parameter_write_allowed(
    old_sample_id uuid, new_sample_id uuid,
    old_values jsonb, new_values jsonb,
    old_production_values jsonb, new_production_values jsonb
)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    profile_role text;
    allowed_categories jsonb;
BEGIN
    SELECT profile.role, coalesce(
        profile.access_rules #> '{permissions,scope,categories}',
        CASE WHEN profile.role = 'analyst' THEN profile.access_rules -> 'allowed_categories' END
    )
    INTO profile_role, allowed_categories
    FROM public.user_profiles AS profile
    WHERE profile.id = (SELECT auth.uid());

    IF profile_role = 'admin' OR allowed_categories IS NULL OR allowed_categories = '[]'::jsonb THEN
        RETURN true;
    END IF;

    IF jsonb_typeof(allowed_categories) <> 'array'
       OR coalesce(jsonb_typeof(old_values), 'object') <> 'object'
       OR coalesce(jsonb_typeof(new_values), 'object') <> 'object'
       OR coalesce(jsonb_typeof(old_production_values), 'object') <> 'object'
       OR coalesce(jsonb_typeof(new_production_values), 'object') <> 'object'
    THEN
        RETURN false;
    END IF;

    IF allowed_categories ? '*' THEN
        RETURN true;
    END IF;

    -- A missing key and a JSON null both represent an empty measurement.
    -- On sample reassignment, check populated values against both sample catalogs.
    RETURN NOT EXISTS (
        WITH changed_values AS (
            SELECT key.code,
                   nullif(data.before_map -> key.code, 'null'::jsonb) AS before_value,
                   nullif(data.after_map -> key.code, 'null'::jsonb) AS after_value
            FROM (VALUES (old_values, new_values), (old_production_values, new_production_values))
                   AS data(before_map, after_map)
            CROSS JOIN LATERAL jsonb_object_keys(
                coalesce(data.before_map, '{}'::jsonb) || coalesce(data.after_map, '{}'::jsonb)
            ) AS key(code)
            WHERE old_sample_id IS DISTINCT FROM new_sample_id
               OR nullif(data.before_map -> key.code, 'null'::jsonb)
                  IS DISTINCT FROM nullif(data.after_map -> key.code, 'null'::jsonb)
        )
        SELECT 1
        FROM changed_values AS change
        CROSS JOIN LATERAL (
            VALUES (old_sample_id, change.before_value), (new_sample_id, change.after_value)
        ) AS touched(sample_id, value)
        LEFT JOIN public.parameters AS parameter
          ON parameter.sample_definition_id = touched.sample_id AND parameter.code = change.code
        WHERE touched.value IS NOT NULL
          AND (
              parameter.id IS NULL
              OR NOT (allowed_categories ? coalesce(nullif(parameter.category, ''), CASE
                  WHEN parameter.is_calculated THEN 'Calculated'
                  WHEN parameter.parameter_type = 'production_input' THEN 'Production'
                  ELSE 'Manual'
              END))
          )
    );
END;
$function$;

REVOKE ALL ON FUNCTION form_qc_private.qc_parameter_write_allowed(uuid, uuid, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION form_qc_private.qc_parameter_write_allowed(uuid, uuid, jsonb, jsonb, jsonb, jsonb) TO authenticated;

CREATE FUNCTION form_qc_private.check_qc_parameter_write()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
BEGIN
    IF current_user = 'authenticated' AND NOT form_qc_private.qc_parameter_write_allowed(
        OLD.sample_definition_id, NEW.sample_definition_id,
        OLD.values, NEW.values,
        OLD.production_values, NEW.production_values
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'QC parameter category is outside the write scope';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION form_qc_private.check_qc_parameter_write() FROM PUBLIC;

-- An AFTER trigger observes the final INSERT or UPDATE. In an upsert it can
-- distinguish changed values from existing values carried in the conflict payload.
CREATE TRIGGER qc_parameter_write_scope
AFTER INSERT OR UPDATE OF sample_definition_id, values, production_values
ON public.analysis_records FOR EACH ROW
EXECUTE FUNCTION form_qc_private.check_qc_parameter_write();

COMMIT;
