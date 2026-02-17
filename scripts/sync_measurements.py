import os
import time
import psycopg2
import psycopg2.extras
from datetime import datetime
from dotenv import load_dotenv
import json

load_dotenv()

# Source: Supabase
SUPABASE_DB_HOST = "aws-1-ap-south-1.pooler.supabase.com"
SUPABASE_DB_PORT = "5432"
SUPABASE_DB_NAME = "postgres"
SUPABASE_DB_USER = "postgres.hbdpqdqtmgvcefrlrgki"
SUPABASE_DB_PASSWORD = "ZcsklzWRoHvMwErV"

# Target: Neon (Analytic/Archive)
NEON_DSN = "postgresql://neondb_owner:npg_2SJLIKFyuh7A@ep-plain-hat-a1acw1pl-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

BATCH_SIZE = 500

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

def sync_measurements():
    print(f"[{datetime.now()}] Starting Measurements Sync...")
    
    # 1. Get existing Analysis Record IDs from Neon to avoid duplicates/re-processing
    # We query Neon analysis_measurements DISTINCT analysis_record_id
    print("  Fetching existing record IDs from Neon...")
    try:
        conn_tgt = get_neon_connection()
        cur_tgt = conn_tgt.cursor()
        cur_tgt.execute("SELECT DISTINCT analysis_record_id FROM analysis_measurements")
        existing_ids = set(str(row[0]) for row in cur_tgt.fetchall())
        print(f"  Found {len(existing_ids)} existing records in Neon.")
        cur_tgt.close()
        conn_tgt.close()
    except Exception as e:
        print(f"  ⚠️ Could not fetch existing IDs (maybe table empty): {e}")
        existing_ids = set()

    # 2. Get Parameter Mapping (Neon ID vs Original Supabase ID)
    # in Neon: dim_parameters(id, original_parameter_id, code, name)
    print("  Fetching parameter mapping from Neon...")
    param_map = {} # original_id -> neon_uuid (actually we used same UUID strategy or distinct?)
    # In sync_parameters.py we upserted. Neon 'id' is likely auto-generated or same?
    # Let's check: dim_parameters has 'id' uuid default gen_random_uuid().
    # So we MUST map Supabase Parameter ID (original_parameter_id) -> Neon Parameter ID (id).
    
    conn_tgt = get_neon_connection()
    cur_tgt = conn_tgt.cursor()
    cur_tgt.execute("SELECT original_parameter_id, id, code FROM dim_parameters")
    for row in cur_tgt.fetchall():
        # row[0] is original (Supabase), row[1] is Neon ID
        if row[0]:
            param_map[str(row[0])] = row[1]
        if row[2]: # code
            param_map[row[2]] = row[1]
        # Fallback: map by code if original_id missing? (Safe to skip for now)
        
    print(f"  Loaded {len(param_map)} parameter mappings.")
    cur_tgt.close()
    conn_tgt.close()

    if not param_map:
        print("❌ Error: No parameters found in Neon. Run sync_parameters.py first.")
        return

    # 3. Fetch Data from Supabase
    print("  Fetching data from Supabase...")
    conn_src = get_supabase_connection()
    cur_src = conn_src.cursor(cursor_factory=psycopg2.extras.DictCursor)
    
    # We only want 'validated' (or maybe all?) records that are not in Neon
    # Also join with sample_definitions to get plant_id, sample_name
    query = """
        SELECT 
            ar.id,
            ar.sample_definition_id,
            ar.scheduled_time, -- use as recorded_at
            ar.values,
            ar.status,
            sd.name as sample_name,
            u.plant_id,
            sd.sub_unit_id -- used to derive plant_id if needed
        FROM analysis_records ar
        JOIN sample_definitions sd ON ar.sample_definition_id = sd.id
        JOIN sub_units su ON sd.sub_unit_id = su.id
        JOIN units u ON su.unit_id = u.id
        WHERE ar.status IN ('validated', 'completed') 
          AND ar.values IS NOT NULL 
          AND ar.values::text != '{}'
    """
    
    # Optimized fetch: fetch ALL IDs first or stream?
    # Given BATCH_SIZE, let's stream or fetch all if not too huge.
    # We can filter in Python for now since we have existing_ids set.
    
    cur_src.execute(query)
    # Using fetchmany or client-side filter
    records_to_sync = []
    
    while True:
        rows = cur_src.fetchmany(2000)
        if not rows:
            break
        for row in rows:
            if str(row['id']) not in existing_ids:
                records_to_sync.append(row)
                
    print(f"  Found {len(records_to_sync)} records to sync.")
    cur_src.close()
    conn_src.close()
    
    if not records_to_sync:
        print("  Nothing to sync.")
        return

    # 4. Transform and Insert
    conn_tgt = get_neon_connection()
    cur_tgt = conn_tgt.cursor()
    
    total_inserted = 0
    start_time = time.time()
    
    # We insert into analysis_measurements
    # Columns: id (auto), analysis_record_id, parameter_id, plant_id, recorded_at, value_numeric, is_out_of_spec, sample_name
    
    insert_sql = """
        INSERT INTO analysis_measurements (
            analysis_record_id,
            parameter_id,
            plant_id,
            recorded_at,
            value_numeric,
            is_out_of_spec,
            sample_name
        ) VALUES %s
    """
    
    batch_rows = []
    
    for rec in records_to_sync:
        rec_id = str(rec['id'])
        plant_id = rec['plant_id']
        recorded_at = rec['scheduled_time'] # or collected_time if available
        sample_name = rec['sample_name']
        values_json = rec['values']
        
        # values_json is {'param_id': value, ...} or {'param_name': value}? 
        # Check README or schema. README Says: "values" jsonb default '{}'::jsonb
        # Usually it keys by Parameter ID or Code. 
        # Let's assume it keys by Parameter UUID based on typical patterns.
        # IF keys are codes (e.g. "SiO2"), we need a Code -> NeonID map too.
        # Let's create a secondary map: Code -> NeonID just in case.
        
        if not values_json:
            continue
            
        for key, val in values_json.items():
            # Key could be UUID or Code.
            neon_param_id = param_map.get(key)
            
            # If not found by ID, try finding by Code if we had that map.
            # But let's assume UUID for now as it's cleaner.
            
            if neon_param_id and val is not None:
                try:
                    val_float = float(val)
                    batch_rows.append((
                        rec_id,
                        neon_param_id,
                        plant_id,
                        recorded_at,
                        val_float,
                        False, # is_out_of_spec - calc this? Or leave for view? View is better.
                        sample_name
                    ))
                except (ValueError, TypeError):
                    continue
        
        if len(batch_rows) >= BATCH_SIZE:
            psycopg2.extras.execute_values(cur_tgt, insert_sql, batch_rows)
            conn_tgt.commit() # Commit batch
            total_inserted += len(batch_rows)
            print(f"  Synced {total_inserted} measurements...")
            batch_rows = []
            
    # Push remaining
    if batch_rows:
        psycopg2.extras.execute_values(cur_tgt, insert_sql, batch_rows)
        conn_tgt.commit()
        total_inserted += len(batch_rows)
        
    print(f"  Done. Total measurements inserted: {total_inserted}")
    
    # 5. Refresh MV
    print("  Refreshing mv_hourly_stats...")
    cur_tgt.execute("REFRESH MATERIALIZED VIEW mv_hourly_stats")
    conn_tgt.commit()
    print("  MV Refreshed.")
    
    cur_tgt.close()
    conn_tgt.close()
    
    duration = time.time() - start_time
    print(f"[{datetime.now()}] Sync Complete in {duration:.1f}s")

if __name__ == "__main__":
    sync_measurements()
