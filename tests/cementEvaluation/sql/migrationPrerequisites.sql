\set ON_ERROR_STOP on

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE auth.users (
    id UUID PRIMARY KEY
);

CREATE FUNCTION auth.uid()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
    SELECT NULLIF(
        current_setting('request.jwt.claim.sub', true),
        ''
    )::UUID;
$$;

CREATE TABLE public.plants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL
);

CREATE TABLE public.units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plant_id UUID NOT NULL REFERENCES public.plants(id),
    name TEXT NOT NULL
);

CREATE TABLE public.sub_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id UUID NOT NULL REFERENCES public.units(id),
    name TEXT NOT NULL
);

CREATE TABLE public.sample_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sub_unit_id UUID REFERENCES public.sub_units(id),
    name TEXT NOT NULL,
    category TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE public.parameters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_definition_id UUID NOT NULL
        REFERENCES public.sample_definitions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    unit TEXT,
    min_valid NUMERIC,
    max_valid NUMERIC,
    parameter_type TEXT DEFAULT 'quality'
);

CREATE TABLE public.cement_report_conf (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_id UUID NOT NULL UNIQUE
        REFERENCES public.sample_definitions(id) ON DELETE CASCADE,
    feeder_config JSONB NOT NULL DEFAULT '[]'::JSONB
);

CREATE TABLE public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id),
    role TEXT NOT NULL,
    access_rules JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE public.security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES public.user_profiles(id),
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO auth.users (id)
VALUES
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002'),
    ('00000000-0000-4000-8000-000000000003');

INSERT INTO public.user_profiles (id, role, access_rules)
VALUES
    (
        '00000000-0000-4000-8000-000000000001',
        'admin',
        '{}'::jsonb
    ),
    (
        '00000000-0000-4000-8000-000000000002',
        'analyst',
        '{"permissions":{"analysis":{"cement_evaluation":false}},"plants":["*"]}'::jsonb
    ),
    (
        '00000000-0000-4000-8000-000000000003',
        'analyst',
        '{"permissions":{"analysis":{"cement_evaluation":true},"scope":{"plants":["*"]}}}'::jsonb
    );

WITH plant_row AS (
    INSERT INTO public.plants (name)
    VALUES ('Synthetic Plant')
    RETURNING id
),
unit_row AS (
    INSERT INTO public.units (plant_id, name)
    SELECT id, 'Synthetic Cement Unit'
    FROM plant_row
    RETURNING id
),
sub_unit_row AS (
    INSERT INTO public.sub_units (unit_id, name)
    SELECT id, 'Synthetic Cement Mill'
    FROM unit_row
    RETURNING id
)
INSERT INTO public.sample_definitions (sub_unit_id, name)
SELECT sub_unit_row.id, sample_name
FROM sub_unit_row
CROSS JOIN (
    VALUES
        ('CM 552 PCC'),
        ('CM 553 PCC'),
        ('CL 552'),
        ('GY 552'),
        ('LS 552'),
        ('TR 552'),
        ('CL 553'),
        ('GY 553'),
        ('LS 553'),
        ('TR 553'),
        ('CL 5 XRD (D)')
) AS samples(sample_name);

