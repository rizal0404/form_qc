-- Add standard deviation to aggregated report
-- Replaces previous version from 20260102_fix_aggregation_timezone.sql

DROP FUNCTION IF EXISTS get_aggregated_report(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT);

CREATE OR REPLACE FUNCTION get_aggregated_report(
    p_sample_id UUID,
    p_start_date TIMESTAMPTZ,
    p_end_date TIMESTAMPTZ,
    p_interval TEXT,
    p_changeover_time TEXT DEFAULT '00'
)
RETURNS TABLE (
    time_bucket TEXT,
    avg_values JSONB, 
    std_values JSONB, -- Added standard deviation
    record_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_timezone TEXT := 'Asia/Makassar';
BEGIN
    RETURN QUERY
    WITH raw_data AS (
        SELECT 
            ar.scheduled_time AT TIME ZONE v_timezone AS local_time,
            ar.values,
            ar.production_values
        FROM analysis_records ar
        WHERE ar.sample_definition_id = p_sample_id
          AND ar.scheduled_time >= p_start_date
          AND ar.scheduled_time < p_end_date
    ),
    bucketed AS (
        SELECT 
            CASE p_interval
                WHEN 'hourly' THEN 
                    to_char(local_time, 'YYYY-MM-DD"T"HH24":00"')
                WHEN 'daily' THEN 
                    to_char(local_time, 'YYYY-MM-DD')
                WHEN 'monthly' THEN 
                    to_char(local_time, 'YYYY-MM')
                ELSE 
                    to_char(local_time, 'YYYY-MM-DD"T"HH24:MI:SS')
            END AS bucket,
            values,
            production_values
        FROM raw_data
    ),
    -- Get all unique parameter keys from all records
    all_keys AS (
        SELECT DISTINCT jsonb_object_keys(COALESCE(values, '{}'::jsonb)) AS key
        FROM bucketed
        UNION
        SELECT DISTINCT jsonb_object_keys(COALESCE(production_values, '{}'::jsonb)) AS key
        FROM bucketed
    ),
    -- Aggregate values per bucket
    aggregated AS (
        SELECT 
            b.bucket,
            ak.key,
            AVG(
                COALESCE(
                    (b.values->ak.key)::TEXT::NUMERIC,
                    (b.production_values->ak.key)::TEXT::NUMERIC
                )
            ) FILTER (WHERE 
                (b.values->ak.key) IS NOT NULL OR 
                (b.production_values->ak.key) IS NOT NULL
            ) AS avg_val,
            -- Calculate Standard Deviation (Sample)
            STDDEV_SAMP(
                COALESCE(
                    (b.values->ak.key)::TEXT::NUMERIC,
                    (b.production_values->ak.key)::TEXT::NUMERIC
                )
            ) FILTER (WHERE 
                (b.values->ak.key) IS NOT NULL OR 
                (b.production_values->ak.key) IS NOT NULL
            ) AS std_val,
            COUNT(*) AS cnt
        FROM bucketed b
        CROSS JOIN all_keys ak
        GROUP BY b.bucket, ak.key
    ),
    -- Build JSON object per bucket
    final_agg AS (
        SELECT 
            a.bucket,
            jsonb_object_agg(
                a.key, 
                ROUND(a.avg_val::NUMERIC, 2)
            ) FILTER (WHERE a.avg_val IS NOT NULL) AS avg_values,
             jsonb_object_agg(
                a.key, 
                ROUND(COALESCE(a.std_val, 0)::NUMERIC, 2)
            ) FILTER (WHERE a.std_val IS NOT NULL) AS std_values,
            MAX(a.cnt)::INTEGER AS record_count
        FROM aggregated a
        GROUP BY a.bucket
    )
    SELECT 
        f.bucket AS time_bucket,
        COALESCE(f.avg_values, '{}'::JSONB) AS avg_values,
        COALESCE(f.std_values, '{}'::JSONB) AS std_values,
        f.record_count
    FROM final_agg f
    ORDER BY f.bucket;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_aggregated_report(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_aggregated_report(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT) TO anon;
