\set ON_ERROR_STOP on
DO $$
BEGIN
    IF to_regnamespace('smart_assistant') IS NOT NULL THEN
        RAISE EXCEPTION 'rollback left the Smart Assistant schema behind';
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'user_profiles'
          AND column_name IN ('status', 'permission_version')
    ) THEN
        RAISE EXCEPTION 'rollback left profile columns behind';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_roles
        WHERE rolname IN ('smart_assistant_reader', 'smart_assistant_store_writer', 'smart_assistant_maintenance')
    ) THEN
        RAISE EXCEPTION 'rollback left SA-102 roles behind';
    END IF;
    IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'fixture_%') <> 6
       OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'smart_assistant_reader_%') THEN
        RAISE EXCEPTION 'rollback did not restore the QC policy set';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'smart_assistant_permission_version_trigger') THEN
        RAISE EXCEPTION 'rollback left the permission-version trigger behind';
    END IF;
END;
$$;
