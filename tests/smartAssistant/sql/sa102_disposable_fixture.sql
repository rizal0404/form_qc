-- Minimal pre-SA-102 Supabase-shaped fixture. No production data or credentials.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE TABLE public.user_profiles (
    id uuid PRIMARY KEY,
    full_name text,
    role text NOT NULL,
    access_rules jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE public.plants (
    id uuid PRIMARY KEY,
    name text NOT NULL
);
CREATE TABLE public.units (
    id uuid PRIMARY KEY,
    plant_id uuid NOT NULL REFERENCES public.plants(id),
    name text NOT NULL
);
CREATE TABLE public.sub_units (
    id uuid PRIMARY KEY,
    unit_id uuid NOT NULL REFERENCES public.units(id),
    name text NOT NULL
);
CREATE TABLE public.sample_definitions (
    id uuid PRIMARY KEY,
    sub_unit_id uuid REFERENCES public.sub_units(id),
    name text NOT NULL,
    category text,
    product_type text,
    sample_type text DEFAULT 'hourly'
);
CREATE TABLE public.parameters (
    id uuid PRIMARY KEY,
    sample_definition_id uuid REFERENCES public.sample_definitions(id),
    name text NOT NULL,
    code text NOT NULL,
    unit text,
    is_calculated boolean DEFAULT false,
    parameter_type text DEFAULT 'quality',
    category text
);
CREATE TABLE public.analysis_records (
    id uuid PRIMARY KEY,
    sample_definition_id uuid REFERENCES public.sample_definitions(id),
    scheduled_time timestamptz,
    collected_time timestamptz,
    status text,
    operator text,
    values jsonb DEFAULT '{}'::jsonb,
    production_values jsonb DEFAULT '{}'::jsonb,
    direction_values jsonb DEFAULT '{}'::jsonb,
    validation_status text DEFAULT 'none',
    created_at timestamptz DEFAULT now()
);

ALTER TABLE public.sample_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parameters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_legacy_public_read_samples ON public.sample_definitions
    AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY fixture_legacy_public_read_parameters ON public.parameters
    AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY fixture_legacy_public_read_records ON public.analysis_records
    AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY fixture_existing_authenticated_all_samples ON public.sample_definitions
    AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY fixture_existing_authenticated_all_parameters ON public.parameters
    AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY fixture_existing_authenticated_all_records ON public.analysis_records
    AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sample_definitions,
    public.parameters, public.analysis_records TO authenticated;
GRANT SELECT ON public.sample_definitions, public.parameters, public.analysis_records TO anon;

INSERT INTO public.user_profiles(id, full_name, role, access_rules) VALUES
('00000000-0000-0000-0000-000000000001', 'Manager One', 'manager',
 '{"permissions":{"smart_assistant":{"use":true,"configure":true},"scope":{"plants":["00000000-0000-0000-0000-000000000101"]}}}'),
('00000000-0000-0000-0000-000000000002', 'Manager Two', 'manager',
 '{"permissions":{"smart_assistant":{"use":true,"configure":true},"scope":{"plants":["00000000-0000-0000-0000-000000000102"]}}}'),
('00000000-0000-0000-0000-000000000003', 'Admin One', 'admin',
 '{"permissions":{"smart_assistant":{"use":true,"configure":true},"scope":{"plants":["00000000-0000-0000-0000-000000000101"]}}}'),
('00000000-0000-0000-0000-000000000004', 'Suspended Manager', 'manager',
 '{"permissions":{"smart_assistant":{"use":true},"scope":{"plants":["00000000-0000-0000-0000-000000000101"]}}}'),
('00000000-0000-0000-0000-000000000005', 'Unscoped Manager', 'manager',
 '{"permissions":{"smart_assistant":{"use":true}}}'),
('00000000-0000-0000-0000-000000000006', 'Conflicting Manager', 'manager',
 '{"plants":["00000000-0000-0000-0000-000000000101"],"allowed_plants":["00000000-0000-0000-0000-000000000102"],"permissions":{"smart_assistant":{"use":true}}}'),
('00000000-0000-0000-0000-000000000007', 'Legacy Manager', 'manager',
 '{"plants":["00000000-0000-0000-0000-000000000101","00000000-0000-0000-0000-000000000101"],"allowed_plants":["00000000-0000-0000-0000-000000000101"],"permissions":{"smart_assistant":{"use":true}}}');

INSERT INTO public.plants(id, name) VALUES
('00000000-0000-0000-0000-000000000101', 'Plant One'),
('00000000-0000-0000-0000-000000000102', 'Plant Two');
INSERT INTO public.units(id, plant_id, name) VALUES
('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000101', 'Unit One'),
('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000102', 'Unit Two');
INSERT INTO public.sub_units(id, unit_id, name) VALUES
('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000201', 'Sub One'),
('00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000202', 'Sub Two');
INSERT INTO public.sample_definitions(id, sub_unit_id, name, category, product_type) VALUES
('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000301', 'Sample One', 'Chemistry', 'Clinker'),
('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000302', 'Sample Two', 'Chemistry', 'Clinker');
INSERT INTO public.parameters(id, sample_definition_id, name, code, unit, category) VALUES
('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000401', 'Silica', 'SiO2', '%', 'Chemistry'),
('00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000402', 'Silica', 'SiO2', '%', 'Chemistry');
INSERT INTO public.analysis_records(id, sample_definition_id, scheduled_time, status, values, validation_status) VALUES
('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000401', now(), 'completed', '{"SiO2":21.4}', 'validated'),
('00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-000000000402', now(), 'completed', '{"SiO2":22.1}', 'validated');

-- Models an existing app RPC that is executable by PUBLIC unless separately
-- audited. The SA-102 reader must always be used inside a READ ONLY transaction.
CREATE FUNCTION public.fixture_security_definer_qc_mutation()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
    UPDATE public.analysis_records
       SET values = '{"SiO2":0}'::jsonb
     WHERE id = '00000000-0000-0000-0000-000000000601';
END;
$$;
