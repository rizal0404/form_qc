# PSD Analysis — Panduan Pengguna dan Import Operator

Panduan ini mencakup report standalone di
`/dashboard/analysis/psd-analysis` dan workflow upload workbook PSD.

## Akses dan peran

- Report membutuhkan permission `analysis.psd_analysis`.
- Admin mempunyai akses report secara default. Role lain harus diberi permission
  melalui Configuration → Permissions.
- Tombol **Upload workbook** hanya muncul untuk admin atau manager. Manager tetap
  dibatasi oleh scope plant yang tersimpan pada profilnya.
- Browser tidak mempunyai hak direct `INSERT`, `UPDATE`, atau `DELETE` ke tabel
  PSD. Commit hanya berjalan melalui RPC/transaksi terautentikasi.

## Membaca report

1. Pilih plant, produk semen, tanggal mulai, dan tanggal akhir.
2. Gunakan filter validation issue atau nama sampel sumber bila diperlukan.
3. Pilih preset kolom:
   - **Ringkas** untuk parameter PSD utama;
   - **Quality Link** untuk parameter PSD dan konteks mutu dari file;
   - **Full Distribution** untuk metrik lengkap dan 42 bin distribusi;
   - pemilihan manual menjadi **Custom**.
4. Klik satu baris untuk melihat mapping produk, provenance workbook, hash,
   correction lineage, validation issues, seluruh parameter, serta kurva
   distribusi.
5. **Export sesuai filter** mengambil seluruh row yang cocok dengan filter dan
   hanya kolom parameter yang sedang terlihat.

Nilai KT, Blaine, LOI, dan konteks lain dari workbook PSD ber-namespace
`PSD_FILE_*`. Nilai tersebut bukan pengganti authority outcome QA/QC.
Nilai konteks C:I dapat tampil `—` bila hasil maturity atau context belum
tersedia; nilai itu disimpan sebagai `null`, bukan zero.

## Upload workbook

1. Klik **Upload workbook**.
2. Pilih file `.xlsx`. Periode dapat diinfer dari nama file, tetapi operator
   wajib memeriksanya sebelum dry-run.
3. Pastikan mapping live menunjukkan seluruh sheet non-empty sebagai resolved.
   Resolution menggunakan natural key plant + nama sample dan harus menghasilkan
   tepat satu sample semen aktif. Tidak ada fuzzy match atau fallback lintas
   plant.
4. Klik **Parse & dry-run**. Workbook diparse lokal pada allowlist sheet dan
   range `A1:BQ34`; `Sheet1`, kolom setelah `BQ`, serta row tanpa Sample Name
   tidak masuk payload.
5. Review hash file, periode, jumlah source/insert/skip/warning/reject/conflict,
   jumlah per sheet, correction warning, dan provenance row.
   - Cell kosong pada context C:I diterima sebagai warning karena bukan nilai
     PSD authoritative.
   - Cell nonblank non-numeric pada C:I tetap ditolak.
   - Seluruh nilai PSD J:BQ tetap wajib numerik.
6. Bila suatu row berstatus **REJECT**, klik **Perbaiki** pada kolom Action.
   Editor menampilkan penyebab reject dan memungkinkan koreksi hari sumber,
   nama sample, serta nilai C:BQ. Isi alasan, lalu klik
   **Simpan & ulang dry-run**.
   - Workbook asli tidak diubah; koreksi diterapkan sebagai overlay per row.
   - Save selalu mengulang parse dan local dry-run dari file asli. Remote
     dry-run baru berjalan bila seluruh reject lokal sudah bersih.
   - Nilai yang dioverride tercatat sebagai correction warning; raw source name
     dan SHA-256 file tetap dipertahankan.
   - **Hapus koreksi baris** mengembalikan row ke hasil parse workbook asli.
7. Commit diblokir bila ada reject. Conflict memerlukan persetujuan supersede
   eksplisit; versi lama tetap disimpan sebagai `SUPERSEDED`.
8. Centang pernyataan review, kemudian klik **Commit import**.

Commit bersifat atomic/all-or-nothing. File yang sama dapat diunggah ulang untuk
verifikasi: dry-run akan menampilkan `SKIP_IDENTICAL`, dan commit mengembalikan
idempotent no-op tanpa menambah row atau batch baru.

## Guardrail baseline

- `FM2(OPC)` dan `FM3(OPC)` belum mempunyai sample live. Keduanya tetap
  fail-closed dan hanya dapat lolos selama tidak mempunyai measurement row.
- Dua typo bulan baseline dikoreksi oleh exact-match correction manifest;
  source name mentah tetap disimpan dan warning tercatat.
- Double slash pada nama sampel hanya dinormalisasi pada field normalized;
  source name mentah tidak ditimpa.
- Unit yang belum dibuktikan oleh controlled method tetap kosong di katalog,
  bukan ditebak oleh aplikasi.
- Perbedaan hari antara kolom A dan suffix tanggal Sample Name tetap REJECT.
  Operator dapat memakai action **Perbaiki**, tetapi process owner tetap harus
  menentukan nilai yang benar; aplikasi tidak memilih business date otomatis.

## Rekonsiliasi lokal

Jalankan parser yang sama dengan UI terhadap workbook sebelum rollout:

```powershell
npm run psd:reconcile -- "C:\path\06. Hasil Uji PSD Sample SEMEN (JUNI 2026).xlsx" "C:\path\metadata-snapshot"
```

Directory metadata harus berisi `plants.json`, `units.json`, `sub_units.json`,
dan `sample_definitions.json`. Jika argumen kedua tidak diberikan, command
memakai `scripts/export_data`. Periode diinfer dari nama workbook dan tetap
harus direview pada output.

Rekonsiliasi harus mencatat SHA-256, jumlah row/sheet, mapping resolved,
excluded/empty sheet, issue, dan action plan. Jangan menyimpan token, connection
string, atau data auth di output/dokumentasi.

## Checklist admin setelah commit

- Batch berstatus `COMMITTED` dan hash file sama dengan hasil review.
- `inserted_count + skipped_count` konsisten dengan source row yang direview.
- Active business key dan active source-row key tetap unik.
- Jumlah row per sheet cocok dengan dry-run.
- RLS tetap aktif; direct authenticated DML tetap dicabut; RPC hanya executable
  oleh `authenticated`, bukan `anon`.
- Uji upload ulang menghasilkan no-op.

Jika postflight gagal sebelum data dipercaya, hentikan upload berikutnya dan
gunakan rollback plan yang direview bersama owner database. Jangan drop tabel,
batch, atau row production tanpa otorisasi destructive yang terpisah.
