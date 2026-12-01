# Rencana dokumentasi Ubuntu dan Hermes

Pelaksanaan menggunakan `executing-plans` di checkout terisolasi dari `4fe89a2de`. Rujukan keputusan adalah [rancangan yang disetujui](../specs/2026-12-01-ubuntu-hermes-design.md).

**Tujuan.** Sediakan panduan yang dapat dibaca Hermes dari clone Git proyek dan prosedur operator untuk Ubuntu 24.04 LTS, Supabase/PostgreSQL 17, dan tunnel SSH privat.

## Batas pekerjaan

Perubahan sesi ini berupa dokumentasi. Pertahankan isi handoff lama dan perubahan pengguna. Rilis staging menggunakan SHA teruji, baseline Kingston dan snapshot donor terbaru mempunyai volume dan bukti terpisah. Pekerjaan operasional pada host baru dijadwalkan tersendiri.

## Langkah dan pemeriksaan

- [x] Tulis `.agents/skills/form-qc/SKILL.md` dengan rujukan login, QC → laporan dan impor QA. Cocokkan fungsi dan tes dengan Git tree self-hosted serta uji penemuan dan pembacaan dari checkout.
- [x] Koreksi percabangan Supabase/REST di `SYSTEM_MAP.md` dan tambahkan titik masuk untuk Hermes dan operator. Telusuri satu jalur untuk setiap provider.
- [x] Perluas `docs/IK-Deploy-Form-QC-Ubuntu.md` dengan pilihan checkout, SSH/TLS, restore A dan B, pemeriksaan sumber/target serta pemulihan staging. Periksa nama berkas backup, default bind, URL Auth, pemisahan volume dan contoh Bash.
- [x] Verifikasi frontmatter, tautan baru, path dan perintah dalam checkout bersih. Minta tinjauan atas ketepatan rujukan dan pemisahan rehearsal dari host baru.

## Fokus tinjauan

Utamakan perbedaan checkout dengan checkpoint GitHub, REST sebagai fallback saat provider kosong, sesi Auth yang sudah kedaluwarsa, data Storage/Edge yang perlu dipindah terpisah, serta sertifikat dan port origin yang dilihat browser melalui SSH.
