# PSD Analysis — Panduan Pengguna dan Import Operator

Panduan ini mencakup report standalone di
`/dashboard/analysis/psd-analysis`, child route entry tabular
`/dashboard/input/psd`, dan workflow import PSD.

## Akses dan peran

- Report membutuhkan permission `analysis.psd_analysis`.
- Admin mempunyai akses report secara default. Role lain harus diberi permission
  melalui Configuration → Permissions.
- Tombol **Upload workbook** hanya muncul untuk admin atau manager. Manager tetap
  dibatasi oleh scope plant yang tersimpan pada profilnya.
- Browser tidak mempunyai hak direct `INSERT`, `UPDATE`, atau `DELETE` ke tabel
  PSD. Commit hanya berjalan melalui RPC/transaksi terautentikasi.

## Entry tabular dari Excel, CSV, atau XLSX

1. Buka **Dashboard → PSD Data Entry**.
2. Pilih periode data. Business date tetap dibaca dari suffix `dd/mm` pada
   **Sample Name**; **Record Number** dan **Measurement Date Time** tidak
   mengganti tanggal bisnis.
3. Masukkan data dengan salah satu cara:
   - klik cell kiri atas grid lalu paste blok dari Excel dengan `Ctrl+V`;
   - klik **Muat file** untuk memilih `.csv`, `.tsv`, atau flat `.xlsx` seperti
     `Hasil data analisa PSD Agustus 2026.xlsx`.
4. Format tabular mempunyai 62 kolom: tiga kolom source, 17 metric PSD, dan 42
   bin distribusi `0.1`–`250` µm. Header boleh mengikuti alias yang didukung,
   tetapi harus resolve tepat satu kali; header hilang/ganda memblokir import.
5. Periksa cell merah dan jumlah row siap review. Klik **Review & dry-run**
   untuk membuat snapshot CSV dari isi grid dan membuka workflow review yang
   sama dengan upload workbook.
6. Lanjutkan **Parse & dry-run**, review mapping/issue/conflict, lalu commit
   hanya setelah seluruh guardrail lulus.

Adapter tabular melakukan transformasi eksplisit berikut:

- product/sheet canonical diturunkan fail-closed dari natural Sample Name;
- tujuh context field legacy C:I yang tidak terdapat pada export instrumen
  disimpan sebagai `null` dengan warning;
- `PSD_RANGE_3_30` dihitung dari Below 30 dikurangi Below 3, sedangkan nilai
  **Result In Range** tetap disimpan pada field instrumennya;
- angka desimal bertanda koma diterima hanya bila seluruh token adalah angka
  valid; text non-numeric tidak dicoerce;
- Record Number dan Measurement Date Time membantu penjajaran/review sumber,
  tetapi belum disimpan sebagai kolom typed pada `psd_cements_analysis`.

### Status production 2026-08-11

- Migration provenance row `20260810100000_allow_tabular_psd_entry.sql`
  diterapkan melalui SQL Editor setelah rollback-only dry-run. Constraint
  production menerima source row 2–32767; 173 row existing tidak berubah saat
  migration diterapkan.
- Snapshot `PSD Entry 2026-08.csv` di-commit sebagai batch
  `88a15c43-f594-42bb-9a69-075465306990`: 8 insert, 0 skip, 0 supersede,
  0 reject, dan 0 conflict.
- Postflight menunjukkan 8 active row dengan source row 2–9 dan lima product
  routing exact. Total production menjadi 181 active row dalam tiga batch.
- Dry-run ulang file yang sama menghasilkan 0 insert dan 8 skip; source SHA-256
  `264be8dfb71a0ea3aff68dfa9efbdcacc550f20f38b4f72fa4e733800296aaeb`.
- Migration version `20260810100000` direkonsiliasi sebagai `applied` pada
  2026-08-11 tanpa menjalankan ulang DDL. History menyimpan nama
  `allow_tabular_psd_entry` dan checksum file lokal
  `c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`;
  postflight mempertahankan constraint 2–32767 dan 181 row analisis.

## Membaca report

1. Pilih plant, produk semen, tanggal mulai, dan tanggal akhir.
2. Gunakan filter validation issue atau nama sampel sumber bila diperlukan.
3. Pilih preset kolom:
   - **Ringkas** untuk parameter PSD utama;
   - **Quality Link** untuk parameter PSD dan konteks mutu QA dari `lab_results`;
   - **Full Distribution** untuk metrik lengkap dan 42 bin distribusi;
   - pemilihan manual menjadi **Custom**.
4. Klik satu baris untuk melihat mapping produk, provenance workbook, hash,
   correction lineage, validation issues, seluruh parameter, serta kurva
   distribusi.
5. **Export sesuai filter** mengambil seluruh row yang cocok dengan filter dan
   hanya kolom parameter yang sedang terlihat.

Nilai KT3D, KT7D, KT28D, Res45, Blaine, BTL, dan LOI pada grup
**Konteks QA (lab_results)** berasal dari tabel QA `lab_results`. Report
mencocokkan `lab_results.date = sampleDate` dan `lab_results.unit = nama produk
semen` secara exact; tidak ada fuzzy match atau fallback lintas produk. Karena
itu produk yang belum mempunyai pasangan QA tetap tampil `—`, bukan memakai
data produk lain.

Kolom C:I dari workbook PSD tetap disimpan pada record PSD sebagai provenance
mentah dan tidak ditimpa. Kode kontrak lama `PSD_FILE_*` dipertahankan agar
parser/import dan data existing tetap kompatibel, tetapi value yang tampil di
tabel, detail, dan export standalone berasal dari QA. Nilai QA yang kosong atau
non-finite diperlakukan sebagai `null`, bukan zero.

## Upload workbook atau file tabular

1. Klik **Upload workbook**.
2. Pilih file `.xlsx`, `.csv`, atau `.tsv`. Periode dapat diinfer dari nama
   file, tetapi operator wajib memeriksanya sebelum dry-run. Flat source
   dideteksi dari signature header; workbook bulanan lama tetap memakai parser
   allowlist A:BQ.
3. Pastikan mapping live menunjukkan seluruh sheet non-empty sebagai resolved.
   Resolution menggunakan natural key plant + nama sample dan harus menghasilkan
   tepat satu sample semen aktif. Tidak ada fuzzy match atau fallback lintas
   plant.
4. Klik **Parse & dry-run**.
   - Workbook bulanan lama diparse lokal pada allowlist sheet dan range
     `A1:BQ34`; `Sheet1`, kolom setelah `BQ`, serta row tanpa Sample Name tidak
     masuk payload.
   - Flat CSV/XLSX diparse berdasarkan header 62 kolom dan setiap row diarahkan
     ke mapping canonical dari natural Sample Name.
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
