# Evaluasi Mutu Semen

## Untuk pengguna

Halaman tersedia di `/dashboard/analysis/cement-evaluation` dan hanya muncul
bila permission `analysis.cement_evaluation` aktif. Satu baris mewakili satu
`production date × produk semen`.

1. Pilih produk, tanggal mulai, dan tanggal akhir.
2. Gunakan filter outcome, severity, insight, dan minimum completeness.
3. Pilih preset kolom **Ringkas**, **QA–QC**, **Proses**, atau **Semua**.
4. Klik baris untuk melihat target, maturity/due date, count, exclusion,
   freshness, kandidat XRD, dan rule evidence.
5. Gunakan **Export Excel** untuk mengekspor baris yang lolos filter. Workbook
   memisahkan nilai evaluasi, metadata baris, dan insight evidence.

Arti state penting:

- `AVAILABLE`: nilai finite tersedia; nol tetap valid bila mapping mengizinkan.
- `PENDING_NOT_MATURE`: hasil belum jatuh tempo, bukan kegagalan.
- `OVERDUE_MISSING`: hasil sudah jatuh tempo tetapi belum tersedia.
- `SOURCE_STALE`: freshness sumber tidak cukup.
- `INVALID`: nilai/unit/range tidak valid.
- `NO_TARGET`: nilai tersedia tetapi target approved belum ada; bukan PASS.

XRD `CANDIDATE_WINDOW` menampilkan D, D-1, dan D-2 sebagai kandidat terpisah.
Kandidat tidak dianggap sebagai nilai clinker efektif tunggal. Nilai weighted
hanya dihitung jika strategi `WEIGHTED_WINDOW` dikonfigurasi dengan bobot
non-negatif, satu bobot per kandidat, dan total tepat 1.

### PSD sebagai evidence pendukung

Setelah migration M5 tersedia pada environment, preset **Proses** menampilkan
group PSD. Gunakan **Parameter PSD** untuk memilih kolom dari catalog mapping.
Sembilan default adalah Dx10/Dx50/Dx90, di bawah 3 µm, rentang 3–30 µm,
di atas 45 µm, Span, Specific Surface Area, dan Uniformity.

- nilai pada tanggal yang sama diagregasi sesuai mapping; default-nya `MEAN`
  dengan valid/total/excluded count;
- detail baris menyimpan record ID, source sample name, workbook, dan waktu
  update; export hanya membawa parameter PSD yang dipilih;
- PSD tidak masuk denominator completeness dan bukan authority target/outcome;
- missing PSD tidak mengubah PASS menjadi FAIL;
- unit yang belum dibuktikan controlled specification tampil tanpa unit, bukan
  dengan satuan tebakan.

## Untuk admin/manager

### Aktivasi akses

Di Configuration → User Management → Granular Permissions → Analysis, aktifkan
**Evaluasi Mutu Semen** untuk user yang sudah mengikuti UAT. Permission baru
default **off** untuk profil non-admin.

### Troubleshooting read/RLS

Pada direct Supabase mode, halaman memverifikasi session user dan memanggil
`can_access_cement_evaluation_sample` sebelum membaca profile evaluasi. Tombol
**Refresh** juga memuat ulang `user_profiles` dari database; role/access rules
di cache browser tidak dipakai sebagai authority.

- Pesan `Akses RLS ... ditolak` berarti permission
  `analysis.cement_evaluation` atau scope plant user session aktual belum sesuai.
- Pesan `profil evaluasi aktif ... tidak ditemukan` berarti access helper sudah
  lolos, tetapi sample UUID, project Supabase, `is_active`, atau effective date
  profile tidak cocok.
- Target kosong bukan penyebab nol row; row tetap dibuat dan outcome tanpa
  target berstatus `NO_TARGET`.

Jangan melonggarkan policy RLS untuk menghilangkan pesan. Perbaiki profile atau
scope user yang benar, lalu tekan **Refresh** kembali.

