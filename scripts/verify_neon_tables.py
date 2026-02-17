import psycopg2
from datetime import datetime

NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

def main():
    try:
        conn = psycopg2.connect(NEON_DSN)
        cur = conn.cursor()
        
        print("Connected to Neon.")
        
        # List tables
        cur.execute("""
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public'
        """)
        tables = cur.fetchall()
        print("\nTables in public schema:")
        for t in tables:
            print(f" - {t[0]}")
            
        # List Materialized Views
        cur.execute("""
            SELECT matviewname 
            FROM pg_matviews 
            WHERE schemaname = 'public'
        """)
        mvs = cur.fetchall()
        print("\nMaterialized Views:")
        for mv in mvs:
            print(f" - {mv[0]}")

        # Check columns of relevant tables
        for table_name in ['analysis_measurements', 'neon_measurements', 'dim_parameters', 'dim_paramaters']:
            print(f"\nChecking columns for {table_name}:")
            try:
                cur.execute(f"""
                    SELECT column_name, data_type 
                    FROM information_schema.columns 
                    WHERE table_name = '{table_name}'
                """)
                cols = cur.fetchall()
                if cols:
                    for c in cols:
                        print(f"   {c[0]} ({c[1]})")
                else:
                    print("   [Table not found]")
            except Exception as e:
                print(f"   Error: {e}")
                conn.rollback()

        conn.close()
        
    except Exception as e:
        print(f"Error connecting to Neon: {e}")

if __name__ == "__main__":
    main()
