# Rencana implementasi migrasi Form QC ke Supabase self-hosted

> [Status persiapan di worktree migrasi](../../supabase-self-hosted-operations.md)

> Status 27 November 2026 WITA — rencana siap ditinjau. Tahap implementasi menggunakan skill `executing-plans` atau `subagent-driven-development` dan menutup setiap tugas dengan bukti verifikasi.

**Tujuan.** Pindahkan database, Auth, Data API, Edge Functions, dan scheduler Form QC dari Supabase Cloud ke Supabase self-hosted dengan Docker Compose. Jalankan frontend dan backend di host Docker yang menyediakan akses localhost serta domain HTTPS melalui tunnel. Pindahkan pula arsip dan backup yang digunakan dari Neon agar operasi penyimpanan Form QC tersedia secara lokal.

**Arsitektur.** Pertahankan kontrak provider Supabase saat cutover. PostgreSQL, GoTrue, PostgREST, Edge Runtime, Realtime, Storage, dan gateway berjalan dalam stack Compose resmi. Penggabungan tabel merupakan rilis skema lokal tersendiri setelah migrasi dan operasi dasar stabil.

**Stack.** Docker Compose v2 atau yang lebih baru, paket resmi Supabase self-hosted, PostgreSQL 17, Supabase CLI dan klien PostgreSQL 17, reverse proxy Caddy, Cloudflare Tunnel, Vite, `pg_cron` dan `pg_net`.

**Dasar rencana.** Inventaris produksi, daftar fungsi dan Cron, serta preflight penggabungan dari peta Form QC. Usulan Express + PostgreSQL di peta sebelumnya merupakan alternatif arsitektur. Jalur yang dipilih untuk rencana ini memakai `VITE_API_PROVIDER=supabase`. [Peta migrasi dan bukti preflight](../../form-qc-supabase-to-local.md)

## 1. Baseline, cakupan, dan keputusan desain

| Area | Bukti dan implikasi |
|---|---|
| PostgreSQL Cloud | MCP baca-saja pada 27 November 2026 menunjukkan PostgreSQL **17.6**, ukuran database **118 MB**, timezone DB `UTC`, dan `cron.timezone=GMT`. Ukuran tersebut hanya untuk database Supabase yang diperiksa. Ukuran Neon, image, log, dan ruang pemulihan dihitung terpisah. |
| Skema | **68** tabel `public`, **9** tabel `smart_assistant`, dan view `distinct_lab_results_units` pada inventaris. Keutuhan UUID Auth, RLS, peran, FK, sequence, indeks, RPC dan trigger masuk gate restore. |
| Extension | Sumber memiliki `btree_gist`, `pg_cron`, `pg_net`, `pg_stat_statements`, `pgcrypto`, `plpgsql`, `postgres_fdw`, `supabase_vault`, dan `uuid-ossp`. Periksa versi, namespace, grant, dan dependensi pada image target. |
| Fungsi dan jobs | Inventaris menunjukkan **22** slug Edge dan **10** job Cron, dengan **6** aktif. Status aktif sumber dipakai untuk menentukan pemilik jadwal dan urutan aktivasi target. |
| Storage | MCP melihat **0 bucket dan 0 object row**. Ulangi inspeksi pada final freeze. Jalur copy object tetap tersedia jika ada perubahan. |
| Host | Docker Engine dan Compose tersedia di workstation Windows untuk rehearsal via WSL2. Ada proyek Docker lain pada engine itu. Kandidat produksi adalah host Docker khusus dengan Linux atau Windows/WSL2. Publikasi aplikasi memakai domain HTTPS dan Cloudflare Tunnel. Gunakan host/VM atau engine terpisah untuk setiap stack Supabase yang berjalan bersamaan. Paket upstream memiliki `container_name` tetap, sehingga nama project Compose saja belum cukup untuk isolasi. |
| Versi stack | Kandidat rehearsal `self-hosted/v0.8.5`, yang memakai `supabase/postgres:17.6.1.136` pada Compose yang diperiksa. Catat commit upstream, versi CLI dan digest image setelah tes kompatibilitas. Gunakan kombinasi yang sama untuk final restore. CLI yang diperiksa di workstation adalah `2.62.10` dengan `--db-url`; dokumentasi CLI yang lebih baru memakai `--remote`. |

