import os
import psycopg2
import psycopg2.extras
from datetime import datetime
from dotenv import load_dotenv

# Load environment variables (for Supabase credentials)
load_dotenv()

# Configuration
SUPABASE_URL = os.getenv("VITE_SUPABASE_URL")
SUPABASE_KEY = os.getenv("VITE_SUPABASE_ANON_KEY") 
# Note: For direct DB access we prefer connection string if available, 
# but here we might need to use the Supabase Python client if we don't have the direct connection string in env.
# However, auto_migration.py had a connection string hardcoded. I will reuse that for Supabase (Source).
# And I will use the USER provided connection string for Neon (Target).

# Source: Supabase (Hardcoded from auto_migration.py for now, ideally should be in .env)
# The user mentioned "analysis_measurements" table in the request, but for parameters we need "parameters" table.
SUPABASE_DB_HOST = "aws-1-ap-south-1.pooler.supabase.com"
SUPABASE_DB_PORT = "5432"
SUPABASE_DB_NAME = "postgres"
SUPABASE_DB_USER = "postgres.hbdpqdqtmgvcefrlrgki"
SUPABASE_DB_PASSWORD = "ZcsklzWRoHvMwErV"

# Target: Neon (From User Request)
NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

def get_supabase_connection():
    return psycopg2.connect(
        host=SUPABASE_DB_HOST,
        port=SUPABASE_DB_PORT,
        dbname=SUPABASE_DB_NAME,
        user=SUPABASE_DB_USER,
        password=SUPABASE_DB_PASSWORD,
        sslmode='require'
    )

def get_neon_connection():
    return psycopg2.connect(NEON_DSN)

def sync_parameters():
    print(f"[{datetime.now()}] Starting Parameter Sync...")
    
    try:
        # 1. Fetch from Supabase
        print("  Connecting to Supabase...")
        conn_src = get_supabase_connection()
        cur_src = conn_src.cursor(cursor_factory=psycopg2.extras.DictCursor)
        
        query_src = """
            SELECT 
                p.id,
                p.name,
                p.code,
                p.unit,
                p.min_valid,
                p.max_valid,
                sd.name as sample_name
            FROM parameters p
            JOIN sample_definitions sd ON p.sample_definition_id = sd.id
            WHERE p.is_calculated = false  -- Usually we only sync raw parameters, but strictly we might want all.
        """
        # Note: Removing 'WHERE p.is_calculated = false' if we want calculated ones too. 
        # The user listed specific parameters: LSF, SM, AM (calculated) and others.
        # So I will remove the filter to get everything.
        query_src = """
            SELECT 
                p.id,
                p.name,
                p.code,
                p.unit,
                p.min_valid, -- Using min_valid as spec_min for now if no specific spec column
                p.max_valid, -- Using max_valid as spec_max
                sd.name as sample_name
            FROM parameters p
            JOIN sample_definitions sd ON p.sample_definition_id = sd.id
        """
        
        cur_src.execute(query_src)
        params = cur_src.fetchall()
        print(f"  Fetched {len(params)} parameters from Supabase.")
        
        cur_src.close()
        conn_src.close()
        
        # 2. Upsert into Neon
        print("  Connecting to Neon...")
        conn_tgt = get_neon_connection()
        conn_tgt.autocommit = True
        cur_tgt = conn_tgt.cursor()
        
        # Check if dim_parameters exists, if not create it (safe guard)
        # Based on verify_neon_tables.py, it exists. 
        # Columns: created_at, original_parameter_id, spec_min, spec_max, criticality_level, id, code, name, unit, description
        
        upsert_query = """
            INSERT INTO dim_parameters (
                original_parameter_id,
                name,
                code,
                unit,
                spec_min,
                spec_max
            ) VALUES %s
            ON CONFLICT (original_parameter_id) DO UPDATE SET
                name = EXCLUDED.name,
                code = EXCLUDED.code,
                unit = EXCLUDED.unit,
                spec_min = EXCLUDED.spec_min,
                spec_max = EXCLUDED.spec_max,
                updated_at = NOW();
        """
        # Note: 'updated_at' might not exist in Neon table based on review. Let's check columns again or omit it.
        # Reviewing Step 53: created_at, original_parameter_id, spec_min, spec_max, criticality_level, id, code, name, unit, description
        # No 'updated_at'. I will omit it.
        
        upsert_query_fixed = """
            INSERT INTO dim_parameters (
                original_parameter_id,
                name,
                code,
                unit,
                spec_min,
                spec_max,
                description
            ) VALUES %s
            ON CONFLICT (original_parameter_id) DO UPDATE SET
                name = EXCLUDED.name,
                code = EXCLUDED.code,
                unit = EXCLUDED.unit,
                spec_min = EXCLUDED.spec_min,
                spec_max = EXCLUDED.spec_max,
                description = EXCLUDED.description;
        """

        values = []
        for p in params:
            values.append((
                p['id'],
                p['name'],
                p['code'],
                p['unit'],
                p['min_valid'],
                p['max_valid'],
                f"Sample: {p['sample_name']}"
            ))
            
        psycopg2.extras.execute_values(
            cur_tgt,
            upsert_query_fixed,
            values
        )
        
        print(f"  Successfully upserted {len(values)} parameters to Neon.")
        
        cur_tgt.close()
        conn_tgt.close()
        print(f"[{datetime.now()}] Sync Complete!")

    except Exception as e:
        print(f"❌ Error: {e}")

if __name__ == "__main__":
    sync_parameters()
