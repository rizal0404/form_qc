-- SA-102: local/disposable database foundation for Smart Assistant.
-- This migration is additive. It is not an instruction to apply to staging or
-- production. Database reader/writer login credentials are provisioned outside
-- SQL and must never be embedded in this file.

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.user_profiles') IS NULL
       OR to_regclass('public.plants') IS NULL
       OR to_regclass('public.units') IS NULL
       OR to_regclass('public.sub_units') IS NULL
       OR to_regclass('public.sample_definitions') IS NULL
       OR to_regclass('public.parameters') IS NULL
       OR to_regclass('public.analysis_records') IS NULL THEN
        RAISE EXCEPTION 'SA-102 requires the existing user_profiles and core QC tables';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.sample_definitions'::regclass AND relrowsecurity)
       OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.parameters'::regclass AND relrowsecurity)
       OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.analysis_records'::regclass AND relrowsecurity) THEN
        RAISE EXCEPTION 'SA-102 requires existing RLS on sample_definitions, parameters, and analysis_records';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_roles
        WHERE rolname IN (
            'smart_assistant_reader',
            'smart_assistant_store_writer',
            'smart_assistant_maintenance'
        )
    ) OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'smart_assistant') THEN
        RAISE EXCEPTION 'SA-102 namespace or role already exists; review before applying';
    END IF;

    IF NOT (SELECT rolsuper OR rolcreaterole FROM pg_roles WHERE rolname = current_user) THEN
        RAISE EXCEPTION 'SA-102 requires a migration principal allowed to create restricted roles';
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'user_profiles'
          AND column_name IN ('status', 'permission_version')
    ) THEN
        RAISE EXCEPTION 'SA-102 profile columns already exist; review the schema before applying';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'id'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'role'
    ) OR NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'access_rules'
    ) THEN
        RAISE EXCEPTION 'SA-102 expected user_profiles.id, role, and access_rules';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls))
       AND EXISTS (
           SELECT 1
           FROM pg_class c
           WHERE c.oid IN (
               'public.user_profiles'::regclass,
               'public.plants'::regclass,
               'public.units'::regclass,
               'public.sub_units'::regclass,
               'public.sample_definitions'::regclass,
               'public.parameters'::regclass,
               'public.analysis_records'::regclass
           )
             AND (c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = current_user) OR c.relforcerowsecurity)
       ) THEN
        RAISE EXCEPTION 'SA-102 requires a SECURITY DEFINER owner that can resolve current profile and QC hierarchy under existing RLS';
    END IF;
END;
$$;

-- The old profile schema had no trustworthy active-status authority, so all
-- existing accounts require explicit activation. New accounts stay pending.
ALTER TABLE public.user_profiles
    ADD COLUMN status text,
    ADD COLUMN permission_version bigint;

UPDATE public.user_profiles
SET status = 'pending', permission_version = 1;

ALTER TABLE public.user_profiles
    ALTER COLUMN status SET DEFAULT 'pending',
    ALTER COLUMN status SET NOT NULL,
    ALTER COLUMN permission_version SET DEFAULT 1,
    ALTER COLUMN permission_version SET NOT NULL,
    ADD CONSTRAINT user_profiles_status_check
        CHECK (status IN ('pending', 'active', 'suspended', 'deactivated')),
    ADD CONSTRAINT user_profiles_permission_version_check
        CHECK (permission_version > 0);

CREATE FUNCTION public.smart_assistant_bump_permission_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.access_rules IS DISTINCT FROM OLD.access_rules THEN
        NEW.permission_version := OLD.permission_version + 1;
    ELSE
        NEW.permission_version := OLD.permission_version;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.smart_assistant_bump_permission_version() FROM PUBLIC;

CREATE TRIGGER smart_assistant_permission_version_trigger
BEFORE UPDATE ON public.user_profiles
FOR EACH ROW EXECUTE FUNCTION public.smart_assistant_bump_permission_version();

DO $$
BEGIN
    EXECUTE 'CREATE ROLE smart_assistant_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
    EXECUTE 'CREATE ROLE smart_assistant_store_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
    EXECUTE 'CREATE ROLE smart_assistant_maintenance NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
END;
$$;

