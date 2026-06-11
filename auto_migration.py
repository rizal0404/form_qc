import psycopg2
import psycopg2.extras
import os
import time

# ==============================================================================
# KONFIGURASI KONEKSI
# ==============================================================================
DB_HOST = os.environ["SUPABASE_DB_HOST"]
DB_PORT = os.environ.get("SUPABASE_DB_PORT", "5432")  # Session Pooler
DB_NAME = os.environ.get("SUPABASE_DB_NAME", "postgres")
DB_USER = os.environ["SUPABASE_DB_USER"]
DB_PASSWORD = os.environ["SUPABASE_DB_PASSWORD"]

BATCH_SIZE = 500
PAUSE_SECONDS = 0.1

# ==============================================================================
# SCRIPT MIGRASI (Python-side diff, UUID-safe)
# ==============================================================================

def get_connection():
    # Register UUID adapter agar psycopg2 mengirim UUID sebagai tipe yang benar
    psycopg2.extras.register_uuid()
    return psycopg2.connect(
        host=DB_HOST,
        port=DB_PORT,
        dbname=DB_NAME,
        user=DB_USER,
        password=DB_PASSWORD,
        sslmode='require',
        connect_timeout=30,
        keepalives=1,
        keepalives_idle=30,
        keepalives_interval=10,
        keepalives_count=5
    )

def run_migration():
    print(f"🚀 Memulai Migrasi Otomatis (OPTIMIZED v3 - UUID safe)")
    print(f"📡 Endpoint: {DB_HOST}:{DB_PORT} (Session Pooler)")
    print(f"📦 Batch Size: {BATCH_SIZE}")
    print("-" * 60)

    conn = None
    try:
        conn = get_connection()
        conn.autocommit = True
        cur = conn.cursor()

        cur.execute("SELECT 1")
        print("✅ Koneksi Berhasil!\n")

        # --- STEP 1: Ambil ID yang sudah ada di target ---
        print("📥 Mengambil ID dari neon_measurements (target)...")
        t = time.time()
        cur.execute("SELECT id FROM neon_measurements")
        existing_ids = set(str(row[0]) for row in cur)
        print(f"   ✓ {len(existing_ids):,} ID ditemukan ({time.time()-t:.1f}s)")

        # --- STEP 2: Ambil ID dari source ---
        print("📥 Mengambil ID dari analysis_measurements_deprecated (source)...")
        t = time.time()
        cur.execute("SELECT id FROM analysis_measurements_deprecated")
        source_ids = [str(row[0]) for row in cur]
        print(f"   ✓ {len(source_ids):,} ID ditemukan ({time.time()-t:.1f}s)")

        # --- STEP 3: Hitung selisih di Python (O(n) dengan set) ---
        ids_to_migrate = [sid for sid in source_ids if sid not in existing_ids]
        print(f"\n📊 Data yang perlu dimigrasikan: {len(ids_to_migrate):,} baris\n")

        if not ids_to_migrate:
            print("✅ Tidak ada data yang perlu dimigrasikan!")
            return

        # --- STEP 4: Batch INSERT menggunakan WHERE id = ANY(...::uuid[]) ---
        total_moved = 0
        total_batches = (len(ids_to_migrate) + BATCH_SIZE - 1) // BATCH_SIZE
        migration_start = time.time()

        for i in range(0, len(ids_to_migrate), BATCH_SIZE):
            batch_ids = ids_to_migrate[i:i + BATCH_SIZE]
            batch_num = (i // BATCH_SIZE) + 1

            # Cast eksplisit ke uuid[] untuk menghindari type mismatch
            query = """
            INSERT INTO neon_measurements (
                id, analysis_record_id, parameter_id, plant_id,
                sample_name, recorded_at, value_numeric, is_out_of_spec, created_at
            )
            SELECT
                id, analysis_record_id, parameter_id, plant_id,
                sample_name, recorded_at, value_numeric, is_out_of_spec, created_at
            FROM analysis_measurements_deprecated
            WHERE id = ANY(%s::uuid[]);
            """

            start_time = time.time()
            cur.execute(query, (batch_ids,))
            rows_affected = cur.rowcount
            duration = time.time() - start_time

            total_moved += rows_affected
            elapsed = time.time() - migration_start
            rate = total_moved / elapsed if elapsed > 0 else 0
            remaining = len(ids_to_migrate) - total_moved
            eta = remaining / rate if rate > 0 else 0

            print(
                f"Batch {batch_num:>4d}/{total_batches}: "
                f"+{rows_affected} baris ({duration:.2f}s) | "
                f"Total: {total_moved:,}/{len(ids_to_migrate):,} | "
                f"⚡ {rate:.0f} baris/s | "
                f"ETA: {eta/60:.1f}m"
            )

            time.sleep(PAUSE_SECONDS)

        total_duration = time.time() - migration_start
        print(f"\n{'=' * 60}")
        print(f"✅ Migrasi Selesai!")
        print(f"📊 Total dipindahkan: {total_moved:,} baris")
        print(f"⏱️  Total waktu: {total_duration:.1f}s ({total_duration/60:.1f} menit)")
        if total_moved > 0:
            print(f"⚡ Rata-rata: {total_moved/total_duration:.0f} baris/detik")

    except psycopg2.OperationalError as e:
        print(f"\n❌ Koneksi Error: {e}")
        print("\nTIP: Coba jalankan ulang, atau cek koneksi internet.")
    except Exception as e:
        print(f"\n❌ Terjadi Error: {e}")
        import traceback
        traceback.print_exc()
    finally:
        if conn:
            conn.close()
            print("Koneksi ditutup.")

if __name__ == "__main__":
    run_migration()
