# Inventaris deployment Supabase Edge Form QC

Audit baca saja pada 29 November 2026 WITA untuk proyek `form_qc`, branch produksi `main`. Slug URL dan tombol **Verify JWT with legacy secret** dibaca di dashboard. SHA-256 dalam tabel adalah 12 karakter pertama dari hash `index.ts` yang diunduh. Arsip dan manifest menyimpan hash penuh per artefak di `%ProgramData%\FormQC-SelfHosted\<SID>\edge-deployment-review-20261129`. Nomor versi deployment terbaru tidak tampil pada daftar yang diperiksa. [Dashboard Edge Functions](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/functions)

Seluruh 22 ZIP berisi sumber. Dari 18 deployment yang punya padanan checkout, seluruh entry point berbeda setelah menyamakan line ending dan BOM. Empat tidak punya entry point lokal, yaitu `analytic_sync` dan tiga fungsi Smart Assistant. `form_qc_archiever` termasuk dalam 18 padanan karena checkout menyimpan kandidat di `read-archive`. `wuzapi-webhook` tersedia hanya di checkout. [Sumber fungsi checkout](../supabase/functions)

Metode dan guard per baris merujuk pada implementasi checkout bila tersedia. Toggle Cloud hanya menunjukkan pemeriksaan JWT legacy di gateway Cloud. Guard handler dan payload deployment perlu diperiksa terpisah sebelum menyamakan kontrak. Fungsi Supabase bisnis checkout yang memakai guard bersama memerlukan `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` serta origin aplikasi. Jalur Cron pada guard membaca `CRON_SECRET`. [Guard handler](../supabase/functions/_shared/security.ts)

| Slug URL Cloud | JWT legacy Cloud | SHA entry | Pemanggil dan metode | Guard checkout, data, dan dependensi | Staging |
| --- | --- | --- | --- | --- | --- |
| `analytic_sync` | Mati | `4044341f6d88` | Cron aktif `analytic-sync-hourly`, JSON pada handler Cloud | Sumber Cloud membaca `analysis_records` dan metadata, lalu bekerja pada skema analitik Neon. Ada konfigurasi koneksi dan pola kredensial tertanam. Verifikasi kontrak HTTP dan ganti fallback hardcoded sebelum porting. | Sumber disimpan privat |
| `archiver` | Mati | `1557a05d6141` | Cron aktif `archive-old-records-job`, POST | Admin/manager atau Cron. `NEON_DB_URL`, konfigurasi retensi, salin ke arsip dan hapus dari data live. | Tahan hingga rekonsiliasi arsip dan uji rollback |
| `backup-config` | Mati | `0b702e5c7f38` | UI Backup & Restore, POST | Admin/manager atau Cron. `NEON_DB_URL`, salin konfigurasi dan catat status. | Perlu DB backup uji |
| `backup-data` | Mati | `3dda037ef723` | UI Backup & Restore, POST | Admin/manager atau Cron. `NEON_DB_URL`, salin `analysis_records` ke `analysis_records_backup`. | Perlu DB backup uji |
| `export-backup` | Mati | `e9fffaca8a5f` | UI Backup & Restore, POST | Admin/manager. Ekspor JSON aplikasi dari tabel lokal. | Belum diuji |
| `export-daily-report` | Mati | `7064a1c3e8d1` | `systemService` dan tiga job nonaktif, POST | Admin/manager atau Cron. OAuth melalui `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` dan konfigurasi Sheets/Drive dari `app_settings`. | Pengiriman tertahan |
| `export-to-sheets` | Mati | `9e86825581d0` | Cron aktif `daily-google-sheets-export-job`, POST | Admin/manager atau Cron. Kredensial Google, token dan folder dari `app_settings`. | Pengiriman tertahan |
| `get-db-stats` | Aktif | `a20ebf1bcd6a` | Dashboard, GET/POST | Admin/manager atau Cron. `SUPABASE_DB_URL`, `NEON_DB_URL` opsional. Menulis `database_storage_history`, termasuk pada GET. Dashboard juga dipakai role operasional. | Perlu uji role dan dampak penulisan |
| `import-backup` | Mati | `63ab278af61a` | UI Backup & Restore, POST preview/execute | Admin melalui Auth dan profil. Impor JSON ke tabel aplikasi dan log. Handler checkout tidak memiliki pembatasan metode setelah OPTIONS. | Perlu clone disposable |
| `import-labhar` | Mati | `0d3cc0d191d3` | Data QA, `sync_lims.py`, `LIMSSync.bas`, POST | Admin/manager atau Cron pada checkout. Upsert `lab_results` menurut tanggal, unit, dan parameter. LIMS memakai jalur URL dan kredensial terpisah yang perlu dipindah. | Checkout lulus login, XLSX ulang dan HTTP 401/403; writer LIMS belum diuji |
| `ncqr-auto-detect` | Mati | `788d892efce9` | Cron aktif `ncqr-auto-detect-hourly`, POST | Admin/manager atau Cron. Baca hasil QC dan target, tulis insiden, detail, eskalasi, serta panggil RPC sequence. | Kandidat uji dengan aturan sintetis |
| `form_qc_archiever` | Mati | `0d9637321d23` | Nama tampil `read-archive`; modul `archiveClient` merujuk `read-archive`, POST | Kandidat checkout admin/manager. `NEON_DB_URL`, baca `analysis_records_archive`. Pemakai aktif modul belum ditemukan, dan URL historis serta histori aktual harus diuji. | Kedua nama sudah diidentifikasi |
| `read-backup` | Mati | `a8b30c6fc43a` | Modul `backupClient`, POST, pemakai aktif belum ditemukan | Admin/manager. `NEON_DB_URL`, baca tabel backup record, parameter, dan definisi sampel. | Perlu DB backup uji |
| `replicator` | Mati | `538bbe58d97d` | Cron aktif `backup-sync-daily` dan aksi manual sistem, POST | Admin/manager atau Cron. `NEON_DB_URL`, replikasi perubahan sampel, parameter, dan hasil QC. Wrapper Supabase `runManualArchiver` juga memanggil slug ini. | Perlu DB backup uji |
| `restore-config` | Mati | `21b31f2a83d9` | UI Backup & Restore, POST preview/execute | Admin melalui Auth dan profil. `NEON_DB_URL`, pulihkan konfigurasi dari backup. Handler checkout tidak memiliki pembatasan metode setelah OPTIONS. | Perlu clone disposable |
| `restore-data` | Mati | `650abf4cafa3` | UI Backup & Restore, POST preview/execute | Admin melalui Auth dan profil. `NEON_DB_URL`, pulihkan `analysis_records`. Handler checkout tidak memiliki pembatasan metode setelah OPTIONS. | Perlu clone disposable |
| `send-hourly-report` | Mati | `fe6b5c66d337` | Dialog laporan hourly dan Cron nonaktif, POST | Admin/manager atau Cron. Template, penerima dan data QC menuju WuzAPI dengan `WUZAPI_BASE_URL`/`WUZAPI_USER_TOKEN`. | Pengiriman tertahan |
| `set-google-token` | Mati | `c4353978a8da` | Event sesi OAuth di `App.tsx` dan `systemService`, POST | Admin/manager. Menyimpan konfigurasi token Google di `app_settings`. | Perlu OAuth tujuan ujicoba |
| `smart-assistant` | Aktif | `5e41c4cf58cd` | Klien Smart Assistant, GET/POST/PUT/DELETE sesuai operasi yang didefinisikan klien | Kode Cloud memakai bearer dan konfigurasi terpisah untuk auth/reader/store (`SA_AUTH_DB_URL`, `SA_READER_DB_URL`, `SA_STORE_DB_URL`), serta provider melalui konfigurasi `SA_*`. Checkout berisi klien dan core. | Sumber Cloud disimpan privat, role dan kontrak belum diuji |
| `smart-assistant-probe` | Aktif | `143b270f71fd` | Diagnostik, POST di sumber Cloud | Sumber Cloud membaca kunci provider serta pengaturan `SA_PROVIDER_SMOKE_ENABLED`, model dan provider probe. Paket berisi 17 file. | Belum diuji, provider tertahan |
| `smart-assistant-runtime-check` | Aktif | `5266fe9ff98b` | Diagnostik, POST di sumber Cloud | Sumber Cloud membaca `SA_RUNTIME_CHECK_ENABLED` dan konfigurasi auth/reader/store. | Belum diuji |
| `sync-powerbi` | Mati | `91a93387c169` | Cron aktif `sync-powerbi-daily`, POST | Checkout admin/manager atau Cron. Microsoft Entra dan Power BI melalui `AZURE_*`/`POWERBI_*`, upsert `lab_results`. Produksi punya riwayat hotfix bulk upsert dan konfigurasi auth/CORS berbeda. | Perlu fixture Power BI dan uji kontrak Cron |