DO $$
BEGIN
    IF has_table_privilege('smart_assistant_reader', 'public.sample_definitions', 'SELECT')
       OR has_table_privilege('smart_assistant_reader', 'public.sample_definitions', 'INSERT')
       OR has_table_privilege('smart_assistant_reader', 'public.sample_definitions', 'UPDATE')
       OR has_table_privilege('smart_assistant_reader', 'public.sample_definitions', 'DELETE')
       OR has_table_privilege('smart_assistant_reader', 'public.sample_definitions', 'TRUNCATE')
       OR has_table_privilege('smart_assistant_reader', 'public.parameters', 'SELECT')
       OR has_table_privilege('smart_assistant_reader', 'public.parameters', 'INSERT')
       OR has_table_privilege('smart_assistant_reader', 'public.parameters', 'UPDATE')
       OR has_table_privilege('smart_assistant_reader', 'public.parameters', 'DELETE')
       OR has_table_privilege('smart_assistant_reader', 'public.parameters', 'TRUNCATE')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'SELECT')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'INSERT')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'UPDATE')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'DELETE')
       OR has_table_privilege('smart_assistant_reader', 'public.analysis_records', 'TRUNCATE')
       OR EXISTS (
           SELECT 1 FROM information_schema.columns c
           WHERE c.table_schema = 'public'
             AND c.table_name IN ('sample_definitions', 'parameters', 'analysis_records')
             AND has_column_privilege(
                 'smart_assistant_reader',
                 format('%I.%I', c.table_schema, c.table_name),
                 c.column_name,
                 'SELECT'
             )
       ) THEN
        RAISE EXCEPTION 'SA-102 cannot isolate reader columns/deny writes while PUBLIC grants existing table privileges';
    END IF;
END;
$$;

CREATE SCHEMA smart_assistant;
REVOKE ALL ON SCHEMA smart_assistant FROM PUBLIC;
GRANT USAGE ON SCHEMA smart_assistant TO
    smart_assistant_reader,
    smart_assistant_store_writer,
    smart_assistant_maintenance;

CREATE FUNCTION smart_assistant.current_actor_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
BEGIN
    RETURN NULLIF(current_setting('smart_assistant.actor_id', true), '')::uuid;
EXCEPTION WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

CREATE FUNCTION smart_assistant.scope_list_is_valid(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
    v_item jsonb;
    v_text text;
    v_count integer;
    v_has_wildcard boolean := false;
BEGIN
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'array' THEN
        RETURN false;
    END IF;
    v_count := jsonb_array_length(p_value);
    IF v_count = 0 THEN
        RETURN false;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_value) AS values(value) LOOP
        IF jsonb_typeof(v_item) IS DISTINCT FROM 'string' THEN
            RETURN false;
        END IF;
        v_text := v_item #>> '{}';
        IF v_text = '' OR btrim(v_text) <> v_text OR v_text ~ '[[:cntrl:]]' THEN
            RETURN false;
        END IF;
        IF v_text = '*' THEN
            v_has_wildcard := true;
        END IF;
    END LOOP;

    RETURN NOT v_has_wildcard OR v_count = 1;
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;

