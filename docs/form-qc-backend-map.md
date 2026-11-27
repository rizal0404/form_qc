# Peta backend Form QC

Snapshot kode workspace pada 27 November 2026, branch `feat/local-postgres-migration`, HEAD `d2ecc5d3`, termasuk implementasi lokal yang sedang dikerjakan. Peta route, fungsi, dan tabel bersumber dari kode serta SQL lokal. Status deployment, grant, versi fungsi, dan jadwal produksi perlu dibaca dari layanan pemiliknya. Untuk alur layar dan state client, lihat [peta frontend](form-qc-frontend-map.md).

## Runtime dan jalur akses

```mermaid
flowchart LR
    UI["Browser dan adapter API"] --> S["Supabase Auth dan Data API"]
    UI --> E["Supabase Edge Functions"]
    UI --> R["Express /api"]
    S --> P["Supabase Postgres → grants, RLS, RPC"]
    E --> P
    R --> L["Postgres melalui driver pg"]
    E --> I["Power BI, Google Sheets, WuzAPI, Neon"]
    R --> I
    E --> A["Gateway Smart Assistant"]
    R --> A
    A --> Q["Authorizer, pembaca QC, penyimpan Assistant"]
```

| Batas | Pemilik dan tanggung jawab |
|---|---|
| REST | [server/src/index.ts](../server/src/index.ts) memasang parser, health check, route, dan error handler. Gateway Smart Assistant dipasang sebelum CORS/parser REST umum untuk memakai boundary sendiri. [Koneksi Postgres](../server/src/config/database.ts) menyediakan pool dan helper query. |
| Direct Supabase | [Adapter Supabase](../services/providers/supabase/index.ts) memakai Supabase Auth, PostgREST, RPC, dan functions. Service browser berada di [services/api](../services/api). Akses efektif ditentukan oleh role database, grant, RLS, serta kode RPC atau Edge. |
| Bootstrap dan migrasi | [Bootstrap REST](../server/src/db/init.sql), [bootstrap Assistant](../server/src/db/init_smart_assistant.sql), [runner schema lokal](../server/src/db/migrate.ts), dan [migrasi Supabase](../supabase/migrations) merupakan jalur schema yang berbeda. Gunakan [Compose](../docker-compose.yml) dan [migrator data](../scripts/migrate-supabase-to-local.ts) untuk menelusuri operasi lokal. Validasi database baru dan database existing secara terpisah. |
| Integrasi | [Edge Functions](../supabase/functions) dan [dispatcher REST](../server/src/routes/functions.ts) sama-sama punya beberapa operasi eksternal. Cocokkan nama operasi, identitas pemanggil, write target, idempotensi, dan error sebelum memindahkan implementasi. |

## Router REST dan workflow

