"""
Refresh Neon Materialized Views for Agentic AI
Schedule this script to run periodically (e.g., every hour via Task Scheduler).

Usage:
    python refresh_neon_views.py
"""
import psycopg2
import time
import sys
from datetime import datetime

NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

def main():
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] Starting MV refresh...")

    try:
        conn = psycopg2.connect(NEON_DSN, connect_timeout=30)
        conn.autocommit = True
        cur = conn.cursor()

        # Refresh mv_hourly_stats
        start = time.time()
        cur.execute("REFRESH MATERIALIZED VIEW mv_hourly_stats")
        duration = time.time() - start
        
        # Get row count
        cur.execute("SELECT count(*) FROM mv_hourly_stats")
        count = cur.fetchone()[0]

        print(f"  ✓ mv_hourly_stats refreshed: {count:,} rows ({duration:.1f}s)")

        cur.close()
        conn.close()
        print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] ✅ Refresh complete!")
        
    except Exception as e:
        print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] ❌ Error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