CREATE FUNCTION smart_assistant.scope_lists_equal(p_left jsonb, p_right jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
    SELECT smart_assistant.scope_list_is_valid(p_left)
       AND smart_assistant.scope_list_is_valid(p_right)
       AND ARRAY(
            SELECT DISTINCT value #>> '{}'
            FROM jsonb_array_elements(p_left) AS left_values(value)
            ORDER BY value #>> '{}'
       ) = ARRAY(
            SELECT DISTINCT value #>> '{}'
            FROM jsonb_array_elements(p_right) AS right_values(value)
            ORDER BY value #>> '{}'
       )
$$;

CREATE FUNCTION smart_assistant.access_scope_is_valid(p_rules jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
    v_permissions jsonb;
    v_scope jsonb;
    v_canonical boolean := false;
    v_has_hierarchy boolean := false;
    v_key text;
    v_names text[] := ARRAY['plants', 'units', 'sub_units', 'samples', 'categories'];
    v_hierarchy text[] := ARRAY['plants', 'units', 'sub_units', 'samples'];
BEGIN
    IF jsonb_typeof(p_rules) IS DISTINCT FROM 'object' THEN
        RETURN false;
    END IF;

    IF p_rules ? 'permissions' THEN
        v_permissions := p_rules -> 'permissions';
        IF jsonb_typeof(v_permissions) IS DISTINCT FROM 'object' THEN
            RETURN false;
        END IF;
        IF v_permissions ? 'scope' THEN
            v_scope := v_permissions -> 'scope';
            IF jsonb_typeof(v_scope) IS DISTINCT FROM 'object'
               OR (v_scope - v_names) <> '{}'::jsonb THEN
                RETURN false;
            END IF;
            v_canonical := true;
        END IF;
    END IF;

    IF v_canonical THEN
        FOREACH v_key IN ARRAY v_names LOOP
            IF v_scope ? v_key THEN
                IF NOT smart_assistant.scope_list_is_valid(v_scope -> v_key) THEN
                    RETURN false;
                END IF;
                IF v_key = ANY(v_hierarchy) THEN
                    v_has_hierarchy := true;
                END IF;
            END IF;
        END LOOP;
    ELSE
        IF p_rules ? 'plants' AND NOT smart_assistant.scope_list_is_valid(p_rules -> 'plants') THEN
            RETURN false;
        END IF;
        IF p_rules ? 'allowed_plants' AND NOT smart_assistant.scope_list_is_valid(p_rules -> 'allowed_plants') THEN
            RETURN false;
        END IF;
        IF NOT (p_rules ? 'plants' OR p_rules ? 'allowed_plants') THEN
            RETURN false;
        END IF;
        IF p_rules ? 'plants' AND p_rules ? 'allowed_plants'
           AND NOT smart_assistant.scope_lists_equal(p_rules -> 'plants', p_rules -> 'allowed_plants') THEN
            RETURN false;
        END IF;
        v_has_hierarchy := true;
        v_scope := jsonb_build_object(
            'plants', CASE WHEN p_rules ? 'plants' THEN p_rules -> 'plants' ELSE p_rules -> 'allowed_plants' END
        );
    END IF;

    IF p_rules ? 'allowed_categories' THEN
        IF NOT smart_assistant.scope_list_is_valid(p_rules -> 'allowed_categories') THEN
            RETURN false;
        END IF;
        IF v_canonical AND v_scope ? 'categories'
           AND NOT smart_assistant.scope_lists_equal(v_scope -> 'categories', p_rules -> 'allowed_categories') THEN
            RETURN false;
        END IF;
    END IF;

    RETURN v_has_hierarchy;
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;

CREATE FUNCTION smart_assistant.scope_allows_resource(
    p_rules jsonb,
    p_plant_id text,
    p_unit_id text,
    p_sub_unit_id text,
    p_sample_id text,
    p_category text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
    v_permissions jsonb;
    v_scope jsonb;
    v_canonical boolean := false;
    v_list jsonb;
    v_actual text;
    v_pair text[];
    v_category_list jsonb;
BEGIN
    IF NOT smart_assistant.access_scope_is_valid(p_rules) THEN
        RETURN false;
    END IF;

    v_permissions := p_rules -> 'permissions';
    IF jsonb_typeof(v_permissions) = 'object' AND v_permissions ? 'scope' THEN
        v_canonical := true;
        v_scope := v_permissions -> 'scope';
    ELSE
        v_scope := jsonb_build_object(
            'plants', CASE WHEN p_rules ? 'plants' THEN p_rules -> 'plants' ELSE p_rules -> 'allowed_plants' END
        );
    END IF;

    FOREACH v_pair SLICE 1 IN ARRAY ARRAY[
        ARRAY['plants', p_plant_id],
        ARRAY['units', p_unit_id],
        ARRAY['sub_units', p_sub_unit_id],
        ARRAY['samples', p_sample_id]
    ] LOOP
        IF v_scope ? v_pair[1] THEN
            v_list := v_scope -> v_pair[1];
            v_actual := v_pair[2];
            IF v_actual IS NULL OR NOT EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(v_list) AS allowed(value)
                WHERE allowed.value = '*' OR allowed.value = v_actual
            ) THEN
                RETURN false;
            END IF;
        END IF;
    END LOOP;

    IF v_canonical AND v_scope ? 'categories' THEN
        v_category_list := v_scope -> 'categories';
    ELSIF p_rules ? 'allowed_categories' THEN
        v_category_list := p_rules -> 'allowed_categories';
    END IF;
    IF v_category_list IS NOT NULL AND (
        p_category IS NULL OR NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(v_category_list) AS allowed(value)
            WHERE allowed.value = '*' OR allowed.value = p_category
        )
    ) THEN
        RETURN false;
    END IF;

    RETURN true;
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;

CREATE FUNCTION smart_assistant.current_profile_allows(p_action text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, smart_assistant
AS $$
DECLARE
    v_actor uuid := smart_assistant.current_actor_id();
    v_rules jsonb;
    v_role text;
    v_status text;
    v_grant jsonb;
BEGIN
    IF v_actor IS NULL OR p_action NOT IN ('use', 'configure') THEN
        RETURN false;
    END IF;

    SELECT role, status, access_rules
      INTO v_role, v_status, v_rules
      FROM public.user_profiles
     WHERE id = v_actor;
    IF NOT FOUND OR v_role <> 'manager' OR v_status <> 'active'
       OR NOT smart_assistant.access_scope_is_valid(v_rules) THEN
        RETURN false;
    END IF;

    v_grant := v_rules #> ARRAY['permissions', 'smart_assistant', p_action];
    RETURN COALESCE(v_grant = 'true'::jsonb OR v_grant = '"allow"'::jsonb, false);
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;

CREATE FUNCTION smart_assistant.can_access_sample(p_sample_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, smart_assistant
AS $$
DECLARE
    v_rules jsonb;
    v_plant_id uuid;
    v_unit_id uuid;
    v_sub_unit_id uuid;
    v_sample_id uuid;
    v_category text;
BEGIN
    IF p_sample_id IS NULL OR NOT smart_assistant.current_profile_allows('use') THEN
        RETURN false;
    END IF;

    SELECT p.access_rules, pl.id, u.id, su.id, sd.id, sd.category
      INTO v_rules, v_plant_id, v_unit_id, v_sub_unit_id, v_sample_id, v_category
      FROM public.user_profiles p
      JOIN public.sample_definitions sd ON sd.id = p_sample_id
      JOIN public.sub_units su ON su.id = sd.sub_unit_id
      JOIN public.units u ON u.id = su.unit_id
      JOIN public.plants pl ON pl.id = u.plant_id
     WHERE p.id = smart_assistant.current_actor_id();
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    RETURN smart_assistant.scope_allows_resource(
        v_rules, v_plant_id::text, v_unit_id::text, v_sub_unit_id::text,
        v_sample_id::text, v_category
    );
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA smart_assistant FROM PUBLIC;
GRANT EXECUTE ON FUNCTION smart_assistant.current_actor_id() TO
    smart_assistant_store_writer;
GRANT EXECUTE ON FUNCTION smart_assistant.current_profile_allows(text) TO
    smart_assistant_store_writer;
GRANT EXECUTE ON FUNCTION smart_assistant.can_access_sample(uuid) TO
    smart_assistant_reader;

-- Reader has column-level SELECT only. A role-specific permissive policy lets
-- the restrictive scope policy participate even when existing policies do not
-- mention this role; legacy PUBLIC policies cannot widen the restrictive one.
CREATE POLICY smart_assistant_reader_samples_permissive
    ON public.sample_definitions AS PERMISSIVE FOR SELECT TO smart_assistant_reader
    USING (true);
CREATE POLICY smart_assistant_reader_samples_scope
    ON public.sample_definitions AS RESTRICTIVE FOR SELECT TO smart_assistant_reader
    USING (smart_assistant.can_access_sample(id));

CREATE POLICY smart_assistant_reader_parameters_permissive
    ON public.parameters AS PERMISSIVE FOR SELECT TO smart_assistant_reader
    USING (true);
CREATE POLICY smart_assistant_reader_parameters_scope
    ON public.parameters AS RESTRICTIVE FOR SELECT TO smart_assistant_reader
    USING (smart_assistant.can_access_sample(sample_definition_id));

CREATE POLICY smart_assistant_reader_records_permissive
    ON public.analysis_records AS PERMISSIVE FOR SELECT TO smart_assistant_reader
    USING (true);
CREATE POLICY smart_assistant_reader_records_scope
    ON public.analysis_records AS RESTRICTIVE FOR SELECT TO smart_assistant_reader
    USING (smart_assistant.can_access_sample(sample_definition_id));

GRANT SELECT (id, sub_unit_id, name, category, product_type, sample_type)
    ON public.sample_definitions TO smart_assistant_reader;
GRANT SELECT (id, sample_definition_id, name, code, unit, is_calculated, parameter_type, category)
    ON public.parameters TO smart_assistant_reader;
GRANT SELECT (id, sample_definition_id, scheduled_time, collected_time, status,
              "values", production_values, direction_values, validation_status, created_at)
    ON public.analysis_records TO smart_assistant_reader;

CREATE TABLE smart_assistant.smart_assistant_configs (
    singleton_id smallint PRIMARY KEY DEFAULT 1 CHECK (singleton_id = 1),
    config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config) = 'object' AND octet_length(config::text) <= 32768),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    enabled boolean NOT NULL DEFAULT false,
    updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE smart_assistant.smart_assistant_config_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    version bigint NOT NULL CHECK (version > 0),
    approved_field_diff jsonb NOT NULL CHECK (jsonb_typeof(approved_field_diff) = 'object' AND octet_length(approved_field_diff::text) <= 32768),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE smart_assistant.smart_assistant_conversations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    title text NOT NULL DEFAULT '' CHECK (octet_length(title) <= 400),
    memory_enabled boolean NOT NULL DEFAULT false,
    summary jsonb CHECK (summary IS NULL OR (jsonb_typeof(summary) = 'object' AND octet_length(summary::text) <= 32768)),
    scope_fingerprint text NOT NULL CHECK (scope_fingerprint ~ '^[A-Fa-f0-9]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
    UNIQUE (id, owner_user_id)
);

CREATE TABLE smart_assistant.smart_assistant_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    conversation_id uuid,
    client_request_id uuid NOT NULL,
    normalized_request_hash text NOT NULL CHECK (normalized_request_hash ~ '^[A-Fa-f0-9]{64}$'),
    status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'running', 'completed', 'failed', 'cancelled')),
    provider text NOT NULL CHECK (provider IN ('openai', 'gemini')),
    model text,
    config_version bigint NOT NULL CHECK (config_version > 0),
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    input_tokens integer CHECK (input_tokens IS NULL OR input_tokens >= 0),
    output_tokens integer CHECK (output_tokens IS NULL OR output_tokens >= 0),
    budget_reservation jsonb CHECK (budget_reservation IS NULL OR (jsonb_typeof(budget_reservation) = 'object' AND octet_length(budget_reservation::text) <= 8192)),
    evidence_manifest jsonb CHECK (evidence_manifest IS NULL OR (jsonb_typeof(evidence_manifest) = 'array' AND octet_length(evidence_manifest::text) <= 32768)),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
    UNIQUE (owner_user_id, client_request_id),
    UNIQUE (id, owner_user_id),
    FOREIGN KEY (conversation_id, owner_user_id)
        REFERENCES smart_assistant.smart_assistant_conversations(id, owner_user_id)
        ON DELETE CASCADE
);

