# Setup Windows Task Scheduler untuk LIMS Sync

## Prasyarat

1. Python 3.10+ sudah terinstall
2. Dependencies terinstall:
   ```cmd
   cd C:\Users\rizal\Downloads\cemlab-qc\scripts
   pip install -r requirements.txt
   ```

3. Setting di Excel (PENTING!):
   - Buka file `D:\KERJA\01 LapHar\05 Semen QA\2026\qa_jan-2026.xlsx`
   - Tab **Data** → **Queries & Connections**
   - Klik kanan pada query → **Properties**
   - **HAPUS CENTANG** pada **"Enable background refresh"**

4. Buat service account di Supabase:
   - Buka aplikasi dan buat user baru dengan role `analyst` atau `admin`
   - Catat email dan password

## Konfigurasi Script

Edit file `sync_lims.py`, ubah:

```python
SERVICE_ACCOUNT_EMAIL = "your-service-account@example.com"
SERVICE_ACCOUNT_PASSWORD = "your-password"
```

Atau set environment variables:
```cmd
setx LIMS_SYNC_EMAIL "your-service-account@example.com"
setx LIMS_SYNC_PASSWORD "your-password"
```

## Test Manual

```cmd
cd C:\Users\rizal\Downloads\cemlab-qc\scripts

# Test dry-run (tanpa upload ke database)
python sync_lims.py --dry-run

# Test skip refresh (jika Excel sudah di-refresh)
python sync_lims.py --skip-refresh --dry-run

# Test full (upload ke database)
python sync_lims.py
```

## Setup Task Scheduler

1. Buka **Task Scheduler** (tekan Win+R, ketik `taskschd.msc`)

2. Klik **Create Basic Task...**
   - Name: `Sync LIMS to Supabase`
   - Description: `Auto-upload lab results setiap hari jam 08:00`

3. **Trigger**: 
   - Pilih **Daily**
   - Start: `08:00:00`
   - Recur every: `1` days

4. **Action**: 
   - Pilih **Start a program**
   - Program/script: `C:\Path\To\python.exe` (cek dengan `where python`)
   - Add arguments: `"C:\Users\rizal\Downloads\cemlab-qc\scripts\sync_lims.py"`
   - Start in: `C:\Users\rizal\Downloads\cemlab-qc\scripts`

5. Klik **Finish**

6. **Edit Properties** (opsional tapi direkomendasikan):
   - Klik kanan task → **Properties**
   - Tab **General**: 
     - Centang **"Run whether user is logged on or not"**
     - Centang **"Run with highest privileges"**
   - Tab **Settings**:
     - Centang **"Allow task to be run on demand"**
     - **"If the task fails, restart every"**: 1 minute, up to 3 times

## Troubleshooting

### Error: Excel refresh gagal (Task Scheduler)
**Gejala:** `Last Result: 1` atau error `Call was rejected by callee`

**Penyebab:** COM automation Excel tidak bisa berjalan di background mode (tanpa desktop).

**Solusi (pilih salah satu):**

1. **REKOMENDASI** - Skip refresh, upload data saja:
   ```
   Arguments: "C:\Users\rizal\Downloads\cemlab-qc\scripts\sync_lims.py" --skip-refresh
   ```
   
2. **Alternatif** - Jalankan Task saat user login:
   - Properties task > General > "Run only when user is logged on"

3. **Alternatif** - Refresh manual sebelum scheduled upload

### Error: Authentication failed
- Cek email dan password service account
- Pastikan user masih aktif di sistem

### Error: Network/timeout
- Cek koneksi internet
- Coba jalankan ulang dengan `python sync_lims.py`
