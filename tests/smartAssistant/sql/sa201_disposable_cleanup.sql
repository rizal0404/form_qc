\set ON_ERROR_STOP on

DO $$
BEGIN
    IF current_database() <> 'smart_assistant_sa102_disposable' THEN
        RAISE EXCEPTION 'SA-201 test-login cleanup is allowed only in the disposable SA-102 database';
    END IF;
END;
$$;

REVOKE smart_assistant_reader FROM smart_assistant_reader_test;
DROP ROLE smart_assistant_reader_test;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smart_assistant_reader_test') THEN
        RAISE EXCEPTION 'SA-201 disposable login role cleanup failed';
    END IF;
END;
$$;
