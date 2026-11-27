BEGIN;

CREATE OR REPLACE FUNCTION public.delete_old_records(
    p_before_date TIMESTAMPTZ,
    p_sample_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    actor_id UUID := auth.uid();
    deleted_count INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.user_profiles
        WHERE id = actor_id AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'Only administrators may delete old QC records'
            USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.analysis_records
    WHERE scheduled_time < p_before_date
      AND (p_sample_id IS NULL OR sample_definition_id = p_sample_id);

    GET DIAGNOSTICS deleted_count = ROW_COUNT;

    RETURN json_build_object(
        'success', true,
        'deleted_count', deleted_count,
        'before_date', p_before_date,
        'sample_id', p_sample_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_old_records(TIMESTAMPTZ, UUID)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_old_records(TIMESTAMPTZ, UUID)
    TO authenticated;

DO $$
DECLARE
    routine_oid OID := 'public.delete_old_records(timestamptz, uuid)'::regprocedure;
BEGIN
    IF has_function_privilege('anon', routine_oid, 'EXECUTE')
        OR has_function_privilege('service_role', routine_oid, 'EXECUTE')
        OR NOT has_function_privilege('authenticated', routine_oid, 'EXECUTE')
        OR EXISTS (
            SELECT 1
            FROM pg_proc AS routine
            CROSS JOIN LATERAL aclexplode(routine.proacl) AS acl
            WHERE routine.oid = routine_oid
              AND acl.privilege_type = 'EXECUTE'
              AND acl.grantee NOT IN (routine.proowner, 'authenticated'::regrole)
        )
    THEN
        RAISE EXCEPTION 'Unexpected effective privileges for delete_old_records';
    END IF;
END;
$$;

COMMIT;
