\set ON_ERROR_STOP on

DO $$
DECLARE
    profile_count INTEGER;
    mapping_count INTEGER;
    target_count INTEGER;
    rls_count INTEGER;
BEGIN
    SELECT count(*) INTO profile_count
    FROM public.cement_evaluation_profiles;
    IF profile_count <> 12 THEN
        RAISE EXCEPTION 'Expected 12 seeded profiles, found %', profile_count;
    END IF;

    SELECT count(*) INTO mapping_count
    FROM public.cement_evaluation_parameter_map;
    IF mapping_count < 300 THEN
        RAISE EXCEPTION 'Expected at least 300 seeded parameter maps, found %', mapping_count;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.cement_evaluation_parameter_map parameter_map
        JOIN public.cement_evaluation_profiles profile
          ON profile.id = parameter_map.profile_id
        JOIN public.sample_definitions sample
          ON sample.id = profile.cement_sample_id
        WHERE sample.name = 'CM 552 PCC'
          AND parameter_map.source_role = 'CLINKER'
          AND parameter_map.source_parameter = 'C2S'
          AND parameter_map.canonical_code = 'CLINKER_C2S'
    ) THEN
        RAISE EXCEPTION 'CM552 natural-key C2S mapping was not seeded';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.cement_evaluation_parameter_map parameter_map
        JOIN public.cement_evaluation_profiles profile
          ON profile.id = parameter_map.profile_id
        JOIN public.sample_definitions sample
          ON sample.id = profile.cement_sample_id
        WHERE sample.name = 'CM 419 OPC'
          AND parameter_map.source_role = 'CLINKER'
          AND parameter_map.source_parameter = 'H2O'
          AND parameter_map.canonical_code = 'CLINKER_H2O'
    ) THEN
        RAISE EXCEPTION 'CM419 report-derived clinker H2O mapping was not seeded';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.cement_evaluation_profiles profile
        JOIN public.sample_definitions sample
          ON sample.id = profile.cement_sample_id
        WHERE sample.name = 'CM 2 PCC'
          AND profile.xrd_lag_method = 'NONE'
          AND profile.xrd_sample_id IS NULL
    ) THEN
        RAISE EXCEPTION 'CM2 profile must explicitly disable unavailable XRD';
    END IF;

    SELECT count(*) INTO target_count
    FROM public.cement_evaluation_targets;
    IF target_count <> 0 THEN
        RAISE EXCEPTION 'Provisional quality targets must not be seeded';
    END IF;

    SELECT count(*) INTO rls_count
    FROM pg_class
    WHERE relname IN (
        'cement_evaluation_profiles',
        'cement_evaluation_parameter_map',
        'cement_evaluation_targets'
    )
      AND relrowsecurity;
    IF rls_count <> 3 THEN
        RAISE EXCEPTION 'Expected RLS on all 3 cement evaluation tables';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.security_audit_logs
        WHERE target_type = 'cement_evaluation_profiles'
          AND action = 'cement_evaluation.insert'
    ) THEN
        RAISE EXCEPTION 'Expected profile seed mutation to be audited';
    END IF;
END;
$$;

BEGIN;
SET LOCAL ROLE authenticated;

SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);

DO $$
BEGIN
    IF (SELECT count(*) FROM public.cement_evaluation_profiles) <> 0 THEN
        RAISE EXCEPTION 'Permission-off analyst must not read evaluation profiles';
    END IF;
END;
$$;

SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000001',
    true
);

DO $$
DECLARE
    sample_id UUID;
BEGIN
    SELECT cement_sample_id
      INTO sample_id
      FROM public.cement_evaluation_profiles
      ORDER BY cement_sample_id
      LIMIT 1;

    IF NOT public.can_access_cement_evaluation_sample(sample_id) THEN
        RAISE EXCEPTION 'Admin must pass the cement evaluation read helper';
    END IF;
    IF (SELECT count(*) FROM public.cement_evaluation_profiles) <> 12 THEN
        RAISE EXCEPTION 'Admin should read all evaluation profiles';
    END IF;
END;
$$;

SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000003',
    true
);

DO $$
BEGIN
    IF (SELECT count(*) FROM public.cement_evaluation_profiles) <> 12 THEN
        RAISE EXCEPTION 'Permission-on scoped analyst should read all evaluation profiles';
    END IF;
END;
$$;

ROLLBACK;

SELECT set_config(
    'cem_eval.test_sample_id',
    (
        SELECT id::TEXT
        FROM public.sample_definitions
        WHERE name = 'CM 552 PCC'
    ),
    false
);

BEGIN;
SET LOCAL ROLE authenticated;

SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000001',
    true
);

DO $$
DECLARE
    sample_id UUID := current_setting('cem_eval.test_sample_id')::UUID;
    saved_target public.cement_evaluation_targets%ROWTYPE;
