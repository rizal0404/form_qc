-- Additive configuration seed for Cement Evaluation profiles on Tonasa 4 and
-- Tonasa 2/3. The seed resolves UUIDs from the live organization hierarchy,
-- reads feeder sources from cement_report_conf.feeder_config, and reads
-- parameter metadata from public.parameters.
--
-- This migration does not create or copy quality targets.

-- Tonasa 2/3 currently has no XRD sample in its registered plant hierarchy.
-- A profile with xrd_lag_method = NONE therefore has no XRD source. Other lag
-- methods remain fail-closed and require an XRD sample.
ALTER TABLE public.cement_evaluation_profiles
    ALTER COLUMN xrd_sample_id DROP NOT NULL;

ALTER TABLE public.cement_evaluation_profiles
    DROP CONSTRAINT IF EXISTS cement_evaluation_profiles_xrd_source_check;

ALTER TABLE public.cement_evaluation_profiles
    ADD CONSTRAINT cement_evaluation_profiles_xrd_source_check
    CHECK (
        (xrd_lag_method = 'NONE' AND xrd_sample_id IS NULL)
        OR
        (xrd_lag_method <> 'NONE' AND xrd_sample_id IS NOT NULL)
    );

-- Fail before mutation when the controlled natural keys or report mappings are
-- incomplete/ambiguous. This keeps the migration atomic and prevents UUID or
-- cross-plant guesses.
DO $$
DECLARE
    invalid_products TEXT;
    invalid_configs TEXT;
    invalid_feeder_json TEXT;
    invalid_feeder_sources TEXT;
    invalid_xrd_sources TEXT;