Resolved issue `CEM-EVAL-211`: helper production sebelumnya memakai nama variabel
`current_role`, yang bertabrakan dengan keyword PostgreSQL `CURRENT_ROLE`.
Akibatnya admin terautentikasi ditolak walaupun profile database benar.
Migration repair `20260730150000_repair_cement_evaluation_read_access.sql`
sudah diterapkan ke production pada 2026-07-30 19:44 WITA. Postflight dan
authenticated browser smoke lulus; jangan mengubah permission profile sebagai
workaround bila masalah serupa muncul kembali.

### Konfigurasi

Konfigurasi disimpan pada:

- `cement_evaluation_profiles`;
- `cement_evaluation_parameter_map`;
- `cement_evaluation_targets`.

Migration `20260804100000_integrate_psd_cement_evaluation.sql` memperluas source
type/map untuk `PSD`, menambahkan sembilan mapping default per active profile
mulai 2026-06-01, dan policy scoped read untuk active PSD rows. Migration ini
dilaporkan sudah diterapkan manual oleh user di Supabase; postflight RLS/count
dan authenticated UAT masih perlu dijalankan.

Endpoint mutasi profile/mapping dan target hanya menerima role admin/manager,
memvalidasi payload di server, dan menulis audit log. Profile dan mapping harus
effective-dated. Target yang dipakai engine hanya target `APPROVED`; unit,
referensi spesifikasi, approver, dan periode efektif wajib valid serta tidak
boleh overlap.

Jangan mengisi target sementara. Nilai target CM552/CM553, unit, specification
reference, dan approver harus berasal dari process owner resmi. Draft boleh
disimpan tetapi tidak memengaruhi evaluasi.

### Input target per plant

Admin atau manager memilih **Plant** lalu **Produk semen** pada halaman Evaluasi
Mutu Semen, kemudian menekan **Input target**. Modal juga memiliki selector
Plant → Produk sendiri sehingga target plant lain dapat disiapkan tanpa menutup
modal. Katalog hanya menampilkan finished-cement sample; feeder seperti clinker,
gypsum, limestone, trass, atau fly ash tidak ditampilkan sebagai produk target.
Tabel input mencakup parameter, min/max/nominal, warning band, unit, periode
efektif, referensi spesifikasi/revisi, dan status approval.

Target disimpan pada `cement_evaluation_targets` dengan
`cement_sample_id` sebagai scope produk. Plant diturunkan dari hierarchy sample;
karena itu target Tonasa 5 tidak diwariskan ke Tonasa 2/3 atau Tonasa 4.
Gunakan produk aktual dari masing-masing plant dan isi target berdasarkan
spesifikasi terkendali plant tersebut.

Tombol **Muat draft intake Tonasa 5** hanya tersedia untuk sample Tonasa 5 dan
hanya memuat angka yang telah diberikan pada CEM-EVAL-205. Draft ini belum dapat
disimpan sampai unit setting, periode efektif, serta referensi
spesifikasi/revisi dilengkapi. Memilih `APPROVED` mengatribusikan user login
sebagai approver; target approved yang overlap akan ditolak.

Tonasa 4 dan Tonasa 2/3 tidak mempunyai draft-loader otomatis. Modal menampilkan
empty-state sampai spesifikasi terkendali plant tersebut diberikan; jangan
menyalin angka Tonasa 5. Jika tabel evaluasi memberi diagnostic profile aktif
tidak ditemukan, target editor tetap dapat dipakai untuk persiapan target, tetapi
evaluation row baru dapat dihitung setelah profile dan parameter mapping produk
tersebut dikonfigurasi.

Profile dan mapping lintas plant diterapkan oleh migration
`20260731120000_add_cross_plant_cement_evaluation_profiles.sql`. Migration
menurunkan feeder dari `cement_report_conf.feeder_config` serta parameter dari
metadata sample/parameter aktual. Tonasa 4 memakai `CL 4 XRD (D)` dengan
candidate D/D-1/D-2. Tonasa 2/3 tidak memiliki sample XRD terdaftar, sehingga
profile-nya memakai method `NONE`; XRD ditampilkan sebagai `NOT_APPLICABLE`,
bukan data hilang, dan tidak menurunkan completeness.