WITH plant_seed (plant_name) AS (
    VALUES ('TONASA 4'), ('TONASA 23')
),
plant_rows AS (
    INSERT INTO public.plants (name)
    SELECT plant_name
    FROM plant_seed
    RETURNING id, name
),
unit_rows AS (
    INSERT INTO public.units (plant_id, name)
    SELECT id, name || ' SYNTHETIC UNIT'
    FROM plant_rows
    RETURNING id, plant_id
),
sub_unit_rows AS (
    INSERT INTO public.sub_units (unit_id, name)
    SELECT
        unit_rows.id,
        CASE plant_rows.name
            WHEN 'TONASA 4' THEN 'SYNTHETIC T4'
            ELSE 'SYNTHETIC T23'
        END
    FROM unit_rows
    JOIN plant_rows ON plant_rows.id = unit_rows.plant_id
    RETURNING id, unit_id
),
hierarchy AS (
    SELECT
        plant_rows.name AS plant_name,
        sub_unit_rows.id AS sub_unit_id
    FROM sub_unit_rows
    JOIN unit_rows ON unit_rows.id = sub_unit_rows.unit_id
    JOIN plant_rows ON plant_rows.id = unit_rows.plant_id
),
sample_seed (plant_name, sample_name, category) AS (
    VALUES
        ('TONASA 4',  'CM 419 OPC',   'Cement'),
        ('TONASA 4',  'CM 419 PCC',   'Cement'),
        ('TONASA 4',  'CM 420 OPC',   'Cement'),
        ('TONASA 4',  'CM 420 PCC',   'Cement'),
        ('TONASA 4',  'CL 419',       'Feeder Semen'),
        ('TONASA 4',  'GY 419',       'Feeder Semen'),
        ('TONASA 4',  'LS 419',       'Feeder Semen'),
        ('TONASA 4',  'TR 419',       'Feeder Semen'),
        ('TONASA 4',  'CL 420',       'Feeder Semen'),
        ('TONASA 4',  'GY 420',       'Feeder Semen'),
        ('TONASA 4',  'LS 420',       'Feeder Semen'),
        ('TONASA 4',  'TR 420',       'Feeder Semen'),
        ('TONASA 4',  'CL 4 XRD (D)', 'Clinker'),
        ('TONASA 23', 'CM 2 MERDEKA', 'Cement'),
        ('TONASA 23', 'CM 2 PCC',     'Cement'),
        ('TONASA 23', 'CM 2 SPK',     'Cement'),
        ('TONASA 23', 'CM 3 MERDEKA', 'Cement'),
        ('TONASA 23', 'CM 3 PCC',     'Cement'),
        ('TONASA 23', 'CM 3 SPK',     'Cement'),
        ('TONASA 23', 'CL CM2',       'Feeder Semen'),
        ('TONASA 23', 'GY CM2',       'Feeder Semen'),
        ('TONASA 23', 'LS CM2',       'Feeder Semen'),
        ('TONASA 23', 'TR CM2',       'Feeder Semen'),
        ('TONASA 23', 'CL CM3',       'Feeder Semen'),
        ('TONASA 23', 'GY CM3',       'Feeder Semen'),
        ('TONASA 23', 'LS CM3',       'Feeder Semen'),
        ('TONASA 23', 'TR CM3',       'Feeder Semen')
)
INSERT INTO public.sample_definitions (
    sub_unit_id,
    name,
    category,
    is_active
)
SELECT
    hierarchy.sub_unit_id,
    sample_seed.sample_name,
    sample_seed.category,
    true
FROM sample_seed
JOIN hierarchy USING (plant_name);

WITH cement_samples AS (
    SELECT sample_row.id
    FROM public.sample_definitions sample_row
    JOIN public.sub_units sub_unit_row
      ON sub_unit_row.id = sample_row.sub_unit_id
    JOIN public.units unit_row
      ON unit_row.id = sub_unit_row.unit_id
    JOIN public.plants plant_row
      ON plant_row.id = unit_row.plant_id
    WHERE plant_row.name IN ('TONASA 4', 'TONASA 23')
      AND sample_row.category = 'Cement'
),
parameter_seed (name, code, unit, parameter_type) AS (
    VALUES
        ('SO3', 'SO3', '%', 'quality'),
        ('Blaine', 'Blaine', 'cm2/g', 'quality'),
        ('Clinker', 'persCL', '%', 'production'),
        ('Fly Ash', 'persFA', '%', 'production')
)
INSERT INTO public.parameters (
    sample_definition_id,
    name,
    code,
    unit,
    min_valid,
    max_valid,
    parameter_type
)
SELECT
    cement_samples.id,
    parameter_seed.name,
    parameter_seed.code,
    parameter_seed.unit,
    0,
    10000,
    parameter_seed.parameter_type
FROM cement_samples
CROSS JOIN parameter_seed;

