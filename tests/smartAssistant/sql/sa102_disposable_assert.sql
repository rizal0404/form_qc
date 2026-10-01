\set ON_ERROR_STOP on

DO $$
DECLARE
    v_count integer;
    v_version bigint;
BEGIN
    IF (SELECT status FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000001') <> 'pending'
       OR (SELECT count(*) FROM public.user_profiles WHERE status = 'pending') <> 7 THEN
        RAISE EXCEPTION 'existing profiles without prior status authority must be backfilled pending';
    END IF;
    IF (SELECT permission_version FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000001') <> 1 THEN
        RAISE EXCEPTION 'existing profile permission version is not initialized';
    END IF;
    UPDATE public.user_profiles
       SET status = 'active'
     WHERE id IN (
        '00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000002',
        '00000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-000000000005',
        '00000000-0000-0000-0000-000000000006',
        '00000000-0000-0000-0000-000000000007'
     );
    UPDATE public.user_profiles SET status = 'suspended'
     WHERE id = '00000000-0000-0000-0000-000000000004';

    INSERT INTO public.user_profiles(id, full_name, role, access_rules)
    VALUES ('00000000-0000-0000-0000-000000000008', 'New Manager', 'manager', '{}');
    IF (SELECT status FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000008') <> 'pending' THEN
        RAISE EXCEPTION 'new profiles must default to pending';
    END IF;
    UPDATE public.user_profiles SET status = 'active' WHERE id = '00000000-0000-0000-0000-000000000008';
    UPDATE public.user_profiles SET full_name = 'Renamed Manager' WHERE id = '00000000-0000-0000-0000-000000000008';
    UPDATE public.user_profiles SET permission_version = 999 WHERE id = '00000000-0000-0000-0000-000000000008';
    IF (SELECT permission_version FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000008') <> 2 THEN
        RAISE EXCEPTION 'permission_version must change for status, not display-name updates or caller-supplied values';
    END IF;
    UPDATE public.user_profiles SET access_rules = '{"plants":["plant"]}' WHERE id = '00000000-0000-0000-0000-000000000008';
    IF (SELECT permission_version FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000008') <> 3 THEN
        RAISE EXCEPTION 'permission_version must change when access scope changes';
    END IF;

    IF has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'SELECT')
       OR has_table_privilege('smart_assistant_reader', 'smart_assistant.smart_assistant_configs', 'SELECT')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'INSERT')
       OR NOT has_column_privilege('smart_assistant_reader', 'public.analysis_records', 'values', 'SELECT')
       OR has_column_privilege('smart_assistant_reader', 'public.analysis_records', 'operator', 'SELECT')
       OR NOT has_column_privilege('smart_assistant_reader', 'public.sample_definitions', 'name', 'SELECT')
       OR NOT has_function_privilege('smart_assistant_reader', 'smart_assistant.can_access_sample(uuid)', 'EXECUTE')
       OR NOT has_function_privilege('smart_assistant_reader', 'public.fixture_security_definer_qc_mutation()', 'EXECUTE') THEN
        RAISE EXCEPTION 'reader column, scope-helper, or legacy function privilege assertion failed';
    END IF;
    IF has_table_privilege('smart_assistant_store_writer', 'public.analysis_records', 'SELECT')
       OR has_table_privilege('smart_assistant_store_writer', 'public.analysis_records', 'INSERT')
       OR NOT has_table_privilege('smart_assistant_store_writer', 'smart_assistant.smart_assistant_conversations', 'INSERT')
       OR has_table_privilege('smart_assistant_store_writer', 'smart_assistant.smart_assistant_config_audit', 'UPDATE')
       OR has_table_privilege('smart_assistant_store_writer', 'smart_assistant.smart_assistant_config_audit', 'DELETE') THEN
        RAISE EXCEPTION 'writer effective privileges violate store-only/append-only isolation';
    END IF;
    IF has_table_privilege('smart_assistant_maintenance', 'smart_assistant.smart_assistant_conversations', 'DELETE')
       OR NOT has_function_privilege('smart_assistant_maintenance', 'smart_assistant.purge_expired_history()', 'EXECUTE')
       OR has_table_privilege('smart_assistant_maintenance', 'smart_assistant.smart_assistant_configs', 'DELETE') THEN
        RAISE EXCEPTION 'maintenance has broader table privileges than the expiry routine';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_roles
        WHERE rolname IN ('smart_assistant_reader', 'smart_assistant_store_writer', 'smart_assistant_maintenance')
          AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit)
    ) THEN
        RAISE EXCEPTION 'an SA-102 role has a forbidden role attribute';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_auth_members m
        JOIN pg_roles member_role ON member_role.oid = m.member
        JOIN pg_roles granted_role ON granted_role.oid = m.roleid
        WHERE member_role.rolname IN ('smart_assistant_reader', 'smart_assistant_store_writer', 'smart_assistant_maintenance')
           OR granted_role.rolname IN ('authenticated', 'service_role', 'smart_assistant_reader', 'smart_assistant_store_writer', 'smart_assistant_maintenance')
    ) THEN
        RAISE EXCEPTION 'SA-102 role membership is not isolated';
    END IF;
    IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'fixture_%') <> 6 THEN
        RAISE EXCEPTION 'existing application RLS policies were changed';
    END IF;
    IF (SELECT enabled FROM smart_assistant.smart_assistant_configs WHERE singleton_id = 1) IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'module kill switch must default off';
    END IF;

    INSERT INTO public.user_profiles(id, full_name, role, status, access_rules) VALUES
    ('00000000-0000-0000-0000-000000000009', 'Explicit Global Manager', 'manager', 'active',
     '{"permissions":{"smart_assistant":{"use":true},"scope":{"plants":["*"]}}}'),
    ('00000000-0000-0000-0000-000000000010', 'Intersected Scope Manager', 'manager', 'active',
     '{"permissions":{"smart_assistant":{"use":true},"scope":{"plants":["00000000-0000-0000-0000-000000000101"],"samples":["00000000-0000-0000-0000-000000000402"]}}}'),
    ('00000000-0000-0000-0000-000000000011', 'Category Restricted Manager', 'manager', 'active',
     '{"permissions":{"smart_assistant":{"use":true},"scope":{"plants":["00000000-0000-0000-0000-000000000101"],"categories":["XRF"]}}}');

    IF NOT smart_assistant.access_scope_is_valid(
        '{"plants":["00000000-0000-0000-0000-000000000101"],"allowed_plants":["00000000-0000-0000-0000-000000000101","00000000-0000-0000-0000-000000000101"]}'::jsonb
    ) OR smart_assistant.access_scope_is_valid(
        '{"plants":["00000000-0000-0000-0000-000000000101"],"allowed_plants":["00000000-0000-0000-0000-000000000102"]}'::jsonb
    ) THEN
        RAISE EXCEPTION 'legacy alias compatibility matrix did not fail closed';
    END IF;
    IF smart_assistant.access_scope_is_valid('{"permissions":{"scope":{}},"plants":["*"]}'::jsonb)
       OR smart_assistant.access_scope_is_valid('{"permissions":{"scope":{"plants":["00000000-0000-0000-0000-000000000101"],"sub_units":[]}}}'::jsonb)
       OR smart_assistant.access_scope_is_valid('{"allowed_categories":["Chemistry"]}'::jsonb) THEN
        RAISE EXCEPTION 'missing, empty, or category-only scope must deny';
    END IF;

    SELECT count(*) INTO v_count FROM pg_policies
    WHERE schemaname = 'public' AND policyname LIKE 'smart_assistant_reader_%';
    IF v_count <> 6 THEN
        RAISE EXCEPTION 'expected six scoped permissive/restrictive source policies, found %', v_count;
    END IF;