Pada konfigurasi production, `feeder_config.paramCodes` menjadi sumber mapping
feeder walaupun metadata `parameters` belum ada. Empty feeder config pada CM2 SPK
dan CM3 SPK valid dan menghasilkan nol kolom feeder, bukan mapping lintas produk.

Migration telah diterapkan ke project Supabase production pada 2026-07-31 dan
tidak membuat atau mengubah target. Error **profil evaluasi aktif tidak
ditemukan** untuk Tonasa 4/Tonasa 2/3 telah hilang. Target resmi tetap harus
dimasukkan dari spesifikasi terkendali masing-masing plant.

Pada direct Supabase mode, penyimpanan target wajib melalui RPC transactional
`save_cement_evaluation_targets`; browser tidak lagi memiliki hak
`INSERT`/`UPDATE`/`DELETE` langsung pada tabel target. RPC memverifikasi identity
JWT dan role `admin`/`manager`, menyimpan seluruh payload dalam satu transaksi,
serta menurunkan `approved_by`/`approved_at` dari user yang terautentikasi.

Jika aplikasi menyatakan RPC belum tersedia, migration CEM-EVAL-210 belum
diterapkan pada project tersebut. Jika RPC mengembalikan HTTP `403`/kode
`42501`, logout lalu login kembali dengan akun Supabase yang pada
`user_profiles` ber-role `admin` atau `manager`, lalu catat pesan database yang
ditampilkan. Jangan melonggarkan RLS atau mengembalikan DML tabel langsung.

### Deploy dan rollback

Migration:

`supabase/migrations/20260729120000_create_cement_evaluation_config.sql`

`supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql`

`supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql`

Migration kedua menambahkan RPC target transactional dan mencabut DML target
langsung dari role `authenticated`. Rollback terkontrolnya adalah mengembalikan
grant DML tersebut dan menghapus fungsi RPC; lakukan hanya atas otorisasi named
environment karena perubahan privilege memengaruhi browser client.

Migration ketiga mengganti helper read/RLS tanpa memutasi data. Perubahan
utamanya adalah memakai variabel `profile_role` sehingga cabang admin membaca
role dari `user_profiles`, bukan keyword `CURRENT_ROLE`. Migration ini telah
diterapkan ke production project `hbdpqdqtmgvcefrlrgki` pada 2026-07-30
19:44 WITA; postflight helper/grant dan browser smoke 8/8 row CM552 lulus.

CEM-EVAL-210 telah diterapkan ke production project
`hbdpqdqtmgvcefrlrgki` pada 2026-07-30 11:29 WITA melalui transaksi eksplisit.
Postflight dan smoke test rollback-only lulus; target count final tetap 0.
Schema cache PostgREST juga telah direfresh setelah apply.
Migration diterapkan melalui SQL Editor sehingga tidak tercatat otomatis pada
dashboard migration history. Sebelum `supabase db push` berikutnya, rekonsiliasi
manual apply ini agar migration tidak dianggap pending.

Paket review schema, keputusan workflow approval, target-intake sheet, staging
gate, dan rollback checklist tersedia di
`docs/cement-evaluation-schema-review.md`. Seluruh keputusan `SR-01` sampai
`SR-10` harus ditandatangani sebelum meminta otorisasi apply staging.

Migration ini additive dan tidak mengubah data QC/QA. Untuk apply remote
berikutnya: lakukan review DBA/process owner, backup atau waiver risiko yang
eksplisit, test migration, review rollback comment, dan minta instruksi
eksplisit user.

Rollback aplikasi dapat dimulai dengan mematikan permission
`analysis.cement_evaluation`. Endpoint/report lama tetap tersedia. Object
database baru hanya boleh dihapus setelah dependent config/data ditinjau.

## Batasan MVP

- Rule target miss deterministic aktif dan selalu mengembalikan evidence.
- Ranking kandidat driver belum aktif karena arah dan threshold numerik belum
  disetujui process owner; UI tidak membuat klaim sebab-akibat.
- Candidate-window XRD mempunyai confidence rendah.
- Backtest lag, authenticated target-entry UAT, dan frontend production rollout
  tetap memerlukan data/koordinasi eksternal.
