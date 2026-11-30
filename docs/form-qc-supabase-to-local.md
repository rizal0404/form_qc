# Peta Supabase dan migrasi lokal Form QC

Audit 27 November 2026 WITA. Produksi `form_qc`, branch `main` di Supabase. Baseline kode menggunakan workspace `feat/local-postgres-migration` pada `d2ecc5d3` beserta perubahan lokal yang sudah ada. Dashboard dibaca melalui tampilan metadata. Inventaris di bawah tidak mencakup isi akun, nilai secret, atau isi baris bisnis. Dump, restore, dan cutover belum dijalankan.

**Rencana yang dipilih setelah audit.** Migrasi ke Supabase self-hosted dalam Docker, lalu konsolidasi tabel pada rilis lokal terpisah. [Rencana implementasi](superpowers/plans/2026-11-27-form-qc-supabase-self-hosted-migration.md)

**Target yang diusulkan** adalah frontend Vite, Express, PostgreSQL, arsip, backup, dan scheduler yang berjalan pada infrastruktur lokal. Repo sudah mempunyai adapter REST dan banyak handler domain. Selisih skema dan impor data, otorisasi REST, serta job dan integrasi yang belum setara menjadi syarat sebelum cutover. Jika yang dimaksud juga sepenuhnya offline, Google OAuth, Google Sheets, Power BI, WhatsApp, dan API model memerlukan keputusan tersendiri karena layanan di sisi mereka tetap eksternal.

## 1. Arsitektur saat ini

```mermaid
flowchart LR
    UI[Browser Vite] --> P{Provider aplikasi}
    P -->|Supabase| Auth[Supabase Auth]
    P -->|Supabase| API[Data API dan RPC]
    P -->|Supabase| Edge[Edge Functions Deno]
    P -->|REST| Express[Express /api]
    Auth -->|UUID dan JWT| API
    Auth -->|JWT| Edge
    Auth -->|identitas dan trigger profil| Live[(PostgreSQL Supabase)]
    API -->|grant dan RLS| Live
    Edge -->|query, RPC dan ingest| Live
    Cron[Supabase Cron] --> Edge
    Edge -->|arsip, backup dan analytics| Neon[(Neon)]
    Edge --> External[Power BI, Google Sheets, WuzAPI, provider model]
    LIMS[LIMS dan skrip ingest] --> Live
    Express -->|SQL via pg| DB[(PostgreSQL lokal)]
    Express -. integrasi berdasarkan konfigurasi .-> External
```

Provider dipilih lewat `VITE_API_PROVIDER`. Adapter REST membaca `VITE_API_BASE_URL`, dengan fallback `http://localhost:3001/api`. Untuk pengguna LAN, target yang diusulkan memakai `/api` pada origin yang sama agar browser menghubungi server LAN, bukan loopback perangkat pengguna. `docker-compose.yml` sekarang hanya menjalankan `web`. Dockerfile root memakai `nginx/nginx.conf` untuk SPA, sementara proxy `/api/ → api:3001/api/` ada di `deploy/nginx.conf`. `server/Dockerfile`, `server/src/index.ts`, dan bootstrap SQL sudah ada. [Factory provider](../services/apiProvider.ts) · [REST client](../services/providers/rest/httpClient.ts) · [Compose](../docker-compose.yml) · [Konfigurasi proxy](../deploy/nginx.conf) · [Peta backend lebih rinci](form-qc-backend-map.md)

## 2. PostgreSQL dan relasi data

Schema Visualizer menghasilkan **68 tabel `public`** dan **97 entri FK `public`**, termasuk rujukan ke `auth.users`. Filter view, materialized view dan foreign table menampilkan `public.distinct_lab_results_units`, view dari `lab_results`. Schema `smart_assistant` menampilkan **9 tabel**. Pemilih skema juga menampilkan `auth`, `cron`, `extensions`, `graphql`, `graphql_public`, `net`, `pgbouncer`, `realtime`, `storage`, `supabase_migrations`, dan `vault`. Metadata layanan tersebut perlu direkonsiliasi sebagai dependensi saat ekspor, terutama grant/RLS, extension, publication, cron, dan custom trigger pada schema terkelola. Dashboard Storage Files menampilkan keadaan tanpa bucket file. Overview menampilkan `No backups` pada kartu backup proyek. [Schema Visualizer](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/database/schemas) · [Database Tables](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/database/tables) · [Storage](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/storage/files) · [Overview](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki)

### Inventaris `public`