WITH clinker_feeders AS (
    SELECT id
    FROM public.sample_definitions
    WHERE name IN ('CL 419', 'CL 420', 'CL CM2', 'CL CM3')
),
parameter_seed (name, code, unit) AS (
    VALUES
        ('C3S', 'C3S', '%'),
        ('Free Lime', 'FCaO', '%')
)
INSERT INTO public.parameters (
    sample_definition_id,
    name,
    code,
    unit,
    min_valid,
    max_valid
)
SELECT
    clinker_feeders.id,
    parameter_seed.name,
    parameter_seed.code,
    parameter_seed.unit,
    0,
    100
FROM clinker_feeders
CROSS JOIN parameter_seed;

INSERT INTO public.parameters (
    sample_definition_id,
    name,
    code,
    unit,
    min_valid,
    max_valid
)
SELECT
    sample_row.id,
    'Moisture',
    'H2O',
    '%',
    0,
    100
FROM public.sample_definitions sample_row
WHERE sample_row.name IN (
    'GY 419', 'LS 419', 'TR 419',
    'GY 420', 'LS 420', 'TR 420',
    'GY CM2', 'LS CM2', 'TR CM2',
    'GY CM3', 'LS CM3', 'TR CM3'
);

INSERT INTO public.parameters (
    sample_definition_id,
    name,
    code,
    unit,
    min_valid,
    max_valid
)
SELECT
    sample_row.id,
    parameter_seed.name,
    parameter_seed.code,
    '%',
    0,
    100
FROM public.sample_definitions sample_row
CROSS JOIN (
    VALUES ('Alite M1', 'Alite-M1'), ('Free Lime', 'FCaO')
) AS parameter_seed(name, code)
WHERE sample_row.name = 'CL 4 XRD (D)';

WITH cement_source AS (
    SELECT
        cement_sample.id AS cement_sample_id,
        cement_sample.name AS cement_sample_name,
        CASE
            WHEN cement_sample.name LIKE 'CM 419 %' THEN '419'
            WHEN cement_sample.name LIKE 'CM 420 %' THEN '420'
            WHEN cement_sample.name LIKE 'CM 2 %' THEN 'CM2'
            WHEN cement_sample.name LIKE 'CM 3 %' THEN 'CM3'
        END AS feeder_suffix
    FROM public.sample_definitions cement_sample
    WHERE cement_sample.category = 'Cement'
      AND (
          cement_sample.name LIKE 'CM 419 %'
          OR cement_sample.name LIKE 'CM 420 %'
          OR cement_sample.name LIKE 'CM 2 %'
          OR cement_sample.name LIKE 'CM 3 %'
      )
),
resolved_source AS (
    SELECT
        cement_source.*,
        clinker.id AS clinker_id,
        gypsum.id AS gypsum_id,
        limestone.id AS limestone_id,
        trass.id AS trass_id
    FROM cement_source
    JOIN public.sample_definitions clinker
      ON clinker.name = 'CL ' || cement_source.feeder_suffix
    JOIN public.sample_definitions gypsum
      ON gypsum.name = 'GY ' || cement_source.feeder_suffix
    JOIN public.sample_definitions limestone
      ON limestone.name = 'LS ' || cement_source.feeder_suffix
    JOIN public.sample_definitions trass
      ON trass.name = 'TR ' || cement_source.feeder_suffix
)
INSERT INTO public.cement_report_conf (sample_id, feeder_config)
SELECT
    resolved_source.cement_sample_id,
    CASE
        WHEN resolved_source.cement_sample_name LIKE '% SPK'
        THEN '[]'::JSONB
        ELSE jsonb_build_array(
            jsonb_build_object(
                'sampleId', resolved_source.clinker_id,
                'paramCodes', jsonb_build_array('H2O', 'C3S', 'FCaO')
            ),
            jsonb_build_object(
                'sampleId', resolved_source.gypsum_id,
                'paramCodes', jsonb_build_array('H2O')
            ),
            jsonb_build_object(
                'sampleId', resolved_source.limestone_id,
                'paramCodes', jsonb_build_array('H2O')
            ),
            jsonb_build_object(
                'sampleId', resolved_source.trass_id,
                'paramCodes', jsonb_build_array('H2O')
            )
        )
    END
FROM resolved_source;
