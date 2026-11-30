# Operasi migrasi Form QC ke Supabase self-hosted

Status persiapan per 29 November 2026 WITA. Ikuti gate lengkap di [rencana migrasi](superpowers/plans/2026-11-27-form-qc-supabase-self-hosted-migration.md). Catatan inventaris awal ada di [mapping](form-qc-supabase-to-local.md).

## M0 — Baseline dan inventaris awal

- Domain `laphar.qcst.my.id` dan `report.qcst.my.id` terpasang pada [deployment Vercel aktif](https://vercel.com/rizal0404s-projects/form-qc/8KroxW3BZGFAz8jsLPXpVWFfphwM), ID `dpl_8KroxW3BZGFAz8jsLPXpVWFfphwM`, status Ready. Vercel mencatat sumber dari CLI dan tab Source menampilkan direktori `.vercel` saja. SHA sumber build ini belum terverifikasi. [Branch tracking Vercel](https://vercel.com/rizal0404s-projects/form-qc/settings/environments/production) menunjukkan `main`, yang saat dicek mengarah ke `b3af58e7` di GitHub.
- Permintaan HTTP ke domain produksi mengembalikan 200. SHA-256 halaman HTML aktif pada verifikasi ini adalah `eb859b7f2ddcabb96970ba8ff871bbcf986a085ef257be34309870e64d3be3e8`. Hash artefak membantu identifikasi deployment yang aktif tanpa mengasumsikan SHA Git.
- Baseline sementara branch lokal `codex/form-qc-self-hosted` adalah `0958b834e60c4529e1a845f1f1bfb3b27362897e`. Commit itu sudah merujuk halaman Smart Assistant, sementara sebagian sumber belum terlacak. Build awal gagal di impor `SmartAssistantPage`. Salinan 20 file baru dan 11 perubahan sumber frontend terkait Smart Assistant dari snapshot lokal membuat `npm run build` lulus. Perbandingan artefak dan fungsi produksi tetap terbuka. Git menerima pengecualian kepemilikan untuk path worktree ini saja karena penyimpanan metadata Git di drive F tidak mencatat ownership.
- Cadangan checkout sumber dibuat di luar Git. ZIP berisi 252 file berubah atau belum terlacak, status Git, dan patch yang membedakan staged dari unstaged. Git bundle memuat riwayat hingga commit awal. Isi ZIP dicocokkan dengan SHA-256 dan bundle lulus `git bundle verify`. File yang diabaikan Git, termasuk `.env` dan `.env.local`, tidak termasuk cadangan ini.
- [Query inventaris](../deploy/supabase-self-hosted/inventory.sql) dijalankan lewat MCP dalam transaksi read-only. PostgreSQL Cloud 17.6, zona DB UTC, zona Cron GMT, ukuran DB 123.866.259 byte. `public` memiliki 68 tabel dengan RLS, satu view, dan lima sequence. `smart_assistant` memiliki sembilan tabel dengan RLS. Storage tercatat nol bucket. Ringkasan ini belum merupakan inventaris per tabel atau bukti kesetaraan RLS.
- Dari 10 job Cloud, enam aktif: arsip data (`archiver`), ekspor Google Sheets (`export-to-sheets`), Power BI (`sync-powerbi`), backup (`replicator`), analitik (`analytic_sync`), dan deteksi NCQR (`ncqr-auto-detect`). Inventaris fungsi terdahulu mencatat 22 slug. Versi live per slug dan fungsi yang berbeda dari checkout masih perlu dicocokkan.
- Kategori writer untuk konfirmasi sebelum cutover: browser lama melalui API dan Auth, pekerjaan Cron/Edge, LIMS/VBA, dan callback/integrasi yang masih aktif. Catat pemilik, cara pause/resume, dan bukti berhenti per writer. Neon, akses dump, kepemilikan akun uji, dan waktu henti masih terbuka.

## M1 — Rehearsal Docker

Upstream Supabase Docker dipatok pada tag `self-hosted/v0.8.5` dan commit `0ee83da5e5c5c406747ffc35d293c81c144ba61f`. Runtime berada di folder privat di luar repo. `.env` dibuat dari template upstream dengan kunci yang baru. Gunakan loopback `127.0.0.1:15721` untuk gateway dan `127.0.0.1:15720` sebagai origin frontend jika diperlukan. HTTP loopback untuk simulasi satu komputer. Akses LAN dan TLS termasuk verifikasi berikutnya.

[Overlay Compose](../deploy/supabase-self-hosted/compose.rehearsal.yml) mengganti nama semua container, menahan akses SQL dan pooler di jaringan Docker, serta menetapkan volume baru untuk PostgreSQL. Konfigurasi gabungan lulus `docker compose config --quiet`. Model hasil render memiliki 11 layanan, satu port host yang terikat ke loopback, jaringan internal untuk layanan data, dan volume bernama khusus rehearsal. Docker Desktop tidak memublikasikan port dari gateway yang hanya memakai jaringan internal. Gateway juga diberi jaringan bridge khusus untuk akses client sehingga port aktif tetap terikat pada loopback. Gunakan fixture sintetis sampai jalur restore dan keamanan dump siap.

PostgreSQL, GoTrue, Studio, dan Envoy sehat pada startup parsial. Health Auth melalui gateway mengembalikan HTTP 200. Signup, login dengan password, dan pembacaan profil Auth untuk akun sintetis lulus melalui gateway. Akun uji dibersihkan dan jumlah akun kembali nol. PostgreSQL melaporkan versi 17.6 dan zona UTC. Katalog lokal menunjukkan nol tabel aplikasi, nol akun Auth, dan skema Cron belum dibuat. Satu baris fixture sintetis berhasil ditulis dan dibaca dari tabel temporer dalam transaksi yang diakhiri dengan rollback. Fixture persistensi terpisah tetap bernilai 42,25 setelah PostgreSQL direstart dan kemudian dibersihkan. Jaringan Docker berjalan dalam mode internal. Digest PostgreSQL adalah `sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00` dan digest GoTrue adalah `sha256:ba8c0c82c574756c835c696df2a2c698020cc408a42034013d3712e34de7964d`.

Cloud memakai `pg_net` 0.19.5. Image target hanya menyediakan dan memasang 0.20.3. `pg_cron` 1.6.4 tersedia di image target dan belum terpasang di database rehearsal. Tanda tangan http_get, http_post, dan http_delete sama di kedua lingkungan. Keenam job Cloud yang aktif memanggil pg_net. Uji perilaku job dan bootstrap skema Cron pada restore lokal sebelum memasukkan jadwal. Rehearsal menggunakan data sintetis.

### Rehearsal stack penuh

Semua 11 layanan lulus pemeriksaan kesehatan Compose pada workstation. Satu-satunya port host adalah `127.0.0.1:15721`. Envoy memerlukan alias `realtime-dev.supabase-realtime` pada jaringan internal karena nama yang dipakai untuk koneksi upstream dan tenant Realtime ditetapkan di konfigurasi bawaan. Setelah alias dipasang, upgrade WebSocket dan heartbeat Phoenix lulus melalui Envoy. [Digest 11 image yang diuji](../deploy/supabase-self-hosted/rehearsal/images.txt).

Cold start Edge tanpa cache gagal ketika worker mencoba mengambil `jsr:@panva/jose@6`. Isi cache dalam container sementara yang hanya memiliki akses ke source upstream dan volume cache, lalu hidupkan kembali Edge di jaringan internal. Container sementara memakai bridge terpisah dari jaringan database dan tidak menerima `.env`. Dari direktori `upstream` runtime yang baru, setelah template dan overlay disiapkan:

```powershell
$qcCompose = @('compose','--project-name','form-qc-rehearsal',
  '--env-file','.env','-f','docker-compose.yml','-f','../compose.rehearsal.yml')
docker @qcCompose config --quiet
docker @qcCompose pull
docker @qcCompose create --no-recreate --pull never functions
$qcMain = (Resolve-Path -LiteralPath 'volumes/functions/main').Path
docker run --rm --network bridge --mount "type=bind,source=$qcMain,target=/input,readonly" `
  --mount type=volume,source=form-qc-rehearsal_deno-cache,target=/root/.cache/deno `
  --env DENO_DIR=/root/.cache/deno supabase/edge-runtime:v1.79.2 bundle `
  --entrypoint /input/index.ts --output /tmp/rehearsal-main.eszip --checksum sha256 --timeout 65
docker @qcCompose up --pull never -d --wait --wait-timeout 180
docker @qcCompose ps
```

[Uji sintetis](../deploy/supabase-self-hosted/rehearsal/smoke.py) dijalankan dari worktree dengan argumen path direktori `upstream` privat. Dua akun fixture berhasil signup dan login. Masing-masing membaca tepat satu baris miliknya melalui REST dan Edge. Read anonim melalui REST dan bearer tidak valid di Edge menerima HTTP 401. Health Storage menerima HTTP 200. Script menghapus akun, tabel, dan source fungsi fixture. Pemeriksaan ini menguji jalur Auth, Edge, REST, dan RLS pada fixture. Fungsi bisnis dan data hasil restore masih perlu diuji.


Build frontend diverifikasi dengan provider `supabase`, URL loopback, dan nilai dummy untuk anon key. Bundle berisi URL gateway lokal dan pencarian URL proyek Supabase Cloud tidak menemukan kecocokan. Request browser frontend, upload QA, dan Edge Functions aplikasi masih perlu diuji.

## M2 — Uji dump dan restore sintetis

[Script rehearsal restore](../deploy/supabase-self-hosted/rehearsal/restore_smoke.py) membuat dua pasang PostgreSQL 17.6 dan GoTrue sekali pakai sebagai sumber dan target. Kedua pasang memakai jaringan internal, kredensial baru, dan volume tersendiri. Tidak ada port host yang dipublikasikan. Jalankan dari worktree dengan path direktori privat `upstream` dari M1.

```powershell
python deploy/supabase-self-hosted/rehearsal/restore_smoke.py "<direktori-upstream-privat>"
```

- `supabase db dump --dry-run` versi 2.62.10 dengan URL dummy menampilkan pola tiga skema dan pengecualian untuk `auth.sessions` dan `auth.refresh_tokens`. Dry run hanya memeriksa pembentukan perintah. Ekspor sintetis aktual memakai `pg_dump` 17.6 dengan daftar tabel eksplisit, satu dump data, dan inventaris perintah `COPY` yang diperiksa sebelum restore.
- Restore menjalankan role, DDL, data, dan overlay dalam satu transaksi. Percobaan pertama memakai `postgres` dan gagal dengan SQLSTATE `42501` pada default privilege milik `supabase_admin`. Di image ini `postgres` juga tidak memiliki izin mengatur `session_replication_role`. Percobaan berikutnya memakai `supabase_admin` dari dalam container target, mempertahankan owner tabel fixture, dan memakai mode `replica` hanya selama COPY. Overlay memasang kembali publication dan pencabutan akses anonim yang perlu dipertahankan ketika target sudah punya default grant.
- Pemeriksaan merekonsiliasi row count dan SHA-256 dari tiga tabel aplikasi fixture, akun, dan identitas Auth. Pemeriksaan lain mencakup sequence, FK, owner, grant, RLS, publication, penolakan bearer lama, dan login dengan UUID yang sama. Satu percobaan gagal sengaja dan diperiksa untuk memastikan tidak ada schema, role, atau data yang terlanjur tersimpan.
- Pemilihan tabel mengecualikan sesi dan refresh token. `auth.users` masih menyimpan state pemulihan pada kolomnya sendiri. Rehearsal menyisipkan token pemulihan palsu di sumber dan membersihkannya di target dalam transaksi restore. Snapshot sebenarnya membutuhkan pemeriksaan kolom Auth dan keputusan untuk state lain, termasuk token konfirmasi dan perubahan email.
- Script menyimpan artefak sintetis dan checksum di folder privat di luar repo. Container, network, dan volume sekali pakai dibersihkan setelah eksekusi. Kecocokan dengan skema Auth Cloud dan restore snapshot produksi akan diperiksa pada tahap berikutnya.

### Preflight snapshot Cloud

Katalog Cloud diperiksa lewat Supabase MCP dengan `transaction_read_only=on` pada 28 November 2026 WITA dan dibandingkan dengan katalog Docker lokal. Angka adalah observasi preflight dari beberapa query. Ambil ulang angka pembanding pada snapshot ekspor yang konsisten. [Manifest preflight](../deploy/supabase-self-hosted/source-manifest.preflight.json) hanya berisi metadata dan agregat.

| Area | Hasil verifikasi | Implikasi untuk restore |
| --- | --- | --- |
| Data aplikasi | 68 tabel `public` dan 9 tabel `smart_assistant`; 77 tabel ber-RLS, 210 policy, 111 FK, satu view, dan lima sequence. Ada 22 FK dari aplikasi ke Auth. | Bawa skema dan grant yang ditinjau. Masukkan `ncqr_incident_seq` secara eksplisit karena tidak terikat ke kolom tabel. Pasang kembali `public.user_profiles` pada publication `supabase_realtime`. |
| Auth persisten | `auth.users` cocok pada 35 kolom dan `auth.identities` pada 9 kolom, termasuk urutan dan ekspresi default/generated. Ada 39 akun dengan 39 identitas email. Terdapat 38 profil yang cocok, satu akun tanpa profil, dan nol profil tanpa akun. Tabel MFA, konfigurasi OAuth khusus, SSO, dan SCIM yang diperiksa kosong. | Pertahankan UUID, hash password, identitas, dan konfigurasi peran. Catat akun tanpa profil sebagai kondisi sumber. Cocokkan ulang opsi Google dan uji login setelah restore. |
| Hook dan state Auth | Cloud punya `on_auth_user_created` dan `on_auth_user_login` pada `auth.users`. Target belum memilikinya. Teramati 66 sesi, 1.946 refresh token, satu one-time token, dan satu akun dengan token pemulihan tersimpan. | Pasang fungsi dan trigger yang sudah diperiksa setelah impor data Auth dan profil. Kecualikan tabel state sementara dan bersihkan token pemulihan serta state sekali pakai pada baris akun sebelum membuka Auth target. |
| Storage | Cloud memiliki nol bucket dan nol object. Kolom Storage terpilih cocok secara logis. `storage.objects` Cloud mempunyai satu posisi kolom fisik yang sudah dihapus, dan target mempunyai dua tabel Iceberg tambahan. | Pertahankan bootstrap Storage bawaan target. Gunakan nama kolom eksplisit jika perlu impor, dan ulangi hitungan bucket serta object saat snapshot. |
| Role dan grant | Ada 13 role Cloud di luar baseline Docker. Delapan milik Smart Assistant, tiga terkait integrasi untuk dikonfirmasi, dan dua untuk akses operator Cloud. Dari 36 fungsi `SECURITY DEFINER`, enam belum mengatur `search_path` eksplisit. | Buat ulang role aplikasi yang diperlukan dan membership sesuai fungsi, dengan kredensial lokal baru untuk role login. Review owner dan `search_path`. Rekonsiliasi grant dan default ACL sebelum akses aplikasi dibuka. |
| Konfigurasi dan state operasional | `app_settings` memiliki 13 baris dan dua key kandidat kredensial. Ada 26 lock ekspor dan nol snapshot restore. Smart Assistant memiliki 30 lease settled, dua uncertain, dan 16 claim terminal yang masih dalam masa retensi. | Pisahkan konfigurasi yang memuat kredensial untuk penyiapan privat. Tinjau lock, claim, dan status biaya sebelum menentukan state yang dapat direset. |

**Neon.** Neon SQL Editor terautentikasi dan mengonfirmasi PostgreSQL 17.12 pada `qiucee / production / neondb` dengan transaksi baca saja. Endpoint primary cocok dengan `neon_server` di katalog Supabase. Katalog itu berisi tiga user mapping dan nol foreign table. Kecocokan endpoint tersebut membuktikan konfigurasi FDW, sementara tujuan yang dipakai `NEON_DB_URL` oleh Edge Functions masih harus dicocokkan.

| Relasi di Neon aktif | Ukuran | Bukti data dan rencana |
| --- | --- | --- |
| `public.analysis_measurements` | 346,73 MiB | 1.240.588 baris, lima indeks, rentang `recorded_at` dari 1 Januari 2026 00.00 WITA sampai 28 November 2026 21.00 WITA. Kandidat transfer data. |
| `public.dim_parameters` | 0,32 MiB | 885 baris dan dua indeks. Kandidat transfer data. |
| `public.mv_hourly_stats` | 141,22 MiB | Katalog memperkirakan 1.240.337 baris dan mencatat tiga indeks. Dependensi relasinya adalah `public.analysis_measurements`. Bawa definisi dan indeks, lalu bangun ulang view setelah data pengukuran dipulihkan. |

Empat kandidat dari repo tidak ditemukan pada database aktif yang diperiksa, yaitu `analysis_records_archive`, `analysis_records_backup`, `parameters_backup`, dan `sample_definitions_backup`. Log Supabase melaporkan pemindahan record sekitar 20.30 WITA pada 28 November 2026. Cocokkan target fungsi `archiver`, `form_qc_archiever`, dan `replicator` dengan sumber arsip yang sebenarnya. `qiucee/development` dan kedua branch `qiucee_backup` berstatus archived. Neon menyatakan bahwa menjalankan query akan mengaktifkan cabang archived kembali. Pemeriksaan ini mencakup cabang aktif dan metadata status cabang.

SQL Editor berjalan sebagai `neondb_owner` di dalam transaksi baca saja. Katalog menunjukkan `neondb_owner` dan `cloud_admin` punya SELECT pada kedua tabel analitik. Kedua role itu juga punya INSERT pada tabel pengukuran. Belum ada akses dump PostgreSQL dari workstation yang tervalidasi. [Query inventaris Neon](../deploy/supabase-self-hosted/neon-inventory.sql).

**Kesiapan ekspor.** Dari workstation, pooler Supabase yang tersimpan dan endpoint langsung Neon pada katalog merespons negosiasi SSL PostgreSQL. Sertifikat keduanya valid dan koneksi menggunakan TLS 1.3. Pengujian berakhir sebelum autentikasi. Tetapkan `QC_SOURCE_DB_URL` dan `NEON_DSN` melalui penyimpanan rahasia lokal yang disetujui. Verifikasi login serta hak baca penuh pada allowlist, termasuk data yang ber-RLS, sebelum menghasilkan file dump. Cakupan Supabase dan Neon dapat diuji secara terpisah. Keduanya diperlukan sebelum migrasi lengkap.

### Ekspor rehearsal Supabase dari Windows

[Exporter snapshot](../scripts/supabase-self-hosted/export_snapshot.py) memakai image PostgreSQL 17.6 yang sama dengan rehearsal. Ia menerima `QC_SOURCE_DB_URL` dari lingkungan proses, memeriksa host dan identitas proyek, menolak pooler transaksi, dan memakai sesi PostgreSQL baca saja. Isi koneksi diberikan ke container sementara melalui stdin.

Berikan CA Supabase dalam format PEM melalui `--ca-file` atau `QC_SOURCE_CA_FILE`. Exporter memasang file itu sebagai mount baca saja di `/run/form-qc/postgres-ca.crt`. Libpq memakai path tersebut sebagai `sslrootcert` dan memeriksa rantai sertifikat serta nama host dengan `sslmode=verify-full`. [Panduan SSL Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

```powershell
$qcCa = Join-Path $env:USERPROFILE 'Downloads/prod-ca-2021.crt'
python -B scripts/supabase-self-hosted/export_snapshot.py --check --ca-file $qcCa
python -B scripts/supabase-self-hosted/export_snapshot.py --rehearsal --ca-file $qcCa
```

- `--check` menguji login dan akses DDL pada `public.analysis_records`. Pemeriksaan ini belum membuktikan izin baca data di semua tabel.
- `--rehearsal` mengambil DDL `public` dan `smart_assistant`, lalu mengambil data dari satu snapshot data dengan daftar tabel dan sequence eksplisit. Ia menolak hasil jika daftar objek tidak cocok dengan manifest. Dari 77 tabel aplikasi, data `app_settings` dan `restore_snapshots` ditahan untuk review. Dua tabel Auth persisten masuk ke dump data. State sesi dan refresh token berada di luar allowlist. Ekspor data yang terkena filter RLS gagal agar dump parsial tidak diperlakukan sebagai salinan lengkap.
- Output terdiri dari arsip skema dan data AES-256-GCM, kunci yang dibungkus Windows DPAPI, dan manifest SHA-256. Lokasi default adalah `%ProgramData%\FormQC-SelfHosted\<SID pengguna>`. `--out-root` atau `QC_EXPORT_DIR` dapat menunjuk folder lain di luar Git pada volume yang mendukung ACL Windows. Exporter memvalidasi direktori dan memasang ACL direktori snapshot sebelum koneksi pertama untuk mode `--rehearsal`. Buka arsip untuk restore dengan akun Windows yang membuatnya. Untuk backup portabel ke host lain, tetapkan mekanisme pembungkus kunci tersendiri.
- Sebelum restore snapshot Cloud, tinjau DDL, role dan managed overlay, rekonsiliasi data, lalu bersihkan token Auth sementara dari baris akun pada target lokal sebelum Auth dibuka. [Smoke exporter](../deploy/supabase-self-hosted/rehearsal/export_smoke.py) membuktikan arsip sintetis bisa didekripsi dan dibaca, perubahan ciphertext ditolak, dan ekspor berhenti jika izin sequence kurang atau RLS menyaring data.

### Snapshot Cloud terverifikasi dan uji skema

Snapshot rehearsal `snapshot-20261128-141359-2590dbd7` selesai pada 28 November 2026 pukul 22.16 WITA dari sesi operator. Ketiga checksum SHA-256, pembukaan kunci DPAPI, autentikasi kedua arsip AES-GCM, dan pembacaan TOC dengan `pg_restore` lulus secara offline. Artefak berisi DDL 77 tabel serta data 75 tabel aplikasi dan dua tabel Auth, dengan lima state sequence. Isi `app_settings` dan `restore_snapshots` masih ditahan untuk review.

- Arsip memuat 160.084 baris yang dihitung dari stream COPY 77 tabel di memori. Ini mencakup 87.017 `analysis_records`, 18.497 `lab_results`, 38 profil aplikasi, 39 akun Auth, dan 39 identitas. Hitungan per tabel disimpan di direktori privat `reconciliation-preflight-eb7c8699/row-counts.json` untuk dibandingkan dengan hasil restore.
- DDL dari arsip diuji di container Docker sekali pakai dengan jaringan internal dan Auth dihentikan. Uji pertama berhenti pada ACL yang merujuk `supabase_realtime_admin`, karena role itu belum ada di target minimal yang hanya berisi PostgreSQL dan Auth. Uji ulang memuat DDL setelah menyediakan role pelengkap `NOLOGIN` dan ekstensi `btree_gist`, serta menyesuaikan pembuatan skema `public` untuk bootstrap target jika diperlukan.
- Uji skema menghasilkan 77 tabel ber-RLS, 210 policy, lima sequence, dan satu view. Tidak ada data Cloud atau akun Auth yang dimuat ke target uji. Uji ini memeriksa struktur, belum mencakup rekonsiliasi ACL, membership role, maupun uji login. Bukti disimpan di `schema-trial-2d6c229e/report.json`.

### Restore data Cloud di volume sekali pakai

[Script restore rehearsal](../scripts/supabase-self-hosted/restore_rehearsal.py) dijalankan dengan snapshot tersebut dan direktori privat `upstream`. Target baru memakai jaringan internal, tanpa port host. Auth dihentikan selama impor dan pembersihan state sementara. Restore memakai admin internal untuk COPY dan mengembalikan mode sesi ke `origin` sebelum memasang overlay. Arsip dibuka dalam memori, dan hasil uji dicatat di `restore-trial-83533ac9/reconciliation.json` pada direktori privat Windows.

- Review [ACL dan hook](../deploy/supabase-self-hosted/restore-review.preflight.json) membandingkan hasil lokal dengan katalog Cloud baca saja. Seluruh 83 ACL relasi yang dibandingkan cocok setelah default grant dari bootstrap disesuaikan. Role pelengkap memakai `NOLOGIN`. Tiga relasi membership aplikasi Smart Assistant dipasang untuk mempertahankan jalur `SET ROLE` pada uji.
- Seluruh 160.084 baris di 77 tabel cocok pada hitungan dan hash multiset baris. Hash `auth.users` mengecualikan kolom state sementara yang sengaja dibersihkan. Lima sequence cocok dengan snapshot dan pemeriksaan 112 FK menemukan nol orphan. `app_settings`, `restore_snapshots`, sesi, refresh token, flow state, dan one-time token kosong pada sasaran uji.
- Akun dan profil tetap punya selisih baseline satu akun tanpa profil. Klaim identitas yang tidak dikenal tidak bisa membaca profil atau riwayat login. Kedua fungsi trigger cocok dengan hash hasil review sebelum overlay dipasang. Signup dan login akun sintetis menghasilkan profil serta riwayat login di target uji. Login akun produksi tidak diuji.
- Container, network, dan volume sekali pakai dibersihkan setelah verifikasi. Stack rehearsal utama tetap memiliki 11 layanan sehat. Tahap ini membuktikan restore snapshot di lingkungan isolasi. Integrasi frontend, Edge bisnis, konfigurasi yang ditahan, dan arsip Neon masih menjadi pekerjaan terpisah.

## M3 — Integrasi awal di staging lokal

Staging `form-qc-staging` berjalan dengan build dari branch `codex/form-qc-self-hosted` pada 29 November 2026 WITA. Gunakan [halaman login staging](http://127.0.0.1:15730/login). Caddy menyajikan build frontend di `127.0.0.1:15730` dan gateway Supabase di `127.0.0.1:15731` adalah pintu masuk backend. Database, Auth, PostgREST, dan Edge Runtime berada di jaringan Docker internal.

- Volume PostgreSQL staging memuat snapshot yang sudah direkonsiliasi ulang. Cocok 160.084 baris di 77 tabel, 5 sequence sebelum uji aplikasi, 83 ACL, dan 112 pemeriksaan FK tanpa orphan. Sebanyak 39 akun dari Cloud diblokir untuk login di staging dan signup publik dinonaktifkan. Akun sintetis dan baris QA dari uji dihapus setelah verifikasi. Snapshot terenkripsi sumber tetap terpisah.
- `pages/DataQA.tsx` memanggil Edge Function `import-labhar` lewat adapter fungsi untuk mode Supabase. Mode REST tetap memakai `/api/import-labhar`. Uji Chromium membuktikan login sintetis dan dua upload XLSX pada kunci yang sama, dengan nilai kedua terbaca dari satu baris. Edge mengembalikan HTTP 401 tanpa token dan 403 untuk `guest`.
- Browser merender laporan tabular dan Komparasi QA–QC. PostgREST mengembalikan baris sintetis QA hasil impor dan satu ID dari hasil restore `analysis_records` untuk akun uji. Browser dibatasi ke dua origin staging selama tes. Permintaan stylesheet Google Fonts diblokir dan alur uji tetap berhasil. Penghitungan dan ekspor laporan secara menyeluruh masih terbuka.
- Edge menjaga verifikasi JWT aktif. Cache dependensi `main` dan `import-labhar` diisi lewat container persiapan tanpa file konfigurasi atau akses DB staging. Pemeriksaan worker `OPTIONS` melengkapi cache yang belum tersedia lewat `bundle`. PostgREST staging memakai `jit=off` dan `statement_timeout=30s` khusus koneksi `authenticator` di database `postgres` setelah timeout memuat cache skema. `pg_cron` tidak terpasang pada target ini, dan konfigurasi pengiriman email serta integrasi eksternal belum diaktifkan.
- Bukti privat disimpan di `%ProgramData%\FormQC-SelfHosted\<SID>\staging-20261129\restore.json` dan `integration.json`. Di direktori yang sama ada `compose.staging.yml` dan `upstream` untuk menjalankan Compose proyek `form-qc-staging`. Frontend berjalan pada container `form-qc-staging-frontend`. Container rehearsal awal dihentikan untuk mengurangi beban Docker, dan volume rehearsal masih tersedia.

### Audit Edge dan uji role operasional

Inventaris Cloud mencakup 22 slug dan konfigurasi JWT legacy. Seluruh ZIP sumber telah divalidasi dan diberi SHA-256. Delapan belas entry point berbeda dari padanan checkout, termasuk kandidat alias `read-archive`. Empat deployment tidak punya entry point di checkout. `analytic_sync` memuat pola kredensial tertanam dan disimpan di luar Git bersama arsip lain. Tidak ada eksekusi fungsi dari ZIP atau perubahan setting Cloud. [Matriks deployment dan caller](form-qc-edge-function-inventory.md)

| Pemeriksaan staging | Hasil |
| --- | --- |
| Operator | Login, pilih shift, dan simpan satu record Hourly dari browser. HTTP 201. Rute Daily dialihkan. |
| Analis | Login, pilih shift, dan simpan satu record Daily dari browser. HTTP 201. Rute Hourly dialihkan. |
| Guest dan manager | Penulisan fixture ditolak dengan HTTP 403. Manager membaca record dan agregasi dengan HTTP 200. |
| Tanpa login | Role `anon` membaca record QC sintetis dan hasil RPC `get_aggregated_report`, keduanya HTTP 200. |
| Validasi parameter | Mode ketat menolak nilai positif ketika `max_valid` bernilai SQL NULL. Fixture yang sama lulus setelah batas atas diisi. Salinan staging memiliki empat parameter kualitas manual aktif dengan batas atas NULL. |
| Pembersihan | Hierarki, parameter, record, akun, dan shift sintetis dihapus. Hitungan semua 77 tabel kembali cocok dengan 160.084 baris. |

Pemisahan layar Hourly/Daily teruji di browser. RLS penulisan yang diuji memeriksa role, sehingga pembatasan lintas plant dan tipe sampel di tingkat database masih perlu diuji tersendiri. Bukti uji ada di `%ProgramData%\FormQC-SelfHosted\<SID>\staging-20261129\qc-operational-roles.json`.

**Gate akses LAN.** Katalog staging dan Cloud sama-sama menunjukkan grant SELECT bagi `anon`, policy SELECT `PUBLIC` tanpa syarat, dan izin `anon` untuk memanggil RPC agregasi berjenis `SECURITY DEFINER`. Katalog Cloud dibaca melalui Supabase MCP dalam transaksi read-only. Uji HTTP hanya memakai fixture staging. Percobaan SQL di staging mencabut grant dan policy pada dua jalur tersebut sambil mempertahankan SELECT dan EXECUTE untuk `authenticated`. Transaksi di-rollback dan baseline terkonfirmasi kembali. Terapkan dan uji perbaikan di staging sebelum membuka akses LAN. Periksa pula view/RPC pelaporan lain dan caller operasional.

### Pembatasan baca QC dan validasi batas kosong

Overlay [QC read access staging](../deploy/supabase-self-hosted/qc-read-access.staging.sql) sudah dipasang pada `form-qc-staging` setelah rekonsiliasi snapshot. Overlay mencabut SELECT untuk `anon` dan `PUBLIC` dari `public.analysis_records`, menghapus policy baca tanpa syarat, dan mencabut EXECUTE pada `get_aggregated_report` serta `get_daily_report_for_export`. RPC ekspor harian ikut ditutup karena audit katalog menemukannya membaca tabel QC dengan `SECURITY DEFINER`. Hak `authenticated` dan `service_role` yang diperlukan tetap tersedia.

- Uji lewat gateway mengembalikan HTTP 401 pada ketiga jalur dengan API key publik saja maupun dengan JWT `anon`. Manager tetap bisa membaca record dan agregasi. Service role mendapatkan satu baris tervalidasi dengan nilai fixture yang benar dari RPC ekspor harian. Pengiriman laporan ke pihak luar masih tertahan.
- Modal dan spreadsheet kini menggunakan aturan rentang yang sama. Batas `NULL` atau tidak terisi membiarkan sisi tersebut terbuka. Batas bernilai nol tetap berlaku. Browser membuktikan operator menyimpan nilai positif dengan batas atas `NULL`, dan analis menyimpan nilai negatif dengan batas bawah `NULL`. Kedua role tetap ditolak saat melampaui batas yang terisi. Manager dan guest tetap mendapat HTTP 403 saat menulis.
- Login, unggah ulang XLSX QA, serta render laporan tabular dan Komparasi QA–QC lulus lagi pada build baru. Dua tes regresi rentang lulus. Suite penuh mencatat 194 lulus dan empat kegagalan Smart Assistant yang sudah muncul sebelum perbaikan ini.
- Bukti privat berada di `staging-20261129/qc-hardening-regression.json` dan `integration.json`. Fixture sintetis dibersihkan dan hitungan 77 tabel kembali sama dengan snapshot, yaitu 160.084 baris.

Saat membuat ulang staging dari snapshot, jalankan overlay dari worktree dengan DB berlabel proyek `form-qc-staging` dan gateway tetap terikat ke `127.0.0.1:15731`.

```powershell
Get-Content deploy/supabase-self-hosted/qc-read-access.staging.sql -Raw |
  docker --context desktop-linux exec -i form-qc-staging-db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1
```

[Rollback staging](../deploy/supabase-self-hosted/qc-read-access.staging.rollback.sql) mengembalikan grant dan policy snapshot. Uji apply, rollback, dan apply ulang berhasil. Container frontend lama disimpan dalam keadaan berhenti dengan nama `form-qc-staging-frontend-before-qc-hardening`. Build yang aktif memakai direktori privat `frontend-qc-hardening`. Cloud tidak diubah. Pembatasan lintas plant dan jenis sampel pada level database, HTTPS, dan akses LAN masih perlu diverifikasi.

### Uji scope PostgreSQL lintas plant dan jenis sampel

**Gate LAN gagal.** Uji pada PostgreSQL staging memakai dua plant, masing-masing dengan sampel Hourly (`hourly`) dan Daily (`composite`). Enam profil sintetis mencakup operator plant A, analis plant B, manager dan guest plant A, operator tanpa akses plant, serta admin sebagai kontrol. SQL berjalan sebagai role PostgreSQL `authenticated` dengan RLS aktif dan identitas fixture di `auth.uid()`. Pembanding menggunakan `allowed_plants` untuk akses baca dan aturan input Hourly/Daily yang berlaku di aplikasi. [SQL uji](../deploy/supabase-self-hosted/rehearsal/qc_scope_smoke.sql)

Dari 150 kasus, 54 operasi yang semestinya diizinkan berhasil. Dari 96 yang semestinya ditolak, 24 penulisan manager dan guest ditolak dan 72 operasi masih diizinkan.

| Jalur | Kasus di luar scope yang diizinkan | Hasil |
| --- | ---: | --- |
| SELECT `analysis_records` | 12 | Profil dengan akses satu plant bisa membaca plant lain. Operator tanpa grant plant bisa membaca kedua plant. |
| RPC `get_aggregated_report` | 12 | Agregasi mengembalikan data fixture di luar plant yang diizinkan. |
| RPC `get_daily_report_for_export` | 12 | Agregasi ekspor mengembalikan data fixture di luar plant yang diizinkan. |
| INSERT, UPDATE, dan UPSERT | 30 | Operator dan analis bisa menulis ke plant lain atau jenis sampel lain. Operator tanpa grant plant bisa menulis ke kedua plant. |
| UPDATE `sample_definition_id` | 6 | Operator dan analis bisa memindahkan record milik scope mereka ke sampel di luar scope. |

Policy SELECT pada `analysis_records` memeriksa identitas login. Policy INSERT/UPDATE memanggil `can_entry_data()`, yang memeriksa role profil tanpa melihat plant atau jenis sampel. Kedua RPC pelaporan memakai `SECURITY DEFINER` dan tidak menerapkan scope plant pada jalur yang diuji. Manager dan guest tetap tidak bisa menulis.

Semua fixture dibuat dalam satu transaksi dan di-rollback. Hitungan 77 tabel sebelum dan sesudah uji cocok dengan snapshot sebanyak 160.084 baris. Tidak ada perubahan skema, policy, atau konfigurasi Cloud. Staging tetap terikat ke localhost. Bukti privat per kasus ada di `staging-20261129/qc-postgres-scope-regression.json`.

Untuk mengulang sesudah hardening, jalankan dari worktree dan periksa `lan_scope_gate` pada hasil JSON. Hasil yang diharapkan adalah `pass` dan `unexpected_allowed: 0`.

```powershell
Get-Content deploy/supabase-self-hosted/rehearsal/qc_scope_smoke.sql -Raw |
  docker --context desktop-linux exec -i form-qc-staging-db psql -X -Atq -U supabase_admin -d postgres -v ON_ERROR_STOP=1
```

### Penegakan scope QC di staging

[Overlay scope plant](../deploy/supabase-self-hosted/qc-plant-scope.staging.sql) sudah diterapkan setelah overlay akses anonim. Policy staging menelusuri sampel melalui sub-unit dan unit ke plant. Seluruh 79 definisi sampel pada snapshot memiliki relasi ini. Scope profil dibaca dari `permissions.scope.plants`, lalu dari `allowed_plants` atau `plants` untuk profil lama. Grant `*` berlaku untuk semua plant, scope kosong tidak memberi akses, dan admin tetap memiliki akses global. Status akun mengikuti perilaku sebelumnya. Uji gateway mencakup akun sintetis berstatus `pending`, seperti sebagian besar profil pada snapshot.

- Operator menulis `hourly` dan analis menulis `composite` dalam plant yang diizinkan. UPDATE memeriksa scope record lama dan tujuan baru. Manager dan guest bisa membaca sesuai grant plant dan penulisan mereka tetap ditolak.
- Kedua RPC laporan berjalan dengan `SECURITY INVOKER`. Isi dan kontrak perhitungan dipertahankan. RLS memfilter akses pengguna, sementara `service_role` tetap dapat membaca untuk ekspor backend. Policy pembuatan profil hanya berlaku untuk backend. Trigger GoTrue tetap membuat profil, dan sesi pengguna tanpa profil tidak dapat membuat profil admin.
- Matriks PostgreSQL lulus **151 dari 151 kasus**, termasuk 97 penolakan yang diharapkan. Uji gateway mengembalikan daftar kosong atau nol record lintas plant pada REST dan kedua RPC, serta HTTP 403 untuk INSERT dan pemindahan record di luar plant atau jenis sampel. Uji regresi juga meluluskan operator Hourly, analis Daily, impor ulang XLSX QA, manager pada laporan, dan RPC ekspor harian dengan `service_role`. Uji perhitungan dari backend ekspor hanya memakai fixture dan tanpa pengiriman eksternal.
- Bukti privat ada di `staging-20261129/qc-postgres-scope-before-hardening.json`, `qc-postgres-scope-after-hardening.json`, dan `qc-plant-scope-gateway.json`. Fixture dibersihkan dan hitungan kembali cocok dengan snapshot sebanyak 160.084 baris di 77 tabel.

Setelah restore dan overlay akses anonim, jalankan overlay scope dengan gateway staging terikat ke loopback.

```powershell
Get-Content deploy/supabase-self-hosted/qc-plant-scope.staging.sql -Raw |
  docker --context desktop-linux exec -i form-qc-staging-db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1
```

[Rollback scope plant](../deploy/supabase-self-hosted/qc-plant-scope.staging.rollback.sql) mengembalikan policy sebelumnya sambil mempertahankan penolakan akses anonim. Uji apply, rollback, dan apply ulang lulus. Perubahan hanya diterapkan ke staging. Tahap berikutnya menambahkan pembatasan granular di bawah scope plant, sebagaimana dicatat di bawah.

### HTTPS loopback dan hardening granular

Pada 29 November 2026 WITA, frontend dan API dilayani dari satu origin HTTPS di `localhost:15732` melalui sidecar Caddy. Root CA uji hanya dimuat pada klien pengujian. TLS 1.3 dan ALPN HTTP/2 lulus untuk nama localhost serta IP loopback. Klien menolak hostname yang salah dan CA yang tidak dipercaya. Redirect HTTP mempertahankan path dan query. Semua port host staging masih terikat pada `127.0.0.1`.

- SPA, Auth, Storage dan heartbeat Realtime lulus. REST menolak akses QC anonim dan Edge menolak panggilan tanpa token. Proxy menutup passthrough endpoint admin Auth. Browser berhasil masuk dengan empat akun sintetis (operator, analis, manager, guest). Profil dan UUID cocok, logout berhasil dan refresh token ditolak sesudah logout. Keempat akun dan riwayat fixture dibersihkan.
- Build HTTPS lulus dengan satu origin dan tanpa URL gateway Cloud dalam aset. Pengujian browser memakai pin leaf khusus proses. GoTrue staging masih memakai origin HTTP pada `SITE_URL`, `API_EXTERNAL_URL` dan `SUPABASE_PUBLIC_URL`. DNS dan trust CA dari perangkat LAN, recovery SMTP, serta Google OAuth masih perlu diuji dengan konfigurasi target.
- Pemilik akun admin snapshot yang disetujui berhasil login dan logout dari browser loopback. Bukti GoTrue dan riwayat login cocok. Blokir staging dipasang kembali dan sesi tersisa nol. UAT dengan akun role operasional selain admin masih terbuka. Gunakan fixture untuk uji tulis. Bukti privat tersimpan di `staging-20261129/qc-approved-admin-uat.json`.
- Snapshot berisi 38 profil tanpa grant unit, sub-unit, atau kategori yang terisi. Matriks fixture terbaru menemukan 28 operasi yang semestinya ditolak pada baseline plant, terdiri dari 6 kasus scope unit, 12 kasus scope sub-unit serta 10 perubahan kategori. Semua uji fixture SQL dibatalkan. Trigger sinkronisasi katalog melaporkan bahwa foreign table Neon belum tersedia pada staging.
- [Overlay granular](../deploy/supabase-self-hosted/qc-granular-scope.staging.sql) mengiriskan plant dengan grant unit dan sub-unit. Daftar unit atau sub-unit kosong mempertahankan cakupan plant lama. Admin dan jalur backend mempertahankan aksesnya. Grant kategori membatasi perubahan nilai di `values` dan `production_values`. Pengguna tetap melihat nilai semua kategori pada record yang dapat dibaca. UPDATE dan UPSERT boleh membawa nilai lama di luar grant selama isinya tidak berubah.
- Overlay granular diterapkan pada `form-qc-staging-db` pada 29 November 2026 pukul 13.17 WITA. Setelah commit, koneksi baru mengonfirmasi scope unit dan sub-unit pada fungsi RLS serta trigger kategori aktif. Matriks granular lulus 68/68 (40 diizinkan, 28 ditolak) dan matriks plant lulus 151/151 (97 ditolak). Fixture dibatalkan dan jumlah profil kembali 38. Halaman login port 15734 mengembalikan HTTP 200 dan akses QC tanpa kredensial mengembalikan HTTP 401.
- **Rollback.** [SQL rollback granular](../deploy/supabase-self-hosted/qc-granular-scope.staging.rollback.sql) memulihkan fungsi akses plant dan menghapus trigger kategori. Uji rollback sebelum penerapan mengembalikan definisi fungsi plant sebelumnya dan 28 hasil diagnostik pembanding. Gunakan `docker --context desktop-linux exec -i form-qc-staging-db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1` dengan SQL rollback dari worktree, setelah mencocokkan label Compose project `form-qc-staging` dan service `db`. Ulangi matriks plant setelah rollback.
- Ke-38 profil staging masih memakai cakupan yang sudah tersimpan dan belum memiliki grant granular terisi. Pemberian grant akun operasional dan UAT browser dengan grant tersebut masih terbuka. UI pengaturan scope belum menyediakan pemilih unit dan sub-unit.
- Modal desktop, spreadsheet dan formulir mobile menjaga nilai lama di luar grant. Editor izin mempertahankan kategori yang sudah disimpan. Build kandidat telah lulus pada rehearsal dan 56 tes fokus Evaluasi Mutu serta input QC lulus ulang setelah overlay aktif.
- Bukti privat berada di `staging-20261129/qc-https-loopback-verification.json`, `qc-granular-scope-before-hardening.json`, `qc-granular-scope-apply-rollback.jsonl`, dan `qc-granular-build.log`. [Matriks SQL](../deploy/supabase-self-hosted/rehearsal/qc_granular_scope_smoke.sql) mengembalikan error jika izin di luar scope masih lolos. Mode diagnostik baseline dapat dijalankan dengan `-v qc_granular_diagnostic=true`.

### Arah akses setelah keputusan operator

Target memakai Docker Compose pada Windows dengan WSL2 atau Linux. Browser di host membuka aplikasi melalui localhost, sedangkan perangkat lain memakai domain HTTPS yang sama dari dalam atau luar jaringan. DNS dan CA internal serta akses langsung melalui IP LAN ditunda.

Cloudflare Tunnel menjadi jalur utama untuk domain kustom `qcst.my.id`. Uji pilot pada subdomain terpisah dengan fixture dan akses penguji yang dibatasi. Arahkan tunnel hanya ke reverse proxy aplikasi. Gunakan Tailscale Serve atau SSH untuk Studio dan administrasi privat bila diperlukan. Saat kedua alamat tersedia, verifikasi localhost dari server dan HTTPS dari perangkat di luar jaringan, termasuk Auth, akses role, upload QA, dan Realtime. Uji pula bahwa localhost tetap berfungsi saat tunnel berhenti. [Topologi dan gate terbaru](superpowers/plans/2026-11-27-form-qc-supabase-self-hosted-migration.md#jalur-akses-yang-dipilih-pada-29-november-2026-wita)

### Implementasi localhost dan pilot Cloudflare

Pada 29 November 2026 WITA, [overlay reverse proxy](../deploy/supabase-self-hosted/compose.access.yml) dan [overlay konektor](../deploy/supabase-self-hosted/compose.access.tunnel.yml) tersedia di worktree. Project loopback `form-qc-access-local` menyajikan frontend dan API di `http://localhost:15734/login` dan menggunakan gateway staging yang sudah berjalan. Project `form-qc-access-pilot` memakai gateway rehearsal terpisah dan listener `http://localhost:15737/login`. Pilot diisi DDL lokal untuk 77 tabel aplikasi dengan nol row dan nol akun atau identitas Auth. Data snapshot Cloud tetap berada di staging loopback.

- Caddy memakai listener `8080` untuk `localhost` dan listener `8081` untuk hostname `QC_PUBLIC_HOST`. Hanya `8080` yang dipublikasikan pada host, terikat ke `127.0.0.1`. Konektor hanya bergabung ke network tunnel milik project. Caddy meneruskan Auth, REST, Edge, Storage dan Realtime, memeriksa hostname, serta mengembalikan 404 untuk jalur Studio dan admin Auth. Respons API dan shell SPA memakai `private, no-store`. Aset build yang hilang mengembalikan 404. Gunakan Docker Engine 28 atau lebih baru untuk isolasi port loopback di host baru. [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)
- [Build frontend](../scripts/supabase-self-hosted/build_access_frontend.mjs) menerima `QC_PUBLIC_SUPABASE_KEY` dari proses operator dan direktori output kosong. Vite memakai allowlist konfigurasi publik, mengabaikan `.env*` repo pada mode build akses, dan menolak key yang ber-claim `service_role`. URL REST/Auth mengikuti origin browser. Set `QC_CANONICAL_APP_URL` ke domain HTTPS untuk link Google atau recovery. Backend pilot memakai `SITE_URL` dan `SUPABASE_PUBLIC_URL` kanonik serta `API_EXTERNAL_URL` dengan `/auth/v1`. Signup dinonaktifkan. Gunakan `pilot-origin.env` sesudah `.env` upstream ketika membuat ulang container rehearsal.
- Chromium membuktikan login, profil dan logout akun sintetis dengan bundle yang sama melalui localhost dan hostname HTTPS simulasi. Auth, REST, Edge, Storage, WebSocket Realtime, pembatasan hostname, dan penolakan jalur admin lulus. Fixture dan TLS sidecar dibersihkan. Bukti privat ada di `staging-20261129/access-local-20261129/same-origin-verification.json`. Simulasi memakai DNS override lokal dan CA khusus uji. Verifikasi Cloudflare dari jaringan luar masih terbuka.

Untuk menggunakan konfigurasi ini, salin [contoh variabel](../deploy/supabase-self-hosted/access.env.example) ke direktori runtime privat. Isi jaringan client gateway, alamat gateway dalam Docker, path build dan port loopback. Perintah di bawah dijalankan dari root worktree. Gunakan Docker context `desktop-linux` jika diperlukan pada Windows. Nama project dan file env harus sama pada tindakan start, stop, dan readback.

```text
node scripts/supabase-self-hosted/build_access_frontend.mjs <direktori-build-kosong>
docker compose --project-name form-qc-access-pilot --env-file <pilot-access.env> -f deploy/supabase-self-hosted/compose.access.yml config --quiet
docker compose --project-name form-qc-access-pilot --env-file <pilot-access.env> -f deploy/supabase-self-hosted/compose.access.yml up -d --wait
```

#### Publikasi pilot terlindungi

1. Gunakan `laphar-staging.qcst.my.id` sebagai hostname uji. Buat Cloudflare Access application untuk hostname pilot dengan daftar penguji yang disetujui. Buat named tunnel `form-qc-access-pilot`, arahkan published application ke `http://qc-proxy:8081`, dan aktifkan **Protect with Access** pada route. Pastikan HTTP Host Header tetap sama dengan `QC_PUBLIC_HOST`. Gunakan DNS `laphar.qcst.my.id` yang ada sampai cutover. [Cloudflare Access dan Tunnel](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
2. Isi `QC_CLOUDFLARED_IMAGE` dengan versi atau digest image yang dipatok. Isi `QC_TUNNEL_TOKEN_FILE` dengan path file token di direktori privat. File secret hanya dibaca konektor. Compose memakai izin file yang ada di host. Pada Linux, pastikan UID/GID image yang dipilih dapat membaca mount. Image resmi biasanya memakai `65532`. Operator dapat memakai grup yang sesuai atau ACL untuk file token di direktori host `0700`. Verifikasi keterbacaan tanpa mencetak isi token. [Token file cloudflared](https://developers.cloudflare.com/tunnel/reference/run-parameters/#token-file) · [Docker Compose secrets](https://docs.docker.com/reference/compose-file/services/#secrets)
3. Jalankan Compose yang sama dengan tambahan `-f deploy/supabase-self-hosted/compose.access.tunnel.yml`. Verifikasi konektor sehat, klien tanpa sesi Access ditolak, dan penguji dari jaringan luar bisa login ke Form QC menggunakan fixture. Uji Auth callback, Edge yang digunakan, scope akun, upload yang diizinkan serta Realtime. Pastikan respons API privat tidak masuk cache Cloudflare.
4. Rollback pilot dengan `docker compose` memakai kedua file lalu `stop cloudflared`. Buktikan port loopback tetap melayani aplikasi. Hapus atau nonaktifkan route pilot di akun Cloudflare jika pilot berakhir.

Cloudflare Access untuk `laphar-staging.qcst.my.id` memakai satu penguji yang disetujui. Named tunnel `form-qc-access-pilot` memiliki route ke `http://qc-proxy:8081` dengan validasi JWT di konektor dan audience khusus aplikasi pilot. DNS publik dan TLS lulus. Permintaan HTTPS tanpa sesi menerima HTTP 302 menuju Cloudflare Access. Resolver workstation masih menyimpan hasil negatif dari sebelum record dibuat saat bukti pertama diambil.

Pilot lokal lulus uji login password, pembacaan role manager, dan logout dari port 15737. Fixture dibersihkan. Startup gateway pilot memakai `api-gw` dan `functions` tanpa Studio setelah timeout healthcheck Studio. Bukti privat ada di `access-local-20261129/pilot-schema-only.json` dan `pilot-auth-smoke.json`. Konektor utama memakai `cloudflare/cloudflared:2026.11.2`, terdaftar di Cloudflare dan memuat route dengan Access required. Replika pemulihan sementara dihentikan setelah konektor utama siap. Browser membuka halaman login Cloudflare Access pada domain pilot. Dari sesi browser yang sudah melewati Cloudflare Access, akun manager sintetis berhasil login ke Dashboard di domain HTTPS dan logout kembali ke halaman login. GoTrue mencatat kedua aksi. Akun, sesi, dan profil fixture dibersihkan, masing-masing kembali nol. Bukti privat ada di `access-local-20261129/pilot-external-browser-uat.json`. Login email tanpa akun aplikasi mengembalikan HTTP 400 `Invalid login credentials`. Cloudflare Access mengizinkan identitas pada lapisan tunnel. Login CemLab QC memerlukan akun Supabase Auth pada backend pilot. Satu permintaan browser menerima 502 sebelum konektor terdaftar kembali, lalu login dan logout lulus.

Pada 29 November 2026 WITA, akun nonadmin pilot dengan role Guest membuka Laporan Mutu Semen dan Data Tabular melalui `https://laphar-staging.qcst.my.id`. Navigasi utama menampilkan menu laporan. CemLab QC tidak menampilkan menu input QC atau konfigurasi. Laporan Mutu Semen menampilkan kondisi kosong sesuai data pilot. Sesi browser sudah aktif saat uji. Audit Auth dan riwayat login cocok pada 11.47 WITA. Logout kembali ke `/login` pada 13.10 WITA dan database pilot mengonfirmasi nol sesi untuk akun tersebut. Uji ini memakai browser pada host dan mencakup akses UI Guest melalui domain HTTPS.

### Perbaikan Auth staging dan UAT akun operasional

Pada 29 November 2026 WITA, GoTrue di staging `localhost:15734` mengembalikan HTTP 500 `Database error querying schema` saat membaca `banned_until = infinity`. Uji melalui Caddy mereproduksi masalah pada fixture. Setelah [overlay staging](../deploy/supabase-self-hosted/qc-auth-staging-bans.sql) diterapkan pada fixture, login ditolak dengan HTTP 400 `user_banned` dan tidak menghasilkan sesi. Login fixture yang dibuka sebelum perubahan lulus HTTP 200. Fixture dibersihkan.

Overlay kemudian diterapkan pada 39 akun hasil restore di staging lokal. Seluruhnya tetap diblokir sampai `2099-12-31T23:59:59Z`, dengan nol nilai `infinity`, 38 profil dan nol sesi aktif sesudah apply. Gunakan timestamp konkret saat menyiapkan hold akun pada staging berikutnya. Simpan hasil SQL apply secara privat karena hasilnya memuat ID akun. Bukti uji dan apply berada di `staging-20261129/staging-auth-ban-regression.json` dan `staging-auth-bans-applied.json`.

Rollback memakai `staging-auth-bans-rollback-20261129.json` yang ditulis sebelum apply. Dalam satu transaksi di DB `form-qc-staging-db`, kembalikan `prior_ban` hanya untuk ID yang tercantum dan masih mempunyai nilai `new_ban`. Cocokkan hitungan yang diubah dengan receipt. Nilai lama akan membuat GoTrue gagal membaca akun tersebut lagi.

Setelah apply, Chromium login lewat port 15734 untuk tiga akun sintetis. Operator dan analis mencapai Setup Shift Login. Manager mencapai Dashboard. Role profil cocok, logout mengembalikan HTTP 204 dan refresh token lama ditolak. Fixture dibersihkan. Bukti privat tersimpan di `staging-20261129/staging-auth-role-browser-15734.json`.

Pada 29 November 2026 WITA, pemilik akun admin hasil restore berhasil login dengan password dan logout melalui proxy final di `http://127.0.0.1:15734`. Watchdog mencatat login, logout, dan pemulihan blokir. Kueri baca ulang pada database staging mengonfirmasi blokir aktif dan nol sesi untuk akun tersebut. Bukti privat tersimpan di `staging-20261129/qc-approved-admin-uat-15734-retry2-closed.json`.

Signup staging tetap dinonaktifkan. Google OAuth staging belum diaktifkan dan pengiriman SMTP recovery masih perlu verifikasi. UAT akun salinan dibatasi pada akun yang disetujui secara eksplisit. Untuk sesi admin lewat port 15734, buka hanya akun yang disetujui secara sementara. Watchdog memulihkan nilai blokir asli dan memeriksa sisa sesi setelah logout atau batas waktu.

#### Pilot Cloudflare memakai staging lokal

Pada 29 November 2026 sekitar pukul 18.00 WITA, pengguna menyetujui penggunaan akun dan snapshot QC/QA staging lokal melalui hostname pilot. Konektor yang sudah ada tetap menuju `http://qc-proxy:8081` dengan validasi token Cloudflare Access. Alias `qc-proxy` pada network `form-qc-access-pilot_tunnel` sekarang dimiliki proxy staging lokal. Proxy itu memakai `form-qc-staging-gateway:8000` dan build same-origin `frontend-v2` dengan kunci publik staging. Halaman loopback 15734 dan hostname pilot memakai database, akun, dan izin granular yang sama.

Gateway privat mengonfirmasi 39 akun terbuka sebelum peralihan. Browser yang sudah melewati Cloudflare Access membuka domain pilot dan mencapai halaman login CemLab QC setelah reload. Permintaan tanpa sesi Access ke halaman laporan, Auth dan REST tetap diarahkan ke Cloudflare Access. Kebijakan dan daftar penguji Access dipertahankan. Kredensial akun dari snapshot digunakan pada tahap login CemLab QC.

Konfigurasi privat `pilot-access.env` sudah lulus pemeriksaan Compose dengan gateway dan build staging, sehingga pembuatan ulang service pilot memakai target yang sama. Env lama disimpan sebagai `pilot-access-before-shared-staging-20261129-180014.env`. Proxy rehearsal lama masih berjalan pada loopback 15737 dengan konfigurasi lamanya dan terlepas dari network tunnel sehingga tersedia untuk rollback.

**Rollback pilot.** Pulihkan env lama di direktori runtime privat. Selama proxy rehearsal asli masih berjalan dengan konfigurasi asal, pasang kembali proxy itu ke network tunnel dengan alias `qc-proxy`, lalu lepaskan proxy staging dari network pilot. Jika proxy rehearsal sudah direcreate dengan target staging, buat ulang service `qc-proxy` berdasarkan env lama sebelum mengembalikan alias. Periksa hanya proxy yang dipilih dan konektor yang berada di network pilot. Ulangi uji Cloudflare Access dan loopback 15734.

#### Pemulihan Error 1033

Pada 29 November 2026 pukul 18.05 WITA, origin lokal masih merespons, tetapi `cloudflared` Docker berulang kali gagal menyambung lewat QUIC. Koneksi QUIC terdaftar ulang sementara dan Error 1033 muncul kembali. Workstation berhasil menjangkau endpoint Cloudflare pada TCP 7844. Operasi Compose dan pembuatan replika Docker berhenti pada timeout.

Jalur pemulihan memakai `cloudflared` Windows 2026.11.2 dengan SHA-256 yang cocok dengan rilis resmi. Konektor cadangan berjalan melalui HTTP/2 dengan tunnel pilot dan validasi JWT Access yang sudah ada. Relay privat `pilot-host-http2-relay.cjs` hanya mendengarkan di `127.0.0.1:18081`, menerima nama origin pilot yang ditetapkan, dan meneruskan ke staging Docker di `127.0.0.1:15734`. Metrik lokal di `127.0.0.1:18082` menunjukkan empat koneksi aktif dan respons HTTP 200 dari konektor cadangan saat browser memuat halaman login CemLab QC. Permintaan publik tanpa sesi ke laporan, Auth dan REST tetap diarahkan ke Cloudflare Access.

Konektor cadangan berjalan sebagai proses latar belakang di Windows dan bergantung pada origin Docker yang tersedia. Beberapa probe Docker macet, kemudian permintaan langsung ke proxy staging dan gateway kembali HTTP 200. Pemulihan ini belum menguji restart Windows atau perbaikan permanen engine Docker. Konfigurasi privat `pilot-tunnel-http2.override.yml` sudah dirender dan diperiksa. Jalur Docker HTTP/2 baru dapat dianggap aktif setelah konteks Docker kembali dapat membuat atau menjalankan konektornya. [Cloudflare Tunnel troubleshooting](https://developers.cloudflare.com/tunnel/troubleshooting/)

### Akses akun staging untuk UAT

Pada 29 November 2026 pukul 17.19 WITA, operator meminta pembukaan seluruh akun hasil restore di staging Docker loopback. Baseline menunjukkan 39 akun dengan blokir staging yang seragam. Setelah commit, 39 akun terbuka dan nol akun terblokir. Perubahan hanya menyentuh `auth.users.banned_until` pada `form-qc-staging-db`. Signup publik masih dinonaktifkan. Halaman login port 15734 mengembalikan HTTP 200.

Sebelum commit, uji transaksi membuktikan pembukaan dan pemulihan blokir semua 39 akun. Catatan privat `staging-20261129/staging-unlock-all-preapply-20261129-171947.json` menyimpan ID dan timestamp awal untuk rollback. Pulihkan timestamp hanya pada ID yang tercantum dan masih memiliki `banned_until` kosong. Cocokkan jumlah yang diubah sebelum commit. Akses staging yang aktif juga perlu ditutup bila rollback dilakukan setelah pengguna memperoleh sesi.

### Verifikasi Edge, integrasi, dan Cron

Audit 29 November 2026 WITA mencakup runtime staging loopback `form-qc-staging` dan metadata produksi melalui MCP baca saja. Enam layanan inti yang diperiksa melaporkan sehat. Edge Runtime `v1.79.2` memakai `VERIFY_JWT=true` dan jaringan Docker internal. Direktori runtime memuat satu dari 22 slug bisnis Cloud, yaitu `import-labhar`. SHA-256 entry point staging cocok dengan checkout. Dispatcher `main` dan dependensi `_shared` juga terpasang. [Inventaris slug dan pemanggil](form-qc-edge-function-inventory.md)

| Jalur | Hasil dan batas verifikasi |
| --- | --- |
| Impor QA dari UI | Uji API dengan sesi manager lewat proxy port 15734 lulus dua kali (HTTP 200). Kunci yang sama menghasilkan satu record dengan nilai impor kedua di PostgREST. Payload kosong ditolak HTTP 400, guest HTTP 403, dan tanpa bearer atau dengan bearer invalid HTTP 401. Dua akun serta baris fixture dibersihkan. |
| Writer LIMS Python dan VBA | Sumber checkout masih mengarah ke URL Supabase Cloud. Uji UI membuktikan kontrak payload staging dengan sesi pengguna. Perpindahan URL dan autentikasi writer LIMS masih terbuka. |
| Auth, Storage, dan Realtime | Login password akun sintetis lulus. Google OAuth dan signup publik nonaktif. Host SMTP lokal atau placeholder terkonfigurasi tanpa autentikasi. Pengiriman recovery belum diuji. Storage health HTTP 200 dan WebSocket Realtime HTTP 101 dengan balasan heartbeat Phoenix. |
| Power BI dan NCQR | `sync-powerbi` dan `ncqr-auto-detect` belum dimuat. Env Entra/Power BI belum terisi. Uji berikutnya memerlukan dataset Power BI uji serta fixture NCQR untuk membuktikan insiden dan deduplikasi. |
| Google Sheets dan WhatsApp | Fungsi ekspor serta kirim laporan belum dimuat. Konfigurasi Google dan WuzAPI belum terisi pada Edge. Bukti pengiriman menunggu sheet dan penerima uji. |
| Arsip, backup, dan analitik | Fungsi terkait belum dimuat. `NEON_DB_URL` belum terisi. Staging tidak memiliki foreign server atau foreign table. Empat tabel arsip/backup belum ada pada staging. Verifikasi sumber, target restore, dan salin-baca ulang harus lulus sebelum menguji penghapusan. |
| Smart Assistant | Tiga slug belum dimuat dan DSN auth/reader/store belum terisi. Jalur role, penyimpanan, dan provider belum dapat diuji pada staging. |
| Cron dan pg_net | PostgreSQL 17.6 memakai UTC. `pg_net` 0.20.3 terpasang. Probe dari DB ke gateway internal mendapat HTTP 200 untuk Storage dan HTTP 401 untuk Auth tanpa kredensial. Kedua enqueue SQL berhasil. `pg_cron` 1.6.4 tersedia pada image, tetapi extension dan katalog `cron.job` belum ada pada staging. `CRON_SECRET` tidak terisi di Edge. |

**Baseline Cloud.** Terdapat 10 job dengan zona GMT, enam aktif dan empat nonaktif. Selama 48 jam sampai pemeriksaan sekitar 16.38 WITA, enam job aktif mencatat 126 eksekusi SQL sukses dan nol gagal. Lima memakai URL literal Cloud dan job Power BI merujuk Vault. Keberhasilan SQL menunjukkan enqueue berhasil. Penelusuran tiap job masih perlu mengaitkan request ID dengan status HTTP dan hasil bisnis. `export_logs` tidak memiliki baris pada periode itu, dan paket `export-to-sheets` aktif tidak merujuk tabel tersebut. `backup_sync_logs` mencatat 50 hasil sukses dari jalur yang dipakai `analytic_sync` dan `replicator`. Katalog Cloud tidak menemukan `public.archiving_logs`, walaupun paket `archiver` merujuknya. Angka backup dan status SQL belum membuktikan rekonsiliasi arsip, penulisan sheet, atau upsert Power BI.

**Rehearsal scheduler.** Dua percobaan container PostgreSQL sintetis berhenti karena Docker melewati batas waktu pada operasi `run` dan `create`. Pemeriksaan cleanup menemukan nol container uji milik percobaan. Siklus scheduler lengkap masih terbuka. Audit menjalankan impor fixture dan probe internal. Job bisnis serta pengiriman vendor belum dijalankan, dan scheduler staging belum diaktifkan.

## M4 — Pemeriksaan host, backup, dan simulasi cutover

Penilaian teknis 29 November 2026 WITA adalah **No-Go untuk cutover produksi**. Simulasi mekanisme database lulus pada fixture. Verifikasi host final, pemulihan dari media luar host, dan rehearsal lengkap masih terbuka.

| Area | Bukti aktual | Gate yang masih terbuka |
| --- | --- | --- |
| Host | Workstation Windows 11 Pro memiliki 14 core dan 20 logical processor. Docker 29.9.2 dan Compose 5.6.1 berjalan via WSL2. Konfigurasi WSL memberi Docker 2 vCPU dan 4 GB, di bawah acuan kapasitas rehearsal pada rencana. VHD data Docker berada pada drive F berjenis USB dengan sekitar 368 GiB ruang bebas saat diperiksa. Docker Desktop mencatat `AutoStart=false`. DB dan Edge staging sehat. Proxy loopback dan domain produksi masing-masing memberi HTTP 200. Domain pilot memberi HTTP 302 dengan TLS yang diterima oleh workstation. | Host produksi khusus dan pemilik operasional belum tercatat. Uji bootstrap ulang, kapasitas di bawah beban, jalur administrasi privat, dan akses pilot dari perangkat luar masih diperlukan pada mesin yang ditetapkan. |
| Backup Supabase | Snapshot 28 November pukul 22.16 WITA (12.662.731 byte untuk tiga artefak tersegel) lulus 3 checksum SHA-256, pembukaan DPAPI, autentikasi kedua arsip AES-GCM, dan penolakan salinan yang diubah. ACL direktori hanya memberi akses kepada akun pembuat dan LocalSystem. `pg_restore` 17 dari image staging dipakai hanya untuk membaca arsip ke memori. Terverifikasi 77 DDL tabel, 160.084 baris dari 77 tabel data, dan lima sequence. Count cocok per tabel dengan laporan restore sebelumnya. Pemeriksaan ini selesai dalam 17,22 detik saat umur backup 18,6 jam. | Arsip belum portabel lintas host dengan pembungkus DPAPI yang sekarang. Bukti backup berkala dan salinan luar host untuk DB, Neon, konfigurasi dan key material belum tersedia. Restore PostgreSQL 17 ke Docker kosong pernah lulus pada M2. Percobaan ulang kali ini berhenti saat `docker run` untuk membaca arsip melewati 90 detik dan belum masuk tahap restore. |
| Snapshot final | Pemeriksaan Cloud baca saja pukul 16.55 WITA menunjukkan 87.286 baris QC, dibanding 87.017 di snapshot. Selisih bersih 269 baris. Jumlah QA tetap 18.497, Storage 0 bucket dan 0 objek, dan enam job Cloud masih aktif. | Ambil snapshot baru setelah freeze writer dan antrean dikonfirmasi berhenti. Rekonsiliasi data dan identitas pada target final. Hitungan Cloud ini merupakan observasi sebelum freeze. |
| Simulasi cutover | Dua cluster PostgreSQL 16.13 sementara dan proxy fixture terikat ke loopback. Freeze menunggu transaksi tulis yang sedang berjalan selesai. Lima operasi terhadap data dan identitas fixture ditolak untuk masing-masing dari tiga jalur uji, termasuk peran backend dan kontrol mode replica. Backup sintetis dipulihkan dengan kecocokan data dan state sequence. | Ulangi pada Supabase/PostgreSQL 17 di host final. Cakup GoTrue, Data API, RPC, Edge, LIMS, Cron, dan writer aktual. Simulasi ini memakai tabel identitas fixture serta proxy lokal. |

### Hasil simulasi rollback

- Sebelum target menerima write, proxy beralih ke target dan membaca baseline yang sama. Freeze target menolak POST dengan HTTP 503. Setelah sumber dibuka kembali, proxy membaca baseline yang sama dari sumber.
- Setelah target menerima write, target dibekukan. Perbandingan berdasarkan PK mendeteksi satu insert, satu update dan satu delete QC, serta satu perubahan identitas fixture. Replay ke sumber dan pemulihan sequence menghasilkan fingerprint sumber dan target yang identik sebelum dibuka kembali. POST berikutnya ke sumber menghasilkan ID lanjutan yang benar.
- Simulasi selesai dalam 6,11 detik untuk fixture. Kedua cluster dibersihkan dan DB staging tetap sehat. Angka ini mengukur fixture lokal. RTO produksi dan window cutover masih harus diukur pada data dan host yang ditetapkan.

## Handoff

Siapkan konfigurasi reverse proxy dan tunnel untuk domain pilot setelah hostname dan host Docker ditetapkan. Overlay granular aktif di staging loopback. Tetapkan grant akun operasional dan uji lewat browser sebelum cutover. Lanjutkan UAT akun Operator, Analis, dan Manager yang disetujui, serta verifikasi akses HTTPS dari luar jaringan. Lanjutkan dari [verifikasi Edge, integrasi, dan Cron](#verifikasi-edge-integrasi-dan-cron). Porting fungsi prioritas, ekspor Neon, dan verifikasi sumber arsip masih terbuka. Gunakan tujuan uji sebelum menjadwalkan job bisnis. [Gate host, backup, dan simulasi](#m4--pemeriksaan-host-backup-dan-simulasi-cutover) masih menahan cutover produksi. Penggabungan tabel dijadwalkan setelah cutover dan stabilisasi.
