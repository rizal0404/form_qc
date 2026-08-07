\set ON_ERROR_STOP on

DROP FUNCTION public.commit_psd_cement_import(JSONB);
DROP TABLE public.psd_cements_analysis;
DROP TABLE public.psd_cement_import_batches;
DROP FUNCTION public.can_view_psd_import_batch(UUID);
DROP FUNCTION public.can_manage_psd_cement_sample(UUID);
DROP FUNCTION public.can_access_psd_cement_sample(UUID);
DROP FUNCTION public.audit_psd_cement_change();
DROP FUNCTION public.set_psd_cement_updated_at();
DROP FUNCTION public.are_finite_psd_numerics(NUMERIC[]);
DROP FUNCTION public.is_valid_psd_result_sizes(JSONB);

DO $$
BEGIN
    IF to_regclass('public.psd_cements_analysis') IS NOT NULL
       OR to_regclass('public.psd_cement_import_batches') IS NOT NULL
       OR to_regprocedure('public.commit_psd_cement_import(jsonb)') IS NOT NULL
    THEN
        RAISE EXCEPTION 'PSD rollback left migration objects behind';
    END IF;
END;
$$;

DROP FUNCTION public.test_psd_payload(TEXT, TEXT, JSONB, TEXT, TEXT);
DROP FUNCTION public.test_psd_row(UUID, TEXT, DATE, INTEGER, INTEGER, TEXT, UUID);
DROP FUNCTION public.test_psd_result_sizes();
