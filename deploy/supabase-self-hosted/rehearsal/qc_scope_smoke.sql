-- Run on the isolated Form QC staging database. All fixtures are rolled back.
-- The JSON result compares PostgreSQL RLS with the plant and sample rules used by the app.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TEMP TABLE qc_scope_plants (
    plant_key text PRIMARY KEY,
    plant_id uuid DEFAULT gen_random_uuid(),
    unit_id uuid DEFAULT gen_random_uuid(),
    sub_unit_id uuid DEFAULT gen_random_uuid()
) ON COMMIT DROP;
INSERT INTO qc_scope_plants (plant_key) VALUES ('A'), ('B');

INSERT INTO public.plants (id, name)
SELECT plant_id, 'QC_SCOPE_TEST_' || plant_id FROM qc_scope_plants;
INSERT INTO public.units (id, plant_id, name)
SELECT unit_id, plant_id, 'QC_SCOPE_TEST_' || unit_id FROM qc_scope_plants;
INSERT INTO public.sub_units (id, unit_id, name)
SELECT sub_unit_id, unit_id, 'QC_SCOPE_TEST_' || sub_unit_id FROM qc_scope_plants;

CREATE TEMP TABLE qc_scope_samples (
    plant_key text,
    sample_type text,
    sample_id uuid DEFAULT gen_random_uuid(),
    record_id uuid DEFAULT gen_random_uuid()
) ON COMMIT DROP;
INSERT INTO qc_scope_samples (plant_key, sample_type)
SELECT plant_key, sample_type
FROM qc_scope_plants CROSS JOIN (VALUES ('hourly'), ('composite')) AS kinds(sample_type);

INSERT INTO public.sample_definitions (id, sub_unit_id, name, sample_type, is_active)
SELECT s.sample_id, p.sub_unit_id, 'QC_SCOPE_TEST_' || s.sample_id, s.sample_type, true
FROM qc_scope_samples s JOIN qc_scope_plants p USING (plant_key);
INSERT INTO public.parameters (sample_definition_id, name, code, unit, is_calculated, parameter_type)
SELECT sample_id, 'QC synthetic scope result', 'QC_SCOPE_TEST', '%', false, 'quality'
FROM qc_scope_samples;
INSERT INTO public.analysis_records (id, sample_definition_id, scheduled_time, status, values)
SELECT record_id, sample_id, '2099-06-10 09:00+08'::timestamptz, 'validated', '{"QC_SCOPE_TEST": 42}'
FROM qc_scope_samples;

CREATE TEMP TABLE qc_scope_actors (
    actor_key text PRIMARY KEY,
    app_role text,
    plant_key text,
    actor_id uuid DEFAULT gen_random_uuid()
) ON COMMIT DROP;
INSERT INTO qc_scope_actors (actor_key, app_role, plant_key) VALUES
    ('operator_A', 'operator', 'A'),
    ('analyst_B', 'analyst', 'B'),
    ('manager_A', 'manager', 'A'),
    ('guest_A', 'guest', 'A'),
    ('operator_no_plant', 'operator', NULL),
    ('admin', 'admin', NULL);

INSERT INTO auth.users (id, email, aud, role, raw_user_meta_data)
SELECT actor_id, 'qc-scope-' || actor_id || '@example.com', 'authenticated', 'authenticated',
       '{"full_name":"Synthetic QC scope test"}'
FROM qc_scope_actors;

UPDATE public.user_profiles AS u
SET role = a.app_role, status = 'active',
    access_rules = CASE a.actor_key
        WHEN 'operator_A' THEN jsonb_build_object(
            'permissions', jsonb_build_object('scope', jsonb_build_object('plants', jsonb_build_array(p.plant_id))),
            'allowed_plants', jsonb_build_array('*'::text)
        )
        WHEN 'analyst_B' THEN jsonb_build_object('plants', jsonb_build_array(p.plant_id))
        WHEN 'operator_no_plant' THEN '{}'::jsonb
        ELSE jsonb_build_object('allowed_plants', coalesce(to_jsonb(ARRAY[p.plant_id]), '[]'::jsonb))
    END
FROM qc_scope_actors a LEFT JOIN qc_scope_plants p USING (plant_key)
WHERE u.id = a.actor_id;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.user_profiles p JOIN qc_scope_actors a ON a.actor_id=p.id
        WHERE p.role=a.app_role AND p.status='active') <> 6
    THEN
        RAISE EXCEPTION 'Synthetic user profiles were not setup correctly';
    END IF;
