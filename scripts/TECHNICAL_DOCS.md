# 📚 LIMS Sync - Dokumentasi Teknis

> **Untuk Developer & End-User** - Dokumentasi implementasi sinkronisasi data LIMS ke Supabase

---

## Daftar Isi

1. [Overview](#overview)
2. [🌐 Cloud Automation (Primary)](#-cloud-automation-pipeline)
3. [Arsitektur Sistem](#arsitektur-sistem)
4. [Requirements](#requirements)
5. [Struktur File](#struktur-file)
6. [Database Schema](#database-schema)
7. [API & Edge Functions](#api--edge-functions)
8. [Python Script (Alternative)](#python-script)
9. [VBA Macro (Alternative)](#vba-macro)
10. [Troubleshooting](#troubleshooting)

---

## Overview

Sistem LIMS Sync menyediakan **tiga metode** untuk mengupload data lab ke Supabase:

| Metode | Penggunaan | Automation Level | Recommended |
|--------|------------|------------------|-------------|
| **🌐 Cloud Pipeline** | pg_cron + Power BI API | ⭐⭐⭐ Fully Automatic | ✅ Primary |
| **Python Script** | Task Scheduler | ⭐⭐ Semi-Auto | Backup |
| **VBA Macro** | Manual dari Excel | ⭐ Manual | On-demand |

---

## 🌐 Cloud Automation Pipeline

### Overview

Pipeline otomatis yang berjalan sepenuhnya di cloud tanpa intervensi manual:

```
SharePoint Excel → Power BI Dataflow → Semantic Model → Supabase (pg_cron) → lab_results
```

### Architecture Diagram

```mermaid
flowchart TB
    subgraph "SharePoint"
        A["📁 Excel Files<br>(Updated Daily)"]
    end
    
    subgraph "Power BI Service"
        B["📊 Dataflow: LapHar_QA<br>Refresh: 06:00 WIB"]
        C["📈 Semantic Model<br>LapHar_QA_model"]
    end
    
    subgraph "Supabase Cloud"
        D["⏰ pg_cron<br>Daily 07:00 WIB"]
        E["⚡ Edge Function<br>sync-powerbi"]
        F["🗄️ lab_results"]
    end
    
    subgraph "Azure AD"
        G["🔐 Service Principal"]
    end
    
    A --> B
    B --> C
    D -->|"HTTP POST"| E
    E -->|"1. Get Token"| G
    G -->|"2. Access Token"| E
    E -->|"3. DAX Query"| C
    C -->|"4. JSON Data"| E
    E -->|"5. Upsert"| F
```

### Komponen

| Component | Detail |
|-----------|--------|
| **Trigger** | pg_cron job `sync-powerbi-daily` (Job ID: 85) |
| **Schedule** | `0 0 * * *` (00:00 UTC = 07:00 WIB) |
| **Edge Function** | `sync-powerbi` |
| **Data Source** | Power BI Semantic Model `LapHar_QA_model` |
| **Target Table** | `lab_results` |

### Configuration Files

| File | Purpose |
|------|---------|
| `supabase/functions/sync-powerbi/index.ts` | Edge Function source |
| Supabase Secrets | Azure AD credentials (TENANT_ID, CLIENT_ID, CLIENT_SECRET) |
| Supabase Secrets | Power BI config (DATASET_ID, GROUP_ID) |

### Supabase Secrets Required

```bash
# Set via CLI or Dashboard
AZURE_TENANT_ID     # Azure AD Tenant ID
AZURE_CLIENT_ID     # Service Principal App ID
AZURE_CLIENT_SECRET # Service Principal Secret
POWERBI_DATASET_ID  # Semantic Model (Dataset) ID
POWERBI_GROUP_ID    # Power BI Workspace ID
```

### pg_cron Job

```sql
-- View current job
SELECT * FROM cron.job WHERE jobname = 'sync-powerbi-daily';

-- View run history
SELECT * FROM cron.job_run_details 
WHERE jobid = 85 
ORDER BY start_time DESC LIMIT 10;

-- Reschedule (if needed)
SELECT cron.unschedule('sync-powerbi-daily');
SELECT cron.schedule(
  'sync-powerbi-daily',
  '0 23 * * *',  -- New schedule: 06:00 WIB (23:00 UTC previous day)
  $$ ... $$
);
```

### Manual Trigger

```bash
curl -X POST https://hbdpqdqtmgvcefrlrgki.supabase.co/functions/v1/sync-powerbi \
  -H "Authorization: Bearer YOUR_ANON_KEY" \
  -H "Content-Type: application/json"
```

### Expected Response

```json
{
  "ok": true,
  "synced": 362,
  "duplicates_removed": 250,
  "timestamp": "2026-01-08T09:07:24.472Z"
}
```

---

## 👤 End-User Guide (Cloud Pipeline)

### Apa yang Terjadi Secara Otomatis

Setiap hari, data dari Excel di SharePoint akan otomatis masuk ke sistem LIMS:

| Jam (WIB) | Proses | Status |
|-----------|--------|--------|
| Variabel | User update Excel di SharePoint | Manual |
| 06:00 | Power BI Dataflow refresh | Otomatis |
| 07:00 | Supabase sync ke lab_results | Otomatis |
| 07:01+ | Data tersedia di LIMS Dashboard | Ready |

### Yang Perlu Diperhatikan

1. **Pastikan Excel diupdate sebelum jam 06:00** agar data terbaru ter-refresh
2. **Jangan mengganti struktur kolom** di Excel (Date, day, Unit, Parameter Uji, Value)
3. **Format tanggal harus konsisten** (YYYY-MM-DD)

### Cara Cek Apakah Sync Berjalan

1. Buka **LIMS Dashboard** → Lihat data terbaru
2. Atau cek via SQL:
   ```sql
   SELECT COUNT(*), MAX(imported_at) FROM lab_results WHERE imported_at > NOW() - INTERVAL '24 hours';
   ```

### Jika Data Tidak Muncul

1. **Cek Power BI Dataflow** - apakah refresh berhasil?
2. **Cek pg_cron history** - apakah job berjalan?
3. **Hubungi IT/Developer** dengan informasi waktu terakhir update

---

## 🛠️ Developer Guide (Cloud Pipeline)

### Setup Azure AD Service Principal

1. **Azure Portal** → Azure Active Directory → App Registrations → New
2. Name: `LIMS-Sync-ServicePrincipal`
3. Catat: `Application (client) ID`, `Directory (tenant) ID`
4. Certificates & secrets → New client secret → Catat value
5. API permissions → Add → Power BI Service → Application → `Dataset.Read.All`
6. Grant admin consent

### Setup Power BI Workspace Access

1. Power BI Admin Portal → Tenant Settings → Developer settings
   - Enable: "Allow service principals to use Power BI APIs"
2. Workspace → Settings → Access → Add Service Principal as Member

### Deploy Edge Function

```bash
cd cemlab-qc
supabase functions deploy sync-powerbi --no-verify-jwt --project-ref hbdpqdqtmgvcefrlrgki
```

### Set Secrets

```bash
supabase secrets set AZURE_TENANT_ID=xxx --project-ref hbdpqdqtmgvcefrlrgki
supabase secrets set AZURE_CLIENT_ID=xxx --project-ref hbdpqdqtmgvcefrlrgki
supabase secrets set AZURE_CLIENT_SECRET=xxx --project-ref hbdpqdqtmgvcefrlrgki
supabase secrets set POWERBI_DATASET_ID=xxx --project-ref hbdpqdqtmgvcefrlrgki
supabase secrets set POWERBI_GROUP_ID=xxx --project-ref hbdpqdqtmgvcefrlrgki
```

### Modify DAX Query (jika tabel berubah)

Edit `supabase/functions/sync-powerbi/index.ts`:

```typescript
const daxQuery = {
  queries: [{
    query: "EVALUATE 'YOUR_TABLE_NAME'"
  }],
  // ...
};

// Update column mapping
const dateVal = r['YOUR_TABLE_NAME[Date]'];
const paramVal = r['YOUR_TABLE_NAME[Parameter Uji]'];  // Note: space!
```

---

## Arsitektur Sistem (Legacy Methods)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           DATA SOURCES                                   │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│   ┌──────────────────────┐         ┌──────────────────────┐             │
│   │   Excel + Power Query │         │   Web UI (DataQA)    │             │
│   │   qa_jan-2026.xlsx   │         │   Manual XLSX Upload │             │
│   └──────────┬───────────┘         └──────────┬───────────┘             │
│              │                                │                          │
│   ┌──────────┴───────────┐                   │                          │
│   │                      │                   │                          │
│   ▼                      ▼                   ▼                          │
│ ┌────────────┐    ┌────────────┐    ┌────────────────────┐              │
│ │ Python     │    │ VBA Macro  │    │ React Component    │              │
│ │ sync_lims  │    │ LIMSSync   │    │ DataQA.tsx         │              │
│ └─────┬──────┘    └─────┬──────┘    └─────────┬──────────┘              │
│       │                 │                     │                          │
│       └─────────────────┴─────────────────────┘                          │
│                         │                                                │
│                         ▼                                                │
│              ┌──────────────────────┐                                    │
│              │   HTTP POST Request  │                                    │
│              │   + Bearer Token     │                                    │
│              └──────────┬───────────┘                                    │
│                         │                                                │
└─────────────────────────┼────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                           SUPABASE                                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│   ┌─────────────────┐         ┌─────────────────────────┐               │
│   │   Auth API      │◄────────│   Service Account       │               │
│   │   /auth/v1/     │         │   superadmin@qc.st      │               │
│   └────────┬────────┘         └─────────────────────────┘               │
│            │                                                             │
│            ▼ access_token                                                │
│   ┌─────────────────────────────────────────┐                            │
│   │   Edge Function: import-labhar          │                            │
│   │   POST /functions/v1/import-labhar      │                            │
│   │                                         │                            │
│   │   • Validate rows                       │                            │
│   │   • Normalize data                      │                            │
│   │   • Upsert to lab_results               │                            │
│   └────────────────┬────────────────────────┘                            │
│                    │                                                     │
│                    ▼                                                     │
│   ┌─────────────────────────────────────────┐                            │
│   │   Table: lab_results                    │                            │
│   │   UNIQUE (date, unit, parameter_uji)    │                            │
│   └─────────────────────────────────────────┘                            │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Requirements

### Python Environment

```
Python >= 3.10
pandas >= 2.0.0
openpyxl >= 3.1.0
requests >= 2.28.0
pywin32 >= 306  (Windows only)
```

### Excel Requirements

- Microsoft Excel 2016+ dengan Power Query
- **PENTING**: Background Refresh harus dimatikan:
  - Data → Queries & Connections → Klik kanan query → Properties
  - Uncheck "Enable background refresh"

### Supabase

- Project ID: `hbdpqdqtmgvcefrlrgki`
- Edge Function: `import-labhar` (deployed)
- Service Account: User dengan role `admin` atau `analyst`

---

## Struktur File

```
cemlab-qc/
├── scripts/
│   ├── sync_lims.py           # Python main script
│   ├── requirements.txt       # Python dependencies
│   ├── setup_task_scheduler.md # Task Scheduler guide
│   ├── LIMSSync.bas           # VBA Module for Excel
│   ├── TECHNICAL_DOCS.md      # Dokumentasi teknis (file ini)
│   ├── USER_GUIDE.md          # Panduan pengguna
│   └── logs/                  # Log files (auto-generated)
│       └── sync_YYYYMMDD.log
│
├── supabase/functions/
│   └── import-labhar/
│       └── index.ts           # Edge Function source
│
├── pages/
│   └── DataQA.tsx             # Web UI for manual upload
│
└── D:\KERJA\01 LapHar\05 Semen QA\2026\
    └── qa_jan-2026.xlsx       # Source Excel file
```

---

## Database Schema

### Table: `lab_results`

```sql
CREATE TABLE lab_results (
    id BIGSERIAL PRIMARY KEY,
    date DATE NOT NULL,
    day INTEGER,
    unit TEXT NOT NULL,
    parameter_uji TEXT NOT NULL,
    value NUMERIC,
    source_file TEXT,
    imported_at TIMESTAMPTZ DEFAULT NOW(),
    batch_id UUID,
    
    UNIQUE (date, unit, parameter_uji)
);

-- RLS enabled
ALTER TABLE lab_results ENABLE ROW LEVEL SECURITY;
```

### Data Flow

| Source Column | DB Column | Type | Required | Notes |
|---------------|-----------|------|----------|-------|
| Date | `date` | DATE | ✅ | Format: YYYY-MM-DD |
| day | `day` | INTEGER | ❌ | Day of month (1-31) |
| Unit | `unit` | TEXT | ✅ | Sample/unit name |
| Parameter Uji | `parameter_uji` | TEXT | ✅ | Parameter name |
| Value | `value` | NUMERIC | ❌ | Measurement value |

---

## API & Edge Function

### Endpoint

```
POST https://hbdpqdqtmgvcefrlrgki.supabase.co/functions/v1/import-labhar
```

### Headers

```http
Content-Type: application/json
apikey: {ANON_KEY}
Authorization: Bearer {ACCESS_TOKEN}
```

### Request Body

```json
{
  "rows": [
    {
      "date": "2026-01-08",
      "day": 8,
      "unit": "Silo 1",
      "parameter_uji": "SiO2",
      "value": 21.5
    }
  ]
}
```

### Response (Success)

```json
{
  "ok": true,
  "inserted_or_updated": 100,
  "received": 100,
  "skipped": 0
}
```

### Response (Error)

```json
{
  "ok": false,
  "error": "Error message",
  "received": 100,
  "valid": 0
}
```

### Upsert Behavior

- Conflict resolution on: `(date, unit, parameter_uji)`
- Duplicate rows will be **updated** (not duplicated)

---

## Python Script

### Configuration

```python
# sync_lims.py - Configuration section

EXCEL_FILE_PATH = r"D:\KERJA\01 LapHar\05 Semen QA\2026\qa_jan-2026.xlsx"
SHEET_NAME = "qa_jan-2026"
SUPABASE_URL = "https://hbdpqdqtmgvcefrlrgki.supabase.co"
SERVICE_ACCOUNT_EMAIL = "superadmin@qc.st"
SERVICE_ACCOUNT_PASSWORD = "Superadmin123#!"
CHUNK_SIZE = 1000
LOG_DIR = r"C:\Users\rizal\Downloads\cemlab-qc\scripts\logs"
```

### Command Line Arguments

| Argument | Description |
|----------|-------------|
| `--dry-run` | Parse data tanpa upload |
| `--skip-refresh` | Skip Excel refresh (untuk Task Scheduler) |

### Execution Flow

```python
1. Setup logging
2. Parse arguments
3. (Optional) Refresh Excel via COM automation
4. Read Excel data with pandas
5. Transform to JSON format
6. Authenticate → get access_token
7. Upload in chunks (1000 rows/chunk)
8. Log results
```

### Excel COM Cleanup

Script menggunakan robust cleanup untuk menghindari orphan Excel process:

```python
# Tracked PID untuk force-kill jika diperlukan
excel_pid = win32process.GetWindowThreadProcessId(excel.Hwnd)

# Finally block dengan force-kill
finally:
    # Proper cleanup
    wb.Close(SaveChanges=False)
    excel.Quit()
    del excel
    gc.collect()
    
    # Force kill jika masih ada
    if 'EXCEL.EXE' in tasklist:
        taskkill /F /PID {excel_pid}
```

---

## VBA Macro

### Available Macros

| Macro | Function |
|-------|----------|
| `RefreshAndSync` | Refresh Power Query + Upload |
| `SyncToLIMS` | Upload only (no refresh) |
| `RefreshOnly` | Refresh Power Query only |
| `RefreshPowerQuery` | Internal function |

### Installation

1. Open Excel file
2. Alt+F11 → VBA Editor
3. Insert → Module
4. Paste contents of `LIMSSync.bas`
5. Save as `.xlsm`

### VBA Configuration

```vba
Const SUPABASE_URL As String = "https://hbdpqdqtmgvcefrlrgki.supabase.co"
Const ANON_KEY As String = "eyJhbG..."
Const SERVICE_EMAIL As String = "superadmin@qc.st"
Const SERVICE_PASSWORD As String = "Superadmin123#!"
Const SHEET_NAME As String = "qa_jan-2026"
```

---

## Error Handling

### Python Script Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Call was rejected by callee` | COM in non-interactive mode | Use `--skip-refresh` |
| `File is open in EXCEL.EXE` | Orphan Excel process | `taskkill /F /IM EXCEL.EXE` |
| `Authentication failed` | Invalid credentials | Check email/password |
| `Import error: pywin32` | Missing dependency | `pip install pywin32` |

### VBA Macro Errors

| Error | Cause | Solution |
|-------|-------|----------|
| `Run-time error 429` | HTTP timeout | Check internet connection |
| `Login gagal` | Invalid credentials | Check SERVICE_EMAIL/PASSWORD |
| `Tidak ada data valid` | Empty/invalid sheet | Check SHEET_NAME config |

---

## Troubleshooting

### Task Scheduler tidak jalan

1. Check Last Run Result di Task Scheduler
2. Lihat log di `scripts/logs/sync_YYYYMMDD.log`
3. Test manual: `python sync_lims.py --skip-refresh`

### Excel masih terkunci

```powershell
# Kill semua Excel process
taskkill /F /IM EXCEL.EXE

# Atau kill by PID (lihat di log)
taskkill /F /PID 12345
```

### Data tidak terupload

1. Check log file untuk error message
2. Verify Edge Function running: Test via `DataQA.tsx` UI
3. Check Supabase dashboard untuk error logs

---

## Security Notes

⚠️ **PENTING:**

1. **Jangan commit credentials ke Git**
   - `SERVICE_ACCOUNT_PASSWORD` harus diganti per-environment
   - Gunakan environment variables untuk production

2. **Service Account**
   - Buat dedicated user untuk sync
   - Berikan role minimal yang diperlukan (`analyst`)

3. **Anon Key**
   - Anon key adalah public, aman untuk client-side
   - Auth tetap required via access_token

---

## Maintenance

### Monthly Tasks

- [ ] Rotate service account password
- [ ] Review log files untuk error patterns
- [ ] Update SHEET_NAME jika berganti bulan

### When Adding New Parameters

1. Pastikan kolom Excel sesuai: `Date, day, Unit, Parameter Uji, Value`
2. No schema change needed (parameter_uji is TEXT)

---

**Last Updated:** 2026-01-08  
**Author:** AI Assistant  
**Version:** 1.0
