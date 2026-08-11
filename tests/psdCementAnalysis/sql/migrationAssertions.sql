\set ON_ERROR_STOP on

DO $$
DECLARE
    rls_count INTEGER;
BEGIN
    IF to_regclass('public.psd_cements_analysis') IS NULL
       OR to_regclass('public.psd_cement_import_batches') IS NULL
    THEN
        RAISE EXCEPTION 'PSD tables were not created';
    END IF;

    SELECT count(*)
      INTO rls_count
      FROM pg_class
     WHERE relname IN ('psd_cements_analysis', 'psd_cement_import_batches')
       AND relrowsecurity;
    IF rls_count <> 2 THEN
        RAISE EXCEPTION 'Expected RLS on both PSD tables, found %', rls_count;
    END IF;

    IF NOT public.is_valid_psd_result_sizes(public.test_psd_result_sizes()) THEN
        RAISE EXCEPTION 'Expected canonical 42-bin distribution to be valid';
    END IF;
    IF public.is_valid_psd_result_sizes(
        public.test_psd_result_sizes() || jsonb_build_object('unexpected', 0)
    ) THEN
        RAISE EXCEPTION 'Unexpected distribution key must be rejected';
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

SELECT public.commit_psd_cement_import(
    public.test_psd_payload(
        repeat('a', 64),
        repeat('b', 64),
        public.test_psd_row(
            '20000000-0000-4000-8000-000000000553',
            'PCC FM 5.53/92 12/06',
            DATE '2026-06-12',
            12,
            4,
            repeat('1', 64),
            NULL
        ),
        'TONASA 5',
        'CM 553 PCC'
    )
);
COMMIT;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.psd_cements_analysis) <> 1
       OR (SELECT count(*) FROM public.psd_cement_import_batches) <> 1
    THEN
        RAISE EXCEPTION 'Initial PSD RPC commit did not insert one batch/row';
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM public.security_audit_logs
        WHERE target_type = 'psd_cements_analysis'
          AND action = 'psd_cement.insert'
    ) THEN
        RAISE EXCEPTION 'Expected PSD row insert audit record';
    END IF;
END;
$$;

-- Identical file is a no-op and returns the original batch.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);

DO $$
DECLARE
    result JSONB;
BEGIN
    result := public.commit_psd_cement_import(
        public.test_psd_payload(
            repeat('a', 64),
            repeat('b', 64),
            public.test_psd_row(
                '20000000-0000-4000-8000-000000000553',
                'PCC FM 5.53/92 12/06',
                DATE '2026-06-12',
                12,
                4,
                repeat('1', 64),
                NULL
            ),
            'TONASA 5',
            'CM 553 PCC'
        )
    );
    IF COALESCE((result ->> 'wasNoOp')::BOOLEAN, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'Identical PSD file must return wasNoOp=true';
    END IF;
END;
$$;
COMMIT;

-- Flat CSV/XLSX provenance starts directly below its row-1 header.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);
SELECT public.commit_psd_cement_import(
    public.test_psd_payload(
        repeat('5', 64),
        repeat('6', 64),
        public.test_psd_row(
            '20000000-0000-4000-8000-000000000553',
            'PCC FM 5.53/96 16/06',
            DATE '2026-06-16',
            16,
            2,
            repeat('0', 64),
            NULL
        ),
        'TONASA 5',
        'CM 553 PCC'
    )
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.psd_cements_analysis
        WHERE record_hash = repeat('0', 64)
          AND source_excel_row = 2
    ) THEN
        RAISE EXCEPTION 'Flat source row 2 was not accepted';
    END IF;
END;
$$;
ROLLBACK;

-- Direct authenticated mutation remains disabled while scoped reads work.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);
DO $$
BEGIN
    IF has_table_privilege(current_user, 'public.psd_cements_analysis', 'INSERT')
       OR has_table_privilege(current_user, 'public.psd_cements_analysis', 'UPDATE')
       OR has_table_privilege(current_user, 'public.psd_cements_analysis', 'DELETE')
    THEN
        RAISE EXCEPTION 'Authenticated role must not have direct PSD DML';
    END IF;
    IF (SELECT count(*) FROM public.psd_cements_analysis) <> 1 THEN
        RAISE EXCEPTION 'Scoped manager should read its plant PSD row';
    END IF;
END;
$$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000003',
    true
);
DO $$
BEGIN
    IF (SELECT count(*) FROM public.psd_cements_analysis) <> 0 THEN
        RAISE EXCEPTION 'Other-plant manager must not read Tonasa 5 PSD rows';
    END IF;
END;
$$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000004',
    true
);
DO $$
BEGIN
    IF (SELECT count(*) FROM public.psd_cements_analysis) <> 0 THEN
        RAISE EXCEPTION 'Permission-off analyst must not read PSD rows';
    END IF;
    BEGIN
        PERFORM public.commit_psd_cement_import(
            public.test_psd_payload(
                repeat('c', 64),
                repeat('d', 64),
                public.test_psd_row(
                    '20000000-0000-4000-8000-000000000553',
                    'PCC FM 5.53/93 13/06',
                    DATE '2026-06-13',
                    13,
                    5,
                    repeat('2', 64),
                    NULL
                ),
                'TONASA 5',
                'CM 553 PCC'
            )
        );
        RAISE EXCEPTION 'Expected analyst import rejection';
    EXCEPTION
        WHEN insufficient_privilege THEN NULL;
    END;
