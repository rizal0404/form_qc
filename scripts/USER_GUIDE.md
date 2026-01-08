# 📖 Panduan Pengguna - LIMS Sync

> **Untuk End-User** - Cara menggunakan sistem sinkronisasi data LIMS

---

## Daftar Isi

1. [Pendahuluan](#pendahuluan)
2. [Metode Upload Data](#metode-upload-data)
3. [Metode 1: Excel VBA Macro](#metode-1-excel-vba-macro)
4. [Metode 2: Python Script Manual](#metode-2-python-script-manual)  
5. [Metode 3: Task Scheduler Otomatis](#metode-3-task-scheduler-otomatis)
6. [Metode 4: Web UI](#metode-4-web-ui)
7. [FAQ & Troubleshooting](#faq--troubleshooting)

---

## Pendahuluan

Sistem LIMS Sync memungkinkan Anda mengupload data hasil lab dari Excel ke database Supabase dengan beberapa cara:

| Metode | Kapan Digunakan |
|--------|-----------------|
| 🟢 **Excel VBA** | Saat membuka file Excel dan ingin sync | 
| 🔵 **Python Manual** | Jika perlu troubleshoot atau test |
| ⏰ **Task Scheduler** | Otomatis setiap hari jam 08:00 |
| 🌐 **Web UI** | Upload file XLSX baru secara manual |

---

## Metode Upload Data

### Perbandingan Metode

| Aspek | Excel VBA | Python | Task Scheduler | Web UI |
|-------|-----------|--------|----------------|--------|
| Refresh Power Query | ✅ | ✅ | ❌ | ❌ |
| Otomatis | ❌ | ❌ | ✅ | ❌ |
| Butuh buka Excel | ✅ | ❌ | ❌ | ❌ |
| Konfirmasi user | ✅ | ❌ | ❌ | ✅ |

---

## Metode 1: Excel VBA Macro

### Persiapan Pertama Kali

1. **Buka file Excel**: `D:\KERJA\01 LapHar\05 Semen QA\2026\qa_jan-2026.xlsx`

2. **Install VBA Module**:
   - Tekan `Alt+F11` (buka VBA Editor)
   - Klik menu **Insert → Module**
   - Copy-paste isi file: `C:\Users\rizal\Downloads\cemlab-qc\scripts\LIMSSync.bas`
   - Tutup VBA Editor

3. **Simpan sebagai Macro-Enabled**:
   - File → Save As
   - Pilih format: **Excel Macro-Enabled Workbook (*.xlsm)**
   - Simpan sebagai `qa_jan-2026.xlsm`

4. **Tambahkan Tombol** (opsional tapi direkomendasikan):
   - Tab **Developer** → **Insert** → **Button (Form Control)**
   - Gambar kotak di sheet
   - Pilih macro: `RefreshAndSync`
   - Klik kanan tombol → **Edit Text** → Ketik: `🔄 Sync ke LIMS`

### Penggunaan Sehari-hari

#### Opsi A: Refresh + Upload (Rekomendasi)

1. Buka file `qa_jan-2026.xlsm`
2. Klik tombol **🔄 Sync ke LIMS** atau tekan `Alt+F8` → pilih `RefreshAndSync`
3. Klik **Yes** pada konfirmasi
4. Tunggu proses:
   - ⏳ Refreshing Power Query...
   - ⏳ Saving workbook...
   - ⏳ Uploading X rows...
5. Klik **OK** pada pesan sukses

#### Opsi B: Upload Saja (Tanpa Refresh)

1. Tekan `Alt+F8`
2. Pilih `SyncToLIMS`
3. Klik **Run**

#### Opsi C: Refresh Saja (Tanpa Upload)

1. Tekan `Alt+F8`
2. Pilih `RefreshOnly`
3. Klik **Run**

---

## Metode 2: Python Script Manual

### Persiapan Pertama Kali

1. **Pastikan Python terinstall**:
   ```cmd
   python --version
   ```
   Harus menampilkan `Python 3.10` atau lebih baru

2. **Install dependencies**:
   ```cmd
   cd C:\Users\rizal\Downloads\cemlab-qc\scripts
   pip install -r requirements.txt
   ```

### Cara Menjalankan

#### Upload dengan Refresh Excel

```cmd
cd C:\Users\rizal\Downloads\cemlab-qc\scripts
python sync_lims.py
```

> ⚠️ Pastikan file Excel tidak sedang dibuka!

#### Upload Tanpa Refresh (Lebih Cepat)

```cmd
python sync_lims.py --skip-refresh
```

#### Test Tanpa Upload (Dry Run)

```cmd
python sync_lims.py --dry-run
```

### Membaca Log

Log tersimpan di `scripts\logs\sync_YYYYMMDD.log`:

```
2026-01-08 08:00:00 | INFO | LIMS Data Sync Started
2026-01-08 08:00:01 | INFO | Read 300 rows
2026-01-08 08:00:02 | INFO | Uploading chunk 1/1 (300 rows)...
2026-01-08 08:00:03 | INFO | ✓ Sync completed successfully!
```

---

## Metode 3: Task Scheduler Otomatis

### Cara Kerja

Task Scheduler menjalankan Python script setiap hari jam **08:00** secara otomatis.

> ⚠️ Task menggunakan `--skip-refresh` karena refresh Excel membutuhkan sesi desktop aktif.

### Mengecek Status

1. Tekan `Win+R`, ketik `taskschd.msc`, Enter
2. Cari task: **"Sync LIMS to Supabase"**
3. Lihat kolom **Last Run Result**:
   - `0` = Sukses ✅
   - `1` = Error ❌ (lihat log)

### Menjalankan Manual

1. Klik kanan task → **Run**
2. Atau via Command Prompt:
   ```cmd
   schtasks /run /tn "Sync LIMS to Supabase"
   ```

### Mengubah Jadwal

1. Klik kanan task → **Properties**
2. Tab **Triggers** → **Edit**
3. Ubah waktu sesuai kebutuhan
4. Klik **OK**

---

## Metode 4: Web UI

### Kapan Digunakan

- Upload file XLSX baru yang berbeda dari file Power Query
- Backup jika metode lain tidak tersedia

### Cara Penggunaan

1. Buka aplikasi web: `http://localhost:5173` (atau URL production)
2. Login dengan akun Anda
3. Klik menu **Data QA** di sidebar
4. Klik area upload atau drag file `.xlsx`
5. Preview data akan muncul
6. Klik **Upload X Valid Rows**
7. Tunggu proses selesai

### Format File

File XLSX harus memiliki kolom:
- **Date** - Tanggal (format apapun, akan dikonversi)
- **day** - Hari dalam bulan (1-31)
- **Unit** - Nama unit/sample
- **Parameter Uji** - Nama parameter
- **Value** - Nilai pengukuran

---

## FAQ & Troubleshooting

### ❓ "Login gagal! Cek email/password"

**Penyebab**: Kredensial service account salah atau expired.

**Solusi**: 
1. Hubungi admin untuk reset password
2. Update password di:
   - VBA: Buka VBA Editor → Module → Edit `SERVICE_PASSWORD`
   - Python: Edit `sync_lims.py` → `SERVICE_ACCOUNT_PASSWORD`

---

### ❓ File Excel terkunci "File In Use"

**Penyebab**: Proses Excel sebelumnya tidak tertutup sempurna.

**Solusi**:
1. Buka **Task Manager** (`Ctrl+Shift+Esc`)
2. Cari **Microsoft Excel** di tab Processes
3. Klik kanan → **End task**
4. Coba lagi

Atau via Command Prompt:
```cmd
taskkill /F /IM EXCEL.EXE
```

---

### ❓ Task Scheduler gagal (Last Result: 1)

**Penyebab**: Error saat refresh Excel di background mode.

**Solusi**: Sudah ditangani dengan `--skip-refresh`. Jika masih error:
1. Buka log: `scripts\logs\sync_YYYYMMDD.log`
2. Lihat pesan error
3. Hubungi developer

---

### ❓ Data tidak muncul di database

**Checklist**:
1. ✅ Apakah ada pesan "Sync selesai" atau "completed successfully"?
2. ✅ Cek kolom Excel sudah benar: Date, day, Unit, Parameter Uji, Value
3. ✅ Cek nama sheet di konfigurasi sesuai: `qa_jan-2026`
4. ✅ Cek koneksi internet

---

### ❓ Refresh Power Query sangat lama

**Penyebab**: Koneksi ke sumber data lambat.

**Solusi**:
1. Tunggu hingga selesai (max ~60 detik)
2. Jika timeout, coba:
   - Buka Excel manual dan refresh
   - Gunakan `SyncToLIMS` (tanpa refresh)

---

### ❓ Error "Tidak ada data valid untuk di-upload"

**Penyebab**: 
- Sheet kosong
- Nama sheet tidak sesuai konfigurasi
- Format kolom salah

**Solusi**:
1. Buka Excel dan verifikasi ada data di sheet
2. Pastikan nama sheet = `qa_jan-2026` (atau sesuai konfigurasi)
3. Pastikan kolom header: Date, day, Unit, Parameter Uji, Value

---

## Kontak Support

Jika mengalami masalah yang tidak tercantum di atas:

1. **Catat pesan error** yang muncul
2. **Screenshot** jika memungkinkan
3. **Hubungi tim IT**

---

**Versi**: 1.0  
**Terakhir diperbarui**: 8 Januari 2026
