-- ============================================================================
-- PSD CEMENT ANALYSIS
-- Additive local migration. No sample mapping, parameter unit, or PSD data is
-- seeded. Remote application requires a separate named-environment approval.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_valid_psd_result_sizes(payload JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
    WITH expected(size_key) AS (
        VALUES
            ('0.1'), ('0.2'), ('0.3'), ('0.4'), ('0.5'), ('0.6'),
            ('0.7'), ('0.8'), ('1'), ('1.5'), ('2'), ('2.5'),
            ('3'), ('3.5'), ('4'), ('4.5'), ('5'), ('7'), ('8'),
            ('10'), ('15'), ('20'), ('25'), ('30'), ('35'), ('45'),
            ('50'), ('55'), ('60'), ('75'), ('90'), ('100'), ('125'),
            ('150'), ('180'), ('200'), ('205'), ('210'), ('215'),
            ('220'), ('225'), ('250')
    ),
    actual AS (
        SELECT entry.key AS size_key, entry.value
        FROM jsonb_each(
            CASE
                WHEN jsonb_typeof(payload) = 'object' THEN payload
                ELSE '{}'::JSONB
            END
        ) AS entry
    ),
    numeric_values AS (
        SELECT
            size_key,
            jsonb_typeof(value) AS value_type,
            CASE
                WHEN jsonb_typeof(value) = 'number'
                THEN (value #>> '{}')::NUMERIC
                ELSE NULL
            END AS numeric_value
        FROM actual
    )
    SELECT
        jsonb_typeof(payload) = 'object'
        AND (SELECT count(*) FROM actual) = 42
        AND NOT EXISTS (
            SELECT size_key FROM expected
            EXCEPT
            SELECT size_key FROM actual
        )
        AND NOT EXISTS (
            SELECT size_key FROM actual
            EXCEPT
            SELECT size_key FROM expected
        )
        AND NOT EXISTS (
            SELECT 1
            FROM numeric_values
            WHERE value_type <> 'number'
               OR numeric_value < 0
               OR numeric_value > 100
        )
        AND COALESCE(
            (SELECT sum(numeric_value) FROM numeric_values),
            0
        ) BETWEEN 99.5 AND 100.5;
$$;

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
        WHERE input_value IS NULL
           OR input_value::TEXT IN ('NaN', 'Infinity', '-Infinity')
    );
$$;

CREATE TABLE IF NOT EXISTS public.psd_cement_import_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_manifest_id TEXT NOT NULL CHECK (btrim(external_manifest_id) <> ''),
    manifest_hash TEXT NOT NULL
        CHECK (manifest_hash ~ '^[0-9a-f]{64}$'),
    source_workbook_name TEXT NOT NULL
        CHECK (btrim(source_workbook_name) <> ''),
    source_file_sha256 TEXT NOT NULL
        CHECK (source_file_sha256 ~ '^[0-9a-f]{64}$'),
    period_year SMALLINT NOT NULL CHECK (period_year BETWEEN 2000 AND 2100),
    period_month SMALLINT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    timezone TEXT NOT NULL CHECK (btrim(timezone) <> ''),
    mapping_evidence JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(mapping_evidence) = 'array'),
    review_manifest JSONB NOT NULL DEFAULT '{}'::JSONB
        CHECK (jsonb_typeof(review_manifest) = 'object'),
    status TEXT NOT NULL DEFAULT 'COMMITTED'
        CHECK (status IN ('COMMITTED', 'RETIRED')),
    inserted_count INTEGER NOT NULL DEFAULT 0 CHECK (inserted_count >= 0),
    skipped_count INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
    superseded_count INTEGER NOT NULL DEFAULT 0 CHECK (superseded_count >= 0),
    reviewed_by UUID NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    reviewed_at TIMESTAMPTZ NOT NULL,
    committed_by UUID NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    committed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT psd_cement_import_batches_manifest_hash_key UNIQUE (manifest_hash),
    CONSTRAINT psd_cement_import_batches_source_file_key UNIQUE (source_file_sha256)
);

