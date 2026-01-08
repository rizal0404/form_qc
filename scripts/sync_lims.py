"""
LIMS Data Sync Script
=====================
Automatically refresh Excel Power Query and upload data to Supabase.

Usage:
    python sync_lims.py                  # Normal run
    python sync_lims.py --dry-run        # Dry run (no upload)
    python sync_lims.py --skip-refresh   # Skip Excel refresh
"""

import os
import sys
import time
import argparse
import logging
from datetime import datetime
from pathlib import Path

import pandas as pd
import requests

# ============================================================================
# KONFIGURASI - Sesuaikan nilai berikut
# ============================================================================

# Path ke file Excel yang berisi data Power Query
EXCEL_FILE_PATH = r"D:\KERJA\01 LapHar\05 Semen QA\2026\qa_jan-2026.xlsx"

# Nama sheet yang berisi data hasil ETL
SHEET_NAME = "qa_jan-2026"

# Supabase configuration
SUPABASE_URL = "https://hbdpqdqtmgvcefrlrgki.supabase.co"
EDGE_FUNCTION_URL = f"{SUPABASE_URL}/functions/v1/import-labhar"

# Service account credentials (isi dengan email dan password)
# Untuk keamanan, bisa juga diambil dari environment variable
SERVICE_ACCOUNT_EMAIL = os.environ.get("LIMS_SYNC_EMAIL", "superadmin@qc.st")
SERVICE_ACCOUNT_PASSWORD = os.environ.get("LIMS_SYNC_PASSWORD", "Superadmin123#!")

# Anon key untuk auth
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhiZHBxZHF0bWd2Y2VmcmxyZ2tpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyNTUyMDUsImV4cCI6MjA4MDYxNTIwNX0.rSvGbSZz77H4tNU9NZZ5IUe1ecHhYpGgProRj6w6R9E"

# Upload settings
CHUNK_SIZE = 1000  # Rows per upload batch

# Logging - enabled by default for debugging Task Scheduler
LOG_DIR = r"C:\Users\rizal\Downloads\cemlab-qc\scripts\logs"

# ============================================================================
# SETUP LOGGING
# ============================================================================

def setup_logging():
    """Configure logging to console and optionally to file."""
    handlers = [logging.StreamHandler(sys.stdout)]
    
    if LOG_DIR:
        log_path = Path(LOG_DIR)
        log_path.mkdir(parents=True, exist_ok=True)
        log_file = log_path / f"sync_{datetime.now().strftime('%Y%m%d')}.log"
        handlers.append(logging.FileHandler(log_file, encoding='utf-8'))
    
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s | %(levelname)-7s | %(message)s',
        datefmt='%Y-%m-%d %H:%M:%S',
        handlers=handlers
    )
    return logging.getLogger(__name__)


log = setup_logging()

# ============================================================================
# EXCEL REFRESH (Windows only)
# ============================================================================

def is_interactive_session() -> bool:
    """Check if running in an interactive session (with desktop)."""
    try:
        # Check if there's a desktop session
        import ctypes
        user32 = ctypes.windll.user32
        return user32.GetForegroundWindow() != 0 or user32.GetDesktopWindow() != 0
    except:
        return False


