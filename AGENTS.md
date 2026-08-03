# Repository Instructions for Codex

## Start Here

- Baca `SYSTEM_MAP.md` untuk orientasi proyek.
- Jika task menyentuh Evaluasi Mutu Semen, baca `cement_eval_implementation_plan.md` sebelum mencari file lain.
- Untuk modul tersebut, mulai dari metadata, Current Handoff, Task Board, Decision Log, dan Known Issues. Gunakan Code Change Map agar tidak scan seluruh repository tanpa kebutuhan.
- Selalu cek `git status --short` sebelum mengubah file dan pertahankan perubahan user yang tidak terkait.

## Cement Evaluation Documentation Contract

Setiap sesi yang mengubah kode, schema, konfigurasi, test, atau keputusan fitur Evaluasi Mutu Semen wajib memperbarui `cement_eval_implementation_plan.md` pada sesi yang sama:

1. status task;
2. metadata tanggal/milestone/next task;
3. Current Handoff;
4. Decision Log bila ada keputusan baru;
5. Changelog append-only beserta file, migration status, dan hasil verifikasi.

Update `SYSTEM_MAP.md` bila route, service, tabel, atau alur arsitektur berubah.

## Database Safety

- Jangan menyimpan secret, access token, service-role key, atau connection string dalam dokumentasi/source.
- Gunakan Supabase MCP read-only untuk inspeksi produksi.
- Membuat migration lokal tidak mengizinkan apply ke remote. Apply staging/production memerlukan instruksi eksplisit user, review, test, dan rollback plan.
- Hindari tabel auth/user bila tidak diperlukan oleh task.
