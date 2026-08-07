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
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID;
$$;

CREATE TABLE public.plants (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE public.units (
    id UUID PRIMARY KEY,
    plant_id UUID NOT NULL REFERENCES public.plants(id),
    name TEXT NOT NULL
);

CREATE TABLE public.sub_units (
    id UUID PRIMARY KEY,
    unit_id UUID NOT NULL REFERENCES public.units(id),
    name TEXT NOT NULL
);

CREATE TABLE public.sample_definitions (
    id UUID PRIMARY KEY,
    sub_unit_id UUID REFERENCES public.sub_units(id),
    name TEXT NOT NULL,
    category TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id),
    role TEXT NOT NULL,
    access_rules JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE TABLE public.security_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES auth.users(id),
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO auth.users (id)
VALUES
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002'),
    ('00000000-0000-4000-8000-000000000003'),
    ('00000000-0000-4000-8000-000000000004'),
    ('00000000-0000-4000-8000-000000000005');

INSERT INTO public.user_profiles (id, role, access_rules)
VALUES
    ('00000000-0000-4000-8000-000000000001', 'admin', '{}'::JSONB),
    (
        '00000000-0000-4000-8000-000000000002',
        'manager',
        '{"permissions":{"analysis":{"psd_analysis":true},"scope":{"plants":["10000000-0000-4000-8000-000000000001"]}}}'::JSONB
    ),
    (
        '00000000-0000-4000-8000-000000000003',
        'manager',
        '{"permissions":{"analysis":{"psd_analysis":true},"scope":{"plants":["10000000-0000-4000-8000-000000000002"]}}}'::JSONB
    ),
    (
        '00000000-0000-4000-8000-000000000004',
        'analyst',
        '{"permissions":{"analysis":{"psd_analysis":false}},"plants":["*"]}'::JSONB
    ),
    (
        '00000000-0000-4000-8000-000000000005',
        'analyst',
        '{"permissions":{"analysis":{"psd_analysis":true},"scope":{"plants":["10000000-0000-4000-8000-000000000001"]}}}'::JSONB
    );

INSERT INTO public.plants (id, name)
VALUES
    ('10000000-0000-4000-8000-000000000001', 'TONASA 5'),
    ('10000000-0000-4000-8000-000000000002', 'TONASA 4');

INSERT INTO public.units (id, plant_id, name)
VALUES
    (
        '11000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        'Cement Unit 5'
    ),
    (
        '11000000-0000-4000-8000-000000000002',
        '10000000-0000-4000-8000-000000000002',
        'Cement Unit 4'
    );

INSERT INTO public.sub_units (id, unit_id, name)
VALUES
    (
        '12000000-0000-4000-8000-000000000001',
        '11000000-0000-4000-8000-000000000001',
        'Cement Mill 5'
    ),
    (
        '12000000-0000-4000-8000-000000000002',
        '11000000-0000-4000-8000-000000000002',
        'Cement Mill 4'
    );

INSERT INTO public.sample_definitions (
    id,
    sub_unit_id,
    name,
    category,
    is_active
)
VALUES
    (
        '20000000-0000-4000-8000-000000000553',
        '12000000-0000-4000-8000-000000000001',
        'CM 553 PCC',
        'Cement',
        true
    ),
    (
        '20000000-0000-4000-8000-000000000419',
        '12000000-0000-4000-8000-000000000002',
        'CM 419 OPC',
        'Cement',
        true
    );

CREATE OR REPLACE FUNCTION public.test_psd_result_sizes()
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT jsonb_object_agg(size_key, 100.0 / 42.0)
    FROM unnest(ARRAY[
        '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8',
        '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5', '7',
        '8', '10', '15', '20', '25', '30', '35', '45', '50', '55',
        '60', '75', '90', '100', '125', '150', '180', '200', '205',
        '210', '215', '220', '225', '250'
    ]) AS size_key;
$$;

CREATE OR REPLACE FUNCTION public.test_psd_row(
    sample_id UUID,
    sample_name TEXT,
    sample_date DATE,
    source_day INTEGER,
    source_row INTEGER,
    record_hash TEXT,
    supersedes_id UUID
)
RETURNS JSONB
LANGUAGE sql
STABLE
AS $$
    SELECT jsonb_build_object(
        'cementSampleId', sample_id,
        'sampleDate', sample_date,
        'sourceDay', source_day,
        'sourceSampleName', sample_name,
        'normalizedSampleName', NULL,
        'sourceSheetName', 'FM553(PCC)',
        'sourceExcelRow', source_row,
        'recordHash', record_hash,
        'supersedesId', supersedes_id,
        'validationIssues', '[]'::JSONB,
        'sourceKt3d', 120,
        'sourceKt7d', 180,
        'sourceKt28d', 240,
        'sourceResidue45UmPct', 5,
        'sourceBlaine', 410,
        'sourceBtl', 1.2,
        'sourceLoi', 3,
        'dx10Um', 1,
        'dx50Um', 10,
        'dx90Um', 20,
        'below3UmPct', 10,
        'below30UmPct', 60,
        'range3To30FormulaPct', 50,
        'above45UmPct', 5,
        'span', 1.9,
        'weightedResidualPct', 0.5,
        'd43Um', 12,
        'laserObscurationPct', 9,
        'asd3Um', 3,
        'gsd3', 1.5,
        'resultInRange3To30Pct', 50,
        'span30To3', 2,
        'specificSurfaceArea', 1100,
        'uniformity', 0.45,
        'd32Um', 8,
        'resultSizes', public.test_psd_result_sizes()
    );
$$;

CREATE OR REPLACE FUNCTION public.test_psd_payload(
    source_file_hash TEXT,
    manifest_hash TEXT,
    row_payload JSONB,
    plant_name TEXT,
    cement_sample_name TEXT
)
RETURNS JSONB
LANGUAGE sql
STABLE
AS $$
    SELECT jsonb_build_object(
        'manifestId', 'manifest-' || left(manifest_hash, 12),
        'manifestHash', manifest_hash,
        'sourceFileSha256', source_file_hash,
        'reviewedAt', '2026-08-03T08:00:00Z',
        'payload', jsonb_build_object(
            'sourceWorkbookName', 'psd-juni-2026.xlsx',
            'sourceFileSha256', source_file_hash,
            'period', jsonb_build_object(
                'year', 2026,
                'month', 6,
                'timezone', 'Asia/Makassar'
            ),
            'mappings', jsonb_build_array(jsonb_build_object(
                'sourceSheetName', row_payload ->> 'sourceSheetName',
                'plantName', plant_name,
                'cementSampleName', cement_sample_name,
                'cementSampleId', row_payload ->> 'cementSampleId',
                'category', 'Cement',
                'isActive', true,
                'hierarchyPath', jsonb_build_array(plant_name, cement_sample_name),
                'resolvedAt', '2026-08-03T07:00:00Z',
                'environment', 'disposable-test'
            )),
            'rows', jsonb_build_array(row_payload)
        )
    );
$$;