def refresh_excel(file_path: str, force: bool = False) -> bool:
    """
    Open Excel file, refresh all Power Query connections, save and close.
    Requires pywin32 and works only on Windows with interactive session.
    
    Args:
        file_path: Path to Excel file
        force: If True, attempt refresh even in non-interactive session
    """
    # Warn if running non-interactively (Task Scheduler background mode)
    if not force and not is_interactive_session():
        log.warning("⚠ Running in non-interactive mode (Task Scheduler background)")
        log.warning("  Excel COM automation may fail. Consider:")
        log.warning("  1. Use --skip-refresh flag")
        log.warning("  2. Set Task Scheduler to 'Run only when user is logged on'")
        log.warning("  Attempting refresh anyway...")
    
    log.info(f"Opening Excel: {file_path}")
    
    excel = None
    wb = None
    excel_pid = None
    
    try:
        import win32com.client
        import pythoncom
        import win32process
        import win32api
        
        # Initialize COM for this thread
        pythoncom.CoInitialize()
        
        # Use DispatchEx for out-of-process Excel
        excel = win32com.client.DispatchEx("Excel.Application")
        
        # Get the Excel process ID for cleanup
        try:
            excel_hwnd = excel.Hwnd
            _, excel_pid = win32process.GetWindowThreadProcessId(excel_hwnd)
            log.info(f"Excel process started (PID: {excel_pid})")
        except:
            pass
        
        excel.Visible = False
        excel.DisplayAlerts = False
        excel.Interactive = False
        
        wb = excel.Workbooks.Open(file_path)
        
        log.info("Refreshing all Power Query connections...")
        wb.RefreshAll()
        
        # Wait for refresh to complete
        time.sleep(30)
        
        wb.Save()
        log.info("Excel saved successfully")
        
        # Close workbook and quit Excel properly
        wb.Close(SaveChanges=False)
        wb = None
        
        excel.Quit()
        
        # Release COM objects
        del excel
        excel = None
        
        # Force garbage collection to release COM
        import gc
        gc.collect()
        
        pythoncom.CoUninitialize()
        
        # Wait a moment for Excel to fully close
        time.sleep(2)
        
        log.info("✓ Excel refresh completed")
        return True
        
    except ImportError as e:
        log.error(f"Import error: {e}. Run: pip install pywin32")
        return False
    except Exception as e:
        log.error(f"Excel refresh failed: {e}")
        log.info("TIP: If running from Task Scheduler, add --skip-refresh flag")
        return False
    finally:
        # Robust cleanup - ensure Excel is closed
        try:
            if wb is not None:
                wb.Close(SaveChanges=False)
        except:
            pass
        
        try:
            if excel is not None:
                excel.Quit()
                del excel
        except:
            pass
        
        # Force kill orphaned Excel process if we have the PID
        if excel_pid:
            try:
                import subprocess
                # Check if process still exists and kill it
                result = subprocess.run(
                    ['tasklist', '/FI', f'PID eq {excel_pid}', '/NH'],
                    capture_output=True, text=True
                )
                if 'EXCEL.EXE' in result.stdout:
                    log.warning(f"Force killing orphaned Excel process (PID: {excel_pid})")
                    subprocess.run(['taskkill', '/F', '/PID', str(excel_pid)], 
                                   capture_output=True)
            except:
                pass
        
        # Ensure COM is uninitialized
        try:
            import pythoncom
            pythoncom.CoUninitialize()
        except:
            pass

# ============================================================================
# SUPABASE AUTHENTICATION
# ============================================================================

def get_access_token() -> str | None:
    """Authenticate with Supabase using service account credentials."""
    log.info(f"Authenticating as {SERVICE_ACCOUNT_EMAIL}...")
    
    try:
        response = requests.post(
            f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
            headers={
                "apikey": ANON_KEY,
                "Content-Type": "application/json"
            },
            json={
                "email": SERVICE_ACCOUNT_EMAIL,
                "password": SERVICE_ACCOUNT_PASSWORD
            }
        )
        
        if response.status_code == 200:
            data = response.json()
            log.info("✓ Authentication successful")
            return data.get("access_token")
        else:
            log.error(f"Authentication failed: {response.status_code} - {response.text}")
            return None
            
    except Exception as e:
        log.error(f"Authentication error: {e}")
        return None

# ============================================================================
# DATA PROCESSING
# ============================================================================

def read_excel_data(file_path: str, sheet_name: str) -> pd.DataFrame:
    """Read data from Excel file."""
    log.info(f"Reading sheet '{sheet_name}' from {file_path}")
    
    df = pd.read_excel(file_path, sheet_name=sheet_name)
    log.info(f"Read {len(df)} rows")
    
    return df


def transform_data(df: pd.DataFrame) -> list[dict]:
    """
    Transform DataFrame to list of records matching Edge Function format.
    
    Expected columns: Date, day, Unit, Parameter Uji, Value
    """
    records = []
    
    for _, row in df.iterrows():
        # Format date to YYYY-MM-DD
        date_val = row.get('Date')
        if pd.isna(date_val):
            continue
            
        if isinstance(date_val, datetime):
            date_str = date_val.strftime('%Y-%m-%d')
        elif isinstance(date_val, str):
            date_str = date_val[:10]
        else:
            # Excel serial date
            try:
                date_str = pd.to_datetime(date_val, origin='1899-12-30', unit='D').strftime('%Y-%m-%d')
            except:
                continue
        
        # Build record
        record = {
            'date': date_str,
            'day': int(row['day']) if pd.notna(row.get('day')) else None,
            'unit': str(row.get('Unit', '')).strip(),
            'parameter_uji': str(row.get('Parameter Uji', '')).strip(),
            'value': float(row['Value']) if pd.notna(row.get('Value')) else None,
        }
        
        # Validate required fields
        if record['date'] and record['unit'] and record['parameter_uji']:
            records.append(record)
    
    log.info(f"Transformed {len(records)} valid records from {len(df)} rows")
    return records