BEGIN
    SELECT target.*
      INTO saved_target
      FROM public.save_cement_evaluation_targets(
          sample_id,
          jsonb_build_array(
              jsonb_build_object(
                  'cement_sample_id', sample_id,
                  'canonical_code', 'SO3',
                  'min_value', 1.4,
                  'max_value', NULL,
                  'nominal_value', NULL,
                  'warn_min', NULL,
                  'warn_max', NULL,
                  'unit', '%',
                  'effective_from', '2025-01-01',
                  'effective_to', '2025-12-31',
                  'specification_ref', 'SYNTHETIC-RPC',
                  'approval_status', 'APPROVED',
                  'approved_by', '00000000-0000-4000-8000-000000000002',
                  'approved_at', '2000-01-01T00:00:00Z'
              )
          )
      ) AS target;

    IF saved_target.id IS NULL THEN
        RAISE EXCEPTION 'Expected RPC to return one saved target';
    END IF;

    IF saved_target.approved_by IS DISTINCT FROM
        '00000000-0000-4000-8000-000000000001'::UUID
        OR saved_target.approved_at IS NULL
    THEN
        RAISE EXCEPTION 'RPC must derive approval attribution from auth.uid()';
    END IF;

    IF has_table_privilege(
        current_user,
        'public.cement_evaluation_targets',
        'INSERT'
    ) OR has_table_privilege(
        current_user,
        'public.cement_evaluation_targets',
        'UPDATE'
    ) OR has_table_privilege(
        current_user,
        'public.cement_evaluation_targets',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'Authenticated role must not retain direct target DML';
    END IF;
END;
$$;

ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;

SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);

DO $$
BEGIN
    BEGIN
        PERFORM *
        FROM public.save_cement_evaluation_targets(
            NULL,
            '[]'::JSONB
        );

        RAISE EXCEPTION 'Expected analyst RPC rejection';
    EXCEPTION
        WHEN insufficient_privilege THEN
            NULL;
    END;
END;
$$;

ROLLBACK;

INSERT INTO public.cement_evaluation_targets (
    cement_sample_id,
    canonical_code,
    min_value,
    unit,
    effective_from,
    effective_to,
    specification_ref,
    approval_status,
    approved_by,
    approved_at
)
SELECT
    id,
    'SO3',
    1.5,
    '%',
    DATE '2026-01-01',
    DATE '2026-12-31',
    'SYNTHETIC-SPEC',
    'APPROVED',
    '00000000-0000-4000-8000-000000000001',
    now()
FROM public.sample_definitions
WHERE name = 'CM 552 PCC';

DO $$
DECLARE
    psd_mapping_count INTEGER;
    psd_policy_count INTEGER;
BEGIN
    SELECT count(*) INTO psd_mapping_count
    FROM public.cement_evaluation_parameter_map
    WHERE source_type = 'PSD'
      AND source_field = 'psd_metrics'
      AND aggregation_method = 'MEAN'
      AND is_active;

    IF psd_mapping_count <> 108 THEN
        RAISE EXCEPTION 'Expected 108 default PSD mappings (12 profiles x 9), found %', psd_mapping_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.cement_evaluation_parameter_map
        WHERE source_type = 'PSD'
          AND canonical_code IN ('PSD_SPAN', 'PSD_SSA', 'PSD_UNIFORMITY')
          AND unit IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Controlled-spec-pending PSD units must remain NULL';
    END IF;

    SELECT count(*) INTO psd_policy_count
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'psd_cements_analysis'
      AND policyname = 'psd_cements_analysis_select_cement_evaluation';

    IF psd_policy_count <> 1 THEN
        RAISE EXCEPTION 'Expected Cement Evaluation PSD read policy';
    END IF;
END;
$$;

DO $$
BEGIN
    BEGIN
        INSERT INTO public.cement_evaluation_targets (
            cement_sample_id,
            canonical_code,
            min_value,
            unit,
            effective_from,
            specification_ref,
            approval_status,
            approved_by,
            approved_at
        )
        SELECT
            id,
            'SO3',
            1.6,
            '%',
            DATE '2026-06-01',
            'SYNTHETIC-OVERLAP',
            'APPROVED',
            '00000000-0000-4000-8000-000000000001',
            now()
        FROM public.sample_definitions
        WHERE name = 'CM 552 PCC';

        RAISE EXCEPTION 'Expected overlapping approved target rejection';
    EXCEPTION
        WHEN exclusion_violation THEN
            NULL;
    END;

    BEGIN
        INSERT INTO public.cement_evaluation_targets (
            cement_sample_id,
            canonical_code,
            min_value,
            unit,
            effective_from,
            specification_ref
        )
        SELECT
            id,
            'SO3',
            1.6,
            'MPa',
            DATE '2027-01-01',
            'SYNTHETIC-UNIT-MISMATCH'
        FROM public.sample_definitions
        WHERE name = 'CM 553 PCC';

        RAISE EXCEPTION 'Expected target unit mismatch rejection';
    EXCEPTION
        WHEN check_violation THEN
            NULL;
    END;

    BEGIN
        INSERT INTO public.cement_evaluation_targets (
            cement_sample_id,
            canonical_code,
            min_value,
            max_value,
            unit,
            effective_from,
            specification_ref
        )
        SELECT
            id,
            'SO3',
            3,
            2,
            '%',
            DATE '2027-01-01',
            'SYNTHETIC-INVALID-RANGE'
        FROM public.sample_definitions
        WHERE name = 'CM 553 PCC';

        RAISE EXCEPTION 'Expected invalid target range rejection';
    EXCEPTION
        WHEN check_violation THEN
            NULL;
    END;
END;
$$;

-- Draft targets may overlap because the evaluation engine ignores them.
INSERT INTO public.cement_evaluation_targets (
    cement_sample_id,
    canonical_code,
    min_value,
    unit,
    effective_from,
    specification_ref,
    approval_status
)
SELECT
    id,
    'SO3',
    1.7,
    '%',
    DATE '2026-06-01',
    'SYNTHETIC-DRAFT',
    'DRAFT'
FROM public.sample_definitions
WHERE name = 'CM 552 PCC';