END;
$$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000005',
    true
);
DO $$
BEGIN
    IF (SELECT count(*) FROM public.psd_cements_analysis) <> 1 THEN
        RAISE EXCEPTION 'Permission-on scoped analyst should read PSD rows';
    END IF;
END;
$$;
ROLLBACK;

-- Two-row transaction rolls back fully when the second row violates Dx order.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);
DO $$
DECLARE
    first_row JSONB;
    invalid_row JSONB;
    payload JSONB;
BEGIN
    first_row := public.test_psd_row(
        '20000000-0000-4000-8000-000000000553',
        'PCC FM 5.53/93 13/06',
        DATE '2026-06-13',
        13,
        5,
        repeat('2', 64),
        NULL
    );
    invalid_row := public.test_psd_row(
        '20000000-0000-4000-8000-000000000553',
        'PCC FM 5.53/94 14/06',
        DATE '2026-06-14',
        14,
        6,
        repeat('3', 64),
        NULL
    ) || jsonb_build_object('dx10Um', 30);
    payload := public.test_psd_payload(
        repeat('c', 64),
        repeat('d', 64),
        first_row,
        'TONASA 5',
        'CM 553 PCC'
    );
    payload := jsonb_set(
        payload,
        '{payload,rows}',
        jsonb_build_array(first_row, invalid_row)
    );

    BEGIN
        PERFORM public.commit_psd_cement_import(payload);
        RAISE EXCEPTION 'Expected invalid batch rejection';
    EXCEPTION
        WHEN check_violation THEN NULL;
    END;

    IF EXISTS (
        SELECT 1 FROM public.psd_cement_import_batches
        WHERE source_file_sha256 = repeat('c', 64)
    ) OR EXISTS (
        SELECT 1 FROM public.psd_cements_analysis
        WHERE record_hash IN (repeat('2', 64), repeat('3', 64))
    ) THEN
        RAISE EXCEPTION 'Rejected batch must roll back every insert';
    END IF;
END;
$$;
ROLLBACK;

-- A changed business key requires explicit supersede approval.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);
DO $$
DECLARE
    old_id UUID;
    correction_row JSONB;
BEGIN
    SELECT id INTO old_id
    FROM public.psd_cements_analysis
    WHERE record_status = 'ACTIVE';

    correction_row := public.test_psd_row(
        '20000000-0000-4000-8000-000000000553',
        'PCC FM 5.53/92 12/06',
        DATE '2026-06-12',
        12,
        4,
        repeat('4', 64),
        NULL
    );

    BEGIN
        PERFORM public.commit_psd_cement_import(
            public.test_psd_payload(
                repeat('e', 64),
                repeat('f', 64),
                correction_row,
                'TONASA 5',
                'CM 553 PCC'
            )
        );
        RAISE EXCEPTION 'Expected conflict without supersedesId';
    EXCEPTION
        WHEN unique_violation THEN NULL;
    END;

    correction_row := jsonb_set(
        correction_row,
        '{supersedesId}',
        to_jsonb(old_id::TEXT)
    );
    PERFORM public.commit_psd_cement_import(
        public.test_psd_payload(
            repeat('e', 64),
            repeat('f', 64),
            correction_row,
            'TONASA 5',
            'CM 553 PCC'
        )
    );
END;
$$;
COMMIT;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.psd_cements_analysis WHERE record_status = 'ACTIVE') <> 1
       OR (SELECT count(*) FROM public.psd_cements_analysis WHERE record_status = 'SUPERSEDED') <> 1
    THEN
        RAISE EXCEPTION 'Correction must retain one active and one superseded row';
    END IF;
    IF NOT EXISTS (
        SELECT 1
        FROM public.psd_cements_analysis old_row
        JOIN public.psd_cements_analysis new_row
          ON new_row.supersedes_id = old_row.id
         AND old_row.superseded_by_id = new_row.id
        WHERE old_row.record_status = 'SUPERSEDED'
          AND new_row.record_status = 'ACTIVE'
    ) THEN
        RAISE EXCEPTION 'Correction lineage is incomplete';
    END IF;
END;
$$;

-- Current-month workbook rows may have pending/non-authoritative context C:I.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config(
    'request.jwt.claim.sub',
    '00000000-0000-4000-8000-000000000002',
    true
);
DO $$
DECLARE
    nullable_context_row JSONB;
BEGIN
    nullable_context_row := public.test_psd_row(
        '20000000-0000-4000-8000-000000000553',
        'PCC FM 5.53/95 15/06',
        DATE '2026-06-15',
        15,
        7,
        repeat('9', 64),
        NULL
    ) || jsonb_build_object(
        'sourceKt3d', NULL,
        'sourceKt7d', NULL,
        'sourceKt28d', NULL,
        'sourceResidue45UmPct', NULL,
        'sourceBlaine', NULL,
        'sourceBtl', NULL,
        'sourceLoi', NULL
    );

    PERFORM public.commit_psd_cement_import(
        public.test_psd_payload(
            repeat('7', 64),
            repeat('8', 64),
            nullable_context_row,
            'TONASA 5',
            'CM 553 PCC'
        )
    );
END;
$$;
COMMIT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.psd_cements_analysis
        WHERE record_hash = repeat('9', 64)
          AND source_kt_3d IS NULL
          AND source_kt_7d IS NULL
          AND source_kt_28d IS NULL
          AND source_residue_45_um_pct IS NULL
          AND source_blaine IS NULL
          AND source_btl IS NULL
          AND source_loi IS NULL
    ) THEN
        RAISE EXCEPTION 'Nullable PSD context C:I was not preserved as SQL NULL';
    END IF;
END;
$$;