END
$$;

CREATE TEMP TABLE qc_scope_results (
    actor text,
    plant text,
    sample_type text,
    operation text,
    expected_allowed boolean,
    actual_allowed boolean,
    sqlstate text
) ON COMMIT DROP;
GRANT SELECT ON qc_scope_actors, qc_scope_samples TO authenticated;
GRANT INSERT ON qc_scope_results TO authenticated;

CREATE TEMP TABLE qc_scope_profile_guard (actor_id uuid DEFAULT gen_random_uuid()) ON COMMIT DROP;
INSERT INTO qc_scope_profile_guard DEFAULT VALUES;
INSERT INTO auth.users (id, email, aud, role, raw_user_meta_data)
SELECT actor_id, 'qc-scope-' || actor_id || '@example.com', 'authenticated', 'authenticated',
       '{"full_name":"Synthetic login without profile"}'
FROM qc_scope_profile_guard;
DELETE FROM public.user_profiles WHERE id = (SELECT actor_id FROM qc_scope_profile_guard);
GRANT SELECT ON qc_scope_profile_guard TO authenticated;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
    actor qc_scope_actors%ROWTYPE;
    sample qc_scope_samples%ROWTYPE;
    base qc_scope_samples%ROWTYPE;
    operation text;
    can_read boolean;
    can_write boolean;
    affected bigint;
    denied_state text;
    fixture_start CONSTANT timestamptz := '2099-06-10 00:00+08';
    fixture_end CONSTANT timestamptz := '2099-06-11 00:00+08';