BEGIN
    WITH intended (
        plant_name,
        cement_sample_name,
        xrd_sample_name
    ) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC',     'CL 4 XRD (D)'),
            ('TONASA 4',  'CM 419 PCC',     'CL 4 XRD (D)'),
            ('TONASA 4',  'CM 420 OPC',     'CL 4 XRD (D)'),
            ('TONASA 4',  'CM 420 PCC',     'CL 4 XRD (D)'),
            ('TONASA 23', 'CM 2 MERDEKA',   NULL),
            ('TONASA 23', 'CM 2 PCC',       NULL),
            ('TONASA 23', 'CM 2 SPK',       NULL),
            ('TONASA 23', 'CM 3 MERDEKA',   NULL),
            ('TONASA 23', 'CM 3 PCC',       NULL),
            ('TONASA 23', 'CM 3 SPK',       NULL)
    ),
    product_counts AS (
        SELECT
            intended.plant_name,
            intended.cement_sample_name,
            count(sample_row.id) AS resolved_count
        FROM intended
        LEFT JOIN public.plants plant_row
          ON upper(btrim(plant_row.name)) = intended.plant_name
        LEFT JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        LEFT JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        LEFT JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = intended.cement_sample_name
         AND sample_row.is_active IS TRUE
         AND lower(btrim(COALESCE(sample_row.category, ''))) IN ('cement', 'semen')
        GROUP BY intended.plant_name, intended.cement_sample_name
    )
    SELECT string_agg(
        plant_name || '/' || cement_sample_name ||
        ' resolved=' || resolved_count,
        ', '
    )
      INTO invalid_products
      FROM product_counts
     WHERE resolved_count <> 1;

    IF invalid_products IS NOT NULL THEN
        RAISE EXCEPTION
            'Cross-plant cement evaluation product resolution failed: %',
            invalid_products;
    END IF;

    WITH intended (plant_name, cement_sample_name) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC'),
            ('TONASA 4',  'CM 419 PCC'),
            ('TONASA 4',  'CM 420 OPC'),
            ('TONASA 4',  'CM 420 PCC'),
            ('TONASA 23', 'CM 2 MERDEKA'),
            ('TONASA 23', 'CM 2 PCC'),
            ('TONASA 23', 'CM 2 SPK'),
            ('TONASA 23', 'CM 3 MERDEKA'),
            ('TONASA 23', 'CM 3 PCC'),
            ('TONASA 23', 'CM 3 SPK')
    ),
    product_source AS (
        SELECT
            intended.plant_name,
            intended.cement_sample_name,
            sample_row.id AS cement_sample_id
        FROM intended
        JOIN public.plants plant_row
          ON upper(btrim(plant_row.name)) = intended.plant_name
        JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = intended.cement_sample_name
         AND sample_row.is_active IS TRUE
    ),
    config_counts AS (
        SELECT
            product_source.plant_name,
            product_source.cement_sample_name,
            count(config.id) AS config_count,
            count(config.id) FILTER (
                WHERE jsonb_typeof(
                    COALESCE(to_jsonb(config.feeder_config), '[]'::JSONB)
                ) = 'array'
            ) AS array_config_count
        FROM product_source
        LEFT JOIN public.cement_report_conf config
          ON config.sample_id = product_source.cement_sample_id
        GROUP BY
            product_source.plant_name,
            product_source.cement_sample_name
    )
    SELECT string_agg(
        plant_name || '/' || cement_sample_name ||
        ' config=' || config_count ||
        ' array=' || array_config_count,
        ', '
    )
      INTO invalid_configs
     FROM config_counts
     WHERE config_count <> 1
        OR array_config_count <> 1;

    IF invalid_configs IS NOT NULL THEN
        RAISE EXCEPTION
            'cement_report_conf.feeder_config is missing or not an array: %',
            invalid_configs;
    END IF;

    WITH intended (plant_name, cement_sample_name) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC'),
            ('TONASA 4',  'CM 419 PCC'),
            ('TONASA 4',  'CM 420 OPC'),
            ('TONASA 4',  'CM 420 PCC'),
            ('TONASA 23', 'CM 2 MERDEKA'),
            ('TONASA 23', 'CM 2 PCC'),
            ('TONASA 23', 'CM 2 SPK'),
            ('TONASA 23', 'CM 3 MERDEKA'),
            ('TONASA 23', 'CM 3 PCC'),
            ('TONASA 23', 'CM 3 SPK')
    ),
    config_source AS (
        SELECT
            intended.plant_name,
            intended.cement_sample_name,
            COALESCE(to_jsonb(config.feeder_config), '[]'::JSONB) AS feeder_config
        FROM intended
        JOIN public.plants plant_row
          ON upper(btrim(plant_row.name)) = intended.plant_name
        JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = intended.cement_sample_name
         AND sample_row.is_active IS TRUE
        JOIN public.cement_report_conf config
          ON config.sample_id = sample_row.id
    ),
    feeder_items AS (
        SELECT
            config_source.plant_name,
            config_source.cement_sample_name,
            feeder_item
        FROM config_source
        CROSS JOIN LATERAL jsonb_array_elements(
            config_source.feeder_config
        ) AS feeder_item
    )
    SELECT string_agg(
        plant_name || '/' || cement_sample_name || ':' ||
        COALESCE(feeder_item::TEXT, '<null>'),
        ', '
    )
      INTO invalid_feeder_json
      FROM feeder_items
     WHERE jsonb_typeof(feeder_item) <> 'object'
        OR COALESCE(feeder_item ->> 'sampleId', '') !~
            '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        OR jsonb_typeof(feeder_item -> 'paramCodes') <> 'array'
        OR jsonb_array_length(feeder_item -> 'paramCodes') = 0
        OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(feeder_item -> 'paramCodes') code
            WHERE btrim(code) = ''
        );

    IF invalid_feeder_json IS NOT NULL THEN
        RAISE EXCEPTION
            'Invalid cement report feeder JSON: %',
            invalid_feeder_json;
    END IF;

    WITH intended (plant_name, cement_sample_name) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC'),
            ('TONASA 4',  'CM 419 PCC'),
            ('TONASA 4',  'CM 420 OPC'),
            ('TONASA 4',  'CM 420 PCC'),
            ('TONASA 23', 'CM 2 MERDEKA'),
            ('TONASA 23', 'CM 2 PCC'),
            ('TONASA 23', 'CM 2 SPK'),
            ('TONASA 23', 'CM 3 MERDEKA'),
            ('TONASA 23', 'CM 3 PCC'),
            ('TONASA 23', 'CM 3 SPK')
    ),
    config_source AS (
        SELECT
            intended.plant_name,
            intended.cement_sample_name,
            plant_row.id AS cement_plant_id,
            COALESCE(to_jsonb(config.feeder_config), '[]'::JSONB) AS feeder_config
        FROM intended
        JOIN public.plants plant_row
          ON upper(btrim(plant_row.name)) = intended.plant_name
        JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = intended.cement_sample_name
         AND sample_row.is_active IS TRUE
        JOIN public.cement_report_conf config
          ON config.sample_id = sample_row.id
    ),
    feeder_entries AS (
        SELECT
            config_source.plant_name,
            config_source.cement_sample_name,
            config_source.cement_plant_id,
            (feeder_item ->> 'sampleId')::UUID AS feeder_sample_id,
            param_code
        FROM config_source
        CROSS JOIN LATERAL jsonb_array_elements(
            config_source.feeder_config
        ) AS feeder_item
        CROSS JOIN LATERAL jsonb_array_elements_text(
            feeder_item -> 'paramCodes'
        ) AS param_code
    ),
    resolved_entries AS (
        SELECT
            feeder_entries.*,
            source_sample.name AS feeder_sample_name,
            source_unit.plant_id AS feeder_plant_id
        FROM feeder_entries
        LEFT JOIN public.sample_definitions source_sample
          ON source_sample.id = feeder_entries.feeder_sample_id
         AND source_sample.is_active IS TRUE
        LEFT JOIN public.sub_units source_sub_unit
          ON source_sub_unit.id = source_sample.sub_unit_id
        LEFT JOIN public.units source_unit
          ON source_unit.id = source_sub_unit.unit_id
    )
    SELECT string_agg(
        plant_name || '/' || cement_sample_name || ':' ||
        feeder_sample_id || '/' || param_code,
        ', '
    )
      INTO invalid_feeder_sources
      FROM resolved_entries
     WHERE feeder_sample_name IS NULL
        OR feeder_plant_id IS DISTINCT FROM cement_plant_id;

    IF invalid_feeder_sources IS NOT NULL THEN
        RAISE EXCEPTION
            'Configured feeder source is missing or cross-plant: %',
            invalid_feeder_sources;
    END IF;

    WITH xrd_counts AS (
        SELECT
            count(sample_row.id) AS resolved_count
        FROM public.plants plant_row
        JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = 'CL 4 XRD (D)'
         AND sample_row.is_active IS TRUE
        WHERE upper(btrim(plant_row.name)) = 'TONASA 4'
    )
    SELECT 'TONASA 4/CL 4 XRD (D) resolved=' || resolved_count
      INTO invalid_xrd_sources
      FROM xrd_counts
     WHERE resolved_count <> 1;

    IF invalid_xrd_sources IS NOT NULL THEN
        RAISE EXCEPTION
            'Cross-plant cement evaluation XRD resolution failed: %',
            invalid_xrd_sources;
    END IF;
