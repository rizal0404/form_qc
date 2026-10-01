-- Disposable-database teardown for SA-102 verification only.
-- It intentionally refuses any database not created by the SA-102 harness.
DO $$
BEGIN
    IF current_database() <> 'smart_assistant_sa102_disposable' THEN
        RAISE EXCEPTION 'SA-102 teardown is allowed only in smart_assistant_sa102_disposable';
    END IF;
END;
$$;

DROP POLICY IF EXISTS smart_assistant_reader_samples_permissive ON public.sample_definitions;
DROP POLICY IF EXISTS smart_assistant_reader_samples_scope ON public.sample_definitions;
DROP POLICY IF EXISTS smart_assistant_reader_parameters_permissive ON public.parameters;
DROP POLICY IF EXISTS smart_assistant_reader_parameters_scope ON public.parameters;
DROP POLICY IF EXISTS smart_assistant_reader_records_permissive ON public.analysis_records;
DROP POLICY IF EXISTS smart_assistant_reader_records_scope ON public.analysis_records;

DROP TRIGGER IF EXISTS smart_assistant_permission_version_trigger ON public.user_profiles;
DROP FUNCTION IF EXISTS public.smart_assistant_bump_permission_version();
DROP SCHEMA IF EXISTS smart_assistant CASCADE;

ALTER TABLE public.user_profiles
    DROP CONSTRAINT IF EXISTS user_profiles_status_check,
    DROP CONSTRAINT IF EXISTS user_profiles_permission_version_check,
    DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS permission_version;

DROP OWNED BY smart_assistant_reader;
DROP OWNED BY smart_assistant_store_writer;
DROP OWNED BY smart_assistant_maintenance;
DROP ROLE smart_assistant_reader;
DROP ROLE smart_assistant_store_writer;
DROP ROLE smart_assistant_maintenance;
