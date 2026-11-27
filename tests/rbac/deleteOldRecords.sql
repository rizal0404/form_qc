\set ON_ERROR_STOP on

-- Run this script only against a new disposable PostgreSQL database.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE TABLE public.user_profiles (id uuid PRIMARY KEY, role text NOT NULL);
CREATE TABLE public.analysis_records (sample_definition_id uuid, scheduled_time timestamptz);
ALTER TABLE public.analysis_records ENABLE ROW LEVEL SECURITY;

INSERT INTO public.user_profiles VALUES
    ('00000000-0000-0000-0000-000000000001', 'admin'),
    ('00000000-0000-0000-0000-000000000002', 'manager'),
    ('00000000-0000-0000-0000-000000000003', 'operator'),
    ('00000000-0000-0000-0000-000000000004', 'analyst'),
    ('00000000-0000-0000-0000-000000000005', 'viewer'),
    ('00000000-0000-0000-0000-000000000006', 'guest');

INSERT INTO public.analysis_records VALUES
    ('10000000-0000-0000-0000-000000000001', '2026-01-01 UTC'),
    ('10000000-0000-0000-0000-000000000002', '2026-01-01 UTC'),
    ('10000000-0000-0000-0000-000000000001', '2026-02-01 UTC');

-- Recreate the historical signature and grant behavior before applying the patch.
CREATE FUNCTION public.delete_old_records(p_before_date timestamptz, p_sample_id uuid DEFAULT NULL)
RETURNS json LANGUAGE sql SECURITY DEFINER AS $$ SELECT '{}'::json $$;
GRANT EXECUTE ON FUNCTION public.delete_old_records(timestamptz, uuid) TO authenticated, service_role, anon;

\ir ../../supabase/migrations/20261127120000_restrict_delete_old_records.sql

SET ROLE authenticated;
DO $$
DECLARE
    subject text;
    outcome json;
BEGIN
    FOR subject IN SELECT unnest(ARRAY[
        '',
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-000000000004',
        '00000000-0000-0000-0000-000000000005',
        '00000000-0000-0000-0000-000000000006',
        '00000000-0000-0000-0000-000000000007'
    ]) LOOP
        PERFORM set_config('request.jwt.claim.sub', subject, true);
        BEGIN
            PERFORM public.delete_old_records('2026-02-01 UTC');
            RAISE EXCEPTION 'Unexpected permission for subject %', subject;
        EXCEPTION WHEN insufficient_privilege THEN
            NULL;
        END;
    END LOOP;

    PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
    outcome := public.delete_old_records('2026-02-01 UTC', '10000000-0000-0000-0000-000000000001');
    IF (outcome->>'deleted_count')::int IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected one scoped deletion, got %', outcome;
    END IF;
    outcome := public.delete_old_records('2026-02-01 UTC');
    IF (outcome->>'deleted_count')::int IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected one remaining old record to be deleted, got %', outcome;
    END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.analysis_records WHERE scheduled_time = '2026-02-01 UTC') <> 1
        OR (SELECT count(*) FROM public.analysis_records) <> 1
    THEN
        RAISE EXCEPTION 'Deletion changed the cutoff row or left old records';
    END IF;
END;
$$;

\ir ../../supabase/rollback/20261127120000_restrict_delete_old_records.sql

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(name)
        WHERE has_function_privilege(name, 'public.delete_old_records(timestamptz,uuid)', 'EXECUTE')
    ) THEN
        RAISE EXCEPTION 'Rollback left RPC access enabled for an application role';
    END IF;
END;
$$;