END;
$$;

WITH intended (
    plant_name,
    cement_sample_name,
    xrd_sample_name,
    xrd_lag_method
) AS (
    VALUES
        ('TONASA 4',  'CM 419 OPC',     'CL 4 XRD (D)', 'CANDIDATE_WINDOW'),
        ('TONASA 4',  'CM 419 PCC',     'CL 4 XRD (D)', 'CANDIDATE_WINDOW'),
        ('TONASA 4',  'CM 420 OPC',     'CL 4 XRD (D)', 'CANDIDATE_WINDOW'),
        ('TONASA 4',  'CM 420 PCC',     'CL 4 XRD (D)', 'CANDIDATE_WINDOW'),
        ('TONASA 23', 'CM 2 MERDEKA',   NULL,           'NONE'),
        ('TONASA 23', 'CM 2 PCC',       NULL,           'NONE'),
        ('TONASA 23', 'CM 2 SPK',       NULL,           'NONE'),
        ('TONASA 23', 'CM 3 MERDEKA',   NULL,           'NONE'),
        ('TONASA 23', 'CM 3 PCC',       NULL,           'NONE'),
        ('TONASA 23', 'CM 3 SPK',       NULL,           'NONE')
),
product_source AS (
    SELECT
        intended.*,
        plant_row.id AS plant_id,
        cement_sample.id AS cement_sample_id,
        xrd_sample.id AS xrd_sample_id
    FROM intended
    JOIN public.plants plant_row
      ON upper(btrim(plant_row.name)) = intended.plant_name
    JOIN public.units cement_unit
      ON cement_unit.plant_id = plant_row.id
    JOIN public.sub_units cement_sub_unit
      ON cement_sub_unit.unit_id = cement_unit.id
    JOIN public.sample_definitions cement_sample
      ON cement_sample.sub_unit_id = cement_sub_unit.id
     AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
     AND cement_sample.is_active IS TRUE
    LEFT JOIN LATERAL (
        SELECT sample_row.id
        FROM public.units unit_row
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions sample_row
          ON sample_row.sub_unit_id = sub_unit_row.id
         AND upper(btrim(sample_row.name)) = intended.xrd_sample_name
         AND sample_row.is_active IS TRUE
        WHERE unit_row.plant_id = plant_row.id
    ) xrd_sample
      ON intended.xrd_sample_name IS NOT NULL
)
INSERT INTO public.cement_evaluation_profiles (
    cement_sample_id,
    qa_unit,
    xrd_sample_id,
    xrd_lag_method,
    xrd_lag_config,
    is_active,
    effective_from
)
SELECT
    product_source.cement_sample_id,
    product_source.cement_sample_name,
    product_source.xrd_sample_id,
    product_source.xrd_lag_method,
    CASE product_source.xrd_lag_method
        WHEN 'NONE' THEN jsonb_build_object(
            'candidateDayOffsets', jsonb_build_array(),
            'weights', NULL,
            'confidence', 'NONE'
        )
        ELSE jsonb_build_object(
            'candidateDayOffsets', jsonb_build_array(0, -1, -2),
            'weights', NULL,
            'confidence', 'LOW'
        )
    END,
    true,
    DATE '2026-01-01'
FROM product_source
WHERE NOT EXISTS (
    SELECT 1
    FROM public.cement_evaluation_profiles existing
    WHERE existing.cement_sample_id = product_source.cement_sample_id
      AND existing.is_active
      AND daterange(existing.effective_from, existing.effective_to, '[]')
          && daterange(DATE '2026-01-01', NULL, '[]')
);

