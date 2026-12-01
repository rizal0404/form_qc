# Form QC di Ubuntu 24.04 LTS dengan Hermes Agent

Rancangan 1 Desember 2026, disetujui 2 Desember 2026 WITA. Akses awal staging menggunakan tunnel SSH.

## Hasil yang diminta

Server Ubuntu baru akan menjalankan salinan Form QC untuk persiapan produksi. Pengguna operasional tetap memakai Vercel. Pengembangan dengan Hermes dilakukan melalui SSH pada checkout tersendiri. Pengguna memilih snapshot Supabase self-hosted di Kingston tanggal 30 November sebagai acuan dan meminta perubahan sesudahnya ikut dibawa. Server menerima data sampai satu waktu pengambilan yang tercatat. Rencana pengalihan pengguna produksi memerlukan keputusan tersendiri.

## Pilihan sumber dan cara membawa perubahan

| Cara | Kegunaan dan konsekuensi |
| --- | --- |
| Pulihkan paket Kingston | Menguji pemulihan lintas mesin dari titik yang sudah dikenal. Perubahan sejak paket dibuat masih perlu diambil dari sumbernya. |
| Ambil snapshot lengkap terkini dari instance self-hosted yang meneruskan data Kingston | Mencakup keadaan akhir setelah penambahan, perubahan, dan penghapusan, termasuk perubahan definisi SQL. Membutuhkan akses ke sumber, ruang untuk volume baru, dan bukti bahwa sumber memuat riwayat yang dimaksud. |

Usulan pelaksanaan memakai keduanya. Simpan paket Kingston utuh dan uji restore pada volume A. Untuk membawa perubahan setelahnya, ambil snapshot konsisten dari sumber terverifikasi dan pulihkan **secara penuh** ke volume B yang kosong. Bandingkan hasil B dengan sumber pada titik pengambilan yang sama. A tetap tersedia sebagai pembanding. Hindari menumpuk dua dump penuh atau menebak perubahan lewat kolom tanggal. Bila sumber telah hilang atau dua instance menerima perubahan sendiri-sendiri, identifikasi backup lanjutan atau riwayat perubahan dan selesaikan rekonsiliasi sebelum mengklaim target terkini.

Paket acuan `FormQC-DR-20261130T152826Z` berisi arsip DB, runtime, dan manifest terenkripsi. Ketiga checksum pada SSD cocok saat diperiksa. Runbook mencatat pemulihan 160.105 baris di 81 tabel pada mesin rehearsal. Angka itu berlaku untuk paket A. Bukti penerimaan B mengikuti inventaris sumber terbarunya. Kunci pemulihan dikelola operator secara privat. [Runbook, bagian 12](../../IK-Deploy-Form-QC-Ubuntu.md)

## Git, Vercel, dan dua checkout di Ubuntu

Branch GitHub `codex/form-qc-self-hosted` pada `4fe89a2de` adalah dasar staging. Pada saat diperiksa, checkout PC berada di `feat/local-postgres-migration` dan berisi perubahan lokal. Tinjau diff terhadap checkpoint menurut fitur. Sertakan perbaikan login pada `services/supabaseClient.ts`, `services/supabaseAuthLock.ts`, tes regresinya, serta bagian runbook dan peta sistem yang berlaku. Periksa perubahan aplikasi lain sesudah checkpoint bersama riwayat build. Catat SHA kandidat yang telah lulus tes dan build dari clone bersih.

Hermes bekerja di checkout pengembangan dengan akun Linux tersendiri. Layanan staging menjalankan artefak dari SHA yang dipilih, pada proyek Compose dengan volume dan konfigurasi terpisah dari pengujian Hermes. Kelola akses SSH, akses Docker, kunci backup dan secret deployment pada akun operator sesuai tugasnya. Uji Hermes dapat memakai fixture pada database pengembangan.

