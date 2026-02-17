import psycopg2

NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

def main():
    try:
        conn = psycopg2.connect(NEON_DSN)
        cur = conn.cursor()
        
        print("\n--- Testing Anomalies (Last 72 Hours) ---")
        query = """
        SELECT 
            am.recorded_at,
            am.value_numeric,
            dp.name,
            dp.spec_min,
            dp.spec_max
        FROM analysis_measurements am
        JOIN dim_parameters dp ON am.parameter_id = dp.original_parameter_id
        WHERE 
            am.recorded_at >= now() - interval '72 hours'
            AND (
                (dp.spec_min IS NOT NULL AND am.value_numeric < dp.spec_min)
                OR 
                (dp.spec_max IS NOT NULL AND am.value_numeric > dp.spec_max)
            )
        LIMIT 5
        """
        cur.execute(query)
        rows = cur.fetchall()
        if rows:
            for r in rows:
                print(f"ANOMALY: {r[2]} | {r[0]} Val: {r[1]} (range {r[3]}-{r[4]})")
        else:
            print("No anomalies found in last 72 hours.")

        cur.close()
        conn.close()

    except Exception as e:
        print(f"Connection error: {e}")

if __name__ == "__main__":
    main()