-- Core QA outcome/verification parameters remain stable across products. The
-- QA unit is the resolved cement sample name, matching the current lab_results
-- integration contract.
WITH intended (plant_name, cement_sample_name) AS (
    VALUES
        ('TONASA 4',  'CM 419 OPC'),
        ('TONASA 4',  'CM 419 PCC'),
        ('TONASA 4',  'CM 420 OPC'),
        ('TONASA 4',  'CM 420 PCC'),
        ('TONASA 23', 'CM 2 MERDEKA'),
        ('TONASA 23', 'CM 2 PCC'),
        ('TONASA 23', 'CM 2 SPK'),
        ('TONASA 23', 'CM 3 MERDEKA'),
        ('TONASA 23', 'CM 3 PCC'),
        ('TONASA 23', 'CM 3 SPK')
),
profile_source AS (
    SELECT profile.*
    FROM intended
    JOIN public.plants plant_row
      ON upper(btrim(plant_row.name)) = intended.plant_name
    JOIN public.units unit_row
      ON unit_row.plant_id = plant_row.id
    JOIN public.sub_units sub_unit_row
      ON sub_unit_row.unit_id = unit_row.id
    JOIN public.sample_definitions cement_sample
      ON cement_sample.sub_unit_id = sub_unit_row.id
     AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
    JOIN public.cement_evaluation_profiles profile
      ON profile.cement_sample_id = cement_sample.id
     AND profile.is_active
     AND daterange(profile.effective_from, profile.effective_to, '[]')
         @> DATE '2026-01-01'
),
qa_seed (
    source_parameter,
    canonical_code,
    display_name,
    unit
) AS (
    VALUES
        ('KT3D',      'KT3D',        'KT 3 Hari',           NULL),
        ('KT7D',      'KT7D',        'KT 7 Hari',           NULL),
        ('KT28D',     'KT28D',       'KT 28 Hari',          NULL),
        ('SetAwal',   'SET_AWAL',    'Setting Awal',        NULL),
        ('SetAkhir',  'SET_AKHIR',   'Setting Akhir',       NULL),
        ('NC',        'NC',          'Normal Consistency',  '%'),
        ('NC ( % )',  'NC',          'Normal Consistency',  '%'),
        ('SO3',       'SO3',         'SO3',                 '%'),
        ('Blaine',    'BLAINE',      'Blaine',              NULL),
        ('Res45',     'RES45',       'Residue 45',          '%'),
        ('FCaO',      'FCAO_CEMENT', 'FCaO Cement',         '%'),
        ('BTL',       'BTL',         'BTL',                 '%'),
        ('LOI',       'LOI',         'LOI',                 '%'),
        ('IKest',     'IKEST',       'IK Estimasi',         NULL)
)
INSERT INTO public.cement_evaluation_parameter_map (
    profile_id,
    source_type,
    source_role,
    source_sample_id,
    source_field,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    conversion_factor,
    aggregation_method,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    profile_source.id,
    'CEMENT_QA',
    'CEMENT',
    NULL,
    'lab_results',
    qa_seed.source_parameter,
    qa_seed.canonical_code,
    qa_seed.display_name,
    qa_seed.unit,
    1,
    'LAST',
    true,
    true,
    profile_source.effective_from,
    profile_source.effective_to
FROM profile_source
CROSS JOIN qa_seed
WHERE NOT EXISTS (
    SELECT 1
    FROM public.cement_evaluation_parameter_map existing
    WHERE existing.profile_id = profile_source.id
      AND existing.source_type = 'CEMENT_QA'
      AND existing.source_role = 'CEMENT'
      AND existing.source_field = 'lab_results'
      AND existing.source_parameter = qa_seed.source_parameter
      AND existing.is_active
);

-- Cement QC mappings are derived from the actual parameter definitions for
-- each selected cement sample.
WITH intended (plant_name, cement_sample_name) AS (
    VALUES
        ('TONASA 4',  'CM 419 OPC'),
        ('TONASA 4',  'CM 419 PCC'),
        ('TONASA 4',  'CM 420 OPC'),
        ('TONASA 4',  'CM 420 PCC'),
        ('TONASA 23', 'CM 2 MERDEKA'),
        ('TONASA 23', 'CM 2 PCC'),
        ('TONASA 23', 'CM 2 SPK'),
        ('TONASA 23', 'CM 3 MERDEKA'),
        ('TONASA 23', 'CM 3 PCC'),
        ('TONASA 23', 'CM 3 SPK')
),
profile_source AS (
    SELECT
        profile.id AS profile_id,
        profile.effective_from,
        profile.effective_to,
        cement_sample.id AS cement_sample_id
    FROM intended
    JOIN public.plants plant_row
      ON upper(btrim(plant_row.name)) = intended.plant_name
    JOIN public.units unit_row
      ON unit_row.plant_id = plant_row.id
    JOIN public.sub_units sub_unit_row
      ON sub_unit_row.unit_id = unit_row.id
    JOIN public.sample_definitions cement_sample
      ON cement_sample.sub_unit_id = sub_unit_row.id
     AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
    JOIN public.cement_evaluation_profiles profile
      ON profile.cement_sample_id = cement_sample.id
     AND profile.is_active
     AND daterange(profile.effective_from, profile.effective_to, '[]')
         @> DATE '2026-01-01'
),
qc_seed AS (
    SELECT
        profile_source.*,
        parameter_row.code AS source_parameter,
        parameter_row.name AS display_name,
        parameter_row.unit,
        parameter_row.min_valid,
        parameter_row.max_valid,
        lower(regexp_replace(
            parameter_row.code,
            '[^[:alnum:]]',
            '',
            'g'
        )) AS normalized_code,
        parameter_row.parameter_type
    FROM profile_source
    JOIN public.parameters parameter_row
      ON parameter_row.sample_definition_id =
         profile_source.cement_sample_id
)
INSERT INTO public.cement_evaluation_parameter_map (
    profile_id,
    source_type,
    source_role,
    source_sample_id,
    source_field,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    conversion_factor,
    aggregation_method,
    valid_min,
    valid_max,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    qc_seed.profile_id,
    'CEMENT_QC',
    'CEMENT',
    qc_seed.cement_sample_id,
    CASE
        WHEN lower(COALESCE(qc_seed.parameter_type, '')) = 'production'
          OR qc_seed.normalized_code IN (
              'perscl', 'cl', 'persgy', 'gy', 'persls', 'ls',
              'perstr', 'tr', 'perslstr', 'lstr', 'persfa', 'fa',
              'ckd', 'sumxrf', 'sumprod'
          )
            THEN 'production_values'
        ELSE 'values'
    END,
    qc_seed.source_parameter,
    CASE qc_seed.normalized_code
        WHEN 'so3'      THEN 'SO3'
        WHEN 'blaine'   THEN 'BLAINE'
        WHEN 'res45'    THEN 'RES45'
        WHEN 'fcao'     THEN 'FCAO_CEMENT'
        WHEN 'h2o'      THEN 'H2O_CEMENT'
        WHEN 'btl'      THEN 'BTL'
        WHEN 'loi'      THEN 'LOI'
        WHEN 'ikest'    THEN 'IKEST'
        WHEN 'perscl'   THEN 'CL_PCT'
        WHEN 'cl'       THEN 'CL_PCT'
        WHEN 'persgy'   THEN 'GY_PCT'
        WHEN 'gy'       THEN 'GY_PCT'
        WHEN 'persls'   THEN 'LS_PCT'
        WHEN 'ls'       THEN 'LS_PCT'
        WHEN 'perstr'   THEN 'TR_PCT'
        WHEN 'tr'       THEN 'TR_PCT'
        WHEN 'perslstr' THEN 'LSTR_PCT'
        WHEN 'lstr'     THEN 'LSTR_PCT'
        WHEN 'persfa'   THEN 'FA_PCT'
        WHEN 'fa'       THEN 'FA_PCT'
        WHEN 'ckd'      THEN 'CKD_PCT'
        ELSE btrim(
            upper(regexp_replace(
                qc_seed.source_parameter,
                '[^A-Za-z0-9]+',
                '_',
                'g'
            )),
            '_'
        )
    END,
    qc_seed.display_name,
    qc_seed.unit,
    1,
    'MEAN',
    qc_seed.min_valid,
    qc_seed.max_valid,
    true,
    true,
    qc_seed.effective_from,
    qc_seed.effective_to
FROM qc_seed
WHERE btrim(qc_seed.source_parameter) <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM public.cement_evaluation_parameter_map existing
      WHERE existing.profile_id = qc_seed.profile_id
        AND existing.source_type = 'CEMENT_QC'
        AND existing.source_role = 'CEMENT'
        AND existing.source_field = CASE
            WHEN lower(COALESCE(qc_seed.parameter_type, '')) = 'production'
              OR qc_seed.normalized_code IN (
                  'perscl', 'cl', 'persgy', 'gy', 'persls', 'ls',
                  'perstr', 'tr', 'perslstr', 'lstr', 'persfa', 'fa',
                  'ckd', 'sumxrf', 'sumprod'
              )
                THEN 'production_values'
            ELSE 'values'
        END
        AND existing.source_parameter = qc_seed.source_parameter
        AND existing.is_active
  );

-- Feeder mappings are copied from the report configuration for the same cement
-- product. The preflight above guarantees that every source is active, belongs
-- to the same plant, and exposes every configured parameter.
WITH intended (plant_name, cement_sample_name) AS (
    VALUES
        ('TONASA 4',  'CM 419 OPC'),
        ('TONASA 4',  'CM 419 PCC'),
        ('TONASA 4',  'CM 420 OPC'),
        ('TONASA 4',  'CM 420 PCC'),
        ('TONASA 23', 'CM 2 MERDEKA'),
        ('TONASA 23', 'CM 2 PCC'),
        ('TONASA 23', 'CM 2 SPK'),
        ('TONASA 23', 'CM 3 MERDEKA'),
        ('TONASA 23', 'CM 3 PCC'),
        ('TONASA 23', 'CM 3 SPK')
),
profile_source AS (
    SELECT
        profile.id AS profile_id,
        profile.effective_from,
        profile.effective_to,
        COALESCE(to_jsonb(config.feeder_config), '[]'::JSONB) AS feeder_config
    FROM intended
    JOIN public.plants plant_row
      ON upper(btrim(plant_row.name)) = intended.plant_name
    JOIN public.units unit_row
      ON unit_row.plant_id = plant_row.id
    JOIN public.sub_units sub_unit_row
      ON sub_unit_row.unit_id = unit_row.id
    JOIN public.sample_definitions cement_sample
      ON cement_sample.sub_unit_id = sub_unit_row.id
     AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
    JOIN public.cement_evaluation_profiles profile
      ON profile.cement_sample_id = cement_sample.id
     AND profile.is_active
     AND daterange(profile.effective_from, profile.effective_to, '[]')
         @> DATE '2026-01-01'
    JOIN public.cement_report_conf config
      ON config.sample_id = cement_sample.id
),
feeder_seed AS (
    SELECT
        profile_source.profile_id,
        profile_source.effective_from,
        profile_source.effective_to,
        source_sample.id AS source_sample_id,
        source_sample.name AS source_sample_name,
        source_sample.category AS source_category,
        param_code AS source_parameter,
        COALESCE(parameter_row.name, param_code) AS parameter_name,
        COALESCE(
            parameter_row.unit,
            CASE
                WHEN lower(regexp_replace(
                    param_code,
                    '[^[:alnum:]]',
                    '',
                    'g'
                )) = 'h2o'
                THEN '%'
            END
        ) AS unit,
        parameter_row.min_valid,
        parameter_row.max_valid,
        lower(regexp_replace(
            param_code,
            '[^[:alnum:]]',
            '',
            'g'
        )) AS normalized_code,
        CASE
            WHEN lower(btrim(COALESCE(source_sample.category, ''))) = 'clinker'
              OR upper(btrim(source_sample.name)) ~ '^CL([[:space:]]|_)'
                THEN 'CLINKER'
            WHEN upper(btrim(source_sample.name)) ~ '^GY([[:space:]]|_)'
                THEN 'GYPSUM'
            WHEN upper(btrim(source_sample.name)) ~ '^(LS|LST)([[:space:]]|_)'
                THEN 'LIMESTONE'
            WHEN upper(btrim(source_sample.name)) ~ '^TR([[:space:]]|_)'
                THEN 'TRASS'
            WHEN upper(btrim(source_sample.name)) ~ '^CKD([[:space:]]|_)'
                THEN 'CKD'
            WHEN upper(btrim(source_sample.name)) ~ '^(FA|FLY)([[:space:]]|_)'
                THEN 'FLY_ASH'
            ELSE 'UNKNOWN'
        END AS source_role
    FROM profile_source
    CROSS JOIN LATERAL jsonb_array_elements(
        profile_source.feeder_config
    ) AS feeder_item
    CROSS JOIN LATERAL jsonb_array_elements_text(
        feeder_item -> 'paramCodes'
    ) AS param_code
    JOIN public.sample_definitions source_sample
      ON source_sample.id = (feeder_item ->> 'sampleId')::UUID
    LEFT JOIN public.parameters parameter_row
      ON parameter_row.sample_definition_id = source_sample.id
     AND parameter_row.code = param_code
)
INSERT INTO public.cement_evaluation_parameter_map (
    profile_id,
    source_type,
    source_role,
    source_sample_id,
    source_field,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    conversion_factor,
    aggregation_method,
    valid_min,
    valid_max,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    feeder_seed.profile_id,
    'FEEDER',
    feeder_seed.source_role,
    feeder_seed.source_sample_id,
    'values',
    feeder_seed.source_parameter,
    CASE
        WHEN feeder_seed.source_role = 'CLINKER'
         AND feeder_seed.normalized_code = 'c3s'
            THEN 'CLINKER_C3S'
        WHEN feeder_seed.source_role = 'CLINKER'
         AND feeder_seed.normalized_code = 'c2s'
            THEN 'CLINKER_C2S'
        WHEN feeder_seed.source_role = 'CLINKER'
         AND feeder_seed.normalized_code = 'c3a'
            THEN 'CLINKER_C3A'
        WHEN feeder_seed.source_role = 'CLINKER'
         AND feeder_seed.normalized_code = 'fcao'
            THEN 'CLINKER_FCAO'
        WHEN feeder_seed.source_role = 'CLINKER'
         AND feeder_seed.normalized_code = 'h2o'
            THEN 'CLINKER_H2O'
        WHEN feeder_seed.source_role = 'GYPSUM'
         AND feeder_seed.normalized_code = 'h2o'
            THEN 'GY_H2O'
        WHEN feeder_seed.source_role = 'LIMESTONE'
         AND feeder_seed.normalized_code = 'h2o'
            THEN 'LS_H2O'
        WHEN feeder_seed.source_role = 'TRASS'
         AND feeder_seed.normalized_code = 'h2o'
            THEN 'TR_H2O'
        WHEN feeder_seed.source_role = 'FLY_ASH'
         AND feeder_seed.normalized_code = 'h2o'
            THEN 'FA_H2O'
        ELSE feeder_seed.source_role || '_' || btrim(
            upper(regexp_replace(
                feeder_seed.source_parameter,
                '[^A-Za-z0-9]+',
                '_',
                'g'
            )),
            '_'
        )
    END,
    feeder_seed.source_sample_name || ' ' || feeder_seed.parameter_name,
    feeder_seed.unit,
    1,
    'MEAN',
    feeder_seed.min_valid,
    feeder_seed.max_valid,
    true,
    true,
    feeder_seed.effective_from,
    feeder_seed.effective_to
FROM feeder_seed
WHERE NOT EXISTS (
    SELECT 1
    FROM public.cement_evaluation_parameter_map existing
    WHERE existing.profile_id = feeder_seed.profile_id
      AND existing.source_type = 'FEEDER'
      AND existing.source_role = feeder_seed.source_role
      AND existing.source_field = 'values'
      AND existing.source_parameter = feeder_seed.source_parameter
      AND existing.is_active
);

-- Tonasa 4 has one registered daily clinker XRD source. Tonasa 2/3 profiles
-- intentionally use method NONE and receive no XRD mappings.
WITH intended (cement_sample_name) AS (
    VALUES
        ('CM 419 OPC'),
        ('CM 419 PCC'),
        ('CM 420 OPC'),
        ('CM 420 PCC')
),
profile_source AS (
    SELECT
        profile.id AS profile_id,
        profile.xrd_sample_id,
        profile.effective_from,
        profile.effective_to
    FROM intended
    JOIN public.plants plant_row
      ON upper(btrim(plant_row.name)) = 'TONASA 4'
    JOIN public.units unit_row
      ON unit_row.plant_id = plant_row.id
    JOIN public.sub_units sub_unit_row
      ON sub_unit_row.unit_id = unit_row.id
    JOIN public.sample_definitions cement_sample
      ON cement_sample.sub_unit_id = sub_unit_row.id
     AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
    JOIN public.cement_evaluation_profiles profile
      ON profile.cement_sample_id = cement_sample.id
     AND profile.is_active
     AND profile.xrd_lag_method = 'CANDIDATE_WINDOW'
     AND daterange(profile.effective_from, profile.effective_to, '[]')
         @> DATE '2026-01-01'
),
xrd_seed AS (
    SELECT
        profile_source.*,
        parameter_row.code AS source_parameter,
        parameter_row.name AS display_name,
        parameter_row.unit,
        parameter_row.min_valid,
        parameter_row.max_valid,
        lower(regexp_replace(
            parameter_row.code,
            '[^[:alnum:]]',
            '',
            'g'
        )) AS normalized_code
    FROM profile_source
    JOIN public.parameters parameter_row
      ON parameter_row.sample_definition_id = profile_source.xrd_sample_id
)
INSERT INTO public.cement_evaluation_parameter_map (
    profile_id,
    source_type,
    source_role,
    source_sample_id,
    source_field,
    source_parameter,
    canonical_code,
    display_name,
    unit,
    conversion_factor,
    aggregation_method,
    valid_min,
    valid_max,
    include_zero,
    is_active,
    effective_from,
    effective_to
)
SELECT
    xrd_seed.profile_id,
    'XRD',
    'CLINKER',
    xrd_seed.xrd_sample_id,
    'values',
    xrd_seed.source_parameter,
    CASE xrd_seed.normalized_code
        WHEN 'alitem1'  THEN 'ALITE_M1'
        WHEN 'alitem3'  THEN 'ALITE_M3'
        WHEN 'c2sbeta'  THEN 'C2S_BETA'
        WHEN 'c2sgamma' THEN 'C2S_GAMMA'
        WHEN 'c3acubic' THEN 'C3A_CUBIC'
        WHEN 'c3aortho' THEN 'C3A_ORTHO'
        WHEN 'fcao'     THEN 'XRD_FCAO'
        ELSE 'XRD_' || btrim(
            upper(regexp_replace(
                xrd_seed.source_parameter,
                '[^A-Za-z0-9]+',
                '_',
                'g'
            )),
            '_'
        )
    END,
    xrd_seed.display_name,
    xrd_seed.unit,
    1,
    'MEAN',
    xrd_seed.min_valid,
    xrd_seed.max_valid,
    true,
    true,
    xrd_seed.effective_from,
    xrd_seed.effective_to
FROM xrd_seed
WHERE btrim(xrd_seed.source_parameter) <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM public.cement_evaluation_parameter_map existing
      WHERE existing.profile_id = xrd_seed.profile_id
        AND existing.source_type = 'XRD'
        AND existing.source_role = 'CLINKER'
        AND existing.source_field = 'values'
        AND existing.source_parameter = xrd_seed.source_parameter
        AND existing.is_active
  );

DO $$
DECLARE
    profile_count INTEGER;
    incomplete_profiles TEXT;
BEGIN
    WITH intended (plant_name, cement_sample_name) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC'),
            ('TONASA 4',  'CM 419 PCC'),
            ('TONASA 4',  'CM 420 OPC'),
            ('TONASA 4',  'CM 420 PCC'),
            ('TONASA 23', 'CM 2 MERDEKA'),
            ('TONASA 23', 'CM 2 PCC'),
            ('TONASA 23', 'CM 2 SPK'),
            ('TONASA 23', 'CM 3 MERDEKA'),
            ('TONASA 23', 'CM 3 PCC'),
            ('TONASA 23', 'CM 3 SPK')
    )
    SELECT count(*)
      INTO profile_count
      FROM intended
      JOIN public.plants plant_row
        ON upper(btrim(plant_row.name)) = intended.plant_name
      JOIN public.units unit_row
        ON unit_row.plant_id = plant_row.id
      JOIN public.sub_units sub_unit_row
        ON sub_unit_row.unit_id = unit_row.id
      JOIN public.sample_definitions cement_sample
        ON cement_sample.sub_unit_id = sub_unit_row.id
       AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
      JOIN public.cement_evaluation_profiles profile
        ON profile.cement_sample_id = cement_sample.id
       AND profile.is_active
       AND daterange(profile.effective_from, profile.effective_to, '[]')
           @> DATE '2026-01-01';

    IF profile_count <> 10 THEN
        RAISE EXCEPTION
            'Expected 10 active Tonasa 4/23 profiles, found %',
            profile_count;
    END IF;

    WITH intended (plant_name, cement_sample_name) AS (
        VALUES
            ('TONASA 4',  'CM 419 OPC'),
            ('TONASA 4',  'CM 419 PCC'),
            ('TONASA 4',  'CM 420 OPC'),
            ('TONASA 4',  'CM 420 PCC'),
            ('TONASA 23', 'CM 2 MERDEKA'),
            ('TONASA 23', 'CM 2 PCC'),
            ('TONASA 23', 'CM 2 SPK'),
            ('TONASA 23', 'CM 3 MERDEKA'),
            ('TONASA 23', 'CM 3 PCC'),
            ('TONASA 23', 'CM 3 SPK')
    ),
    profile_source AS (
        SELECT
            intended.plant_name,
            intended.cement_sample_name,
            profile.id AS profile_id,
            profile.xrd_sample_id,
            profile.xrd_lag_method,
            COALESCE((
                SELECT sum(jsonb_array_length(feeder_item -> 'paramCodes'))
                FROM jsonb_array_elements(
                    COALESCE(to_jsonb(config.feeder_config), '[]'::JSONB)
                ) feeder_item
            ), 0)::INTEGER AS configured_feeder_count
        FROM intended
        JOIN public.plants plant_row
          ON upper(btrim(plant_row.name)) = intended.plant_name
        JOIN public.units unit_row
          ON unit_row.plant_id = plant_row.id
        JOIN public.sub_units sub_unit_row
          ON sub_unit_row.unit_id = unit_row.id
        JOIN public.sample_definitions cement_sample
          ON cement_sample.sub_unit_id = sub_unit_row.id
         AND upper(btrim(cement_sample.name)) = intended.cement_sample_name
        JOIN public.cement_evaluation_profiles profile
          ON profile.cement_sample_id = cement_sample.id
         AND profile.is_active
         AND daterange(profile.effective_from, profile.effective_to, '[]')
             @> DATE '2026-01-01'
        JOIN public.cement_report_conf config
          ON config.sample_id = cement_sample.id
    ),
    mapping_counts AS (
        SELECT
            profile_source.*,
            count(mapping.id) FILTER (
                WHERE mapping.source_type = 'CEMENT_QC'
            ) AS qc_count,
            count(mapping.id) FILTER (
                WHERE mapping.source_type = 'CEMENT_QA'
            ) AS qa_count,
            count(mapping.id) FILTER (
                WHERE mapping.source_type = 'FEEDER'
            ) AS feeder_count,
            count(mapping.id) FILTER (
                WHERE mapping.source_type = 'XRD'
            ) AS xrd_count
        FROM profile_source
        LEFT JOIN public.cement_evaluation_parameter_map mapping
          ON mapping.profile_id = profile_source.profile_id
         AND mapping.is_active
        GROUP BY
            profile_source.plant_name,
            profile_source.cement_sample_name,
            profile_source.profile_id,
            profile_source.xrd_sample_id,
            profile_source.xrd_lag_method,
            profile_source.configured_feeder_count
    )
    SELECT string_agg(
        plant_name || '/' || cement_sample_name ||
        ' qc=' || qc_count ||
        ' qa=' || qa_count ||
        ' feeder=' || feeder_count || '/' || configured_feeder_count ||
        ' xrd=' || xrd_count ||
        ' method=' || xrd_lag_method,
        ', '
    )
      INTO incomplete_profiles
      FROM mapping_counts
     WHERE qc_count = 0
        OR qa_count = 0
        OR feeder_count <> configured_feeder_count
        OR (
            plant_name = 'TONASA 4'
            AND (
                xrd_sample_id IS NULL
                OR xrd_lag_method <> 'CANDIDATE_WINDOW'
                OR xrd_count = 0
            )
        )
        OR (
            plant_name = 'TONASA 23'
            AND (
                xrd_sample_id IS NOT NULL
                OR xrd_lag_method <> 'NONE'
                OR xrd_count <> 0
            )
        );

    IF incomplete_profiles IS NOT NULL THEN
        RAISE EXCEPTION
            'Cross-plant cement evaluation profile assertion failed: %',
            incomplete_profiles;
    END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

-- Controlled rollback (do not run automatically):
-- 1. Delete only the Tonasa 4/23 profile rows created for effective_from
--    2026-01-01 after confirming no later configuration depends on them.
--    Parameter mappings are removed by ON DELETE CASCADE.
-- 2. Drop cement_evaluation_profiles_xrd_source_check.
-- 3. Confirm no profile has xrd_sample_id IS NULL, then restore NOT NULL on
--    xrd_sample_id.
-- 4. Reload the PostgREST schema cache.