CREATE TABLE IF NOT EXISTS public.psd_cements_analysis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_batch_id UUID NOT NULL
        REFERENCES public.psd_cement_import_batches(id) ON DELETE RESTRICT,
    cement_sample_id UUID NOT NULL
        REFERENCES public.sample_definitions(id) ON DELETE RESTRICT,
    sample_date DATE NOT NULL,
    source_day SMALLINT NOT NULL,
    source_sample_name TEXT NOT NULL CHECK (btrim(source_sample_name) <> ''),
    normalized_sample_name TEXT,
    source_sheet_name TEXT NOT NULL CHECK (btrim(source_sheet_name) <> ''),
    source_excel_row SMALLINT NOT NULL CHECK (source_excel_row BETWEEN 4 AND 34),
    source_workbook_name TEXT NOT NULL CHECK (btrim(source_workbook_name) <> ''),
    source_file_sha256 TEXT NOT NULL
        CHECK (source_file_sha256 ~ '^[0-9a-f]{64}$'),
    record_hash TEXT NOT NULL CHECK (record_hash ~ '^[0-9a-f]{64}$'),
    validation_issues JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(validation_issues) = 'array'),

    source_kt_3d NUMERIC NOT NULL,
    source_kt_7d NUMERIC NOT NULL,
    source_kt_28d NUMERIC NOT NULL,
    source_residue_45_um_pct NUMERIC NOT NULL,
    source_blaine NUMERIC NOT NULL,
    source_btl NUMERIC NOT NULL,
    source_loi NUMERIC NOT NULL,

    dx_10_um NUMERIC NOT NULL,
    dx_50_um NUMERIC NOT NULL,
    dx_90_um NUMERIC NOT NULL,
    below_3_um_pct NUMERIC NOT NULL,
    below_30_um_pct NUMERIC NOT NULL,
    range_3_30_formula_pct NUMERIC NOT NULL,
    above_45_um_pct NUMERIC NOT NULL,
    span NUMERIC NOT NULL,
    weighted_residual_pct NUMERIC NOT NULL,
    d_4_3_um NUMERIC NOT NULL,
    laser_obscuration_pct NUMERIC NOT NULL,
    asd_3_um NUMERIC NOT NULL,
    gsd_3 NUMERIC NOT NULL,
    result_in_range_3_30_pct NUMERIC NOT NULL,
    span_30_3 NUMERIC NOT NULL,
    specific_surface_area NUMERIC NOT NULL,
    uniformity NUMERIC NOT NULL,
    d_3_2_um NUMERIC NOT NULL,
    result_sizes JSONB NOT NULL,

    record_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (record_status IN ('ACTIVE', 'SUPERSEDED')),
    supersedes_id UUID
        REFERENCES public.psd_cements_analysis(id) ON DELETE RESTRICT,
    superseded_by_id UUID
        REFERENCES public.psd_cements_analysis(id) ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE RESTRICT,
    updated_by UUID NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE RESTRICT,

    CONSTRAINT psd_cements_analysis_source_day_check
        CHECK (
            source_day BETWEEN 1 AND 31
            AND extract(day FROM sample_date) = source_day
        ),
    CONSTRAINT psd_cements_analysis_finite_values_check
        CHECK (public.are_finite_psd_numerics(ARRAY[
            source_kt_3d, source_kt_7d, source_kt_28d,
            source_residue_45_um_pct, source_blaine, source_btl, source_loi,
            dx_10_um, dx_50_um, dx_90_um, below_3_um_pct, below_30_um_pct,
            range_3_30_formula_pct, above_45_um_pct, span,
            weighted_residual_pct, d_4_3_um, laser_obscuration_pct,
            asd_3_um, gsd_3, result_in_range_3_30_pct, span_30_3,
            specific_surface_area, uniformity, d_3_2_um
        ])),
    CONSTRAINT psd_cements_analysis_dx_order_check
        CHECK (
            dx_10_um >= 0
            AND dx_10_um < dx_50_um
            AND dx_50_um < dx_90_um
        ),
    CONSTRAINT psd_cements_analysis_percent_range_check
        CHECK (
            source_residue_45_um_pct BETWEEN 0 AND 100
            AND below_3_um_pct BETWEEN 0 AND 100
            AND below_30_um_pct BETWEEN 0 AND 100
            AND range_3_30_formula_pct BETWEEN 0 AND 100
            AND above_45_um_pct BETWEEN 0 AND 100
            AND weighted_residual_pct BETWEEN 0 AND 100
            AND laser_obscuration_pct BETWEEN 0 AND 100
            AND result_in_range_3_30_pct BETWEEN 0 AND 100
        ),
    CONSTRAINT psd_cements_analysis_below_order_check
        CHECK (below_3_um_pct < below_30_um_pct),
    CONSTRAINT psd_cements_analysis_range_formula_check
        CHECK (
            abs(
                range_3_30_formula_pct
                - (below_30_um_pct - below_3_um_pct)
            ) <= 0.02
        ),
    CONSTRAINT psd_cements_analysis_in_range_check
        CHECK (
            abs(result_in_range_3_30_pct - range_3_30_formula_pct) <= 0.02
        ),
    CONSTRAINT psd_cements_analysis_span_check
        CHECK (abs(span - ((dx_90_um - dx_10_um) / dx_50_um)) <= 0.001),
    CONSTRAINT psd_cements_analysis_result_sizes_check
        CHECK (public.is_valid_psd_result_sizes(result_sizes)),
    CONSTRAINT psd_cements_analysis_supersede_status_check
        CHECK (
            (record_status = 'ACTIVE' AND superseded_by_id IS NULL)
            OR (record_status = 'SUPERSEDED' AND superseded_by_id IS NOT NULL)
        ),
    CONSTRAINT psd_cements_analysis_no_self_supersede_check
        CHECK (
            supersedes_id IS DISTINCT FROM id
            AND superseded_by_id IS DISTINCT FROM id
        )
);

CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_sample_date
    ON public.psd_cements_analysis(cement_sample_id, sample_date DESC);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_date
    ON public.psd_cements_analysis(sample_date DESC);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_file
    ON public.psd_cements_analysis(source_file_sha256);
CREATE INDEX IF NOT EXISTS idx_psd_cements_analysis_batch
    ON public.psd_cements_analysis(import_batch_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_psd_cements_analysis_active_business_key
    ON public.psd_cements_analysis(
        cement_sample_id,
        sample_date,
        source_sample_name
    )
    WHERE record_status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_psd_cements_analysis_active_file_row
    ON public.psd_cements_analysis(
        source_file_sha256,
        source_sheet_name,
        source_excel_row
    )
    WHERE record_status = 'ACTIVE';

CREATE OR REPLACE FUNCTION public.set_psd_cement_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.updated_at := now();
    NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_psd_cements_analysis_updated_at
    ON public.psd_cements_analysis;
CREATE TRIGGER set_psd_cements_analysis_updated_at
    BEFORE UPDATE ON public.psd_cements_analysis
    FOR EACH ROW EXECUTE FUNCTION public.set_psd_cement_updated_at();

CREATE OR REPLACE FUNCTION public.can_access_psd_cement_sample(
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

    IF profile_role = 'admin' THEN
        RETURN true;
    END IF;

    permission_value := rules #> '{permissions,analysis,psd_analysis}';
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

CREATE OR REPLACE FUNCTION public.can_manage_psd_cement_sample(
    target_sample_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_profiles profile
        WHERE profile.id = auth.uid()
          AND lower(btrim(profile.role::TEXT)) IN ('admin', 'manager')
          AND public.can_access_psd_cement_sample(target_sample_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_psd_import_batch(
    batch_committed_by UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_profiles profile
        WHERE profile.id = auth.uid()
          AND (
              lower(btrim(profile.role::TEXT)) = 'admin'
              OR (
                  lower(btrim(profile.role::TEXT)) = 'manager'
                  AND batch_committed_by = auth.uid()
              )
          )
    );
$$;

ALTER TABLE public.psd_cement_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.psd_cements_analysis ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS psd_cement_import_batches_select_owner_admin
    ON public.psd_cement_import_batches;
CREATE POLICY psd_cement_import_batches_select_owner_admin
    ON public.psd_cement_import_batches
    FOR SELECT TO authenticated
    USING (public.can_view_psd_import_batch(committed_by));

DROP POLICY IF EXISTS psd_cements_analysis_select_scoped
    ON public.psd_cements_analysis;
CREATE POLICY psd_cements_analysis_select_scoped
    ON public.psd_cements_analysis
    FOR SELECT TO authenticated
    USING (public.can_access_psd_cement_sample(cement_sample_id));

GRANT SELECT
    ON public.psd_cement_import_batches,
       public.psd_cements_analysis
    TO authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
    ON public.psd_cement_import_batches,
       public.psd_cements_analysis
    FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_psd_cement_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    changed_row JSONB;
    old_row JSONB;
    new_row JSONB;
BEGIN
    old_row := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
    new_row := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
    changed_row := COALESCE(new_row, old_row);

    INSERT INTO public.security_audit_logs (
        actor_user_id,
        action,
        target_type,
        target_id,
        metadata
    )
    VALUES (
        auth.uid(),
        'psd_cement.' || lower(TG_OP),
        TG_TABLE_NAME,
        changed_row ->> 'id',
        jsonb_build_object(
            'old_status', old_row ->> 'record_status',
            'new_status', new_row ->> 'record_status',
            'old_record_hash', old_row ->> 'record_hash',
            'new_record_hash', new_row ->> 'record_hash',
            'import_batch_id', changed_row ->> 'import_batch_id',
            'manifest_hash', changed_row ->> 'manifest_hash'
        )
    );

    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS audit_psd_cement_import_batches
    ON public.psd_cement_import_batches;
CREATE TRIGGER audit_psd_cement_import_batches
    AFTER INSERT OR UPDATE OR DELETE ON public.psd_cement_import_batches
    FOR EACH ROW EXECUTE FUNCTION public.audit_psd_cement_change();

DROP TRIGGER IF EXISTS audit_psd_cements_analysis
    ON public.psd_cements_analysis;
CREATE TRIGGER audit_psd_cements_analysis
    AFTER INSERT OR UPDATE OR DELETE ON public.psd_cements_analysis
    FOR EACH ROW EXECUTE FUNCTION public.audit_psd_cement_change();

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
                    ('sourceKt3d'), ('sourceKt7d'), ('sourceKt28d'),
                    ('sourceResidue45UmPct'), ('sourceBlaine'),
                    ('sourceBtl'), ('sourceLoi'), ('dx10Um'), ('dx50Um'),
                    ('dx90Um'), ('below3UmPct'), ('below30UmPct'),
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
            RAISE EXCEPTION 'PSD row numeric fields must be JSON numbers'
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

REVOKE ALL ON FUNCTION public.is_valid_psd_result_sizes(JSONB)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.are_finite_psd_numerics(NUMERIC[])
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_psd_cement_sample(UUID)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_manage_psd_cement_sample(UUID)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_psd_import_batch(UUID)
    FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.commit_psd_cement_import(JSONB)
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.can_access_psd_cement_sample(UUID)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_psd_cement_sample(UUID)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_psd_import_batch(UUID)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.commit_psd_cement_import(JSONB)
    TO authenticated;

COMMENT ON TABLE public.psd_cements_analysis IS
    'Versioned, auditable PSD cement measurements. Raw source provenance is preserved and only one active business/file-row version is allowed.';
COMMENT ON FUNCTION public.commit_psd_cement_import(JSONB) IS
    'Atomically validates scope, conflicts, corrections, and inserts a reviewed PSD import manifest. Direct authenticated table DML is revoked.';

NOTIFY pgrst, 'reload schema';

-- Controlled rollback for a disposable/local database only:
-- 1. DROP FUNCTION public.commit_psd_cement_import(JSONB);
-- 2. DROP TABLE public.psd_cements_analysis;
-- 3. DROP TABLE public.psd_cement_import_batches;
-- 4. Drop PSD helper/audit functions after confirming no dependencies.
-- Never execute this rollback remotely without data/dependency review and
-- explicit destructive authorization.
