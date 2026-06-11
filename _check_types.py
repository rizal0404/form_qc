import psycopg2
import os

conn = psycopg2.connect(
    host=os.environ["SUPABASE_DB_HOST"],
    port=os.environ.get("SUPABASE_DB_PORT", "5432"),
    dbname=os.environ.get("SUPABASE_DB_NAME", "postgres"),
    user=os.environ["SUPABASE_DB_USER"],
    password=os.environ["SUPABASE_DB_PASSWORD"],
    sslmode=os.environ.get("SUPABASE_DB_SSLMODE", "require"),
    connect_timeout=30
)
cur = conn.cursor()

cur.execute("""
    SELECT column_name, data_type, udt_name
    FROM information_schema.columns
    WHERE table_name = 'analysis_measurements_deprecated'
    ORDER BY ordinal_position
""")
print("=== analysis_measurements_deprecated ===")
for row in cur.fetchall():
    print(f"  {row[0]}: {row[1]} ({row[2]})")

cur.execute("""
    SELECT column_name, data_type, udt_name
    FROM information_schema.columns
    WHERE table_name = 'neon_measurements'
    ORDER BY ordinal_position
""")
print("\n=== neon_measurements ===")
for row in cur.fetchall():
    print(f"  {row[0]}: {row[1]} ({row[2]})")

conn.close()