END;
$$;

-- An authenticated QC workflow keeps its pre-existing read/write policy path.
BEGIN;
SET LOCAL ROLE authenticated;
INSERT INTO public.analysis_records(id, sample_definition_id, status, values, validation_status)
VALUES ('00000000-0000-0000-0000-000000000699', '00000000-0000-0000-0000-000000000401', 'scheduled', '{"SiO2":20.0}', 'none');
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.analysis_records WHERE id = '00000000-0000-0000-0000-000000000699') THEN
        RAISE EXCEPTION 'existing authenticated QC workflow could not read its inserted record';
    END IF;
END;
$$;
ROLLBACK;

-- Read-only transaction + actor context + role-specific scoped views.
BEGIN READ ONLY;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$
DECLARE
    v_samples integer;
    v_parameters integer;
    v_records integer;
    v_direct_write_denied boolean := false;
    v_definer_write_denied boolean := false;
BEGIN
    SELECT count(id) INTO v_samples FROM public.sample_definitions;
    SELECT count(id) INTO v_parameters FROM public.parameters;
    SELECT count(id) INTO v_records FROM public.analysis_records;
    IF v_samples <> 1 OR v_parameters <> 1 OR v_records <> 1 THEN
        RAISE EXCEPTION 'Manager plant scope leaked or hid rows: samples %, parameters %, records %', v_samples, v_parameters, v_records;
    END IF;
    BEGIN
        INSERT INTO public.analysis_records(id, sample_definition_id, status)
        VALUES ('00000000-0000-0000-0000-000000000698', '00000000-0000-0000-0000-000000000401', 'scheduled');
    EXCEPTION WHEN insufficient_privilege OR read_only_sql_transaction THEN
        v_direct_write_denied := true;
    END;
    IF NOT v_direct_write_denied THEN RAISE EXCEPTION 'QC write unexpectedly succeeded for reader'; END IF;

    BEGIN
        PERFORM public.fixture_security_definer_qc_mutation();
    EXCEPTION WHEN read_only_sql_transaction THEN
        v_definer_write_denied := true;
    END;
    IF NOT v_definer_write_denied THEN RAISE EXCEPTION 'SECURITY DEFINER QC write unexpectedly succeeded inside the required READ ONLY transaction'; END IF;