| Domain | Tabel produksi | Jumlah |
|---|---|---:|
| Organisasi, sampel, hasil QC | `plants`, `units`, `sub_units`, `sample_categories`, `product_types`, `sample_definitions`, `parameter_templates`, `parameters`, `analysis_records`, `quality_targets`, `correction_factors`, `silo_destinations`, `dust_destinations`, `moisture_block_materials` | 14 |
| Profil, akses, shift | `user_profiles`, `user_login_history`, `security_audit_logs`, `shifts`, `operators`, `user_shift_assignments`, `user_shift_sessions`, `shift_crews`, `shift_crew_members`, `shift_crew_schedule`, `shift_crew_overrides` | 11 |
| QA dan dimensi analitik | `lab_results`, `lab_qa_test_pq`, `dim_parameters` | 3 |
| Laporan dan QAF | `hourly_report_templates`, `hourly_report_items`, `lims_hourly_recipients`, `cement_report_conf`, `executive_report_config`, `executive_report_notes`, `qaf_business_units`, `qaf_unit_samples`, `qaf_attribute_targets`, `qaf_production_tonnage`, `qaf_monthly_cache` | 11 |
| Sampel kontrol | `control_sample_types`, `control_sample_parameters`, `control_sample_true_values`, `control_sample_records`, `control_sample_config` | 5 |
| Abnormality | `abnormality_categories`, `abnormality_logs`, `abnormality_records`, `abnormality_spider_config`, `analysis_abnormalities` | 5 |
| NCQR | `ncqr_config`, `ncqr_parameters`, `ncqr_user_assignments`, `ncqr_incidents`, `ncqr_incident_details`, `ncqr_escalation_log` | 6 |
| Evaluasi Mutu Semen dan PSD | `cement_evaluation_profiles`, `cement_evaluation_parameter_map`, `cement_evaluation_targets`, `psd_cement_import_batches`, `psd_cements_analysis` | 5 |
| Setting, ekspor, backup dan restore | `app_settings`, `export_logs`, `export_run_locks`, `backup_sync_logs`, `database_storage_history`, `restore_logs`, `restore_snapshots`, `wuzapi_webhook_logs` | 8 |
| **Total** | | **68** |

Relasi FK utama ditunjukkan dengan panah yang menunjuk ke tabel induk. Panah putus-putus berarti join aplikasi. `analysis_records.values`, `production_values`, dan `direction_values` membawa data pengukuran JSONB. `lab_results` adalah hasil QA long-form dengan business key `date × unit × parameter_uji`. Evaluasi membaca QA/QC, feeder, XRD dan PSD pada grain tanggal produksi × sampel semen. Perbandingan QA bergantung pada mapping nama unit/produk dan tanggal. [Bootstrap REST](../server/src/db/init.sql) · [Evaluasi Mutu Semen](../cement_eval_implementation_plan.md) · [Provider QA](../services/api/labComparison.ts)

```mermaid
flowchart LR
    Units[units] -->|plant_id| Plants[plants]
    Sub[sub_units] -->|unit_id| Units
    Samples[sample_definitions] -->|unit_id| Units
    Samples -->|sub_unit_id| Sub
    Param[parameters] -->|sample_definition_id| Samples
    QC[analysis_records] -->|sample_definition_id| Samples
    Target[quality_targets dan correction_factors] -->|parameter_id| Param
    QA[lab_results] -. join unit dan tanggal .-> Samples
    Profile[cement_evaluation_profiles] -->|cement_sample_id dan xrd_sample_id| Samples
    Map[cement_evaluation_parameter_map] -->|profile_id| Profile
    Map -->|source_sample_id| Samples
    CTarget[cement_evaluation_targets] -->|cement_sample_id| Samples
    PSD[psd_cements_analysis] -->|cement_sample_id| Samples
    PSD -->|import_batch_id| Batch[psd_cement_import_batches]
    PSD -->|supersedes_id dan superseded_by_id| PSD
    Junction[analysis_abnormalities] -->|analysis_record_id| QC
    Junction -->|abnormality_record_id| Abn[abnormality_records]
    Detail[ncqr_incident_details] -->|analysis_record_id| QC
    Detail -->|parameter_id| Param
    Detail -->|incident_id| Incident[ncqr_incidents]
```