Dispatcher REST yang benar pada checkout ada di `server/src/routes/domains.ts`. Route `/api/functions/:name` memberi petunjuk untuk `get-db-stats`, `send-hourly-report`, dan `export-daily-report`. Endpoint sistem dan laporan berada di route terpisah. UI Data QA masih punya jalur REST `/api/import-labhar`, tetapi route penerima itu tidak ditemukan pada checkout ini. Staging memakai mode Supabase dan jalur Edge sudah diuji. [Dispatcher](../server/src/routes/domains.ts#L526) · [REST sistem](../server/src/routes/system.ts) · [REST laporan](../server/src/routes/reports.ts)

## Relasi pemanggil dan target

```mermaid
flowchart LR
    UI["Form QC UI"] --> Auth["GoTrue dan sesi Supabase"]
    Auth --> API["PostgREST dan RPC"]
    API --> PG["PostgreSQL lokal"]
    UI --> Edge["Supabase Edge Runtime"]
    Cron["Cron produksi: 6 job aktif"] --> Edge
    LIMS["LIMS Python dan VBA"] -->|Ingest QA| Edge
    Edge -->|Impor QA dan NCQR| PG
    Edge -->|Arsip, backup, analitik| Neon["Neon: migrasi data terpisah"]
    Edge -->|Laporan dan sinkronisasi| Ext["Google, Power BI, WuzAPI"]
    Edge -->|Smart Assistant| Providers["Provider model"]
```

Sebelum menjalankan fungsi yang bergantung pada Neon atau vendor eksternal, ganti target dan kredensial dengan lingkungan uji berizin serta buktikan efek bisnisnya. Untuk `analytic_sync`, akses penggunaan kredensial tertanam belum dikonfirmasi. Arsip asli tetap privat, dan fungsi belum dijalankan. Readback runtime staging mengonfirmasi `import-labhar` sebagai satu-satunya slug bisnis terpasang. Uji manager, guest dan duplikasi kunci lulus. [Verifikasi staging dan Cron](supabase-self-hosted-operations.md#verifikasi-edge-integrasi-dan-cron)
