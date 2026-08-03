-- Transactional target mutation for the direct-Supabase provider.
-- Authorization is checked against the authenticated database identity.

CREATE OR REPLACE FUNCTION public.save_cement_evaluation_targets(
    p_sample_id UUID,
    p_targets JSONB
)
RETURNS SETOF public.cement_evaluation_targets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    actor_id UUID := auth.uid();
BEGIN
    IF actor_id IS NULL THEN
        RAISE EXCEPTION 'Authenticated Supabase session is required'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_profiles
        WHERE id = actor_id
          AND role IN ('admin', 'manager')
    ) THEN
        RAISE EXCEPTION 'Only admin or manager may save cement evaluation targets'
            USING ERRCODE = '42501';
    END IF;

    IF p_sample_id IS NULL THEN
        RAISE EXCEPTION 'Cement sample is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_targets IS NULL OR jsonb_typeof(p_targets) <> 'array' THEN
        RAISE EXCEPTION 'Targets payload must be a JSON array'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_targets) AS input(
            cement_sample_id UUID
        )
        WHERE input.cement_sample_id IS DISTINCT FROM p_sample_id
    ) THEN
        RAISE EXCEPTION 'Target sample does not match the requested sample'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_targets) AS input(
            id UUID,
            cement_sample_id UUID
        )
        JOIN public.cement_evaluation_targets existing
          ON existing.id = input.id
        WHERE input.id IS NOT NULL
          AND existing.cement_sample_id IS DISTINCT FROM p_sample_id
    ) THEN
        RAISE EXCEPTION 'Existing target belongs to another sample'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.cement_evaluation_targets AS existing (
        id,
        cement_sample_id,
        canonical_code,
        min_value,
        max_value,
        nominal_value,
        warn_min,
        warn_max,
        unit,
        effective_from,
        effective_to,
        specification_ref,
        approval_status,
        approved_by,
        approved_at
    )
    SELECT
        COALESCE(input.id, gen_random_uuid()),
        input.cement_sample_id,
        input.canonical_code,
        input.min_value,
        input.max_value,
        input.nominal_value,
        input.warn_min,
        input.warn_max,
        input.unit,
        input.effective_from,
        input.effective_to,
        input.specification_ref,
        input.approval_status,
        CASE
            WHEN input.approval_status = 'APPROVED' THEN actor_id
            ELSE NULL
        END,
        CASE
            WHEN input.approval_status = 'APPROVED' THEN now()
            ELSE NULL
        END
    FROM jsonb_to_recordset(p_targets) AS input(
        id UUID,
        cement_sample_id UUID,
        canonical_code TEXT,
        min_value NUMERIC,
        max_value NUMERIC,
        nominal_value NUMERIC,
        warn_min NUMERIC,
        warn_max NUMERIC,
        unit TEXT,
        effective_from DATE,
        effective_to DATE,
        specification_ref TEXT,
        approval_status TEXT
    )
    ON CONFLICT (id) DO UPDATE
    SET
        canonical_code = EXCLUDED.canonical_code,
        min_value = EXCLUDED.min_value,
        max_value = EXCLUDED.max_value,
        nominal_value = EXCLUDED.nominal_value,
        warn_min = EXCLUDED.warn_min,
        warn_max = EXCLUDED.warn_max,
        unit = EXCLUDED.unit,
        effective_from = EXCLUDED.effective_from,
        effective_to = EXCLUDED.effective_to,
        specification_ref = EXCLUDED.specification_ref,
        approval_status = EXCLUDED.approval_status,
        approved_by = EXCLUDED.approved_by,
        approved_at = EXCLUDED.approved_at
    WHERE existing.cement_sample_id = p_sample_id;

    RETURN QUERY
    SELECT target.*
    FROM public.cement_evaluation_targets target
    WHERE target.cement_sample_id = p_sample_id
    ORDER BY target.canonical_code, target.effective_from DESC;
END;
$$;

REVOKE ALL
    ON FUNCTION public.save_cement_evaluation_targets(UUID, JSONB)
    FROM PUBLIC, anon;
GRANT EXECUTE
    ON FUNCTION public.save_cement_evaluation_targets(UUID, JSONB)
    TO authenticated;

-- Direct table mutation is intentionally disabled for browser users. Reads
-- remain protected by RLS; writes must pass the transactional RPC above.
REVOKE INSERT, UPDATE, DELETE
    ON public.cement_evaluation_targets
    FROM authenticated;

COMMENT ON FUNCTION public.save_cement_evaluation_targets(UUID, JSONB) IS
    'Atomically validates authorization and upserts effective-dated cement evaluation targets for one sample.';

-- Rollback:
--   GRANT INSERT, UPDATE, DELETE ON public.cement_evaluation_targets TO authenticated;
--   DROP FUNCTION public.save_cement_evaluation_targets(UUID, JSONB);