| Kelompok relasi lain | FK yang perlu dibawa ke manifest restore |
|---|---|
| Shift dan kru | Assignment dan session → profil + shift. Session juga merujuk profil analis 1/2. Crew → plant. Member → crew + profil. Schedule → crew + shift. Override → crew + shift + profil lama/pengganti. |
| Laporan | Template hourly → plant. Item → template + sampel. Executive config/notes → plant. `cement_report_conf` → sampel. `moisture_block_materials` → dua sampel, blok dan material. |
| QAF | Business unit → plant. `qaf_unit_samples` dan cache → business unit + sampel. Target dan tonnage → sampel, tonnage juga → profil aktor. |
| Sampel kontrol | Tipe → plant. Parameter, true value, record, dan config → tipe. Record juga → true value. |
| Abnormality dan NCQR | Abnormality logs → kategori. NCQR config → plant. Parameter → sub-unit + parameter QC. Assignment → plant + unit + profil. Incident → plant + unit + sub-unit + profil aktor. Escalation → incident. |
| Dimensi analitik | `dim_parameters.original_parameter_id` → `parameters.id`. |
| Aktor audit | `user_profiles.id` → `auth.users.id`. FK `entered_by`/`validated_by` di QC, riwayat login, aktor pelaporan, restore, sampel kontrol, correction factor, evaluasi dan PSD juga merujuk `auth.users`. `security_audit_logs.actor_user_id` merujuk `user_profiles`. |
| Smart Assistant | Config dan conversation merujuk profil. Run dan message mengikat conversation + owner, dan message dapat merujuk run + owner. Claim mengikat owner/run, kuota mengikat owner/tanggal, lease bergantung pada claim dan kuota. Manifest mengikat run/owner. |

### Smart Assistant dan fungsi SQL

| Kelompok | Objek produksi dan fungsi |
|---|---|
| Konfigurasi | `smart_assistant_configs`, `smart_assistant_config_audit` |
| Riwayat gateway | `smart_assistant_conversations`, `smart_assistant_messages`, `smart_assistant_runs` |
| Evidence dan kuota | `source_manifests`, `request_claims`, `usage_daily`, `provider_leases` |
| RPC laporan dan operasi | `get_aggregated_report`, `get_daily_report_for_export`, `delete_old_records`, `cleanup_expired_snapshots`, `get_next_ncqr_sequence`. Pisahkan scheduler/penghapusan dari restore data. |
| RPC dan lifecycle | `save_cement_evaluation_targets` dan `commit_psd_cement_import`; helper `can_access_cement_evaluation_sample`, `can_access_psd_cement_sample`, `can_manage_psd_cement_sample`, `can_view_psd_import_batch`; `handle_new_user`/`handle_auth_login`, audit evaluasi/PSD, dan `sync_dim_parameter_to_neon`. Audit juga grant, owner, search path, serta role yang efektif pada fungsi `SECURITY DEFINER`. |

`run_snapshots` muncul pada migration bootstrap lokal, tetapi tidak muncul pada inventaris sembilan tabel produksi di Schema Visualizer. Cocokkan deployment dan migration history Assistant, termasuk konfigurasi akses dan principal reader/store. [Fungsi PostgreSQL](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/database/functions) · [Bootstrap Smart Assistant](../server/src/db/init_smart_assistant.sql) · [Migration snapshot](../supabase/migrations/20261012120000_sa005_snapshot_context_store.sql)

## 3. Auth dan otorisasi

| Bagian | Produksi Supabase | Express lokal dan kebutuhan migrasi |
|---|---|---|
| Login | Email dan Google **enabled**. Signup aktif, confirm email off saat diperiksa. Auth menerbitkan sesi/JWT. | `/api/auth/login` memeriksa bcrypt di `public.users` dan menerbitkan JWT Express. UI REST menghapus token saat sign-out. Pengguna harus login ulang setelah cutover. |
| Identitas | `auth.users.id` mengikat profil dan atribusi data/audit. Google memakai identitas provider. | Pertahankan UUID. Pindahkan hash bcrypt yang kompatibel lewat transfer terbatas. Untuk akun tanpa password kompatibel, lakukan aktivasi/reset individual atau pasangkan IdP. REST belum menyediakan alur login Google yang setara. |
| Recovery dan signup | Ditangani Supabase Auth. | Endpoint reset REST mengarahkan pengguna ke admin pada sistem tanpa SMTP. Pilih prosedur reset individual atau SMTP lokal. Uji register → profil pending → aktivasi bersama aturan existing. |
| Otorisasi | Grant/RLS, `auth.uid()`, RPC, role dan access rules, ditambah pemeriksaan pada Edge. | Middleware REST dan query scope memegang kontrol akses. Uji admin, manager, operator, analyst, guest, akun nonaktif, pencabutan izin, lintas plant, serta proses otomatis. Gunakan akun DB runtime terpisah dari owner/migrator. |
| Assistant | Gateway dan principal terpisah untuk authorizer, QC reader dan store. | Gateway Express tersedia. Pertahankan scope/permission version, role DB terpisah serta isolation untuk evidence, conversation dan ledger. |

