-- Repair the direct-Supabase read gate used by cement evaluation RLS policies.
-- This migration is additive with respect to data: it replaces one helper
-- function and makes its execute privileges explicit.

CREATE OR REPLACE FUNCTION public.can_access_cement_evaluation_sample(
    target_sample_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    actor_id UUID := auth.uid();
    profile_role TEXT;
    rules JSONB;
    permission_value JSONB;
    allowed_plants JSONB;
    target_plant_id UUID;
    has_feature_permission BOOLEAN := false;
BEGIN
    IF actor_id IS NULL OR target_sample_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT
        lower(btrim(profile.role::TEXT)),
        COALESCE(profile.access_rules, '{}'::JSONB)
      INTO profile_role, rules
      FROM public.user_profiles profile
     WHERE profile.id = actor_id;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Admin is the rollout owner and is never constrained by feature/plant
    -- scope. This branch intentionally runs before hierarchy resolution.
    IF profile_role = 'admin' THEN
        RETURN true;
    END IF;

    permission_value := rules #> '{permissions,analysis,cement_evaluation}';
    has_feature_permission := CASE jsonb_typeof(permission_value)
        WHEN 'boolean' THEN (permission_value #>> '{}')::BOOLEAN
        WHEN 'string' THEN lower(permission_value #>> '{}') = 'true'
        ELSE false
    END;

    IF NOT has_feature_permission THEN
        RETURN false;
    END IF;

    SELECT unit_row.plant_id
      INTO target_plant_id
      FROM public.sample_definitions sample_row
      JOIN public.sub_units sub_unit_row
        ON sub_unit_row.id = sample_row.sub_unit_id
      JOIN public.units unit_row
        ON unit_row.id = sub_unit_row.unit_id
     WHERE sample_row.id = target_sample_id;

    IF target_plant_id IS NULL THEN
        RETURN false;
    END IF;

    allowed_plants := COALESCE(
        rules #> '{permissions,scope,plants}',
        rules -> 'plants',
        rules -> 'allowed_plants'
    );

    -- Preserve the application convention: missing scope means unrestricted,
    -- while an explicit empty or malformed scope denies access.
    IF allowed_plants IS NULL THEN
        RETURN true;
    END IF;
    IF jsonb_typeof(allowed_plants) <> 'array' THEN
        RETURN false;
    END IF;

    RETURN allowed_plants ? '*'
        OR allowed_plants ? target_plant_id::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_cement_evaluation_sample(UUID)
    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_cement_evaluation_sample(UUID)
    FROM anon;
GRANT EXECUTE ON FUNCTION public.can_access_cement_evaluation_sample(UUID)
    TO authenticated;

COMMENT ON FUNCTION public.can_access_cement_evaluation_sample(UUID) IS
    'Fail-closed cement evaluation read gate. Admin bypasses feature/scope; non-admin requires explicit feature permission and matching plant scope.';

NOTIFY pgrst, 'reload schema';

-- Controlled rollback (do not run automatically):
-- 1. Recreate the function body from
--    20260729120000_create_cement_evaluation_config.sql.
-- 2. GRANT EXECUTE ON FUNCTION
--    public.can_access_cement_evaluation_sample(UUID) TO PUBLIC.