# ============================================================================
# UPLOAD TO SUPABASE
# ============================================================================

def upload_to_supabase(records: list[dict], access_token: str, dry_run: bool = False) -> bool:
    """Upload records to Supabase via Edge Function in chunks."""
    
    if dry_run:
        log.info(f"[DRY RUN] Would upload {len(records)} records")
        return True
    
    total = len(records)
    uploaded = 0
    errors = []
    
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
        "apikey": ANON_KEY
    }
    
    for i in range(0, total, CHUNK_SIZE):
        chunk = records[i:i + CHUNK_SIZE]
        chunk_num = (i // CHUNK_SIZE) + 1
        total_chunks = (total + CHUNK_SIZE - 1) // CHUNK_SIZE
        
        log.info(f"Uploading chunk {chunk_num}/{total_chunks} ({len(chunk)} rows)...")
        
        try:
            response = requests.post(
                EDGE_FUNCTION_URL,
                headers=headers,
                json={"rows": chunk}
            )
            
            result = response.json()
            
            if response.ok and result.get('ok'):
                uploaded += result.get('inserted_or_updated', len(chunk))
                log.info(f"  ✓ Chunk {chunk_num}: {result.get('inserted_or_updated', 0)} rows uploaded")
            else:
                error_msg = result.get('error') or result.get('message') or 'Unknown error'
                errors.append(f"Chunk {chunk_num}: {error_msg}")
                log.error(f"  ✗ Chunk {chunk_num} failed: {error_msg}")
                
        except Exception as e:
            errors.append(f"Chunk {chunk_num}: {str(e)}")
            log.error(f"  ✗ Chunk {chunk_num} exception: {e}")
    
    log.info(f"\n{'='*50}")
    log.info(f"Upload Summary:")
    log.info(f"  Total records: {total}")
    log.info(f"  Uploaded: {uploaded}")
    log.info(f"  Errors: {len(errors)}")
    log.info(f"{'='*50}\n")
    
    return len(errors) == 0

# ============================================================================
# MAIN
# ============================================================================

def main():
    parser = argparse.ArgumentParser(description="Sync LIMS data to Supabase")
    parser.add_argument('--dry-run', action='store_true', help="Parse data but don't upload")
    parser.add_argument('--skip-refresh', action='store_true', help="Skip Excel refresh")
    args = parser.parse_args()
    
    log.info("="*60)
    log.info("LIMS Data Sync Started")
    log.info(f"Excel: {EXCEL_FILE_PATH}")
    log.info(f"Sheet: {SHEET_NAME}")
    log.info(f"Mode: {'DRY RUN' if args.dry_run else 'LIVE'}")
    log.info("="*60)
    
    # Step 1: Refresh Excel (optional)
    if not args.skip_refresh:
        if not refresh_excel(EXCEL_FILE_PATH):
            log.error("Excel refresh failed, aborting")
            sys.exit(1)
    else:
        log.info("Skipping Excel refresh (--skip-refresh)")
    
    # Step 2: Read and transform data
    try:
        df = read_excel_data(EXCEL_FILE_PATH, SHEET_NAME)
        records = transform_data(df)
        
        if not records:
            log.warning("No valid records to upload")
            sys.exit(0)
            
    except Exception as e:
        log.error(f"Data processing failed: {e}")
        sys.exit(1)
    
    # Step 3: Authenticate
    if not args.dry_run:
        access_token = get_access_token()
        if not access_token:
            log.error("Authentication failed, aborting")
            sys.exit(1)
    else:
        access_token = "dry-run-token"
    
    # Step 4: Upload
    success = upload_to_supabase(records, access_token, dry_run=args.dry_run)
    
    if success:
        log.info("✓ Sync completed successfully!")
        sys.exit(0)
    else:
        log.error("✗ Sync completed with errors")
        sys.exit(1)


if __name__ == "__main__":
    main()
