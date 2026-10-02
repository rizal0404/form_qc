\set ON_ERROR_STOP on

-- The login exists only in the throwaway SA-102 cluster with host auth=trust.
-- It has no own QC grants; it can only SET ROLE to the restricted SA reader.
CREATE ROLE smart_assistant_reader_test
    LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT smart_assistant_reader TO smart_assistant_reader_test;

INSERT INTO public.analysis_records (
    id, sample_definition_id, scheduled_time, status, values,
    production_values, validation_status
) VALUES
('00000000-0000-0000-0000-000000000610', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T00:00:00.000Z', 'completed', '{"SiO2":21.4}', '{"SiO2":31.4}', 'validated'),
('00000000-0000-0000-0000-000000000611', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T12:00:00.000Z', 'validated', '{"SiO2":0}', '{"SiO2":0}', 'validated'),
('00000000-0000-0000-0000-000000000612', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T16:00:00.000Z', 'completed', '{}', '{}', 'validated'),
('00000000-0000-0000-0000-000000000613', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T17:00:00.000Z', 'completed', '{"SiO2":null}', '{"SiO2":null}', 'validated'),
('00000000-0000-0000-0000-000000000614', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T18:00:00.000Z', 'completed', '{"SiO2":"invalid"}', '{"SiO2":"invalid"}', 'validated'),
('00000000-0000-0000-0000-000000000615', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T19:00:00.000Z', 'completed', '{"SiO2":20.5}', '{"SiO2":20.5}', 'pending'),
('00000000-0000-0000-0000-000000000616', '00000000-0000-0000-0000-000000000401',
 '2026-01-01T20:00:00.000Z', 'scheduled', '{"SiO2":19.2}', '{"SiO2":19.2}', 'none'),
('00000000-0000-0000-0000-000000000617', '00000000-0000-0000-0000-000000000401',
 '2026-01-02T00:00:00.000Z', 'completed', '{"SiO2":99}', '{"SiO2":99}', 'validated'),
('00000000-0000-0000-0000-000000000620', '00000000-0000-0000-0000-000000000402',
 '2026-01-01T12:00:00.000Z', 'completed', '{"SiO2":22.1}', '{"SiO2":22.1}', 'validated');

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_roles
         WHERE rolname = 'smart_assistant_reader_test'
           AND rolcanlogin
           AND NOT rolsuper
           AND NOT rolcreatedb
           AND NOT rolcreaterole
           AND NOT rolbypassrls
           AND NOT rolinherit
    ) OR NOT pg_has_role('smart_assistant_reader_test', 'smart_assistant_reader', 'MEMBER') THEN
        RAISE EXCEPTION 'disposable reader login is not isolated as expected';
    END IF;
END;
$$;