CREATE TABLE smart_assistant.smart_assistant_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id uuid NOT NULL,
    owner_user_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
    role text NOT NULL CHECK (role IN ('user', 'assistant')),
    content jsonb NOT NULL CHECK (jsonb_typeof(content) IN ('object', 'array', 'string') AND octet_length(content::text) <= 65536),
    referenced_run_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
    FOREIGN KEY (conversation_id, owner_user_id)
        REFERENCES smart_assistant.smart_assistant_conversations(id, owner_user_id)
        ON DELETE CASCADE,
    FOREIGN KEY (referenced_run_id, owner_user_id)
        REFERENCES smart_assistant.smart_assistant_runs(id, owner_user_id)
        ON DELETE CASCADE
);

CREATE INDEX smart_assistant_conversations_owner_updated_idx
    ON smart_assistant.smart_assistant_conversations(owner_user_id, updated_at DESC);
CREATE INDEX smart_assistant_messages_conversation_created_idx
    ON smart_assistant.smart_assistant_messages(conversation_id, created_at);
CREATE INDEX smart_assistant_runs_owner_started_idx
    ON smart_assistant.smart_assistant_runs(owner_user_id, started_at DESC);
CREATE INDEX smart_assistant_runs_expiry_idx
    ON smart_assistant.smart_assistant_runs(expires_at);