Semua path di tabel memakai prefix `/api`. Pada workspace, router organisasi dipasang sebelum router samples, records, users, reports, functions, dan domains. Guard `router.use(requireRoleForMethods(...))` pada router organisasi berjalan untuk setiap request yang masuk ke router tersebut, sebelum Express mencari handler yang path-nya cocok. Akibatnya operator dan analyst ditolak pada `POST /api/records` dan pembacaan record berbasis POST, walaupun handler atau UI mengizinkan peran tersebut. Hal yang sama perlu diperhitungkan pada pemanggil otomasi dan pengecualian di router berikutnya. Batasi middleware pada prefix atau handler pemiliknya, lalu uji melalui aplikasi Express lengkap. [Urutan mount](../server/src/index.ts#L87) · [Guard organisasi](../server/src/routes/organization.ts#L28) · [Filter metode](../server/src/middleware/auth.ts#L285)

| Route atau keluarga | Alur backend dan batas data |
|---|---|
| `/health`, `/auth/*` | Health check. Auth local memverifikasi password dengan bcrypt, membuat JWT, memetakan profil, dan membuka konteks shift. Lihat login, profil, shift setup, shift session, dan password sebagai operasi berbeda. [Entry](../server/src/index.ts#L82) · [Auth](../server/src/routes/auth.ts) |
| `/plants`, `/units`, `/sub-units`, `/org/*`, `/shift-crew*` | Master dan hierarki plant sampai sub-unit, operator, shift, crew, jadwal, dan override. Router organisasi dan crew memiliki pembatas metode mutasi. [Organisasi](../server/src/routes/organization.ts) · [Shift crew](../server/src/routes/shiftCrew.ts) |
| `/samples`, `/parameters`, `/templates` | Definisi sampel, parameter analitik, template, dan operasi bulk. Perubahan master memengaruhi pilihan, kalkulasi, serta label hasil lintas fitur. [Samples](../server/src/routes/samples.ts) |
| `/records`, `/records/{recent,by-date-range,aggregated}`, `/validations/*` | Simpan hasil mengikat sample scope. Rekaman dibaca melalui lookup, filter rentang, atau agregasi. Validasi mengubah status dan attribution. Beberapa handler baca record menunjukkan `requireAuth` tanpa `requireSampleAccess` di deklarasinya, sehingga parity containment perlu dicek pada query yang dijalankan. [Records](../server/src/routes/records.ts) · [Validasi](../server/src/routes/users.ts#L90) |
| `/reports/{hourly,executive,cement,...}`, `/lab-comparison/*` | Template dan penerima hourly, ekspor, konfigurasi dan catatan eksekutif, konfigurasi semen, dan akses QA/QC. Jalur legacy juga menggunakan service QAF, QISI, moisture, dan report spesifik di frontend. [Reports](../server/src/routes/reports.ts) · [Domains](../server/src/routes/domains.ts) |
| `/cement-evaluation`, `/cement-evaluation/{config,targets}/:sampleId` | Baca profil dan pengaturan, ambil sumber berdasarkan scope dan rentang UTC, evaluasi di engine, dan kembalikan row harian. Guard read memeriksa izin modul dan sampel. Perubahan config/target punya jalur tersendiri. [Route](../server/src/routes/cementEvaluation.ts) · [Repository](../server/src/services/cementEvaluation.ts) · [Engine](../server/src/services/cementEvaluationEngine.ts) |
| `/psd-cements-analysis`, `/parameters` di bawah route PSD, `/import/{dry-run,commit}` di bawah route PSD | Catalog dan report terfilter, review payload, lalu commit transaksi. Shared parser/manifest menjaga kontrak impor. Mode direct memakai RPC commit. Quality Link standalone membaca QA untuk produk dan tanggal yang sama. [Route](../server/src/routes/psdCementAnalysis.ts) · [Service](../server/src/services/psdCementAnalysis.ts) · [Direct adapter](../services/api/psdCementAnalysis.ts) |
| `/control-samples/*`, `/silo/*`, `/moisture/*`, `/quality-targets/*`, `/ncqr/*`, abnormality | Router domain menampung beberapa fitur. NCQR memisahkan daftar/detail, respons/verifikasi, parameter, assignment, dan config. Baca daftar pengecualian metode mutasi sebelum memecah router. [Domains](../server/src/routes/domains.ts) |
| `/users/*`, `/system/*` | Manajemen role, access rules, password dan lifecycle, serta setting waktu, status entry, housekeeping, log, backup, dan statistik. Pembacaan profil sendiri dan operasi admin memakai guard berbeda. [Users](../server/src/routes/users.ts) · [System](../server/src/routes/system.ts) |
| `/functions/:name`, `/smart-assistant/*` | Dispatcher integrasi umum memakai `optionalAuth` pada entry dan pemeriksaan khusus per handler. Gateway Assistant memakai boundary tersendiri dan membagi identitas, authorization, orkestrasi, data QC, dan penyimpanan. [Dispatcher](../server/src/routes/functions.ts#L1339) · [Gateway Express](../server/src/routes/smartAssistant.ts) · [Gateway shared](../shared/smartAssistant/gateway.ts) |

## Autentikasi dan RBAC backend

| Checkpoint | REST | Direct Supabase dan Edge |
|---|---|---|
| Identitas | `/auth/login` membaca akun lokal dan menandatangani JWT. `requireAuth` memverifikasi bearer dan mengikat identitas ke request. | Supabase Auth menerbitkan sesi. `auth.uid()` memberi identitas ke policy/RPC. Jalur tertentu memeriksa `getSession` dan `getUser` serta memastikan keduanya menunjuk user yang sama. |
| Role dan izin aksi | `requireRole`, `requirePermission`, `requireSelfOrRole`, dan `requireRoleForMethods` membaca aturan profil untuk operasi yang memakainya. Cakupan tiap module berbeda. | Kombinasi grant, RLS, dan helper SQL. Banyak Edge Function memakai `requirePrivilegedAccess`, yang memisahkan user ber-role dan identitas otomasi yang memang diterima oleh operasi tersebut. |
| Scope data | Helper generik `requireSampleAccess` meloloskan admin dan manager sebelum lookup sampel. Untuk role lain yang diterima, helper melihat plant dan kategori. Aturan plant yang hilang melewati filter plant, sedangkan array plant kosong menolak plant spesifik. Route domain dapat menambah guard sendiri. | Policy pada tabel sumber dan helper khusus seperti `can_access_cement_evaluation_sample` dan `can_access_psd_cement_sample`. View dan `SECURITY DEFINER` perlu diperiksa pada boundary masing-masing. |
| Mutasi istimewa | Gunakan guard aksi, target scope, transaksi, dan audit. Policy PostgreSQL Supabase perlu dibandingkan dengan guard REST karena koneksi dan identitas berbeda. | Target evaluasi dan commit PSD punya RPC transactional. Jalur restore melakukan check admin tersendiri. Tinjau caller, effective grants, attribution, kolom yang boleh ditulis, dan rollback. |
| Smart Assistant | Gateway memakai identitas REST yang sesuai runtime dan authorization terkini. | Gateway memakai identitas Supabase dan authorization terkini, dengan principal terpisah untuk authorizer, pembaca QC, dan penulis store. Status aktif, versi izin, scope, dan aksi/fitur diperiksa di boundary Assistant. |

Lokasi sumbernya ada di [middleware REST](../server/src/middleware/auth.ts), [helper Edge](../supabase/functions/_shared/security.ts), [otorisasi Assistant](../shared/smartAssistant/authorization.ts), [bootstrap REST Assistant](../server/src/services/smartAssistant/restBootstrap.ts), [bootstrap Edge Assistant](../server/src/services/smartAssistant/edgeBootstrap.ts), dan [rencana RBAC](../rbac_implementation_plan.md). Status akun dan versioning grant yang sudah dipakai Assistant perlu diuji per endpoint legacy sebelum diasumsikan berlaku global.

## Fungsi, integrasi, dan penjadwalan

Nama berikut adalah direktori fungsi di repository. Gunakan [daftar Edge Functions](../supabase/functions) dan [switch dispatcher REST](../server/src/routes/functions.ts#L1339) untuk mencari implementasi. Nama deploy, versi, flag autentikasi gateway, dan scheduler aktif merupakan metadata lingkungan.

| Kelompok | Fungsi dan perpindahan data |
|---|---|
| QA dan Power BI | `sync-powerbi` mengambil data semantic model, menormalisasi, deduplikasi, dan upsert ke `lab_results`. REST memakai jalur SQL bulk sendiri dan dapat menjadwalkannya melalui `POWERBI_SYNC_INTERVAL_MINUTES`. Aktifnya scheduler per lingkungan perlu dikonfirmasi. [Edge](../supabase/functions/sync-powerbi/index.ts) · [REST](../server/src/routes/functions.ts#L173) · [Scheduler](../server/src/index.ts#L142) |
| Import QA dari workbook | Edge `import-labhar` menerima `rows`, menormalisasi hasil lab, dan melakukan upsert ke `lab_results`. Workspace REST juga memiliki `POST /api/import-labhar` di router domains, tetapi input dan responsnya berbeda dari kontrak UI. Pada snapshot GitHub `main` (`b3af58e7`) Data QA memanggil URL REST itu dan router Express di branch tersebut belum mendaftarkan handler impor. Offline Entry menulis ke `analysis_records` melalui jalur record terpisah. [Edge](../supabase/functions/import-labhar/index.ts) · [REST](../server/src/routes/domains.ts#L2178) · [Dua alur UI](form-qc-frontend-map.md) |
| Laporan eksternal | `send-hourly-report` → WuzAPI. `wuzapi-webhook` → penerima callback dan log. `export-daily-report` dan `export-to-sheets` → alur ekspor Google Sheets. `set-google-token` → penyediaan token untuk alur terkait. [Fungsi laporan](../supabase/functions) |
| NCQR | `ncqr-auto-detect` memeriksa record/aturan dan menghasilkan insiden. Migration cron memakai `pg_cron` dan `pg_net` untuk menjadwalkan pemanggilan. Respons dan verifikasi mempunyai jalur UI/API sendiri. [Deteksi](../supabase/functions/ncqr-auto-detect/index.ts) · [Migration jadwal](../supabase/migrations/20260529120000_schedule_ncqr_cron.sql) |
| Backup dan arsip | `backup-config`, `backup-data`, `replicator`, `archiver`, `read-backup`, `read-archive`, `export-backup`, `import-backup`, `restore-config`, `restore-data`, dan `get-db-stats`. Pisahkan replikasi/copy, read fallback, ekspor file, restore, dan penghapusan retensi saat mendesain ulang. Neon melayani jalur backup/arsip di kode. [Edge](../supabase/functions) · [REST](../server/src/routes/functions.ts) |
| Assistant | `smart-assistant` menjalankan gateway. `smart-assistant-probe` menguji kapabilitas, dan `smart-assistant-runtime-check` memeriksa boundary runtime. Gateway memakai reader QC dan penyimpanan tersendiri untuk percakapan, evidence, dan anggaran. [Edge gateway](../supabase/functions/smart-assistant/index.ts) · [Runtime](../server/src/services/smartAssistant/gatewayRuntime.ts) |

## Database dan kepemilikan data

```mermaid
erDiagram
    PLANTS ||--o{ UNITS : contains
    UNITS ||--o{ SUB_UNITS : contains
    SUB_UNITS o|--o{ SAMPLE_DEFINITIONS : groups
    SAMPLE_DEFINITIONS o|--o{ PARAMETERS : defines
    SAMPLE_DEFINITIONS o|--o{ ANALYSIS_RECORDS : measures
    PARAMETERS o|--o{ QUALITY_TARGETS : specifies
    SAMPLE_DEFINITIONS ||--o{ CEMENT_EVALUATION_PROFILES : evaluates
    CEMENT_EVALUATION_PROFILES ||--o{ CEMENT_EVALUATION_PARAMETER_MAP : maps
    SAMPLE_DEFINITIONS ||--o{ CEMENT_EVALUATION_TARGETS : targets
    SAMPLE_DEFINITIONS ||--o{ PSD_CEMENTS_ANALYSIS : identifies
    PSD_CEMENT_IMPORT_BATCHES ||--o{ PSD_CEMENTS_ANALYSIS : imports
```

Diagram menampilkan relasi inti pada schema bootstrap REST. QA memakai join aplikasi berbasis tanggal dan/atau nama unit atau produk sesuai workflow. Relasi QA tersebut perlu diperlakukan sebagai kontrak data yang rentan terhadap perubahan nama.

| Domain | Tabel, grain, dan aturan yang perlu dijaga |
|---|---|
| Identitas dan shift | `users` pada REST atau Supabase Auth pada mode hosted, lalu `user_profiles`, login history, security audit, assignment, session, crew, jadwal, dan override. Jaga referensi aktor ketika merancang lifecycle admin atau penghapusan akun. |
| QC operasional | `sample_definitions`, `parameters`, `parameter_templates`, `analysis_records`. Record merujuk sampel dan `scheduled_time`, membawa status/attribution, serta memisahkan JSONB `values`, `production_values`, dan `direction_values`. Pertahankan makna status, nilai nol, dan aturan hari produksi. |
| QA | `lab_results` bersifat long-form. Upsert mengacu pada `date × unit × parameter_uji`. View `distinct_lab_results_units` memasok daftar unit. Peta alias, satuan, tanggal hasil dan umur uji, serta ketergantungan pada nama sebelum memindahkan join. |
| Laporan dan kualitas | `quality_targets`, `correction_factors`, `cement_report_conf`, `qaf_*`, `executive_report_*`, `hourly_report_*`, `lims_hourly_recipients`. Tiap domain memiliki konfigurasi target yang perlu dipertahankan sesuai pemiliknya. |
| Evaluasi Mutu Semen | `cement_evaluation_profiles`, `cement_evaluation_parameter_map`, `cement_evaluation_targets`. Output on demand per tanggal produksi × sampel semen. Pertahankan periode efektif, maturity, kandidat lag XRD, dan PSD opsional. Target memakai `save_cement_evaluation_targets` di Supabase. |
| PSD | `psd_cement_import_batches` → `psd_cements_analysis`. Pertahankan provenance file, unique active business key, idempotensi, version/supersession, dan commit atomik `commit_psd_cement_import`. QA standalone dibaca terpisah dari nilai mentah workbook. |
| Sampel Kontrol dan insiden | `control_sample_*` untuk tipe, parameter, true value, konfigurasi, pengukuran. `abnormality_*` dan `analysis_abnormalities` untuk kejadian terkait QC. `ncqr_*` untuk config, rule, assignment, incident, detail, dan escalation. Periksa ejaan tabel pada masing-masing schema, termasuk perbedaan `ncqr_escalation_log` pada migration awal Supabase dan `ncqr_escalation_logs` pada bootstrap REST. |
| Operasi | `app_settings`, `backup_sync_logs`, `export_logs`, `export_run_locks`, `database_storage_history`, `restore_logs`, `restore_snapshots`. Setting waktu, retensi, dan locking memengaruhi beberapa domain. Jaga sanitasi konfigurasi dan audit mutasi. |
| Smart Assistant | Schema `smart_assistant` menyimpan config/audit, conversation/message/run, claim, kuota/lease, dan snapshot. Reader QC memakai akses terlingkup. Perintah store memisahkan data Assistant dari tabel operasional QC. |

Sumber schema dan kontrak per domain ada di [bootstrap REST](../server/src/db/init.sql), [migration Supabase](../supabase/migrations), [target RPC](../supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql), [migration PSD](../supabase/migrations/20260803160000_create_psd_cements_analysis.sql), dan [fondasi Assistant](../supabase/migrations/20261002120000_sa102_smart_assistant_database_foundation.sql).

## Urutan refactor backend

### Bukti deployment dan batas audit

- **Topologi lokal.** Compose root hanya mendefinisikan service `web`. Dockerfile root menyalin `dist/` yang sudah dibangun dan `nginx/nginx.conf` dengan fallback SPA. File alternatif `deploy/nginx.conf` memuat proxy `/api/` ke Express. Uji origin UI, base URL REST, dan resolusi upstream pada konfigurasi yang benar-benar digunakan. Ini penting untuk Data QA yang memakai URL relatif. [Compose](../docker-compose.yml) · [Dockerfile](../Dockerfile) · [Nginx image root](../nginx/nginx.conf) · [Konfigurasi proxy](../deploy/nginx.conf) · [Base URL REST](../services/providers/rest/httpClient.ts#L8)
- **RPC retensi dan view QA.** Advisor saat audit menandai eksekusi publik untuk `delete_old_records` dan sifat definer pada view unit QA. Migration repo memberi EXECUTE ke `authenticated` dan body SQL yang diperiksa tidak memiliki pemeriksaan role internal. Ini mendukung prioritas verifikasi P0 untuk RPC. Identitas pemanggil yang efektif, definisi yang sedang berjalan, dan dampak aktual masih memerlukan metadata grant/owner serta policy produksi. Simpan bukti inspeksi baca-saja dan gunakan data disposable untuk uji otorisasi. [Migration retensi](../supabase/migrations/20260106171200_convert_archiving_to_backup.sql#L75) · [View di bootstrap lokal](../server/src/db/init.sql#L827)
- **Pemulihan dan sinkronisasi.** Audit menunjukkan paket Free tanpa scheduled project backup, arsip Neon terdeteksi, dan fungsi Power BI terpasang. Kemampuan restore memerlukan bukti pemulihan terisolasi. Kesegaran QA memerlukan waktu run terakhir yang berhasil, periode sumber, dan rekonsiliasi jumlah hasil per unit/parameter. Keberadaan fungsi atau angka kesehatan proyek saja belum mengukur keduanya.
- **Baseline pengujian.** Pada audit sebelumnya, `main` lulus build frontend/server dan 97 tes dengan dependensi root serta server. Di workspace, tes mencatat 519 lulus dan 1 dilewati, build frontend gagal pada impor `restFetch`, dan typecheck server gagal pada `import.meta`. SHA artefak Vercel aktif belum terhubung ke kedua baseline tersebut. Jumlah advisori npm adalah hasil pemindaian lockfile saat audit. Keterjangkauan dependensi terdampak dalam bundle atau runtime produksi memerlukan pemeriksaan tersendiri.

### Pekerjaan pengembangan

1. **Pastikan baseline bisa dirilis dan dipulihkan.** Selesaikan build TypeScript server di workspace, kaitkan artefak aktif dengan SHA dan versi schema/Edge, dan verifikasi prosedur restore di lingkungan terisolasi. [Build server](../server/scripts/build.mjs) · [tsconfig](../server/tsconfig.build.json)
2. **Mulai RBAC dari batas data.** Inventarisasi per operasi siapa yang boleh membaca, menulis, menyetujui, dan mengekspor pada scope mana. Prioritaskan baca record rentang/agregasi, view unit QA, dan RPC retensi. Bandingkan guard REST, grant/RLS Supabase, serta akses Edge. Siapkan tes negatif lintas plant, role rendah, akun nonaktif, akses yang baru dicabut, dan write tanpa izin. [Rencana containment](../rbac_implementation_plan.md#rbac-1--containment-akses-data-dan-scope)
3. **Pindahkan satu fitur melalui kontrak lengkap.** Untuk QC record, jaga alur metadata → save → validasi → agregasi → ekspor. Untuk PSD dan Evaluasi Semen, pertahankan kontrak yang sudah ada, termasuk atomicity, identitas sampel, date boundary, maturity, dan QA authority. Uji kedua adapter pada fixture yang sama. [Tes Evaluasi Semen](../tests/cementEvaluation) · [Tes PSD](../tests/psdCementAnalysis)
4. **Pecah router dan fungsi menurut use case.** Ambil contoh `domains.ts` atau dispatcher `functions.ts`. Rekam path lama, guard global dan pengecualian, respons, efek samping, serta retry sebelum memindahkannya. Pisahkan scheduler dari handler yang mengerjakan batch dan pertahankan audit/locking. [Tes Power BI](../tests/syncPowerbi) · [Tes Assistant](../tests/smartAssistant)
5. **Rekonsiliasi schema dan rollout.** Uji instalasi bersih, upgrade, rollback, dan perbedaan bootstrap/migration. Catat real migration history, grant/RLS, job aktif, serta bukti baca/tulis per lingkungan sebelum memberi status setara produksi. Ikuti kontrak maintenance modul saat mengubah source atau schema. [Aturan repository](../AGENTS.md) · [Rencana Evaluasi Mutu](../cement_eval_implementation_plan.md)
