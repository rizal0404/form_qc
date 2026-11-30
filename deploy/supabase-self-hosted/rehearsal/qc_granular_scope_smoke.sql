-- Run on isolated staging. All fixtures are rolled back.
-- A category grant limits mutations while readings keep their full parameter map.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TEMP TABLE granular_fixture (
    branch text PRIMARY KEY, plant_id uuid, unit_id uuid, sub_id uuid,
    sample_id uuid DEFAULT gen_random_uuid(), record_id uuid DEFAULT gen_random_uuid()
);
WITH ids AS (
    SELECT gen_random_uuid() AS plant_id, gen_random_uuid() AS unit_a, gen_random_uuid() AS unit_b
)
INSERT INTO granular_fixture(branch,plant_id,unit_id,sub_id)
SELECT label,plant_id,CASE WHEN label='other_unit' THEN unit_b ELSE unit_a END,gen_random_uuid()
FROM ids CROSS JOIN (VALUES ('allowed'),('other_sub_unit'),('other_unit')) branches(label);

INSERT INTO public.plants(id,name)
SELECT DISTINCT plant_id,'QC_GRANULAR_' || plant_id FROM granular_fixture;
INSERT INTO public.units(id,plant_id,name)
SELECT DISTINCT unit_id,plant_id,'QC_GRANULAR_' || unit_id FROM granular_fixture;
INSERT INTO public.sub_units(id,unit_id,name)
SELECT sub_id,unit_id,'QC_GRANULAR_' || sub_id FROM granular_fixture;
INSERT INTO public.sample_definitions(id,sub_unit_id,name,sample_type,is_active)
SELECT sample_id,sub_id,'QC_GRANULAR_' || sample_id,'composite',true FROM granular_fixture;
INSERT INTO public.parameters(sample_definition_id,name,code,unit,is_calculated,parameter_type,category)
SELECT sample_id,code,code,'%',false,'quality',category
FROM granular_fixture CROSS JOIN (VALUES ('QC_MANUAL','Manual'),('QC_XRF','XRF')) parameters(code,category);
INSERT INTO public.analysis_records(id,sample_definition_id,scheduled_time,status,values)
SELECT record_id,sample_id,'2099-06-10 09:00+08','validated','{"QC_MANUAL":42,"QC_XRF":17}'
FROM granular_fixture;

CREATE TEMP TABLE granular_actors (label text, id uuid DEFAULT gen_random_uuid());
INSERT INTO granular_actors(label) VALUES ('unit'),('sub_unit'),('category_legacy'),('category_granular');
INSERT INTO auth.users(id,email,aud,role,raw_user_meta_data)
SELECT id, 'qc-granular-' || id || '@example.com','authenticated','authenticated','{"full_name":"QC granular fixture"}'
FROM granular_actors;
UPDATE public.user_profiles AS p SET role='analyst', status='active',
    access_rules = jsonb_build_object('permissions', jsonb_build_object('scope',
        jsonb_build_object('plants',jsonb_build_array(f.plant_id)) || CASE a.label
        WHEN 'unit' THEN jsonb_build_object('units',jsonb_build_array(f.unit_id))
        WHEN 'sub_unit' THEN jsonb_build_object('sub_units',jsonb_build_array(f.sub_id))
        WHEN 'category_granular' THEN '{"categories":["Manual"]}'::jsonb ELSE '{}'::jsonb END)) ||
        CASE WHEN a.label='category_legacy' THEN '{"allowed_categories":["Manual"]}'::jsonb ELSE '{}'::jsonb END
FROM granular_actors a CROSS JOIN granular_fixture f WHERE f.branch='allowed' AND p.id=a.id;

CREATE TEMP TABLE granular_results (
    scope text, branch text, operation text, expected_allowed boolean, actual_allowed boolean
);
GRANT SELECT ON granular_fixture, granular_actors TO authenticated;
GRANT INSERT ON granular_results TO authenticated;
SET LOCAL ROLE authenticated;
DO $probe$
DECLARE actor granular_actors%ROWTYPE;
    sample granular_fixture%ROWTYPE;
    expected boolean;
    operation text;
    n bigint;
    key text;