CREATE INDEX smart_assistant_conversations_expiry_idx
    ON smart_assistant.smart_assistant_conversations(expires_at);

ALTER TABLE smart_assistant.smart_assistant_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE smart_assistant.smart_assistant_config_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE smart_assistant.smart_assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE smart_assistant.smart_assistant_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE smart_assistant.smart_assistant_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY smart_assistant_configs_manager
    ON smart_assistant.smart_assistant_configs FOR ALL TO smart_assistant_store_writer
    USING (smart_assistant.current_profile_allows('configure'))
    WITH CHECK (smart_assistant.current_profile_allows('configure'));
CREATE POLICY smart_assistant_config_audit_manager
    ON smart_assistant.smart_assistant_config_audit FOR ALL TO smart_assistant_store_writer
    USING (smart_assistant.current_profile_allows('configure') AND actor_user_id = smart_assistant.current_actor_id())
    WITH CHECK (smart_assistant.current_profile_allows('configure') AND actor_user_id = smart_assistant.current_actor_id());
CREATE POLICY smart_assistant_conversations_owner
    ON smart_assistant.smart_assistant_conversations FOR ALL TO smart_assistant_store_writer
    USING (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id())
    WITH CHECK (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id());
CREATE POLICY smart_assistant_runs_owner
    ON smart_assistant.smart_assistant_runs FOR ALL TO smart_assistant_store_writer
    USING (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id())
    WITH CHECK (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id());