Pada checkpoint itu, `vercel.json` menonaktifkan auto-deploy untuk nama branch self-hosted tersebut. Cabang fitur lain dapat memicu Preview. Periksa Production Branch di Vercel dan aturan cabang sebelum push pertama. Frontend staging dibangun dengan endpoint Supabase milik Ubuntu. Gunakan hostname staging, konfigurasi Auth, dan tujuan uji tersendiri sehingga login, upload, dan kirim laporan tidak menulis ke layanan operasional. [Aturan deployment Git Vercel](https://vercel.com/docs/project-configuration/git-configuration)

Untuk uji awal, usulan akses memakai tunnel SSH dari PC operator ke listener privat di Ubuntu. Gunakan origin HTTPS staging yang sama untuk frontend, API dan callback Auth. Uji URL dan kepercayaan sertifikat dari browser PC. Akses tim melalui LAN/VPN atau internet menjadi pilihan terpisah sesuai siapa yang akan menjalankan UAT dan jaringan yang mereka pakai.

## Cakupan transfer dan bukti di host baru

Sebelum transfer, identifikasi instance donor, masa snapshot, versi PostgreSQL/Supabase serta writer yang aktif. Rekam fingerprint agregat dan inventaris dari snapshot yang sama dengan dump. Sinkronkan titik ambil DDL, sequence, berkas Storage dan konfigurasi runtime dengan perubahan pada donor. Jika perlu jeda writer, jadwalkan hanya pada donor yang telah disepakati. Transfer paket terenkripsi melalui SSH, verifikasi fingerprint host dan checksum, lalu gunakan PostgreSQL 17 serta versi layanan yang kompatibel. Pertahankan tujuan pengiriman eksternal dan job terjadwal dalam keadaan nonaktif sampai diuji.

| Cakupan | Bukti penerimaan |
| --- | --- |
| Data QC, QA, laporan dan histori | Bandingkan daftar tabel, jumlah dan fingerprint per tabel, sequence, serta relasi. Cocokkan satu laporan per plant dan periode yang dipilih. Inventaris dan uji histori Neon/FDW apabila digunakan. |
| Auth dan otorisasi | Pertahankan UUID, identitas, hash sandi, blokir akun, profil dan hak per plant. Inventaris MFA/SSO bila terisi. Gunakan sesi baru dan uji login bersama pemilik akun serta satu penolakan akses lintas plant. |
| Fungsi PostgreSQL dan schema | Bandingkan definisi RPC/fungsi, trigger, view, ekstensi, RLS, grant, dan publication yang dipakai. Sertakan schema `form_qc_private` bila ada. Uji satu RPC laporan dengan role operasional. |
| Edge Functions dan job | Cocokkan slug serta revisi kode yang digunakan, dependensi dan konfigurasi runtime. Pasang secret milik target di luar Git. Rehearsal mendokumentasikan `import-labhar` aktif. Periksa fungsi lain menurut inventaris donor dan uji pengiriman ke penerima uji. |
| Storage dan konfigurasi | Paket acuan mencatat nol bucket dan objek. Inventaris ulang pada donor. Transfer objek yang terisi serta cocokkan ukuran dan hash. Tinjau konfigurasi aplikasi, URL Auth, OAuth/SMTP, Vault atau data terenkripsi dan kebutuhan kunci sebelum mengaktifkan komponen terkait. |

Catat SHA aplikasi, ID snapshot, waktu batas, versi layanan dan hasil uji agregat. Simpan backup, data akun, kredensial dan artefak restore privat di luar repo. Bila verifikasi gagal, simpan bukti privat, perbaiki penyebab dan ulangi pada volume baru. Pengalihan DNS, aktivasi job vendor, penerapan migrasi ke remote dan pengalihan produksi berada pada tahap keputusan operator. [Runbook, bagian 4–13](../../IK-Deploy-Form-QC-Ubuntu.md)

## Panduan Hermes yang akan masuk ke repo

- `.agents/skills/form-qc/SKILL.md` memandu sesi dari identifikasi checkout dan provider aktif ke entry point, fungsi yang dipanggil, dan tes yang sesuai. Contoh penelusuran mencakup input QC sampai laporan, login sampai pemeriksaan role, serta impor QA lewat Edge. Arahkan Hermes ke `AGENTS.md` dan kontrak dokumentasi modul sebelum mengedit. Verifikasi dari checkout tepercaya bahwa Hermes dapat menemukan dan membuka skill. [Project-local skills Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#project-local-skills)
- `SYSTEM_MAP.md` pada branch self-hosted mencatat alur SPA → provider Supabase → Auth/PostgREST/Edge, lokasi provider REST/Express untuk konfigurasi yang memakainya, serta perbedaan checkout pengembangan dan rilis staging. Cantumkan status yang benar-benar diverifikasi di host baru dan tautkan prosedur ke runbook.
- Runbook Ubuntu menjadi rujukan untuk restore A dan B, pengujian, serta pemulihan. Uji panduan dengan tugas menemukan jalur input QC dan tes login dari clone bersih. Sebelum membuka staging untuk UAT, verifikasi build menunjuk host sendiri, login, pembacaan laporan dan impor QA menggunakan data uji.

## Keputusan pelaksanaan yang masih terbuka

Identitas SSH host tujuan, instance donor yang memegang perubahan sesudah 30 November, dan lokasi kunci pemulihan akan diverifikasi menjelang transfer. Operator menentukan waktu pengambilan dan jendela konsistensi sesuai aktivitas donor. Ukuran snapshot dan kapasitas disk menentukan apakah volume A dan B dapat berada di host baru bersamaan atau hasil verifikasi A perlu diarsipkan lebih dahulu.