BEGIN
    IF current_user <> 'authenticated' OR NOT row_security_active('public.analysis_records') THEN
        RAISE EXCEPTION 'Expected authenticated RLS';
    END IF;
    FOR actor IN SELECT * FROM granular_actors ORDER BY label LOOP
        PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
        PERFORM set_config('request.jwt.claim.sub', actor.id::text,true);
        IF auth.uid() IS DISTINCT FROM actor.id THEN
            RAISE EXCEPTION 'Incorrect fixture identity';
        END IF;
        IF actor.label IN ('unit','sub_unit') THEN
            FOR sample IN SELECT * FROM granular_fixture ORDER BY branch LOOP
                expected := sample.branch='allowed' OR (actor.label='unit' AND sample.branch='other_sub_unit');
                INSERT INTO granular_results SELECT actor.label,sample.branch,'select',expected,
                    EXISTS (SELECT FROM public.analysis_records WHERE id=sample.record_id);
                INSERT INTO granular_results SELECT actor.label,sample.branch,'aggregate_rpc',expected,
                    EXISTS (SELECT FROM public.get_aggregated_report(sample.sample_id,'2099-06-10 00:00+08','2099-06-11 00:00+08','daily','00') WHERE avg_values ? 'QC_MANUAL');
                INSERT INTO granular_results SELECT actor.label,sample.branch,'daily_export_rpc',expected,
                    EXISTS (SELECT FROM public.get_daily_report_for_export(sample.sample_id,'2099-06-10 00:00+08','2099-06-11 00:00+08') WHERE avg_values ? 'QC_MANUAL');
                FOREACH operation IN ARRAY ARRAY['insert', 'update', 'upsert'] LOOP
                    n := 0;
                    BEGIN
                        CASE operation
                            WHEN 'insert' THEN
                                INSERT INTO public.analysis_records (sample_definition_id, scheduled_time, status)
                                VALUES (sample.sample_id, '2099-06-12 09:00+08', 'scheduled');
                            WHEN 'update' THEN
                                UPDATE public.analysis_records SET notes='granular fixture' WHERE id=sample.record_id;
                            WHEN 'upsert' THEN
                                INSERT INTO public.analysis_records (id,sample_definition_id,scheduled_time,status,notes)
                                VALUES (sample.record_id,sample.sample_id,'2099-06-10 09:00+08','validated','fixture')
                                ON CONFLICT (id) DO UPDATE SET notes=EXCLUDED.notes;
                        END CASE;
                        GET DIAGNOSTICS n = ROW_COUNT;
                        RAISE SQLSTATE 'QCS01';
                    EXCEPTION WHEN SQLSTATE 'QCS01' OR insufficient_privilege THEN NULL;
                    END;
                    INSERT INTO granular_results VALUES (actor.label,sample.branch,operation,expected,n=1);
                END LOOP;
            END LOOP;
        ELSE
            SELECT * INTO STRICT sample FROM granular_fixture WHERE branch='allowed';
            FOREACH key IN ARRAY ARRAY['QC_MANUAL','QC_XRF'] LOOP
                expected := key='QC_MANUAL';
                INSERT INTO granular_results SELECT actor.label,key,'select_parameter',true,
                    EXISTS (SELECT FROM public.analysis_records WHERE id=sample.record_id AND values ? key);
                INSERT INTO granular_results SELECT actor.label,key,'aggregate_parameter',true,
                    EXISTS (SELECT FROM public.get_aggregated_report(sample.sample_id,'2099-06-10 00:00+08','2099-06-11 00:00+08','daily','00') WHERE avg_values ? key);
                INSERT INTO granular_results SELECT actor.label,key,'export_parameter',true,
                    EXISTS (SELECT FROM public.get_daily_report_for_export(sample.sample_id,'2099-06-10 00:00+08','2099-06-11 00:00+08') WHERE avg_values ? key);
                FOREACH operation IN ARRAY ARRAY['insert_parameter', 'update_parameter', 'remove_parameter', 'upsert_parameter', 'update_production_value'] LOOP
                    n := 0;
                    BEGIN
                        CASE operation
                            WHEN 'insert_parameter' THEN
                                INSERT INTO public.analysis_records (sample_definition_id,scheduled_time,status,values)
                                VALUES (sample.sample_id,'2099-06-12 09:00+08','scheduled',jsonb_build_object(key,55));
                            WHEN 'update_parameter' THEN
                                UPDATE public.analysis_records SET values=jsonb_set(values,ARRAY[key],'55') WHERE id=sample.record_id;
                            WHEN 'remove_parameter' THEN
                                UPDATE public.analysis_records SET values=values-key WHERE id=sample.record_id;
                            WHEN 'upsert_parameter' THEN
                                INSERT INTO public.analysis_records (id,sample_definition_id,scheduled_time,status,values)
                                SELECT sample.record_id,sample.sample_id,'2099-06-10 09:00+08','validated',jsonb_set(existing.values,ARRAY[key],'55')
                                FROM public.analysis_records existing WHERE existing.id=sample.record_id
                                ON CONFLICT (id) DO UPDATE SET values=EXCLUDED.values;
                            WHEN 'update_production_value' THEN
                                UPDATE public.analysis_records SET production_values=jsonb_build_object(key,55) WHERE id=sample.record_id;
                        END CASE;
                        GET DIAGNOSTICS n = ROW_COUNT;
                        RAISE SQLSTATE 'QCS01';
                    EXCEPTION WHEN SQLSTATE 'QCS01' OR insufficient_privilege THEN NULL;
                    END;
                    INSERT INTO granular_results VALUES (actor.label,key,operation,expected,n=1);
                END LOOP;
            END LOOP;
        END IF;
    END LOOP;
END
$probe$;
RESET ROLE;
DO $checks$
BEGIN
    IF (SELECT count(*) FROM granular_results) <> 68
       OR EXISTS (SELECT FROM granular_results WHERE expected_allowed AND NOT actual_allowed)
    THEN RAISE EXCEPTION 'Granular fixture positive controls failed';
    END IF;
END
$checks$;
SELECT jsonb_build_object(
    'cases',count(*),
    'expected_allowed_ok',count(*) FILTER (WHERE expected_allowed AND actual_allowed),
    'expected_denied_ok',count(*) FILTER (WHERE NOT expected_allowed AND NOT actual_allowed),
    'unexpected_allowed',count(*) FILTER (WHERE NOT expected_allowed AND actual_allowed),
    'groups',(SELECT jsonb_object_agg(scope, to_jsonb(grouped)-'scope') FROM (
        SELECT scope,count(*) total,count(*) FILTER (WHERE NOT expected_allowed AND actual_allowed) unexpected_allowed
        FROM granular_results GROUP BY scope) grouped),
    'details',jsonb_agg(to_jsonb(r) ORDER BY scope,branch,operation)
) FROM granular_results r;
\if :{?qc_granular_diagnostic}
\else
DO $gate$
BEGIN
    IF EXISTS (SELECT FROM granular_results WHERE NOT expected_allowed AND actual_allowed) THEN
        RAISE EXCEPTION 'Granular scope allowed one or more unauthorized fixture operations';
    END IF;
END
$gate$;
\endif
ROLLBACK;
