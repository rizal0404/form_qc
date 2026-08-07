-- Allow workbook context C:I to be absent while PSD measurement J:BQ remains strict.
-- The June baseline was complete, but current-month workbooks legitimately contain
-- strength/context values that have not matured or have not been entered yet.

BEGIN;

CREATE OR REPLACE FUNCTION public.are_finite_psd_numerics(input_values NUMERIC[])
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
    SELECT NOT EXISTS (
        SELECT 1
        FROM unnest(input_values) AS input_value
        WHERE input_value IS NOT NULL
          AND input_value::TEXT IN ('NaN', 'Infinity', '-Infinity')
    );
$$;

ALTER TABLE public.psd_cements_analysis
    ALTER COLUMN source_kt_3d DROP NOT NULL,
    ALTER COLUMN source_kt_7d DROP NOT NULL,
    ALTER COLUMN source_kt_28d DROP NOT NULL,
    ALTER COLUMN source_residue_45_um_pct DROP NOT NULL,
    ALTER COLUMN source_blaine DROP NOT NULL,
    ALTER COLUMN source_btl DROP NOT NULL,
    ALTER COLUMN source_loi DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.commit_psd_cement_import(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    actor_id UUID := auth.uid();
    rows_payload JSONB;
    mapping_payload JSONB;
    row_payload JSONB;
    source_workbook_name_value TEXT;
    source_file_sha256_value TEXT;
    manifest_id_value TEXT;
    manifest_hash_value TEXT;
    timezone_value TEXT;
    period_year_value SMALLINT;
    period_month_value SMALLINT;
    reviewed_at_value TIMESTAMPTZ;
    import_batch_id_value UUID;
    existing_batch public.psd_cement_import_batches%ROWTYPE;
    sample_id_value UUID;
    mapping_count_value INTEGER;
    sample_date_value DATE;
    source_day_value SMALLINT;
    source_excel_row_value SMALLINT;
    requested_supersedes_id UUID;
    existing_business_id UUID;
    existing_business_hash TEXT;
    existing_source_id UUID;
    existing_source_hash TEXT;
    existing_id UUID;
    new_record_id UUID;
    inserted_count_value INTEGER := 0;
    skipped_count_value INTEGER := 0;
    superseded_count_value INTEGER := 0;
BEGIN
    IF actor_id IS NULL THEN
        RAISE EXCEPTION 'Authenticated Supabase session is required'
            USING ERRCODE = '42501';
    END IF;
    IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'PSD commit payload must be a JSON object'
            USING ERRCODE = '22023';
    END IF;

    manifest_id_value := btrim(p_payload ->> 'manifestId');
    manifest_hash_value := btrim(p_payload ->> 'manifestHash');
    source_file_sha256_value := btrim(p_payload ->> 'sourceFileSha256');
    reviewed_at_value := (p_payload ->> 'reviewedAt')::TIMESTAMPTZ;
    source_workbook_name_value := btrim(
        p_payload #>> '{payload,sourceWorkbookName}'
    );
    rows_payload := p_payload #> '{payload,rows}';
    mapping_payload := COALESCE(
        p_payload #> '{payload,mappings}',
        '[]'::JSONB
    );
    period_year_value := (p_payload #>> '{payload,period,year}')::SMALLINT;
    period_month_value := (p_payload #>> '{payload,period,month}')::SMALLINT;
    timezone_value := btrim(p_payload #>> '{payload,period,timezone}');

    IF manifest_id_value IS NULL OR manifest_id_value = '' THEN
        RAISE EXCEPTION 'Manifest id is required' USING ERRCODE = '22023';
    END IF;
    IF manifest_hash_value !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Manifest hash must be lowercase SHA-256'
            USING ERRCODE = '22023';
    END IF;
    IF source_file_sha256_value !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'Source file hash must be lowercase SHA-256'
            USING ERRCODE = '22023';
    END IF;
    IF source_file_sha256_value IS DISTINCT FROM
        p_payload #>> '{payload,sourceFileSha256}'
    THEN
        RAISE EXCEPTION 'Outer and normalized source file hashes differ'
            USING ERRCODE = '22023';
    END IF;
    IF source_workbook_name_value IS NULL OR source_workbook_name_value = ''
       OR timezone_value IS NULL OR timezone_value = ''
       OR period_year_value NOT BETWEEN 2000 AND 2100
       OR period_month_value NOT BETWEEN 1 AND 12
    THEN
        RAISE EXCEPTION 'Workbook and import period metadata are invalid'
            USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(rows_payload) <> 'array'
       OR jsonb_array_length(rows_payload) = 0
       OR jsonb_array_length(rows_payload) > 5000
    THEN
        RAISE EXCEPTION 'PSD rows must be a non-empty JSON array of at most 5000 rows'
            USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(mapping_payload) <> 'array' THEN
        RAISE EXCEPTION 'PSD mapping evidence must be a JSON array'
            USING ERRCODE = '22023';
    END IF;

    SELECT batch.*
      INTO existing_batch
      FROM public.psd_cement_import_batches batch
     WHERE batch.source_file_sha256 = source_file_sha256_value;

    IF FOUND THEN
        RETURN jsonb_build_object(
            'importBatchId', existing_batch.id,
            'committedAt', existing_batch.committed_at,
            'insertedCount', existing_batch.inserted_count,
            'skippedCount', existing_batch.skipped_count,
            'supersededCount', existing_batch.superseded_count,
            'wasNoOp', true
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.psd_cement_import_batches batch
        WHERE batch.manifest_hash = manifest_hash_value
    ) THEN
        RAISE EXCEPTION 'Manifest hash is already associated with another file'
            USING ERRCODE = '23505';
    END IF;

    FOR row_payload IN
        SELECT value FROM jsonb_array_elements(rows_payload)
    LOOP
        IF jsonb_typeof(row_payload) <> 'object' THEN
            RAISE EXCEPTION 'Every PSD row must be a JSON object'
                USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM (
                VALUES
                    ('dx10Um'), ('dx50Um'), ('dx90Um'),
                    ('below3UmPct'), ('below30UmPct'),
                    ('range3To30FormulaPct'), ('above45UmPct'), ('span'),
                    ('weightedResidualPct'), ('d43Um'),
                    ('laserObscurationPct'), ('asd3Um'), ('gsd3'),
                    ('resultInRange3To30Pct'), ('span30To3'),
                    ('specificSurfaceArea'), ('uniformity'), ('d32Um'),
                    ('sourceDay'), ('sourceExcelRow')
            ) AS required_numeric(field_name)
            WHERE jsonb_typeof(row_payload -> required_numeric.field_name)
                IS DISTINCT FROM 'number'
        ) THEN
            RAISE EXCEPTION 'PSD row required numeric fields must be JSON numbers'
                USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM (
                VALUES
                    ('sourceKt3d'), ('sourceKt7d'), ('sourceKt28d'),
                    ('sourceResidue45UmPct'), ('sourceBlaine'),
                    ('sourceBtl'), ('sourceLoi')
            ) AS optional_numeric(field_name)
            WHERE jsonb_typeof(row_payload -> optional_numeric.field_name)
                    IS DISTINCT FROM 'number'
              AND jsonb_typeof(row_payload -> optional_numeric.field_name)
                    IS DISTINCT FROM 'null'
        ) THEN
            RAISE EXCEPTION 'PSD row context fields must be JSON numbers or null'
                USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM (
                VALUES
                    ('cementSampleId'), ('sampleDate'), ('sourceSampleName'),
                    ('sourceSheetName'), ('recordHash')
            ) AS required_text(field_name)
            WHERE jsonb_typeof(row_payload -> required_text.field_name)
                IS DISTINCT FROM 'string'
               OR btrim(row_payload ->> required_text.field_name) = ''
        ) THEN
            RAISE EXCEPTION 'PSD row identity fields must be non-blank JSON strings'
                USING ERRCODE = '22023';
        END IF;

        IF jsonb_typeof(row_payload -> 'validationIssues') <> 'array'
           OR jsonb_typeof(row_payload -> 'resultSizes') <> 'object'
        THEN
            RAISE EXCEPTION 'PSD row issues/resultSizes payload has an invalid shape'
                USING ERRCODE = '22023';
        END IF;
        IF EXISTS (
            SELECT 1
            FROM jsonb_array_elements(row_payload -> 'validationIssues') entry
            WHERE upper(entry ->> 'severity') = 'ERROR'
        ) THEN
            RAISE EXCEPTION 'PSD rows with validation errors cannot be committed'
                USING ERRCODE = '23514';
        END IF;
        IF NOT public.is_valid_psd_result_sizes(row_payload -> 'resultSizes') THEN
            RAISE EXCEPTION 'PSD resultSizes must contain the valid canonical 42-bin distribution'
                USING ERRCODE = '23514';
        END IF;
        IF (row_payload ->> 'recordHash') !~ '^[0-9a-f]{64}$' THEN
            RAISE EXCEPTION 'PSD record hash must be lowercase SHA-256'
                USING ERRCODE = '22023';
        END IF;

        sample_id_value := (row_payload ->> 'cementSampleId')::UUID;
        IF NOT EXISTS (
            SELECT 1
            FROM public.sample_definitions sample_row
            WHERE sample_row.id = sample_id_value
              AND sample_row.is_active
              AND lower(btrim(sample_row.category)) IN ('cement', 'semen')
        ) THEN
            RAISE EXCEPTION 'PSD sample must be active and categorized as cement/semen'
                USING ERRCODE = '23514';
        END IF;
        IF NOT public.can_manage_psd_cement_sample(sample_id_value) THEN
            RAISE EXCEPTION 'Admin/manager lacks PSD permission or plant scope for sample %',
                sample_id_value
                USING ERRCODE = '42501';
        END IF;

        SELECT count(*)
          INTO mapping_count_value
          FROM jsonb_array_elements(mapping_payload) mapping_entry
          JOIN public.sample_definitions sample_row
            ON sample_row.id = sample_id_value
          JOIN public.sub_units sub_unit_row
            ON sub_unit_row.id = sample_row.sub_unit_id
          JOIN public.units unit_row
            ON unit_row.id = sub_unit_row.unit_id
          JOIN public.plants plant_row
            ON plant_row.id = unit_row.plant_id
         WHERE mapping_entry ->> 'sourceSheetName'
                = row_payload ->> 'sourceSheetName'
           AND (mapping_entry ->> 'cementSampleId')::UUID = sample_id_value
           AND lower(btrim(mapping_entry ->> 'cementSampleName'))
                = lower(btrim(sample_row.name))
           AND lower(btrim(mapping_entry ->> 'plantName'))
                = lower(btrim(plant_row.name))
           AND COALESCE((mapping_entry ->> 'isActive')::BOOLEAN, false)
           AND lower(btrim(mapping_entry ->> 'category')) IN ('cement', 'semen');

        IF mapping_count_value <> 1 THEN
            RAISE EXCEPTION
                'PSD row must resolve through exactly one live natural-key mapping for sheet %',
                row_payload ->> 'sourceSheetName'
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(rows_payload) row_entry
        GROUP BY
            row_entry ->> 'cementSampleId',
            row_entry ->> 'sampleDate',
            row_entry ->> 'sourceSampleName'
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'PSD payload contains a duplicate business key'
            USING ERRCODE = '23505';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(rows_payload) row_entry
        GROUP BY
            row_entry ->> 'sourceSheetName',
            row_entry ->> 'sourceExcelRow'
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'PSD payload contains a duplicate source file row'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.psd_cement_import_batches (
        external_manifest_id,
        manifest_hash,
        source_workbook_name,
        source_file_sha256,
        period_year,
        period_month,
        timezone,
        mapping_evidence,
        review_manifest,
        reviewed_by,
        reviewed_at,
        committed_by
    )
    VALUES (
        manifest_id_value,
        manifest_hash_value,
        source_workbook_name_value,
        source_file_sha256_value,
        period_year_value,
        period_month_value,
        timezone_value,
        mapping_payload,
        jsonb_build_object(
            'manifestId', manifest_id_value,
            'manifestHash', manifest_hash_value,
            'rowCount', jsonb_array_length(rows_payload)
        ),
        actor_id,
        reviewed_at_value,
        actor_id
    )
    RETURNING id INTO import_batch_id_value;

    FOR row_payload IN
        SELECT value FROM jsonb_array_elements(rows_payload)
    LOOP
        sample_id_value := (row_payload ->> 'cementSampleId')::UUID;
        sample_date_value := (row_payload ->> 'sampleDate')::DATE;
        source_day_value := (row_payload ->> 'sourceDay')::SMALLINT;
        source_excel_row_value := (row_payload ->> 'sourceExcelRow')::SMALLINT;
        requested_supersedes_id := NULLIF(
            row_payload ->> 'supersedesId',
            ''
        )::UUID;

        existing_business_id := NULL;
        existing_business_hash := NULL;
        existing_source_id := NULL;
        existing_source_hash := NULL;

        SELECT existing.id, existing.record_hash
          INTO existing_business_id, existing_business_hash
          FROM public.psd_cements_analysis existing
         WHERE existing.record_status = 'ACTIVE'
           AND existing.cement_sample_id = sample_id_value
           AND existing.sample_date = sample_date_value
           AND existing.source_sample_name = row_payload ->> 'sourceSampleName';

        SELECT existing.id, existing.record_hash
          INTO existing_source_id, existing_source_hash
          FROM public.psd_cements_analysis existing
         WHERE existing.record_status = 'ACTIVE'
           AND existing.source_file_sha256 = source_file_sha256_value
           AND existing.source_sheet_name = row_payload ->> 'sourceSheetName'
           AND existing.source_excel_row = source_excel_row_value;

        IF existing_business_id IS NOT NULL
           AND existing_source_id IS NOT NULL
           AND existing_business_id <> existing_source_id
        THEN
            RAISE EXCEPTION 'Business key and file row resolve to different active PSD records'
                USING ERRCODE = '23505';
        END IF;

        IF existing_business_id IS NOT NULL
           AND existing_business_hash = row_payload ->> 'recordHash'
           AND (existing_source_id IS NULL OR existing_source_id = existing_business_id)
        THEN
            skipped_count_value := skipped_count_value + 1;
            CONTINUE;
        END IF;

        existing_id := COALESCE(existing_business_id, existing_source_id);
        new_record_id := gen_random_uuid();

        IF existing_id IS NOT NULL THEN
            IF requested_supersedes_id IS DISTINCT FROM existing_id THEN
                RAISE EXCEPTION
                    'PSD conflict requires explicit supersedesId for active record %',
                    existing_id
                    USING ERRCODE = '23505';
            END IF;

            UPDATE public.psd_cements_analysis
               SET record_status = 'SUPERSEDED',
                   superseded_by_id = new_record_id,
                   updated_by = actor_id
             WHERE id = existing_id
               AND record_status = 'ACTIVE';

            IF NOT FOUND THEN
                RAISE EXCEPTION 'PSD correction target is no longer active'
                    USING ERRCODE = '40001';
            END IF;
            superseded_count_value := superseded_count_value + 1;
        ELSIF requested_supersedes_id IS NOT NULL THEN
            RAISE EXCEPTION 'Requested PSD supersede target was not found'
                USING ERRCODE = '23503';
        END IF;

        INSERT INTO public.psd_cements_analysis (
            id,
            import_batch_id,
            cement_sample_id,
            sample_date,
            source_day,
            source_sample_name,
            normalized_sample_name,
            source_sheet_name,
            source_excel_row,
            source_workbook_name,
            source_file_sha256,
            record_hash,
            validation_issues,
            source_kt_3d,
            source_kt_7d,
            source_kt_28d,
            source_residue_45_um_pct,
            source_blaine,
            source_btl,
            source_loi,
            dx_10_um,
            dx_50_um,
            dx_90_um,
            below_3_um_pct,
            below_30_um_pct,
            range_3_30_formula_pct,
            above_45_um_pct,
            span,
            weighted_residual_pct,
            d_4_3_um,
            laser_obscuration_pct,
            asd_3_um,
            gsd_3,
            result_in_range_3_30_pct,
            span_30_3,
            specific_surface_area,
            uniformity,
            d_3_2_um,
            result_sizes,
            supersedes_id,
            created_by,
            updated_by
        )
        VALUES (
            new_record_id,
            import_batch_id_value,
            sample_id_value,
            sample_date_value,
            source_day_value,
            row_payload ->> 'sourceSampleName',
            NULLIF(row_payload ->> 'normalizedSampleName', ''),
            row_payload ->> 'sourceSheetName',
            source_excel_row_value,
            source_workbook_name_value,
            source_file_sha256_value,
            row_payload ->> 'recordHash',
            row_payload -> 'validationIssues',
            (row_payload ->> 'sourceKt3d')::NUMERIC,
            (row_payload ->> 'sourceKt7d')::NUMERIC,
            (row_payload ->> 'sourceKt28d')::NUMERIC,
            (row_payload ->> 'sourceResidue45UmPct')::NUMERIC,
            (row_payload ->> 'sourceBlaine')::NUMERIC,
            (row_payload ->> 'sourceBtl')::NUMERIC,
            (row_payload ->> 'sourceLoi')::NUMERIC,
            (row_payload ->> 'dx10Um')::NUMERIC,
            (row_payload ->> 'dx50Um')::NUMERIC,
            (row_payload ->> 'dx90Um')::NUMERIC,
            (row_payload ->> 'below3UmPct')::NUMERIC,
            (row_payload ->> 'below30UmPct')::NUMERIC,
            (row_payload ->> 'range3To30FormulaPct')::NUMERIC,
            (row_payload ->> 'above45UmPct')::NUMERIC,
            (row_payload ->> 'span')::NUMERIC,
            (row_payload ->> 'weightedResidualPct')::NUMERIC,
            (row_payload ->> 'd43Um')::NUMERIC,
            (row_payload ->> 'laserObscurationPct')::NUMERIC,
            (row_payload ->> 'asd3Um')::NUMERIC,
            (row_payload ->> 'gsd3')::NUMERIC,
            (row_payload ->> 'resultInRange3To30Pct')::NUMERIC,
            (row_payload ->> 'span30To3')::NUMERIC,
            (row_payload ->> 'specificSurfaceArea')::NUMERIC,
            (row_payload ->> 'uniformity')::NUMERIC,
            (row_payload ->> 'd32Um')::NUMERIC,
            row_payload -> 'resultSizes',
            existing_id,
            actor_id,
            actor_id
        );

        inserted_count_value := inserted_count_value + 1;
    END LOOP;

    UPDATE public.psd_cement_import_batches
       SET inserted_count = inserted_count_value,
           skipped_count = skipped_count_value,
           superseded_count = superseded_count_value,
           review_manifest = review_manifest || jsonb_build_object(
               'insertedCount', inserted_count_value,
               'skippedCount', skipped_count_value,
               'supersededCount', superseded_count_value
           )
     WHERE id = import_batch_id_value;

    RETURN jsonb_build_object(
        'importBatchId', import_batch_id_value,
        'committedAt', now(),
        'insertedCount', inserted_count_value,
        'skippedCount', skipped_count_value,
        'supersededCount', superseded_count_value,
        'wasNoOp', false
    );
END;
$$;

COMMIT;