Saran awal vendor untuk stack lengkap adalah 4 core, RAM 8 GB, dan SSD 80 GB. Ukur konsumsi bersamaan saat restore, ingest Power BI, dan Edge Functions. Window henti ditetapkan dari durasi rehearsal final beserta waktu verifikasi dan cadangan untuk rollback. [Instalasi Docker Supabase](https://supabase.com/docs/guides/self-hosting/docker) · [Rilis upstream yang diperiksa](https://github.com/supabase/supabase/releases/tag/self-hosted%2Fv0.8.5) · [Compose rilis](https://github.com/supabase/supabase/blob/self-hosted/v0.8.5/docker/docker-compose.yml) · [PostgreSQL 17 pada self-hosted](https://supabase.com/docs/guides/self-hosting/postgres-upgrade-17)

### Kendala global

- Inspeksi produksi memakai Supabase MCP baca-saja. Ekspor riil memakai koneksi PostgreSQL langsung atau *session pooler* dengan TLS terverifikasi dan izin ekspor yang mencakup data terscope termasuk Auth. Uji kelengkapan ekspor terhadap manifest. Aktivasi freeze atau perubahan remote dilakukan pada window yang diotorisasi sesuai `AGENTS.md`.
- Secret, DSN, hash password, isi Vault, token, dan dump disimpan melalui jalur operator yang aksesnya terbatas. Artefak data terenkripsi berada di luar repo. Manifest dan log kerja hanya memuat metadata dan hasil agregat. Target mempunyai signing keys, API keys, password DB, dan secret runtime sendiri.
- Rehearsal memakai volume baru, kredensial uji, dan egress yang dibatasi. Jalankan restore dengan job berhenti dan SMS, WhatsApp, Google Sheets, email, dan provider produksi terisolasi. Bukti kelengkapan data dihasilkan sebelum membuat atau mengubah fixture di target.
- Acuan DDL baseline adalah snapshot Cloud yang diperiksa. Simpan histori migrasi repo untuk audit. DDL Cloud dan penyesuaian self-hosted direkonsiliasi sebelum restore. Bootstrap Express dan importer `scripts/migrate-supabase-to-local.ts` menargetkan struktur berbeda dari self-hosted Supabase.
- Selama cutover hanya satu sisi menerima write pengguna dan write otomatis. Pertahankan UUID, histori, dan fungsi aplikasi. Pemadaman Cloud permanen menunggu validasi pemulihan dan otorisasi terpisah.
- Google OAuth, SMTP, Power BI, Google Sheets, WuzAPI, dan provider AI tetap memiliki endpoint eksternal sesuai kebutuhan bisnis. Atur tujuan dan akses keluar per integrasi. DB aktif, Auth, runtime aplikasi, scheduler, dan arsip Form QC berjalan lokal.

### Fokus review sebelum eksekusi

| Kondisi yang perlu diuji | Pemilik tes |
|---|---|
| Perbedaan versi Auth/Storage membuat `COPY` gagal atau menciptakan UUID/identity yang keliru | M2, pemeriksaan daftar kolom `COPY` serta perbandingan akun, identity, profil dan referensi audit |
| Client lama, service role, cron, atau ingest masih menulis ke Cloud setelah freeze | M4 dan M5, simulasi freeze dan uji negatif lewat setiap jalur tulis |
| Edge memanggil endpoint Cloud, token lama, atau arsip Neon tanpa sengaja | M3 dan M4, trace egress dan uji job pada jaringan rehearsal |
| `archive`/`replicator` dianggap berhasil dari status HTTP sementara histori belum tersalin | M3 dan M4, rekonsiliasi business result dan simulasi kegagalan salin sebelum penghapusan |
| Merge mengubah nilai default chart, reset, atau referensi label historis | M6, diff kontrak API dan pengujian expand/backfill/rollback pada clone lokal |

## 2. Topologi target dan berkas kerja

```mermaid
flowchart LR
    External[Browser pengguna] -->|HTTPS domain aplikasi| CF[Cloudflare]
    CF --> Tunnel[Cloudflare Tunnel]
    Tunnel --> Proxy[Reverse proxy Caddy di Docker]
    Host[Browser pada host server] -->|localhost port| Proxy
    Proxy --> SPA[Vite SPA]
    Proxy -->|auth rest storage realtime functions| GW[Supabase API gateway]
    GW --> Auth[GoTrue]
    GW --> REST[PostgREST]
    GW --> Edge[Edge Runtime]
    GW --> Other[Storage dan Realtime]
    Auth --> DB[(PostgreSQL 17 Form QC)]
    REST --> DB
    Other --> DB
    Edge --> DB
    DB --> Jobs[pg_cron dan pg_net]
    Jobs -->|URL internal| GW
    Edge --> Cold[(Database arsip dan analitik lokal)]
    Edge -. integrasi yang disetujui .-> Ext[Power BI Sheets WuzAPI AI]
    DB --> Bkp[Backup terenkripsi di media terpisah]
    Cold --> Bkp
    DBA[Admin via VPN atau SSH] --> Studio[Studio privat]
```

### Jalur akses yang dipilih pada 29 November 2026 WITA

- **Dari host Docker.** Reverse proxy melayani aplikasi dan API melalui `http://localhost:<port>` dengan binding `127.0.0.1`. Windows dengan WSL2 dan Linux memakai topologi Compose yang sama. `localhost` pada perangkat lain menunjuk perangkat itu sendiri. Perangkat lain dapat memakai domain HTTPS yang sama dari dalam atau luar jaringan. Akses langsung melalui IP LAN dan DNS atau CA internal ditunda.
- **Dari jaringan lain.** Gunakan Cloudflare Tunnel bernama untuk domain kustom HTTPS. Nama `laphar-staging.qcst.my.id` adalah contoh untuk pilot. DNS `qcst.my.id` sudah didelegasikan ke nameserver Cloudflare pada saat diperiksa. Jika `cloudflared` berjalan sebagai container, arahkan origin ke nama service reverse proxy pada jaringan Docker privat. Jika berjalan sebagai service host, gunakan listener loopback. Konektor membuat koneksi keluar, sehingga origin tidak memerlukan publikasi port inbound di router. [Dokumentasi Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) · [Model koneksi Tunnel](https://developers.cloudflare.com/tunnel/concepts/)
- **Alternatif privat.** Tailscale Serve sesuai bila seluruh klien yang harus mengakses layanan bergabung ke tailnet. Tailscale Funnel dapat diakses publik dengan hostname `*.ts.net`. Domain kustom `qcst.my.id` memakai jalur Cloudflare dalam rencana ini. Tailscale atau SSH juga dapat dipakai untuk jalur admin privat. [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) · [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel)
- **Origin aplikasi.** Sajikan SPA dan jalur `/auth/v1/`, `/rest/v1/`, `/functions/v1/`, `/storage/v1/`, serta `/realtime/v1/` pada origin yang dipakai browser. Tambahkan mode frontend yang memakai origin browser supaya satu build dapat mengikuti localhost atau domain HTTPS. Pertahankan URL eksplisit untuk build Cloud. Proxy mempertahankan path, header `Host`, skema eksternal, dan upgrade WebSocket. Studio, Auth admin dan koneksi SQL hanya melalui jalur admin privat. [Konfigurasi reverse proxy Supabase](https://supabase.com/docs/guides/self-hosting/self-hosted-proxy-https)
- **URL Auth kanonik.** Pada target publik, isi `SITE_URL` dan `SUPABASE_PUBLIC_URL` dengan domain HTTPS aplikasi. Isi `API_EXTERNAL_URL` dengan domain tersebut ditambah `/auth/v1`. Daftarkan callback Google dan rute recovery dengan origin HTTPS yang tepat. Uji login password dari loopback secara terpisah, termasuk saat tunnel dihentikan. Edge dan Cron tetap memakai URL gateway internal.
- **Cutover dan rollback.** Pilot memakai hostname terpisah dan data fixture. Domain `laphar.qcst.my.id` tetap menuju deployment Cloud yang aktif sampai window cutover disetujui. Simpan pemetaan DNS awal dan tetapkan urutan pembalikan route dan writer. Penutupan tunnel pilot harus mempertahankan akses loopback.

| Lokasi yang akan dibuat atau disentuh | Tanggung jawab |
|---|---|
| `deploy/supabase-self-hosted/compose.access.yml`, `compose.access.tunnel.yml`, `Caddyfile.access`, `access.env.example` | Override upstream, jalur API/SPA, contoh konfigurasi tanpa secret, pin versi, dan pengoperasian host. |
| `scripts/supabase-self-hosted/dump.sh`, `restore.sh`, `verify.sh`, `backup.sh` | Ekspor, restore dari artefak yang diverifikasi, cek paritas, dan backup rutin. Tulis artefak ke direktori yang diberikan operator di luar repo. |
| `scripts/supabase-self-hosted/inventory.sql`, `reconcile.sql`, `cron.sql`, `freeze.sql`, `unfreeze.sql` | Inventaris, pembandingan isi dan integritas, rekonstruksi job lokal, serta freeze dan pembalikannya berdasarkan manifest writer. |
| `pages/DataQA.tsx`, `services/providers/supabase/index.ts`, `supabase/functions/`, `scripts/LIMSSync.bas`, `scripts/sync_lims.py` | Audit dan perubahan minimal pada caller Edge, kontrak ingest, runtime dan endpoint yang masih tertanam. Gunakan kontrak provider yang sudah ada. Perbarui adapter REST hanya jika perubahan kontrak dipakai bersama. |
| `supabase/self-hosted/migrations/0001_destinations_expand.sql`, `0002_destinations_contract.sql`, `0003_control_sample_chart_expand.sql`, `0004_control_sample_chart_contract.sql` | Migrasi konsolidasi khusus target lokal, dipisah antara backfill dan penutupan jalur lama. |
| `services/api/silo.ts`, `services/api/controlSample.ts`, `services/api/abnormality.ts` | Pemanggil pertama untuk menelusuri penggantian query tujuan, upsert/reset chart, dan pembacaan batas sampel kontrol. |
| `docs/supabase-self-hosted-operations.md` | Catatan akhir rehearsal, matriks verifikasi, recovery, cutover, histori persetujuan perubahan remote, dan prosedur pemulihan. Isi hanya hasil dan referensi artefak yang sudah disanitasi. |

Path dalam kelompok pertama relatif terhadap `deploy/supabase-self-hosted/`. Nama berkas di atas menunjukkan target implementasi. Template Compose upstream dan dump produksi berada di workdir deployment yang terpisah dari repo.

## 3. Tugas implementasi dan gate

### M0. Bekukan definisi sumber dan kriteria penerimaan

**File.** `inventory.sql` dan `docs/supabase-self-hosted-operations.md`.

**Luaran.** `source-manifest.json` berisi `snapshot_utc`, sumber dan versi, rev frontend/deployment, nama serta versi extension, daftar objek per skema, `tables[]`, `functions[]`, `cron[]`, dan `writers[]`. Tiap tabel mencatat `schema`, `name`, tindakan `transfer`, `rebuild`, atau `reset`, PK/FK, jumlah baris, dan cara verifikasinya. Tiap writer mencatat penanggung jawab, endpoint, hak, cara pause/resume, dan cara membuktikan writer berhenti.

- [ ] Bandingkan Git yang akan dibangun dengan versi frontend dan fungsi yang terpasang. Inventaris `public`, `smart_assistant`, view/RPC, custom roles/owner/grants, RLS, sequence, trigger Auth dan Storage, Realtime publication, FDW, large objects jika ada, serta data Auth yang memang diperlukan. Gunakan jumlah dan metadata untuk inventaris Auth.
- [ ] Catat akun uji per peran dan scope. Periksa signup email, Google, recovery SMTP, dan MFA bila dipakai. Tetapkan siapa yang memegang konfigurasi OAuth, DNS, scheduler, rollback, dan backup.
- [ ] Daftarkan semua writer termasuk browser lama dengan Data API langsung, API key otomasi, Edge, cron, LIMS/VBA, Power BI, webhook yang digunakan, serta perubahan akun Auth. Tentukan cara pause dan resume per writer. Pisahkan metadata platform dan state sementara seperti session, token, dan antrean `pg_net` dari data bisnis. Periksa apakah lock lama juga berfungsi sebagai penanda laporan sudah dikirim. Bawa penanda tersebut atau rekonstruksi dari bukti sebelum mengaktifkan ulang job.
- [ ] Inventaris Neon melalui akses yang disetujui, termasuk `analysis_records_archive`, tabel backup, `analysis_measurements`, `dim_parameters`, view, indeks, dan rentang histori. Ukur ukuran arsip serta backlog yang direncanakan untuk job retensi.
- [ ] Tetapkan tujuan integrasi rehearsal dan produksi. Catat durasi henti yang dapat diterima, pemilik keputusan Go/No-Go, serta RPO/RTO operasional. RPO untuk cutover adalah nol write sah yang hilang sesudah checkpoint freeze.

**Gate M0.** Setiap objek dan writer berisiko memiliki perlakuan terdokumentasi. Ada akses ekspor teruji untuk Cloud dan, jika dipakai, Neon. Kesenjangan versi, hak, atau inventaris ditangani sebelum snapshot final.

### M1. Siapkan stack Docker terisolasi

**File.** `deploy/supabase-self-hosted/` dan catatan operasi.

**Masukan.** Manifest M0, host dan origin target. **Luaran.** Konfigurasi terversi, runtime staging, dan daftar digest image yang dipakai semua rehearsal.

- [ ] Ambil direktori `docker/` resmi pada ref kandidat. Salin ke direktori deployment tersendiri. Periksa port, `container_name`, bind mount, dan volume named terhadap proyek yang sudah hidup. Pada workstation, bind jalur rehearsal ke loopback atau jaringan uji. Jalankan produksi di host atau VM Docker yang terpisah dari rehearsal.
- [ ] Buat `.env` lokal dari template upstream dan generate kredensial baru melalui utilitas tag tersebut. Di konfigurasi Auth, `SITE_URL` dan `SUPABASE_PUBLIC_URL` memakai origin HTTPS target, sedangkan `API_EXTERNAL_URL` ditetapkan ke origin yang sama dengan suffix `/auth/v1` untuk tag yang diperiksa. Set allowlist redirect ke origin dan rute pemulihan aplikasi. Edge memakai gateway internal dari env `SUPABASE_URL`. Cocokkan skema yang perlu diekspos melalui PostgREST. Akses backlog dan data internal Assistant memakai gateway serta role yang ditetapkan untuk fitur tersebut.
- [ ] Jalankan pemeriksaan konfigurasi dan bootstrap dengan volume kosong. Jalankan smoke lokal untuk halaman login. Uji TLS domain pilot dari jaringan luar dan pastikan localhost tetap tersedia ketika tunnel berhenti. Verifikasi SQL hanya bisa diakses dari jalur admin, Studio tidak lewat origin aplikasi, dan gateway meneruskan header Auth serta WebSocket. Pastikan versi Postgres dan `pg_available_extensions` mencakup kebutuhan M0.
- [ ] Jalankan stop/start tanpa menghapus volume, lalu verifikasi data fixture tetap ada. Catat restart behavior, health check, kapasitas disk, waktu, DNS, dan log lokal. Matikan contoh fungsi `hello` pada deployment operasional setelah smoke.

Contoh perintah bootstrap dari workdir Compose yang sudah ditinjau. `QC_TARGET_PROJECT` adalah proyek target dan `QC_COMPOSE_OVERRIDE` adalah path absolut override port dan mount bagi instance itu.

```bash
qc_compose() {
  docker compose -p "$QC_TARGET_PROJECT" -f docker-compose.yml -f "$QC_COMPOSE_OVERRIDE" "$@"
}
qc_compose config --quiet
qc_compose pull
qc_compose up -d
qc_compose ps
qc_compose exec -T db psql -X -U postgres -d postgres -c 'SELECT version();'
```

**Gate M1.** Layanan inti sehat, PostgreSQL major 17, sertifikat domain pilot diterima dari browser di luar jaringan, fixture bertahan setelah restart, serta container/volume proyek lain aman. [Panduan Docker](https://supabase.com/docs/guides/self-hosting/docker) · [Panduan HTTPS](https://supabase.com/docs/guides/self-hosting/self-hosted-proxy-https)

### M2. Ekspor dan restore skema, data, serta identitas

**File.** `dump.sh`, `restore.sh`, `reconcile.sql` dan `verify.sh` dalam `scripts/supabase-self-hosted/`.

**Antarmuka.** `dump.sh --phase rehearsal|final --out <direktori-privat>` menghasilkan `roles.reviewed.sql`, `schema.reviewed.sql`, `data.sql`, `managed-overlays.sql`, `manifest.json`, dan checksum. `restore.sh --dump <direktori-privat> --project <proyek-compose>` melakukan restore pada PostgreSQL di service `db` yang diverifikasi sebagai target baru. `verify.sh --manifest <file> --project <proyek-compose>` menghasilkan `reconciliation.json` dan exit code nonnol saat terjadi selisih di luar pengecualian manifest.

- [ ] Gunakan CLI versi yang sudah dipin. Ambil role manifest dan DDL aplikasi melalui `supabase db dump`. Cocokkan hasil terhadap katalog. Siapkan overlay untuk custom trigger/policy di `auth`/`storage`, Realtime publication dan grant, dependensi `postgres_fdw`, role Assistant, serta objek yang dikecualikan CLI. Verifikasi owner fungsi `SECURITY DEFINER` dan buat kredensial login lokal baru untuk role yang membutuhkannya. Simpan histori migrasi sebagai metadata. Restore objek bawaan Auth/Storage melalui init image resmi.
- [ ] Gunakan satu dump data aplikasi dan Auth per snapshot, mencakup `public`, `smart_assistant` serta tabel Auth persisten yang disetujui. Simpan `auth.users` dan `auth.identities` dengan UUID/hash/identitas provider yang kompatibel. Verifikasi MFA dan data persisten lain lewat allowlist berdasarkan inventaris M0. Filter session, refresh/recovery token lama, state OAuth sementara, dan migration bookkeeping layanan. Gunakan `--dry-run` dengan URL dummy untuk membuktikan pola schema dan exclusion pada versi CLI yang dipakai. Cocokkan seluruh kolom `COPY` dengan target. Gunakan export terpilih `pg_dump` 17 dengan snapshot yang sama jika ada ketidakcocokan cakupan atau perlu mengekspor tabel Auth secara eksplisit.
- [ ] Simpan manifest dan checksum SHA-256. Ambil snapshot dengan DDL dan role yang stabil. Catat waktu mulai-selesai, durasi, alat, dan row count dari snapshot pembanding. Untuk count/hash persis yang diambil di koneksi lain, gunakan snapshot yang diekspor dan diimpor oleh koneksi pembanding atau ambil setelah freeze; nilai dari sumber yang masih ditulis ditandai sebagai observasi terpisah. Jangan mencampur dump data dari beberapa waktu.
- [ ] Uji restore pada instance baru yang terisolasi. Periksa role dan DDL yang sudah ditinjau, lalu data, sequence, dan overlay. Pakai `psql -X --single-transaction --set ON_ERROR_STOP=1` pada bundle yang memang transaksional. Jika COPY membutuhkan `SET LOCAL session_replication_role = replica`, gunakan hanya untuk sesi impor lokal, lalu kembalikan mode `origin` sebelum overlay dan uji. Audit ulang FK secara eksplisit, karena trigger FK dapat dilewati selama COPY. Buka staging untuk pengguna uji setelah `ANALYZE`, schema cache, dan verifikasi selesai.
- [ ] Jika versi objek Auth/Storage berbeda, buat manifest pemetaan kolom dan pengecualian dengan alasan. Ulangi restore dari volume baru sampai bersih. Jika data wajib seperti identity/UUID belum cocok, hentikan rilis. Untuk Storage yang tetap kosong, catat verifikasi `0/0`. Jika ada file pada snapshot final, salin byte lewat Storage API/S3, bandingkan jumlah, hash per objek dan akses policy.
- [ ] Restore Neon ke database arsip lokal dengan role terpisah. Petakan akses Edge dan FDW yang benar-benar digunakan ke database lokal. Verifikasi jumlah, rentang jadwal, kunci unik dan overlap hot/cold untuk laporan. Siapkan akses arsip baca-saja untuk uji pengguna sebelum mengaktifkan writer arsip.

Contoh ekspor pada 2.62.10. `QC_SOURCE_DB_URL` disuntikkan dari jalur secret operator, `QC_DUMP_DIR` menunjuk direktori privat, dan `QC_DATA_EXCLUDES` berasal dari inventaris lengkap tabel Auth di luar allowlist. Script memastikan ketiganya valid sebelum menjalankan perintah. Review perintah aktual pada versi CLI yang dipin, terutama saat mengganti flag koneksi.

```bash
supabase db dump --db-url "$QC_SOURCE_DB_URL" --role-only -f "$QC_DUMP_DIR/roles.sql"
supabase db dump --db-url "$QC_SOURCE_DB_URL" --schema public,smart_assistant -f "$QC_DUMP_DIR/schema.sql"
supabase db dump --db-url "$QC_SOURCE_DB_URL" --schema public,smart_assistant,auth \
  --data-only --use-copy --exclude "$QC_DATA_EXCLUDES" -f "$QC_DUMP_DIR/data.sql"
```

Jalankan wrapper berikut setelah file mentah ditinjau dan bundle disiapkan di luar repo. Wrapper memverifikasi project Compose, checksum, dan target kosong sebelum menjalankan `psql` di dalam `db` target, dengan bind mount baca-saja khusus untuk proses restore. Gunakan role admin target yang telah diuji memiliki izin restore, termasuk GUC sesi impor bila diperlukan.

```bash
bash scripts/supabase-self-hosted/restore.sh --dump "$QC_DUMP_DIR" --project "$QC_TARGET_PROJECT"
bash scripts/supabase-self-hosted/verify.sh --manifest "$QC_DUMP_DIR/manifest.json" --project "$QC_TARGET_PROJECT"
```

**Gate M2.** Semua artefak lolos checksum, restore keluar dengan kode 0, tidak ada baris yang dilewati, dan objek/data wajib cocok dengan manifest. Periksa row count dan PK set per tabel, hash data canonical pada tabel inti, sequence yang aman, orphan FK nol, serta sampel hasil QA/QC dan PSD yang identik. Pengecualian state sementara diverifikasi terhadap allowlist. [Restore platform ke self-hosted](https://supabase.com/docs/guides/self-hosting/restore-from-platform) · [Custom schema Auth/Storage](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) · [Snapshot `pg_dump` PostgreSQL 17](https://www.postgresql.org/docs/17/app-pgdump.html) · [Copy object Storage](https://supabase.com/docs/guides/self-hosting/copy-from-platform-s3)

### M3. Pindahkan aplikasi, Auth, Edge Functions, dan Cron

**Status 29 November 2026 WITA.** [Staging lokal](../../supabase-self-hosted-operations.md#m3--integrasi-awal-di-staging-lokal) memuat snapshot terverifikasi. Login sintetis, dua upload XLSX melalui `import-labhar`, penolakan HTTP 401/403, dan pembacaan data QA/QC via PostgREST sudah diuji dengan akses browser terbatas ke localhost. Gate M3 masih terbuka untuk cakupan fungsi dan caller lain, akun operasional, serta HTTPS dari luar jaringan melalui domain pilot.

Operator Hourly dan analis Daily lulus uji simpan di browser, termasuk batas rentang yang kosong. Manager bisa membaca agregasi dan penulisannya ditolak. Overlay staging menutup baca anonim pada tabel QC dan dua RPC pelaporan. Uji gateway membuktikan HTTP 401 pada ketiga jalur serta HTTP 200 pada jalur manager dan service role yang diuji. Izin Cloud tidak diubah. Scope lintas plant, HTTPS, dan akses LAN masih perlu diverifikasi. [Bukti uji dan handoff](../../supabase-self-hosted-operations.md#pembatasan-baca-qc-dan-validasi-batas-kosong)

Uji lanjutan sebagai role PostgreSQL `authenticated` dengan RLS aktif menemukan 72 izin di luar scope dari 150 kasus. Temuan mencakup baca lintas plant, tulis lintas plant dan jenis sampel, serta pemindahan record ke sampel di luar scope. Akses LAN tertahan sampai perbaikan RLS dan RPC lulus regresi. [Matriks scope PostgreSQL](../../supabase-self-hosted-operations.md#uji-scope-postgresql-lintas-plant-dan-jenis-sampel)

Overlay scope telah diterapkan dan diuji pada staging. Hasil akhir 151/151 termasuk 97 penolakan. PostgREST, kedua RPC laporan, dan alur input browser mempertahankan akses yang diizinkan. Penerapan scope granular dicatat pada hardening M3 di bawah. UAT akses domain dari luar jaringan tetap terbuka. [Penegakan scope QC](../../supabase-self-hosted-operations.md#penegakan-scope-qc-di-staging)

**Audit lanjutan 29 November 2026 WITA.** Staging menjalankan 1 dari 22 slug bisnis Cloud. Uji `import-labhar`, Storage, Realtime dan `pg_net` ke gateway internal lulus. Cloud mencatat enam dari sepuluh job aktif. `pg_cron` belum terpasang di staging. Porting fungsi dan pengujian integrasi vendor tetap terbuka. [Matriks dan bukti audit](../../supabase-self-hosted-operations.md#verifikasi-edge-integrasi-dan-cron)

**File.** Overlay Compose, `cron.sql`, caller app dan skrip yang terdaftar pada topologi, serta artefak versi fungsi di workdir runtime.

**Antarmuka.** App berjalan dengan `VITE_API_PROVIDER=supabase`, `VITE_SUPABASE_URL` mendukung mode origin browser untuk bundle self-hosted, dan `VITE_SUPABASE_ANON_KEY` berisi kunci publik/anon target yang telah lolos tes. Jangan memasukkan key server ke bundle. `VITE_APP_URL` mengikuti origin frontend. Slug `/functions/v1/<slug>` dan kontrak payload/respons mengikuti data sumber yang diverifikasi.

- [ ] Uji email/password dari salinan akun yang berizin dan buat akun fixture untuk signup, login ulang, logout, recovery dan perubahan role. Daftarkan callback Google target `/auth/v1/callback` di Google Cloud Console. Uji akun Google yang sudah bermigrasi tetap memakai UUID yang sama. Gunakan SMTP target dengan sink pada rehearsal dan rute reset sebenarnya pada uji terotorisasi. Paksa autentikasi ulang setelah pergantian hostname/key.
- [x] Inventarisasi **22 slug** dengan nama URL, SHA, toggle JWT, pemanggil, metode, konfigurasi, dan status smoke. Unduh sumber deployment secara baca saja, termasuk `analytic_sync` dan `form_qc_archiever`, lalu bandingkan entry point dengan checkout. [Matriks fungsi](../../form-qc-edge-function-inventory.md)
- [ ] Cocokkan kontrak fungsi Cloud dengan caller historis. Pertahankan slug lewat direktori yang tepat atau alias dengan tes. Validasi caller `wuzapi-webhook` sebelum memasukkannya ke konfigurasi operasional.
- [ ] Mount fungsi, `_shared`, dan konfigurasi import module di `volumes/functions/`. Validasi tiga paket Smart Assistant via entrypoint/smoke Deno serta principal authorizer, reader, writer, dan konfigurasi history. Checkout berisi build core, sementara sumber deployment Edge tersimpan privat. Verifikasi batas JWT/role/cron per slug dengan uji tanpa token, token salah dan pemanggil sah. Periksa kebutuhan jaringan dan waktu eksekusi Edge untuk Power BI dan Assistant. Gunakan env privat target serta kredensial lokal untuk arsip. [Fungsi self-hosted](https://supabase.com/docs/guides/self-hosting/self-hosted-functions) · [Build core Assistant](../../../scripts/smartAssistant/buildCore.mjs)
- [ ] Pindahkan cabang Upload Data QA di `pages/DataQA.tsx` pada mode Supabase agar memakai `import-labhar` lewat adapter fungsi dengan bearer sesi Supabase. Pertahankan payload `{ rows }` dan respons `ok`, `inserted_or_updated`, `received`, `skipped` sesuai kontrak uji. Uji import ulang satu batch dan role ditolak. Audit penggunaan `/api` lain pada flow terpilih, endpoint yang tertanam di LIMS/VBA dan skrip Power BI, serta query/callback menuju `*.supabase.co`. [Caller Data QA](../../../pages/DataQA.tsx) · [Edge `import-labhar`](../../../supabase/functions/import-labhar/index.ts)
- [ ] Tangani credential lintas environment dalam tabel dan Vault. Contohnya `app_settings` mencakup sambungan untuk Google Drive/Sheets. Reotorisasi integrasi untuk file/folder uji atau tujuan operasional yang benar. Ganti konfigurasi lama pada target sebelum pembukaan egress. Periksa credential dan URL dalam job, FDW, `HOT_DB_URL`, serta jalur `NEON_DB_URL` sumber. [Fungsi ekspor Sheets](../../../supabase/functions/export-to-sheets/index.ts) · [Konfigurasi OAuth self-hosted](https://supabase.com/docs/guides/self-hosting/self-hosted-oauth)
- [ ] Rekonstruksi job di `cron.sql` dalam keadaan nonaktif. Pertahankan scheduler DB pada padanan UTC/GMT dengan waktu bisnis WITA. Rute `pg_net` mengarah ke gateway Docker lokal, credential diambil dari penyimpanan secret target. Gunakan identitas job dan lock/idempotency per periode. Rekam HTTP status dan bukti efek bisnis. Tes satu job satu kali sebelum mengaktifkan jadwalnya. `archive-old-records-job` baru dapat menghapus setelah tes copy/verify/delete lulus pada clone dan backup telah terbukti bisa dipulihkan.

| Job yang aktif pada sumber | WITA | Target dan bukti penerimaan |
|---|---|---|
| `archive-old-records-job` | 00:30 | `archiver`. Salin ke arsip lokal, cocokkan kunci, baca ulang. Simulasi kegagalan copy menghasilkan nol penghapusan. |
| `daily-google-sheets-export-job` | 00:40 | `export-to-sheets`. Verifikasi periode, sheet tujuan, dan idempotency dengan tujuan uji. |
| `sync-powerbi-daily` | Tiap dua jam pada menit 00 | `sync-powerbi`. Bandingkan jumlah upsert dan tanggal QA terbaru. |
| `backup-sync-daily` | 03:00 | `replicator`. Cocokkan key set backup dan buktikan terbaca dari target lokal. |
| `analytic-sync-hourly` | Tiap jam pada menit 30 | `analytic_sync`. Cocokkan jumlah measure dan agregat yang dibaca setelah memindahkan sumber Neon. |
| `ncqr-auto-detect-hourly` | Tiap jam pada menit 05 | `ncqr-auto-detect`. Uji fixture out-of-spec, deduplikasi, dan jalur verifikasi insiden. |

Empat job nonaktif tetap nonaktif di target. Backup infrastruktur di M4 memiliki peran pemulihan tersendiri dari job `replicator`. [Jadwal produksi](https://supabase.com/dashboard/project/hbdpqdqtmgvcefrlrgki/integrations/cron/jobs)

**Gate M3.** Flow wajib berjalan dari browser pada host melalui localhost, dari browser di luar jaringan melalui domain HTTPS, dan dari caller terintegrasi menuju target. Peran dan scope sesuai baseline. Semua slug berstatus `verified` atau memiliki pengecualian cakupan yang disetujui. Ketika hostname Cloud Supabase dan Neon diblokir dari target, flow yang termasuk cakupan tetap berfungsi.

**Status implementasi akses.** Mode same-origin, Caddy loopback, dan overlay konektor tersedia. Uji browser localhost dan hostname HTTPS simulasi lulus. Target pilot memakai rehearsal terpisah berisi DDL tanpa data aplikasi atau akun Cloud. Cloudflare Access dan route pilot telah dibuat. DNS, TLS dan redirect saat belum masuk Access telah diverifikasi. Konektor Docker terdaftar dan telah memuat route dengan Access required. Login password, Dashboard, dan logout via HTTPS lulus dari sesi Cloudflare Access dengan akun manager sintetis. Fixture dibersihkan. UAT role tambahan dan integrasi masih terbuka. [Runbook implementasi](../../supabase-self-hosted-operations.md#implementasi-localhost-dan-pilot-cloudflare)

**Peralihan pilot 29 November 2026 WITA.** Dengan persetujuan pengguna, hostname pilot kini memakai database staging lokal yang juga melayani loopback 15734. Sebanyak 39 akun terbuka pada backend itu. Browser yang telah melewati Access mencapai halaman login dan permintaan tanpa sesi tetap dialihkan ke Access. [Rute aktif dan rollback](../../supabase-self-hosted-operations.md#pilot-cloudflare-memakai-staging-lokal)

#### Hardening scope QC di bawah plant

- [x] Rekam hasil pembanding pada staging dengan fixture unit, sub-unit, dan record berisi kategori Manual dan XRF. Pembacaan kategori mengikuti scope record dan kedua nilai tetap terlihat.
- [x] Batasi akses record berdasarkan irisan plant, unit, dan sub-unit. Pertahankan kompatibilitas daftar opsional kosong dari UI lama. Gunakan trigger untuk memeriksa perubahan nilai kategori pada INSERT, UPDATE, dan UPSERT. Akun Manual-only tetap dapat menyimpan perubahan Manual bersama nilai XRF lama yang tidak berubah.
- [x] Uji baseline plant, matriks granular, kompatibilitas baca Evaluasi Mutu, dan rollback dalam transaksi sementara. Catat konfigurasi staging yang diuji dan status penerapan.
- [x] Aktifkan overlay scope granular di staging loopback. Pada 29 November 2026 pukul 13.17 WITA, commit dan baca ulang mengonfirmasi RLS unit dan sub-unit serta trigger kategori aktif. Matriks pasca-commit lulus 68/68 granular dan 151/151 plant, dengan nol akses di luar scope yang lolos. Rollback telah diuji sebelum commit. [Bukti verifikasi](../../supabase-self-hosted-operations.md#https-loopback-dan-hardening-granular)

- [x] Uji login dan logout akun admin snapshot yang disetujui melalui loopback.
- [x] Normalisasi 39 nilai blokir `infinity` ke tanggal konkret. Penolakan login terverifikasi sebagai HTTP 400 `user_banned`.
- [x] Uji akun admin yang disetujui pada proxy final port loopback 15734. Login dan logout lulus pada 29 November 2026 WITA. Blokir pulih dan sesi tersisa nol.
- [x] Uji akun nonadmin Guest melalui domain pilot Cloudflare. Cocokkan login dengan audit Auth, buka Laporan Mutu Semen dan Data Tabular, periksa menu Guest, lalu verifikasi logout dan nol sesi.
- [ ] Tetapkan grant granular akun operasional dan verifikasi dari browser staging loopback, termasuk Evaluasi Mutu Semen. Selesaikan UAT role operasional melalui HTTPS domain pilot dari luar jaringan sebelum cutover.


### M4. Rehearsal end-to-end, backup, dan simulasi rollback

**Verifikasi parsial 29 November 2026 WITA.** Snapshot terenkripsi dapat dibaca ulang dan cocok dengan 160.084 baris pada laporan restore sebelumnya. Simulasi dua cluster PostgreSQL fixture membuktikan drain, freeze, dan rollback sebelum serta sesudah target menerima write. Restore ulang Docker PostgreSQL 17, pemulihan luar host, serta pengujian writer dan integrasi aktual masih terbuka. [Bukti M4](../../supabase-self-hosted-operations.md#m4--pemeriksaan-host-backup-dan-simulasi-cutover)

**File.** `verify.sh`, `backup.sh`, `freeze.sql`, `unfreeze.sql`, `docs/supabase-self-hosted-operations.md`.

**Luaran.** `reconciliation.json`, matriks UAT, durasi restore, bukti backup independen dan pemulihan, rencana waktu cutover, serta skrip freeze/rollback lokal yang sudah diuji.

- [ ] Bangun `npm ci` dan `npm run build` dengan env target yang tervalidasi. Jalankan `npm test` dan smoke khusus Auth/schema/RBAC, Evaluasi Mutu, PSD, Power BI, dan Assistant pada instance uji. Periksa bundle dan permintaan browser untuk URL Cloud tertanam. Jalankan UAT dengan fixture dan peran yang disiapkan melalui localhost dan domain pilot dari jaringan luar. Cakupan minimum meliputi login email/Google dan recovery, penolakan sesi dari issuer lama, shift manual, input dan validasi QC, tren/QAF, upload QA, sampel kontrol, NCQR, Evaluasi Mutu dengan changeover WITA/target approved/maturity/lag, PSD import/lineage, serta riwayat arsip dan Assistant. Catat gap QA yang sudah ada di sumber agar dapat dibedakan dari regresi.
- [ ] Bandingkan row count, kunci, hash, FK, sequence, policy dan grant. Uji negatif user scope lintas plant dan operasi privileged seperti retensi/restore. Cocokkan cache QAF yang dipindah, termasuk histori perhitungan. Rekonsiliasi hasil laporan bisnis pada periode WITA yang sama.
- [ ] Jalankan dump rutin terenkripsi dan manifest untuk DB aplikasi, arsip dan konfigurasi yang diperlukan. Simpan cadangan key material lokal yang dibutuhkan untuk pemulihan di penyimpanan terpisah. Pindahkan backup ke media terpisah dari host dan pulihkan ke instance bersih. Ukur waktu restore dan umur artefak yang bisa dipulihkan. Simulasikan backup gagal dan cek alert/pemilik tindak lanjut.
- [ ] Di rehearsal, uji `freeze.sql` dengan trigger penolak tulis tingkat statement pada tabel aplikasi dalam allowlist `writers[]`, mencakup `INSERT`, `UPDATE`, `DELETE`, dan `TRUNCATE`. Uji pembalikannya melalui `unfreeze.sql`. Uji juga alur freeze akun/identity melalui kontrol Auth yang disetujui dan dibuktikan menghalangi perubahan dari client yang masih memakai Cloud. Untuk perubahan pada skema Auth yang dikelola platform, validasi kemampuan dan otorisasi sebelum memilih mekanisme. Simulasikan penolakan lewat Data API, RPC, Edge, `service_role`, ingest, dan job. `app_settings.data_entry_active` hanya bagian dari alur UI. Simpan state asal dan daftar objek freeze agar bundle itu dikecualikan dari restore final.
- [ ] Simulasikan rollback sebelum dan sesudah target menerima write. Ambil baseline target sebelum dibuka. Uji identifikasi perubahan dengan membandingkan dua snapshot menurut PK termasuk update dan delete. Rekonsiliasi sequence, Auth dan event eksternal. Ukur durasi setiap langkah final pada rehearsal.

**Gate M4.** UAT wajib lulus, selisih snapshot dapat dijelaskan dan disetujui, backup benar-benar bisa di-restore, freeze terbukti menahan writer lama, dan durasi cutover plus rollback memenuhi window yang disepakati.

### M5. Cutover dari Cloud ke Docker lokal

**Status 29 November 2026 WITA.** No-Go untuk cutover produksi. Host final belum ditetapkan. Backup luar host belum terbukti dapat dipulihkan. Cloud masih aktif dan jumlah baris QC sudah berubah sejak snapshot rehearsal. [Bukti dan gate yang terbuka](../../supabase-self-hosted-operations.md#m4--pemeriksaan-host-backup-dan-simulasi-cutover)

**File.** Runbook operasi, manifest final dan log keputusan terpisah.

**Masukan.** Gate M0–M4, window dan otorisasi perubahan Cloud, jalur rollback yang sudah diuji. **Luaran.** Satu sistem yang melayani write, laporan smoke pascaswitch, dan baseline rollback tertutup.

- [ ] Buka maintenance window, siapkan target dari pin yang telah diuji dengan volume baru, dan samakan versi frontend serta fungsi. Hentikan job Cloud, LIMS, ingest, pemberitahuan, dan pekerjaan yang sedang antre. Berlakukan freeze yang telah diuji pada writer Cloud langsung dan perubahan identitas. Pastikan transaksi tulis yang sudah berjalan selesai, uji penolakan request tulis baru, lalu catat waktu freeze WITA dan UTC.
- [ ] Ekspor snapshot final dan data arsip yang tercakup, kemudian restore ke target dengan jadwal lokal nonaktif. Pakai DDL hasil review yang sesuai versi sumber; keluarkan objek freeze dari artefak yang diterapkan di target. Jalankan `verify.sh` sebelum smoke yang mengubah data.
- [ ] Alihkan frontend HTTPS, callback, endpoint ingest, dan caller eksternal yang disetujui. Invalidate cache artefak lama dan minta login ulang. Uji endpoint dari localhost dan perangkat di luar jaringan. Pastikan write fixture masuk ke target saja. Periksa sinkronisasi waktunya dan histori yang dibaca.
- [ ] Buka write lokal setelah Go. Aktifkan satu pemilik scheduler lokal secara bertahap, mulai dari job yang sudah lulus smoke. Jalankan job arsip yang menghapus data setelah gate retensi terpenuhi. Catat satu siklus shift, harian, dan integrasi yang aktif beserta latensi, error, kesegaran QA, dan hasil bisnis job.
- [ ] Jika gate gagal sebelum write sah di target, tahan target, kembalikan pointer dan credential caller ke Cloud, pulihkan keadaan freeze sumber, lalu aktifkan kembali satu scheduler. Sesudah target menerima write sah, bekukan writer target dan simpan kedua keadaan. Pilih perbaikan di target atau replay delta yang sudah diuji dan disetujui. Alihkan balik hanya sesudah insert, update, delete, identitas, dan efek eksternal direkonsiliasi.

**Gate M5.** Aplikasi dan writer memakai endpoint lokal, Cloud tetap pada state yang disiapkan untuk rollback, data baru dapat direkonsiliasi, job memiliki bukti hasil, dan backup target telah dipulihkan dalam uji. Penghentian layanan Cloud kemudian dapat dipertimbangkan setelah stabilisasi dan otorisasi sesuai kebijakan proyek.

## 4. Konsolidasi tabel sesudah migrasi

### M6. Gabungkan master tujuan dan konfigurasi chart

**Masukan.** Gate M5, satu siklus operasional yang sudah tercatat, backup pre-merge teruji, serta hasil preflight yang dijalankan ulang pada baseline lokal. **Luaran.** Dua rilis skema lokal yang dapat diuji dan dibatalkan secara independen.

| Increment | Desain dan pemeriksaan |
|---|---|
| **M6A. `silo_destinations` + `dust_destinations`** | Buat `public.destinations` dengan UUID lama, `kind` bernilai `SILO`/`DUST`, nama, status aktif, urutan, serta `silo_type` yang berlaku untuk `SILO`. Index unik per jenis dan tipe mengikuti kunci nama yang sudah dinormalisasi. Pada preflight produksi, **6 + 3** master dan **29.557** referensi aktif cocok. Ulangi cek UUID, nama, tipe dan histori termasuk arsip. Pertahankan label pada `direction_values`. Uji pilihan tujuan pada UI, hasil baca histori, pemisahan tipe, RLS, serta adapter/pemanggil lama. |
| **M6B. `control_sample_parameters` + `control_sample_config`** | Tambah `chart_config_id`, metadata config, dan kolom chart pada parameter. ID config menjadi penanda adanya konfigurasi dan dapat dipakai untuk kompatibilitas pemanggil lama. Backfill via `(control_sample_type_id, code)`. Pada preflight **70** konfigurasi punya tepat satu pasangan dari **137** parameter. **67** tetap tanpa konfigurasi. Pertahankan `target_value`, batas kontrol, `precision_multiplier`, `chart_min`, `chart_max`, dan `show_in_report`. Uji nilai 0, nilai kosong dan default report, perubahan kode, upsert chart, dan reset chart yang hanya menghapus konfigurasi. |

- [ ] Jalankan `0001_destinations_expand.sql` pada clone lokal. Backfill semua UUID, pasang constraint/RLS, dan bandingkan kontrak baca dan output histori. Inventaris pemanggil termasuk backup, restore dan arsip. Gunakan view kompatibilitas untuk jalur baca lama bila dibutuhkan, dengan pengujian izin invoker. Jalur tulis lama tetap berjalan sampai pergantian writer yang terkoordinasi.
- [ ] Pada window singkat untuk admin konfigurasi, tahan writer lama, selaraskan delta terakhir, lalu alihkan UI/API ke `destinations`. Tes rekonsiliasi dan hak akses. Simpan tabel lama dan mapping balik sampai bisa membuktikan rollback dengan data baru. `0002_destinations_contract.sql` hanya diterapkan setelah seluruh caller berpindah dan persetujuan cleanup.
- [ ] Jalankan `0003_control_sample_chart_expand.sql` pada clone. Uji kecocokan 1:1 dan audit duplicate/orphan, lalu tes upsert dan reset. Alihkan caller di window konfigurasi terpisah dengan cara yang sama. Simpan ID dan arti nilai default ketika mereset atau mengembalikan data ke skema lama. Jalankan `0004_control_sample_chart_contract.sql` setelah paritas dan rollback lulus.

**Gate M6.** Nol data hilang dan orphan, hasil UI/API/histori sama, serta hak akses dan rollback lulus per increment. Dua pasangan tersebut memberi pengurangan bersih dua tabel bisnis setelah penyelesaian contract. [Preflight penggabungan](../../form-qc-supabase-to-local.md#6-preflight-konsolidasi-tabel) · [Master tujuan](../../../server/src/db/init.sql#L524) · [DDL sampel kontrol](../../../supabase/migrations/20260119_create_control_sample_tables.sql)

### M7. Opsi lanjutan berdasarkan bukti

- [ ] Audit ulang `user_shift_assignments`, `abnormality_logs` dan `lab_qa_test_pq`, yang kosong saat preflight. Pensiunkan setelah alur shift manual, writer eksternal, skrip impor, dan fungsi fallback dipastikan aman.
- [ ] Buat tampilan riwayat bersama untuk backup/ekspor/restore jika operator membutuhkannya. Pertahankan perbedaan atribusi, data snapshot, dan semantik lock saat menilai kebutuhan tabel `job_runs`.
- [ ] Pertahankan `qaf_monthly_cache` selama migrasi. Evaluasi penggantian setelah hasil lama dan histori arsip bisa direproduksi. Preflight WITA mereproduksi 379 dari 468 baris dengan target saat ini. Menyaring record yang masuk setelah perhitungan menjelaskan 85 dari 89 perbedaan berdasarkan waktu insert.
- [ ] Buat desain terpisah untuk ID sampel QA dan katalog parameter. Rekonsiliasi perbedaan 8 kombinasi target QC/QAF sebelum menyatukan spesifikasi. Sertakan aturan effective date, approval, dan akses plant jika perubahan menyentuh Evaluasi Mutu Semen.

## 5. Handoff eksekusi

Urutan rilis **M0 → M1 → M2 → M3 → M4 → M5**, diikuti **M6A → M6B** pada rilis terpisah. M7 bersifat opsional. Pemilik aplikasi memegang keputusan Go/No-Go bersama admin data dan operator QC pada M5. Catat host Docker, origin loopback, domain HTTPS, akses ekspor, dan pemilik tiap integrasi saat memulai M0. Bukti penyelesaian migrasi adalah snapshot terverifikasi, browser localhost, browser luar jaringan dengan domain HTTPS serta integrasi ke stack lokal, serta uji pemulihan. Bukti penyelesaian konsolidasi adalah paritas data/API dan rollback yang lulus untuk masing-masing pasangan.