END;
$$;
ROLLBACK;

DO $$
BEGIN
    IF (SELECT "values" FROM public.analysis_records WHERE id = '00000000-0000-0000-0000-000000000601') <> '{"SiO2":21.4}'::jsonb THEN
        RAISE EXCEPTION 'READ ONLY transaction did not protect QC from a SECURITY DEFINER function';
    END IF;
END;
$$;

-- Role, account status, absent scope, legacy aliases, intersections, and an
-- explicit global assignment are checked against current database state.
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000002', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 1 THEN RAISE EXCEPTION 'Manager Two plant scope failed'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000003', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'Admin bypassed exact Manager guard'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000004', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'suspended Manager was allowed'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000005', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'missing scope was allowed'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000006', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'conflicting legacy aliases were unioned'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000007', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 1 THEN RAISE EXCEPTION 'matching legacy aliases were rejected'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000009', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 2 THEN RAISE EXCEPTION 'explicit wildcard scope was rejected'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000010', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'configured hierarchy dimensions did not intersect'; END IF;
END; $$;
ROLLBACK;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000011', true);
SET LOCAL ROLE smart_assistant_reader;
DO $$ BEGIN
    IF (SELECT count(id) FROM public.sample_definitions) <> 0 THEN RAISE EXCEPTION 'category scope did not filter sample source category'; END IF;
END; $$;
ROLLBACK;