CREATE POLICY smart_assistant_messages_owner
    ON smart_assistant.smart_assistant_messages FOR ALL TO smart_assistant_store_writer
    USING (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id())
    WITH CHECK (smart_assistant.current_profile_allows('use') AND owner_user_id = smart_assistant.current_actor_id());

REVOKE ALL ON ALL TABLES IN SCHEMA smart_assistant FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA smart_assistant FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON smart_assistant.smart_assistant_configs
    TO smart_assistant_store_writer;
GRANT SELECT, INSERT ON smart_assistant.smart_assistant_config_audit
    TO smart_assistant_store_writer;
GRANT SELECT, INSERT, UPDATE ON smart_assistant.smart_assistant_conversations,
    smart_assistant.smart_assistant_runs TO smart_assistant_store_writer;
GRANT SELECT, INSERT ON smart_assistant.smart_assistant_messages
    TO smart_assistant_store_writer;
GRANT EXECUTE ON FUNCTION smart_assistant.current_actor_id(),
    smart_assistant.current_profile_allows(text) TO smart_assistant_store_writer;

INSERT INTO smart_assistant.smart_assistant_configs(singleton_id, config, version, enabled)
VALUES (1, '{}'::jsonb, 1, false);

CREATE FUNCTION smart_assistant.purge_expired_history()
RETURNS TABLE (deleted_runs bigint, deleted_conversations bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, smart_assistant
AS $$
DECLARE
    v_runs bigint;
    v_conversations bigint;
BEGIN
    DELETE FROM smart_assistant.smart_assistant_runs WHERE expires_at <= transaction_timestamp();
    GET DIAGNOSTICS v_runs = ROW_COUNT;
    DELETE FROM smart_assistant.smart_assistant_conversations WHERE expires_at <= transaction_timestamp();
    GET DIAGNOSTICS v_conversations = ROW_COUNT;
    RETURN QUERY SELECT v_runs, v_conversations;
END;
$$;
REVOKE ALL ON FUNCTION smart_assistant.purge_expired_history() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION smart_assistant.purge_expired_history() TO smart_assistant_maintenance;

-- Reader gets only the curated views. The writer gets only assistant-store
-- tables. Neither role receives a grant on the QC source tables or auth tables.
COMMENT ON SCHEMA smart_assistant IS 'SA-102 isolated assistant store and scoped read views';

COMMIT;