Skrip migrasi sekarang menulis `_auth_users_pg.json` berisi hash ke direktori ekspor dan menyediakan satu password fallback bersama. Ganti mekanisme ini sebelum dipakai untuk data nyata. Jaga artefak transfer di luar repo dengan akses terbatas dan enkripsi, sediakan enrollment/reset per akun, dan pertahankan referensi audit untuk seluruh UUID yang masih dipakai. JWT, sesi aktif, serta secret OAuth lama tetap dikelola pada sistem asal. [Provider Auth produksi](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/auth/providers) · [Auth REST](../server/src/routes/auth.ts) · [Middleware REST](../server/src/middleware/auth.ts) · [Migrator](../scripts/migrate-supabase-to-local.ts)

## 4. Edge Functions dan job

Tabel berikut berasal dari inventaris awal. Audit 29 November memverifikasi 22 slug Cloud, SHA sumber, toggle JWT, pemanggil, dan dependensi. Gunakan matriks terbaru untuk menentukan padanan Edge/REST yang tersedia di checkout dan status uji staging. [Matriks deployment dan caller](form-qc-edge-function-inventory.md) · [Daftar deployment](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/functions) · [Dispatcher REST](../server/src/routes/domains.ts#L526)

| Slug Edge produksi | Alur dan padanan lokal |
|---|---|
| `analytic_sync` | Job memakai koneksi yang merujuk Supabase, `analysis_records`, dan Neon pada cuplikan kode deploy. Belum ada handler senama di checkout. Ambil kode deploy lengkap dan inventaris dependensi analytics Neon sebelum memindahkannya. |
| `archiver` | Membaca `retention_days`, menyalin QC lama ke `analysis_records_archive`, lalu menghapus data live. Handler Express ada. Jadwalkan lokal sesudah histori, replikasi, delete scope, dan restore diverifikasi. |
| `backup-config` | Salin konfigurasi ke target backup. Handler Express ada. |
| `backup-data` | Salin data domain/QC ke target backup. Handler Express ada. |
| `export-backup` | Ekspor backup pada level aplikasi. Handler Express ada. Gunakan logical dump terpisah untuk snapshot migrasi. |
| `export-daily-report` | Ekspor harian melalui jalur Google Sheets. Dispatcher REST hanya memberi petunjuk ke `/api/reports/export-daily`, yang saat ini mengembalikan tanggal dan jumlah record. |
| `export-to-sheets` | Ekspor Sheets yang dipanggil job harian aktif. Port ke worker lokal atau ganti penerima dengan CSV/XLSX lokal sesuai kebutuhan operasi. |
| `get-db-stats` | Statistik database. Handler Express ada. |
| `import-backup` | Impor backup aplikasi. Handler Express ada. Uji restore dan otorisasi secara terpisah. |
| `import-labhar` | Ingest QA workbook ke `lab_results`. `/api/import-labhar` ada dengan kontrak payload/respons yang perlu disamakan dengan UI. |
| `ncqr-auto-detect` | Deteksi QC terhadap rule NCQR dan pencatatan insiden. REST menyediakan pengelolaan NCQR, tetapi belum memiliki handler/worker deteksi otomatis yang sepadan. |
| `form_qc_archiever` | Nama tampil **`read-archive`** pada dashboard. Kode deploy merujuk `analysis_records_archive` dan Neon. Repo mempunyai direktori `read-archive` serta handler REST `read-archive`. Cocokkan caller berbasis slug dan hasil baca histori. |
| `read-backup` | Baca data backup dari target replikasi. Handler Express ada. |
| `replicator` | Salin data ke Neon dan catat status sinkronisasi. Handler Express ada. Pindahkan target ke DB backup lokal yang terpisah. |
| `restore-config` | Pulihkan konfigurasi. Handler Express ada. |
| `restore-data` | Pulihkan data. Handler Express ada. |
| `send-hourly-report` | Laporan hourly ke WuzAPI/WhatsApp. Endpoint REST `/api/reports/hourly/send-whatsapp` tersedia. |
| `set-google-token` | Simpan sambungan OAuth untuk ekspor Google. Adapter settings REST masih placeholder. Jika dipertahankan, kelola credential di backend dan otorisasi ulang. |
| `smart-assistant` | Gateway, otorisasi, baca QC, store dan provider model. Express `/api/smart-assistant/*` tersedia. Validasi deployment, role dan koneksi model. |
| `smart-assistant-probe` | Probe kemampuan provider. Handler Express ada. |
| `smart-assistant-runtime-check` | Diagnostik boundary runtime. Gunakan pemeriksaan yang setara pada proses lokal. Endpoint dispatcher senama tidak terlihat. |
| `sync-powerbi` | Ingest semantic model ke `lab_results`. Express memiliki handler dan interval opsional `POWERBI_SYNC_INTERVAL_MINUTES`. Uji kolom, deduplikasi, waktu dan kesegaran. |

`wuzapi-webhook` ada di repo dan tidak muncul di daftar 22 deployment. Periksa konfigurasi callback WuzAPI yang benar-benar digunakan. Skrip LIMS (`sync_lims.py`, `LIMSSync.bas`, `sync_parameters.py`) juga memuat jalur Supabase dan perlu dipindahkan ke endpoint ingest lokal atau ke proses lokal dengan grant khusus. [Laporan REST](../server/src/routes/reports.ts) · [Domain REST](../server/src/routes/domains.ts) · [Kode live `analytic_sync`](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/functions/analytic_sync/code) · [Kode live `form_qc_archiever`](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/functions/form_qc_archiever/code)

### Cron produksi

| Job | Jadwal tersimpan | WITA | Target | Status toggle |
|---|---|---|---|---|
| `archive-old-records-job` | `30 16 * * *` | 00:30 | `archiver` | Aktif |
| `daily-google-sheets-export-job` | `40 16 * * *` | 00:40 | `export-to-sheets` | Aktif |
| `sync-powerbi-daily` | `0 */2 * * *` | Tiap dua jam pada menit 00 | `sync-powerbi` | Aktif |
| `backup-sync-daily` | `0 19 * * *` | 03:00 | `replicator` | Aktif |
| `analytic-sync-hourly` | `30 * * * *` | Tiap jam pada menit 30 | `analytic_sync` | Aktif |
| `ncqr-auto-detect-hourly` | `5 * * * *` | Tiap jam pada menit 05 | `ncqr-auto-detect` | Aktif |
| `Ekspor_Rerata_Daily` | `0 0 * * *` | 08:00 | `export-daily-report` | Nonaktif |
| `export-daily-report-init` | `22 17 * * *` | 01:22 | `export-daily-report` | Nonaktif |
| `daily-report-export` | `32 18 * * *` | 02:32 | `export-daily-report` | Nonaktif |
| `lims_hourly_report` | `* * * * *` | Tiap menit | `send-hourly-report` | Nonaktif |

Gunakan satu scheduler lokal dengan timezone eksplisit dan lock/idempotency per job. Timestamp run sukses di dashboard membuktikan status job Cron yang ditampilkan. Job HTTP tetap perlu bukti hasil di Edge/log bisnis, misalnya jumlah baris QA yang masuk atau laporan yang terkirim. [Cron produksi](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/integrations/cron/jobs) · [Entry server](../server/src/index.ts)

## 5. Server lokal dan celah yang wajib ditutup

```mermaid
flowchart LR
    Browser[Browser LAN] --> Proxy[Nginx dan SPA Vite]
    Proxy -->|/api| App[Express dan adapter REST]
    App -->|login dan otorisasi| LocalAuth[Auth lokal dan profil]
    LocalAuth --> PG[(PostgreSQL lokal)]
    App -->|query domain dan audit| PG
    App -->|evidence dan histori| SA[Schema Smart Assistant]
    SA --> PG
    Scheduler[Scheduler lokal] --> Worker[Worker ingest, ekspor, backup dan NCQR]
    Worker --> PG
    Worker --> Archive[(Arsip dan target backup lokal)]
    App -->|baca histori| Archive
    PG -->|snapshot logical| Backup[Backup terenkripsi di media terpisah]
    Worker -. jika integrasi dipertahankan .-> Ext[Power BI, Sheets dan WuzAPI]
    App -. jika dipertahankan .-> IdP[IdP dan model eksternal]
```

| Area | Bukti dan pekerjaan |
|---|---|
| Routing Express | `/api/health`, `/auth`, organisasi/sampel/parameter, `/records` dan validasi, `/users`, `/system`, `/reports`, `/functions`, shift, NCQR, Evaluasi Mutu Semen, PSD dan Assistant tersedia di kode. Guard metode dari router organisasi terpasang pada prefix `/api` sebelum router lain. Pada alur Express normal, ini perlu diperiksa untuk POST operator/analis dan pemanggil otomasi. Luluskan uji per operasi dan scope sebelum impor riil. |
| Bootstrap `public` | `init.sql` mendeklarasikan 67 tabel. Nama sumber `dim_parameters`, `lab_qa_test_pq`, `ncqr_escalation_log` tidak ada persis di bootstrap. Bootstrap memiliki `users` dan `ncqr_escalation_logs`. Putuskan mapping singular → plural dan buat keputusan eksplisit untuk dua tabel QA/dimensi. |
| Importer `public` | Importer mendaftarkan 63 nama. Hanya 53 nama yang cocok sekaligus dengan produksi dan bootstrap. 15 tabel produksi tidak disebut persis, termasuk audit/login/log, NCQR, QA/dimensi dan QAF. RPC dan view harus melalui migrasi skema. |
| NCQR dan QAF | `ncqr_configs`/`ncqr_action_logs` di importer tidak cocok dengan `ncqr_config`/`ncqr_escalation_log` produksi. QAF produksi memakai `qaf_unit_samples`, `qaf_production_tonnage`, `qaf_monthly_cache`, sementara importer mencari `qaf_unit_sample_mappings`, `qaf_tonnage_data`, `qaf_report_cache`. |
| Smart Assistant | Importer mencari empat nama dengan prefiks `smart_assistant_` untuk `request_claims`, `usage_daily`, `provider_leases`, `source_manifests`, yang merupakan nama tabel produksi tanpa prefiks tersebut. Urutan daftar juga menempatkan `smart_assistant_messages` sebelum `smart_assistant_runs`. Verifikasi seluruh FK, profile refs, histori, lease aktif saat migrasi, dan kontrak runtime setelah restore. |
| Keutuhan impor | Importer memuat tabel terpisah, memakai upsert, dan dapat melewati row saat gagal. Perhitungan count sesudahnya tidak cukup mendeteksi row yang salah atau ketidakkonsistenan antar-tabel. Gunakan satu snapshot yang konsisten, staging terisolasi, perbandingan isi, dan kegagalan yang menghentikan cutover. |
| Data dingin dan analitik | Arsip/backup Neon perlu dump terpisah. Peta kode Neon juga memuat `analysis_measurements`, `dim_parameters`, dan `mv_hourly_stats`. Validasi database Neon sebenarnya, hitung rentang waktu dan overlap hot/cold, lalu arahkan klien archive/backup ke lokal. Handler REST dapat jatuh kembali ke pool utama jika target backup belum disetel. |
| Dependensi Supabase di runtime | Audit URL dan caller pada bundle/UI, layanan browser, cron, ingest, callback, worker dan proxy. Konfigurasi REST menonaktifkan inisialisasi Supabase client, sehingga pemanggilan langsung warisan perlu dipindah atau dipastikan hanya berjalan di mode Supabase. Untuk syarat tanpa cloud, uji lalu lintas dengan akses ke hostname Supabase diblokir. |

Empat belas nama lokal lain yang tidak tercantum persis di importer mencakup `users` yang dibawa lewat jalur Auth khusus, dan keluarga NCQR/QAF/log yang perlu masuk manifest. Untuk produksi, daftar 15 selisih persis adalah `abnormality_logs`, `dim_parameters`, `export_run_locks`, `lab_qa_test_pq`, `ncqr_config`, `ncqr_escalation_log`, `ncqr_incident_details`, `ncqr_parameters`, `ncqr_user_assignments`, `qaf_monthly_cache`, `qaf_production_tonnage`, `qaf_unit_samples`, `security_audit_logs`, `user_login_history`, `wuzapi_webhook_logs`. Putuskan secara eksplisit tabel yang diimpor, dibangun ulang sebagai cache, atau dimulai kosong karena memuat lock operasional. [Migrator](../scripts/migrate-supabase-to-local.ts) · [Bootstrap](../server/src/db/init.sql) · [Backend API](../server/src/index.ts) · [Skrip view Neon](../scripts/setup_neon_views.py)

### Pilihan implementasi dan urutan migrasi

**Express + PostgreSQL** adalah target yang diusulkan karena adapter, route, dan schema dasar sudah tersedia di repo. **Supabase self-hosted** dapat menjadi jembatan sementara bila kompatibilitas Auth/PostgREST dibutuhkan untuk restore awal atau jadwal cutover singkat. Pendekatan kedua masih perlu port/redeploy Edge, konfigurasi Auth dan scheduler, serta pemindahan objek Storage jika ada. Cocokkan versi DB dan extension sebelum restore agar dump dapat dimuat di lingkungan terisolasi. [Panduan restore Supabase self-hosted](https://supabase.com/docs/guides/self-hosting/restore-from-platform) · [PostgreSQL `pg_dump`](https://www.postgresql.org/docs/current/app-pgdump.html)

```mermaid
flowchart LR
    C[Metadata dan snapshot Supabase] --> B[Dump terenkripsi dan manifest]
    N[Snapshot Neon] --> B
    B --> Stage[Restore ke staging terisolasi]
    Stage --> X[Transform akun, schema dan FK]
    X --> T[Uji data, HTTP, RBAC dan job]
    T --> F[Freeze write lama dan transfer final]
    F --> Switch[Alihkan LAN, ingest dan scheduler]
    Switch --> V[Rekonsiliasi dan simpan baseline rollback]
```

1. **Preflight.** Tetapkan host target dan origin LAN. Inventaris versi, extension, PK/FK, policy/grant, trigger, function, sequence, row estimate dan ukuran, jadwal, jalur Neon, perlakuan tiap tabel, serta kebutuhan login Google/SMTP. Hasilkan manifest dengan pemilik dan tindakan per objek. Simpan manifest bebas secret.
2. **Snapshot sumber.** Gunakan koneksi ekspor baca yang disetujui, TLS terverifikasi, dan satu snapshot logis yang konsisten untuk schema/data dalam setiap database. Susun dump aplikasi `public` dan `smart_assistant`, metadata Auth yang dibutuhkan untuk mapping, serta dump Neon terpisah. Cadangkan data, role/policy dan schema untuk reproduksi sumber sesuai cakupan yang diizinkan. Simpan checksum, waktu snapshot, skema, dan versi alat. Untuk data yang disimpan melalui Storage, pindahkan file terpisah jika ditemukan bucket pada preflight. [Panduan backup Supabase](https://supabase.com/docs/guides/platform/backups) · [Referensi `pg_dump`](https://www.postgresql.org/docs/current/app-pgdump.html)
3. **Restore rehearsal.** Muat dump ke staging yang terisolasi dan tanpa akses ke tujuan eksternal. Bangun schema aplikasi lokal yang sesuai. Impor akun/identitas dan master lebih dulu, lalu QC/QA, config, shift, NCQR, PSD, histori dan audit, lalu Assistant sesuai urutan FK. Tangani relasi PSD self-reference di dalam transaksi. Periksa sequence setelah data masuk. Terapkan perubahan nama dan tipe lewat mapping terversi. Aktifkan trigger/jadwal yang diperlukan setelah restore dan uji masing-masing.
4. **Gate penerimaan.** Bandingkan row count, key set/anti-join, checksum representatif, rentang tanggal, FK orphan, sequence, role dan scope, termasuk user historis yang punya referensi. Jalankan browser LAN untuk login, pemilihan shift, input/validasi QC, laporan, QA/NCQR, Evaluasi Mutu Semen (target, maturity, changeover, lag XRD, PSD), dan Assistant sesuai cakupan. Uji archive read serta backup → restore ke database kosong. Buktikan tidak ada panggilan Supabase dari jalur lokal dan uji negasi lintas plant/role.
5. **Cutover.** Bekukan writer pada window yang disetujui, termasuk ingest, cron, dan penghapusan retensi. Ambil snapshot final atau delta yang mencakup perubahan dan penghapusan. Rekonsiliasi ulang, alihkan akses browser dan writer ke lokal, dan aktifkan scheduler satu kali. Pembuktian setara dilakukan per job sebelum menjadwalkan operasi yang bisa menghapus data.
6. **Rollback.** Pertahankan koneksi lama sebagai jalur pemulihan selama window. Catat checkpoint cutover dan semua write yang masuk ke lokal setelahnya. Jika rollback diperlukan, hentikan penulisan lokal, rekonsiliasi write baru, lalu pulihkan jalur sumber dengan scheduler tunggal. Penghapusan/penghentian Supabase dilakukan setelah persetujuan dan bukti restore lokal.

## 6. Preflight konsolidasi tabel

Produksi `form_qc`, 27 November 2026 WITA sekitar 17:40–17:45. Supabase MCP dikunci ke proyek dalam mode baca-saja dan PostgreSQL mengembalikan `transaction_read_only = on`. Angka berasal dari `SELECT` agregat dan metadata katalog. Cakupan histori QC adalah `public.analysis_records` di Supabase. Uji backfill dan perilaku aplikasi memerlukan restore lokal.

| Kandidat | Hasil produksi | Implikasi untuk desain lokal |
|---|---|---|
| Master tujuan silo/dust | 6 silo dan 3 dust. UUID, nama per jenis, dan tipe silo lolos cek. Seluruh 20.579 referensi silo dan 8.978 referensi dust cocok dengan teks persis. Semua referensi silo cocok dengan tipe dari kategori sampel. | Kandidat penggabungan pertama. Bawa UUID, jenis tujuan, status, urutan, dan label yang tersimpan dalam histori. |
| Parameter dan konfigurasi sampel kontrol | 137 parameter, 70 konfigurasi dengan pasangan persis 1:1, dan 67 parameter tanpa konfigurasi. Duplikat, pasangan ambigu, dan orphan bernilai nol. Ada 28 konfigurasi dengan `target_value`, 10 dengan batas sumbu eksplisit, dan 3 dengan `show_in_report = false`. | Kandidat penggabungan kedua. Pertahankan konfigurasi opsional, selaraskan perilaku reset, dan bawa kolom produksi `target_value`, `chart_min`, `chart_max`, dan `show_in_report`. |
| Tabel legacy | `user_shift_assignments`, `abnormality_logs`, dan `lab_qa_test_pq` berisi 0 baris. Katalog tidak menemukan FK masuk, view dependen, atau publication pada ketiganya. Dari 334 sesi shift dalam 30 hari, semuanya manual. Jadwal regu terakhir bertanggal 26 April 2026. | Arus shift manual perlu tetap lolos uji. Hentikan pemanggilan fallback REST dan cek pemakai eksternal sebelum memensiunkan tabel legacy di lokal. |
| Cache QAF | 468 baris cache, 392 dengan `total_count > 0`. Semua baris berisi hasil memiliki record live pada sampel/bulan yang sesuai. Hitung ulang dengan target saat ini pada batas bulan WITA menghasilkan 379 baris dengan `total_count` dan `meet_count` sama. Ada 89 selisih pada April, Agustus, dan November. Setelah mengecualikan record yang dibuat sesudah `calculated_at`, 85 dari 89 kembali cocok. | Simpan cache saat migrasi. Bukti menunjukkan data susulan menjelaskan sebagian besar perbedaan. Empat kasus masih terbuka dan snapshot arsip Neon belum ikut dibandingkan. |
| Mapping QA dan sampel | Dari 11 nama unit QA, 10 cocok persis dengan nama master sampel. `CM 3 OPC` tidak punya pasangan nama master aktif, termasuk setelah trim dan normalisasi huruf. Dari 12 profil Evaluasi Mutu yang efektif, 10 punya pasangan `qa_unit`; `CM 2 SPK` dan `CM 3 SPK` di Tonasa 23 belum punya unit QA yang cocok. Nama aktif `CKD/Dust` muncul di Tonasa 4 dan Tonasa 5. | Gunakan ID sampel dan scope plant untuk kontrak join lintas sumber. Alias dua profil QA memerlukan validasi otoritas data. |
| Target mutu | 160 target QC kategori standard, 40 target QAF aktif, dan 5 target Evaluasi Mutu approved yang efektif. QC dan QAF berbagi 36 kombinasi sampel × kode setelah trim dan normalisasi huruf. Delapan pasangan memiliki batas min/max berbeda. Target Evaluasi Mutu tidak berbagi key yang cocok langsung dengan QC atau QAF dengan metode ini. | Rekonsiliasi arti parameter dan spesifikasi per domain sebelum konsolidasi sumber target. Persamaan teks kode hanya dipakai sebagai cek awal. |
| Log operasi | 7.167 log backup, 6 log ekspor, 0 log restore, dan 26 baris lock ekspor. Metadata restore mencakup `source`, `snapshot_id`, dan `restored_by`. Lock berbentuk `plant_id`, `target_date`, `phase`, dan `started_at`. | Tampilan riwayat operasi bersama dapat diuji lebih dulu. Model penyimpanan perlu mempertahankan atribusi restore serta semantik lock scheduler. |
| Dimensi parameter | 885 baris `dim_parameters`, semuanya punya ID parameter sumber unik. Ada 890 parameter operasional. Dimensi juga mempunyai `spec_min`, `spec_max`, `criticality_level`, dan `description`. | Penggantian dengan view bergantung pada asal metadata tambahan dan cara analitik Neon menggunakannya. |

Katalog juga tidak menemukan FK masuk, view dependen, atau publication pada keempat tabel dari dua kandidat penggabungan pertama. Pemanggil di API, impor/ekspor, dan integrasi di luar database tetap perlu diuji. [Katalog produksi](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/database/tables) · [Perhitungan QAF](../services/api/qafReport.ts#L189) · [Fallback shift REST](../server/src/routes/auth.ts#L176) · [Kontrak Evaluasi Mutu Semen](../cement_eval_implementation_plan.md#10-model-konfigurasi-dan-database)