-- Store write is owner-scoped, config requires its separate explicit grant,
-- and config audit is append-only for the writer role.
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE smart_assistant_store_writer;
INSERT INTO smart_assistant.smart_assistant_conversations(id, owner_user_id, title, scope_fingerprint)
VALUES ('00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-000000000001', 'SA-102 disposable run', repeat('a', 64));
INSERT INTO smart_assistant.smart_assistant_runs(id, owner_user_id, conversation_id, client_request_id, normalized_request_hash, provider, config_version)
VALUES ('00000000-0000-0000-0000-000000000711', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-000000000721', repeat('b', 64), 'openai', 1);
INSERT INTO smart_assistant.smart_assistant_messages(conversation_id, owner_user_id, role, content, referenced_run_id)
VALUES ('00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-000000000001', 'user', '{"text":"summary"}', '00000000-0000-0000-0000-000000000711');
UPDATE smart_assistant.smart_assistant_configs SET config = '{"provider":"openai"}', version = 2, updated_by = '00000000-0000-0000-0000-000000000001';
INSERT INTO smart_assistant.smart_assistant_config_audit(actor_user_id, version, approved_field_diff)
VALUES ('00000000-0000-0000-0000-000000000001', 2, '{"provider":{"from":null,"to":"openai"}}');
DO $$
BEGIN
    BEGIN
        UPDATE smart_assistant.smart_assistant_config_audit SET version = 99;
    EXCEPTION WHEN insufficient_privilege THEN
        RETURN;
    END;
    RAISE EXCEPTION 'writer unexpectedly updated immutable config audit';
END;
$$;
COMMIT;

BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000002', true);
SET LOCAL ROLE smart_assistant_store_writer;
DO $$
DECLARE
    v_count integer;
BEGIN
    SELECT count(*) INTO v_count FROM smart_assistant.smart_assistant_conversations;
    IF v_count <> 0 THEN RAISE EXCEPTION 'conversation leaked across owner boundary'; END IF;
    BEGIN
        INSERT INTO smart_assistant.smart_assistant_conversations(id, owner_user_id, title, scope_fingerprint)
        VALUES ('00000000-0000-0000-0000-000000000702', '00000000-0000-0000-0000-000000000001', 'wrong owner', repeat('c', 64));
    EXCEPTION WHEN insufficient_privilege THEN
        RETURN;
    END;
    RAISE EXCEPTION 'writer inserted a conversation for another owner';
END;
$$;
ROLLBACK;

-- A different active Manager with configure grant can read the global config;
-- an Admin with the same JSON grant cannot.
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000002', true);
SET LOCAL ROLE smart_assistant_store_writer;
DO $$
DECLARE v_count integer;
BEGIN
    SELECT count(*) INTO v_count FROM smart_assistant.smart_assistant_configs;
    IF v_count <> 1 THEN RAISE EXCEPTION 'explicitly configured Manager cannot read global config'; END IF;
END;
$$;
COMMIT;
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000003', true);
SET LOCAL ROLE smart_assistant_store_writer;
DO $$
DECLARE v_count integer;
BEGIN
    SELECT count(*) INTO v_count FROM smart_assistant.smart_assistant_configs;
    IF v_count <> 0 THEN RAISE EXCEPTION 'Admin received implicit assistant config access'; END IF;
END;
$$;
ROLLBACK;

-- Expiry authority deletes only expired history; maintenance has no table DML.
BEGIN;
SELECT set_config('smart_assistant.actor_id', '00000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE smart_assistant_store_writer;
INSERT INTO smart_assistant.smart_assistant_conversations(id, owner_user_id, title, scope_fingerprint, expires_at)
VALUES ('00000000-0000-0000-0000-000000000731', '00000000-0000-0000-0000-000000000001', 'expired', repeat('d', 64), now() - interval '1 day');
INSERT INTO smart_assistant.smart_assistant_runs(id, owner_user_id, conversation_id, client_request_id, normalized_request_hash, provider, config_version, expires_at)
VALUES ('00000000-0000-0000-0000-000000000732', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000731', '00000000-0000-0000-0000-000000000733', repeat('e', 64), 'gemini', 1, now() - interval '1 day');
COMMIT;
BEGIN;
SET LOCAL ROLE smart_assistant_maintenance;
SELECT * FROM smart_assistant.purge_expired_history();
COMMIT;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM smart_assistant.smart_assistant_conversations WHERE id = '00000000-0000-0000-0000-000000000731')
       OR NOT EXISTS (SELECT 1 FROM smart_assistant.smart_assistant_configs WHERE singleton_id = 1)
       OR NOT EXISTS (SELECT 1 FROM smart_assistant.smart_assistant_config_audit) THEN
        RAISE EXCEPTION 'retention routine affected non-expired or configuration data';
    END IF;
END;
$$;

-- Transaction-local actor context is cleared at the end of its transaction.
DO $$
BEGIN
    IF smart_assistant.current_actor_id() IS NOT NULL THEN
        RAISE EXCEPTION 'actor context leaked outside its transaction';
    END IF;
END;
$$;
