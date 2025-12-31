-- Migration: Add RPC function for daily report export
-- This function returns aggregated data for a single day with statistics

-- Drop existing function if exists
DROP FUNCTION IF EXISTS get_daily_report_for_export(uuid, text, text);

-- Create optimized RPC function for daily report export
CREATE OR REPLACE FUNCTION get_daily_report_for_export(
    p_sample_id uuid,
    p_target_date text,  -- YYYY-MM-DD format
    p_changeover_time text  -- HH:MM format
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
DECLARE
    v_start_time timestamptz;
    v_end_time timestamptz;
    v_changeover_hours int;
    v_changeover_minutes int;
BEGIN
    -- Parse changeover time
    v_changeover_hours := SPLIT_PART(p_changeover_time, ':', 1)::int;
    v_changeover_minutes := COALESCE(NULLIF(SPLIT_PART(p_changeover_time, ':', 2), '')::int, 0);
    
    -- Calculate production day boundaries
    -- Production day starts at changeover time on the target date
    v_start_time := (p_target_date::date + (v_changeover_hours || ' hours')::interval + (v_changeover_minutes || ' minutes')::interval)::timestamptz;
    v_end_time := v_start_time + INTERVAL '1 day';
    
    RETURN QUERY
    WITH records_in_day AS (
        SELECT
            ar.values,
            ar.production_values
        FROM analysis_records ar
        WHERE ar.sample_definition_id = p_sample_id
          AND ar.scheduled_time >= v_start_time
          AND ar.scheduled_time < v_end_time
          AND ar.status IN ('partial', 'validated')
    ),
    flattened_values AS (
        SELECT
            kv.key,
            kv.value::numeric AS val
        FROM records_in_day r,
             jsonb_each_text(r.values) AS kv(key, value)
        WHERE kv.value ~ '^-?[0-9]+\.?[0-9]*$'
        
        UNION ALL
        
        SELECT
            kv.key,
            kv.value::numeric AS val
        FROM records_in_day r,
             jsonb_each_text(COALESCE(r.production_values, '{}'::jsonb)) AS kv(key, value)
        WHERE kv.value ~ '^-?[0-9]+\.?[0-9]*$'
    ),
    aggregated AS (
        SELECT
            fv.key,
            AVG(fv.val) AS avg_val,
            MIN(fv.val) AS min_val,
            MAX(fv.val) AS max_val,
            STDDEV_POP(fv.val) AS stddev_val
        FROM flattened_values fv
        GROUP BY fv.key
    )
    SELECT
        p_target_date::date AS target_date,
        (SELECT COUNT(*) FROM records_in_day) AS record_count,
        COALESCE(
            jsonb_object_agg(a.key, ROUND(a.avg_val::numeric, 2)),
            '{}'::jsonb
        ) AS avg_values,
        COALESCE(
            jsonb_object_agg(a.key, ROUND(a.min_val::numeric, 2)),
            '{}'::jsonb
        ) AS min_values,
        COALESCE(
            jsonb_object_agg(a.key, ROUND(a.max_val::numeric, 2)),
            '{}'::jsonb
        ) AS max_values,
        COALESCE(
            jsonb_object_agg(a.key, ROUND(a.stddev_val::numeric, 2)),
            '{}'::jsonb
        ) AS stddev_values
    FROM aggregated a;
END;
$$;

-- Grant execute permission to authenticated users and service role
GRANT EXECUTE ON FUNCTION get_daily_report_for_export TO authenticated;
GRANT EXECUTE ON FUNCTION get_daily_report_for_export TO service_role;

COMMENT ON FUNCTION get_daily_report_for_export IS 
'Returns aggregated daily data for a sample with avg, min, max, and stddev statistics. 
Used by export-daily-report edge function for Google Sheets export.';