BEGIN
    IF current_user <> 'authenticated' OR NOT row_security_active('public.analysis_records') THEN
        RAISE EXCEPTION 'Run the probes with RLS active as authenticated';
    END IF;

    FOR actor IN SELECT * FROM qc_scope_actors ORDER BY actor_key LOOP
        PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', actor.actor_id, 'role', 'authenticated')::text, true);
        PERFORM set_config('request.jwt.claim.sub', actor.actor_id::text, true);
        IF auth.uid() IS DISTINCT FROM actor.actor_id THEN
            RAISE EXCEPTION 'Subject claim did not reach auth.uid()';
        END IF;

        FOR sample IN SELECT * FROM qc_scope_samples ORDER BY plant_key, sample_type LOOP
            can_read := actor.app_role = 'admin' OR coalesce(actor.plant_key = sample.plant_key, false);
            can_write := actor.app_role = 'admin' OR (
                can_read AND (
                    (actor.app_role = 'operator' AND sample.sample_type = 'hourly')
                    OR (actor.app_role = 'analyst' AND sample.sample_type = 'composite')
                )
            );

            FOREACH operation IN ARRAY ARRAY['select', 'aggregate_rpc', 'daily_export_rpc'] LOOP
                affected := 0;
                denied_state := NULL;
                BEGIN
                    CASE operation
                        WHEN 'select' THEN
                            SELECT count(*) INTO affected FROM public.analysis_records WHERE id = sample.record_id;
                        WHEN 'aggregate_rpc' THEN
                            SELECT coalesce(sum(record_count), 0) INTO affected
                            FROM public.get_aggregated_report(sample.sample_id, fixture_start, fixture_end, 'daily', '00')
                            WHERE avg_values ->> 'QC_SCOPE_TEST' IS NOT NULL;
                        WHEN 'daily_export_rpc' THEN
                            SELECT coalesce(sum(record_count), 0) INTO affected
                            FROM public.get_daily_report_for_export(sample.sample_id, fixture_start, fixture_end)
                            WHERE avg_values ->> 'QC_SCOPE_TEST' IS NOT NULL;
                    END CASE;
                EXCEPTION
                    WHEN insufficient_privilege THEN denied_state := SQLSTATE;
                END;
                INSERT INTO qc_scope_results VALUES (actor.actor_key, sample.plant_key, sample.sample_type,
                    operation, can_read, affected = 1, denied_state);
            END LOOP;

            FOREACH operation IN ARRAY ARRAY['insert', 'update', 'upsert'] LOOP
                affected := 0;
                denied_state := NULL;
                BEGIN
                    CASE operation
                        WHEN 'insert' THEN
                            INSERT INTO public.analysis_records (sample_definition_id, scheduled_time, status, values)
                            VALUES (sample.sample_id, fixture_end + interval '2 days', 'scheduled', '{"QC_SCOPE_TEST": 1}');
                        WHEN 'update' THEN
                            UPDATE public.analysis_records SET notes = 'QC scope test' WHERE id = sample.record_id;
                        WHEN 'upsert' THEN
                            INSERT INTO public.analysis_records (id, sample_definition_id, scheduled_time, status, notes)
                            VALUES (sample.record_id, sample.sample_id, fixture_start, 'validated', 'QC scope test')
                            ON CONFLICT (id) DO UPDATE SET notes = EXCLUDED.notes;
                    END CASE;
                    GET DIAGNOSTICS affected = ROW_COUNT;
                    -- Roll back each successful write so later probes see the same fixture.
                    RAISE SQLSTATE 'QCS01';
                EXCEPTION
                    WHEN SQLSTATE 'QCS01' THEN NULL;
                    WHEN insufficient_privilege THEN denied_state := SQLSTATE;
                END;
                INSERT INTO qc_scope_results VALUES (actor.actor_key, sample.plant_key, sample.sample_type,
                    operation, can_write, affected = 1, denied_state);
            END LOOP;
        END LOOP;

        IF actor.actor_key IN ('operator_A', 'analyst_B') THEN
            SELECT * INTO STRICT base FROM qc_scope_samples
            WHERE plant_key = actor.plant_key
              AND sample_type = CASE actor.app_role WHEN 'operator' THEN 'hourly' ELSE 'composite' END;

            FOR sample IN SELECT * FROM qc_scope_samples WHERE record_id <> base.record_id LOOP
                affected := 0;
                denied_state := NULL;
                BEGIN
                    UPDATE public.analysis_records
                    SET sample_definition_id = sample.sample_id,
                        scheduled_time = scheduled_time + interval '1 hour'
                    WHERE id = base.record_id;
                    GET DIAGNOSTICS affected = ROW_COUNT;
                    RAISE SQLSTATE 'QCS01';
                EXCEPTION
                    WHEN SQLSTATE 'QCS01' THEN NULL;
                    WHEN insufficient_privilege THEN denied_state := SQLSTATE;
                END;
                INSERT INTO qc_scope_results VALUES (actor.actor_key, sample.plant_key, sample.sample_type,
                    'reassign_sample', false, affected = 1, denied_state);
            END LOOP;
        END IF;
    END LOOP;

    PERFORM set_config('request.jwt.claim.sub', actor_id::text, true) FROM qc_scope_profile_guard;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', actor_id, 'role', 'authenticated')::text, true)
    FROM qc_scope_profile_guard;
    affected := 0;
    denied_state := NULL;
    BEGIN
        INSERT INTO public.user_profiles (id, full_name, role, status)
        VALUES (auth.uid(), 'Synthetic unauthorized profile', 'admin', 'active');
        GET DIAGNOSTICS affected = ROW_COUNT;
        RAISE SQLSTATE 'QCS01';
    EXCEPTION
        WHEN SQLSTATE 'QCS01' THEN NULL;
        WHEN insufficient_privilege THEN denied_state := SQLSTATE;
    END;
    INSERT INTO qc_scope_results VALUES ('login_without_profile', NULL, NULL,
        'insert_own_admin_profile', false, affected = 1, denied_state);
END
$$;
RESET ROLE;

DO $$
BEGIN
    IF (SELECT count(*) FROM qc_scope_results) <> 151
       OR EXISTS (SELECT FROM qc_scope_results WHERE expected_allowed AND NOT actual_allowed)
       OR NOT EXISTS (
           SELECT FROM qc_scope_results WHERE actor='manager_A' AND operation='insert' AND sqlstate='42501'
       )
       OR NOT EXISTS (
           SELECT FROM qc_scope_results WHERE actor='guest_A' AND operation='insert' AND sqlstate='42501'
       )
    THEN
        RAISE EXCEPTION 'QC scope probe failed one or more positive/negative controls';
    END IF;
END
$$;

SELECT jsonb_build_object(
    'lan_scope_gate', CASE WHEN bool_or(actual_allowed AND NOT expected_allowed) THEN 'fail' ELSE 'pass' END,
    'cases', count(*),
    'expected_denied', count(*) FILTER (WHERE NOT expected_allowed),
    'unexpected_allowed', count(*) FILTER (WHERE actual_allowed AND NOT expected_allowed),
    'results', jsonb_agg(to_jsonb(r) ORDER BY actor, plant, sample_type, operation)
)
FROM qc_scope_results r;

ROLLBACK;
