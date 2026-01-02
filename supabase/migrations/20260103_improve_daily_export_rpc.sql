-- Migration: Improve daily report export RPC to use parameters table and robust matching
-- This ensures values are correctly found even if JSON keys differ (case/alias)

CREATE OR REPLACE FUNCTION get_daily_report_for_export(
    p_sample_id uuid,
    p_start_time timestamptz,
    p_end_time timestamptz
)
RETURNS TABLE(
    target_date date,
    record_count bigint,
    avg_values jsonb,
    min_values jsonb,
    max_values jsonb,
    stddev_values jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    WITH 
    -- 1. Get defined parameters for this sample
    sample_params AS (
        SELECT code 
        FROM parameters 
        WHERE sample_definition_id = p_sample_id
    ),
    -- 2. Get records for the day
    daily_records AS (
        SELECT
            ar.values,
            ar.production_values
        FROM analysis_records ar
        WHERE ar.sample_definition_id = p_sample_id
          AND ar.scheduled_time >= p_start_time
          AND ar.scheduled_time < p_end_time
          AND ar.status IN ('partial', 'validated')
    ),
    -- 3. Flatten and Normalize values
    -- We join records with parameters and try to find the match
    normalized_values AS (
        SELECT
            p.code,
            -- Try exact match, then case-insensitive, then aliases
            CASE 
                -- Exact match
                WHEN r.values ? p.code THEN (r.values->>p.code)::numeric
                -- Case insensitive match requires iterating keys, expensive but accurate for this report
                -- Optimization: check specific variations first
                WHEN r.values ? lower(p.code) THEN (r.values->>lower(p.code))::numeric
                WHEN r.values ? upper(p.code) THEN (r.values->>upper(p.code))::numeric
                -- Alias: H2O -> KA / Moisture
                WHEN p.code = 'H2O' AND r.values ? 'KA' THEN (r.values->>'KA')::numeric
                WHEN p.code = 'H2O' AND r.values ? 'Moisture' THEN (r.values->>'Moisture')::numeric
                WHEN p.code = 'H2O' AND r.values ? 'Kadar Air' THEN (r.values->>'Kadar Air')::numeric
                WHEN p.code = 'H2O' AND r.values ? 'h2o' THEN (r.values->>'h2o')::numeric
                -- Alias: KA -> H2O
                WHEN p.code = 'KA' AND r.values ? 'H2O' THEN (r.values->>'H2O')::numeric
                -- Check Production Values as fall back? Usually separate, but let's keep it simple for now.
                ELSE NULL
            END as val
        FROM daily_records r
        CROSS JOIN sample_params p
    ),
    -- 4. Aggregate
    aggregated AS (
        SELECT
            nv.code,
            AVG(nv.val) as avg_val,
            MIN(nv.val) as min_val,
            MAX(nv.val) as max_val,
            STDDEV_POP(nv.val) as stddev_val
        FROM normalized_values nv
        WHERE nv.val IS NOT NULL
        GROUP BY nv.code
    )
    -- 5. Build Result
    SELECT
        p_start_time::date AS target_date,
        (SELECT COUNT(*) FROM daily_records) AS record_count,
        COALESCE(
            jsonb_object_agg(a.code, ROUND(a.avg_val::numeric, 2)),
            '{}'::jsonb
        ) AS avg_values,
        COALESCE(
            jsonb_object_agg(a.code, ROUND(a.min_val::numeric, 2)),
            '{}'::jsonb
        ) AS min_values,
        COALESCE(
            jsonb_object_agg(a.code, ROUND(a.max_val::numeric, 2)),
            '{}'::jsonb
        ) AS max_values,
        COALESCE(
            jsonb_object_agg(a.code, ROUND(a.stddev_val::numeric, 2)),
            '{}'::jsonb
        ) AS stddev_values
    FROM aggregated a;
END;
$$;

GRANT EXECUTE ON FUNCTION get_daily_report_for_export TO authenticated;
GRANT EXECUTE ON FUNCTION get_daily_report_for_export TO service_role;
