"""
Setup Neon Views and Materialized Views for Agentic AI
Run once to create mv_hourly_stats and v_agent_context_anomalies in Neon.
"""
import psycopg2

NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

def main():
    conn = psycopg2.connect(NEON_DSN)
    conn.autocommit = True
    cur = conn.cursor()

    # 1. Create Materialized View
    print("Creating mv_hourly_stats...")
    cur.execute("DROP MATERIALIZED VIEW IF EXISTS mv_hourly_stats CASCADE")
    cur.execute("""
        CREATE MATERIALIZED VIEW mv_hourly_stats AS
        SELECT
            date_trunc('hour', recorded_at) AS hour_bucket,
            parameter_id,
            plant_id,
            sample_name,
            avg(value_numeric) AS avg_val,
            min(value_numeric) AS min_val,
            max(value_numeric) AS max_val,
            stddev(value_numeric) AS std_dev,
            count(*) AS sample_count
        FROM analysis_measurements
        GROUP BY 1, 2, 3, 4
    """)
    print("  ✓ mv_hourly_stats created!")

    # 2. Create indexes on MV
    cur.execute("CREATE INDEX IF NOT EXISTS idx_mv_hourly_time ON mv_hourly_stats(hour_bucket DESC)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_mv_hourly_sample ON mv_hourly_stats(sample_name)")
    print("  ✓ Indexes created!")

    # 3. Create anomalies view
    print("Creating v_agent_context_anomalies...")
    cur.execute("DROP VIEW IF EXISTS v_agent_context_anomalies")
    cur.execute("""
        CREATE OR REPLACE VIEW v_agent_context_anomalies AS
        SELECT 
            am.recorded_at,
            am.value_numeric,
            dp.name AS parameter_name,
            dp.unit,
            am.sample_name,
            dp.spec_min,
            dp.spec_max,
            am.plant_id
        FROM analysis_measurements am
        JOIN dim_parameters dp ON am.parameter_id = dp.original_parameter_id
        WHERE 
            am.recorded_at >= now() - interval '24 hours'
            AND (
                (dp.spec_min IS NOT NULL AND am.value_numeric < dp.spec_min)
                OR 
                (dp.spec_max IS NOT NULL AND am.value_numeric > dp.spec_max)
            )
    """)
    print("  ✓ v_agent_context_anomalies created!")

    # 4. Verify
    cur.execute("SELECT count(*) FROM mv_hourly_stats")
    mv_count = cur.fetchone()[0]
    cur.execute("SELECT count(*) FROM dim_parameters")
    dp_count = cur.fetchone()[0]
    cur.execute("SELECT count(*) FROM analysis_measurements")
    am_count = cur.fetchone()[0]

    print(f"\n=== Verification ===")
    print(f"  analysis_measurements: {am_count:,} rows")
    print(f"  dim_parameters:        {dp_count:,} rows")
    print(f"  mv_hourly_stats:       {mv_count:,} rows")

    cur.close()
    conn.close()
    print("\n✅ All done!")

if __name__ == "__main__":
    main()
