# PSD Cement Analysis — Implementation Plan

> Dokumen ini adalah **single source of truth (SSOT)** untuk penambahan fitur
> PSD Analysis, upload data PSD semen, dan integrasinya sebagai variabel
> pendukung Evaluasi Mutu Semen.
>
> Sesi Codex baru wajib membaca metadata, Current Handoff, Task Board,
> Open Questions, Candidate Sample Mapping, dan Known Issues sebelum membuka
> source code lain.

| Metadata | Nilai |
|---|---|
| Status | M1–M6 selesai; PSD Data Entry menjadi child Dashboard; standalone Quality Link memakai QA `lab_results`; migration tabular dan batch Agustus production-verified; total production 181 active row dalam tiga batch |
| Terakhir diperbarui | 2026-11-27 (Asia/Makassar) |
| Milestone aktif | UI Ventriloc laporan PSD diverifikasi lokal dengan fixture. PSD tabular entry Dashboard dan QA-context hydration standalone selesai lokal; migration provenance, authenticated commit Agustus, idempotency, dan report postflight selesai production |
| Task berikutnya | Jalankan postflight/UAT combined M8 dan controlled-unit review |
| Workbook baseline | `06. Hasil Uji PSD Sample SEMEN (JUNI 2026).xlsx` |
| Area workbook | Sheet produk, range `A1:BQ34`; `Sheet1` dan kolom setelah `BQ` dikecualikan |
| Tabel database yang diminta | `public.psd_cements_analysis` |
| Route standalone | `/dashboard/analysis/psd-analysis` (implemented local, permission default-off) |
| Integrasi | Sumber pendukung baru pada `/dashboard/analysis/cement-evaluation` |
| Remote status | Project `hbdpqdqtmgvcefrlrgki`: batch Juni/Juli/Agustus committed, 181 active row; migration provenance 2–32767 applied manual 2026-08-10 dan history version `20260810100000` direkonsiliasi sebagai applied 2026-08-11 |
| Pemilik keputusan mutu/data | QA/QC process owner dan Data Owner |
| Pemilik implementasi | Tim pengembang CemLab QC |

---

## 1. Quick Start untuk Sesi Codex Baru

1. Baca `AGENTS.md` dan `SYSTEM_MAP.md`.
2. Baca dokumen ini, terutama:
   - metadata;
   - [Current Handoff](#18-current-handoff);
   - [Task Board](#14-task-board);
   - [Open Questions](#13-open-questions-yang-harus-diisi-user);
   - [Candidate Sample Mapping](#6-candidate-sample-mapping);
   - [Known Issues](#5-known-issues-dan-penanganannya).
3. Karena fitur menyentuh Evaluasi Mutu Semen, baca juga
   `cement_eval_implementation_plan.md` sebelum membuka source code.
4. Jalankan `git status --short` dan pertahankan perubahan user yang tidak
   terkait.
5. Jangan membuat atau menerapkan migration remote sebelum:
   - pertanyaan blocking dijawab;
   - mapping sample live resolve tepat satu baris aktif;
   - importer dry-run lulus;
   - migration lokal dan rollback plan direview;
   - user memberi instruksi eksplisit untuk environment bernama.
6. Gunakan Supabase MCP read-only untuk inspeksi produksi. Jangan membaca tabel
   auth/user atau secret yang tidak diperlukan.
7. Jika kode/schema/config/test/keputusan fitur berubah, update dokumen ini,
   `cement_eval_implementation_plan.md`, dan `SYSTEM_MAP.md` pada sesi yang sama.

---

## 2. Goal Produk

Menyediakan satu sumber data PSD semen yang auditabel dan dapat digunakan untuk:

1. mengunggah hasil uji PSD dari workbook terkontrol ke PostgreSQL/Supabase;
2. menampilkan report table pada halaman **PSD Analysis**;
3. memilih parameter PSD apa pun untuk ditampilkan sebagai kelompok kolom PSD
   pada Evaluasi Mutu Semen;
4. mempertahankan relasi ke `sample_definitions` tanpa menjadikan nama sheet
   atau UUID hardcoded sebagai foreign key;
5. menjaga data asli, provenance file, validasi, idempotensi, RLS, dan provider
   parity REST/Supabase.

### Non-goals fase pertama

- Tidak menggantikan outcome QA resmi dari `lab_results` dengan KT yang terdapat
  pada workbook PSD.
- Tidak memakai parameter PSD untuk klaim sebab-akibat atau root cause otomatis.
- Tidak menerapkan migration atau upload remote hanya karena migration lokal
  telah dibuat.
- Tidak mengimpor `Sheet1`, formula ringkasan, chart/helper range, atau kolom
  setelah `BQ`.
- Tidak memperbaiki nilai sumber secara diam-diam.
- Tidak menghapus atau mengubah data QC/QA existing.

---

## 3. Definition of Success

MVP dianggap berhasil bila:

- `psd_cements_analysis` mempunyai satu row per pengukuran PSD yang valid;
- setiap row memiliki FK `cement_sample_id` yang live-verified;
- source filename, sheet, row, nama sampel, file hash, dan record hash dapat
  diaudit;
- re-import file identik menghasilkan nol insert baru;
- row kosong tidak berubah menjadi row nol akibat formula Excel;
- dua tanggal di luar Juni ditolak atau telah dikoreksi dengan evidence;
- 42 bin distribusi disimpan lengkap dan tervalidasi;
- halaman PSD Analysis mendukung filter, column picker, report table, dan export;
- Evaluasi Mutu Semen dapat menampilkan parameter PSD terpilih tanpa mengganti
  outcome QA resmi;
- REST dan direct Supabase menghasilkan contract identik;
- RLS, scope plant/sample, permission, migration test, provider parity, UI
  contract, dan authenticated smoke test lulus.

---

## 4. Baseline Workbook yang Sudah Diverifikasi

### 4.1 Struktur

- Workbook memiliki 13 sheet:
  - 12 sheet kandidat produk;
  - satu `Sheet1` ringkasan yang tidak boleh diimpor.
- Sembilan sheet berisi total 103 pengukuran.
- Tiga sheet tidak mempunyai `Sample Name`:
  - `FM2(OPC)`;
  - `FM3(OPC)`;
  - `FM420(PCC)`.
- Scope yang diminta adalah `A1:BQ34`, berisi 69 kolom:
  - baris 1–2: header semantik bertingkat;
  - baris 3: header teknis Excel `Column1`–`Column68`;
  - baris 4–34: slot data, tetapi tidak semuanya terisi.
- Row import hanya valid bila kolom B (`Sample Name`) terisi.
- Kolom A berfungsi sebagai hari dalam bulan. Nilainya cocok dengan suffix
  tanggal pada seluruh 103 row, walaupun mayoritas sheet memberi label `NO` dan
  `FM553(PCC)` memberi label `Tanggal`.

### 4.2 Kelompok parameter

| Range | Isi | Jumlah |
|---|---|---:|
| A:B | Hari dan nama sampel sumber | 2 |
| C:I | KT3D, KT7D, KT28D, Residu 45 µm, Blaine, BTL, LOI | 7 |
| J:R | Dx10, Dx50, Dx90, below-3, below-30, range 3–30, above-45, span, weighted residual | 9 |
| S:BH | Distribusi ukuran 0,1–250 µm | 42 |
| BI:BQ | D[4,3], obscuration, ASD, GSD, in-range, span 30/3, SSA, uniformity, D[3,2] | 9 |

Daftar ukuran pada S:BH:

```text
0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.5, 2, 2.5,
3, 3.5, 4, 4.5, 5, 7, 8, 10, 15, 20, 25, 30, 35, 45, 50,
55, 60, 75, 90, 100, 125, 150, 180, 200, 205, 210, 215, 220,
225, 250
```

### 4.3 Hasil validasi numerik

- Semua 103 row terisi lengkap pada 69 kolom.
- Seluruh cell selain `Sample Name` bertipe numerik.
- Seluruh row memenuhi `Dx10 < Dx50 < Dx90`.
- Seluruh row memenuhi below-3 < below-30.
- Kolom O sama dengan below-30 dikurangi below-3.
- Kolom BM merepresentasikan nilai in-range yang sama; perbedaan maksimum 0,01
  berasal dari pembulatan.
- Formula span konsisten dalam toleransi 0,001.
- Nilai bin distribusi tidak negatif dan tidak melebihi 100.
- Total 42 bin per row berada pada 99,50–100,05%; tolerance database yang
  diusulkan adalah 99,5–100,5.
- Tidak ada dua pengukuran pada produk dan tanggal yang sama pada workbook ini.

---

## 5. Known Issues dan Penanganannya

| ID | Masalah | Dampak | Penanganan wajib | Status |
|---|---|---|---|---|
| `PSD-ISSUE-001` | `OPC FM 4.19/08 28/08` berada di Agustus | Tidak sesuai workbook Juni 2026 | Correction manifest exact-match menjadi `28/06`; raw name tetap disimpan dan warning mencatat `PSD-Q-003` | Accepted/implemented locally |
| `PSD-ISSUE-002` | `PCC FM 2/108 SM 19/02` berada di Februari | Tidak sesuai workbook Juni 2026 | Correction manifest exact-match menjadi `19/06`; raw name tetap disimpan dan warning mencatat `PSD-Q-004` | Accepted/implemented locally |
| `PSD-ISSUE-003` | `PCC FM 5.53//90 11/06` memakai double slash | Natural key mentah tidak konsisten | Raw name dipertahankan; normalized name memakai satu slash dan menghasilkan warning | Accepted/implemented locally |
| `PSD-ISSUE-004` | `PCC FM 5.52/86` digunakan pada 19/06 dan 25/06 | Nomor sampel tidak unik tanpa tanggal | Business key wajib menyertakan `sample_date`; tampilkan warning | Open/expected handling |
| `PSD-ISSUE-005` | `PCC FM 5.53/96` digunakan pada 16/06 dan 17/06 | Nomor sampel tidak unik tanpa tanggal | Business key wajib menyertakan `sample_date`; tampilkan warning | Open/expected handling |
| `PSD-ISSUE-006` | Header `FM553(PCC)` berbeda pada A, C, F, O | Parser berbasis text exact dapat salah | Parser memakai posisi C:BQ, menerima A=`NO`/`Tanggal`, memvalidasi Sample Name, technical header, dan 42 ukuran | Implemented locally |
| `PSD-ISSUE-013` | Workbook Juli mempunyai 125 cell kosong pada konteks C:I karena strength/context belum tersedia | Parser lama menolak seluruh 70 row sebagai `VALUE_NOT_NUMERIC` | C:I nullable + warning `CONTEXT_VALUE_MISSING`; J:BQ tetap required numeric; schema/RPC follow-up additive | Implemented/tested; remote apply user-reported, postflight unverified |
| `PSD-ISSUE-014` | `FM2(PCC) SM!6` mempunyai kolom A=`3`, tetapi Sample Name `PCC FM 2/119 SM 02/07` | Business date ambigu; satu row Juli semula REJECT | Jangan auto-correct; correction warning/raw provenance wajib direview | Resolved production: source day 3/sample date 2026-07-03, normalized name `03/07`, raw name `02/07` dipertahankan; batch Juli terverifikasi existing |
| `PSD-ISSUE-007` | Tiga sheet kosong masih mempunyai formula kolom O yang menghasilkan nol | Dapat membuat 93 row palsu | Row gate adalah `Sample Name` nonblank; bukan `any cell nonblank` | Accepted guardrail |
| `PSD-ISSUE-008` | `Sheet1!K5/K6/K8` mempunyai `#DIV/0!` | Error summary, bukan data pengukuran | Seluruh `Sheet1` dikecualikan | Accepted guardrail |
| `PSD-ISSUE-009` | Beberapa used range melampaui BQ | Helper/target/chart data dapat ikut terimpor | Range parser hard-stop di BQ; data BR:EM tidak masuk payload | Accepted/implemented locally |
| `PSD-ISSUE-010` | Nama sheet tidak identik dengan natural key database | FK dapat salah/cross-plant | Gunakan mapping manifest + live preflight exactly-one; tidak boleh fuzzy auto-commit | Resolved for 10 non-empty/live candidates in production; empty OPC remains fail-closed |
| `PSD-ISSUE-011` | Unit beberapa kolom belum dikonfirmasi dari controlled method | Label/API dapat menyesatkan | Unit yang belum terverifikasi tetap `null`; tidak boleh ditebak. Evidence controlled specification tetap diperlukan untuk melengkapi label | Open/non-blocking untuk M5 sesuai `DEC-036` |
| `PSD-ISSUE-012` | KT/Blaine/LOI juga tersedia pada source lain | Risiko mengganti authority QA/QC | Namespace `PSD_FILE_*`; tidak menjadi outcome/target authority | Accepted in contract |
| `PSD-ISSUE-015` | Export instrumen Agustus berbentuk satu flat sheet 62 kolom, row data mulai 2, tanpa context C:I, dan mencampur beberapa produk | Parser legacy A:BQ tidak dapat membaca file/paste/CSV dan constraint provenance lama hanya menerima row 4–34 | Auto-detect flat source; route natural Sample Name ke product canonical secara fail-closed; context null/warning; range 3–30 derived; migration lokal melonggarkan source row ke 2–32767 | Implemented/executable-tested local; remote migration pending explicit authorization |

---

## 6. Candidate Sample Mapping

Mapping berikut berasal dari workbook dan natural key yang digunakan modul
Evaluasi Mutu Semen. Sepuluh candidate live telah diverifikasi exactly-one di
production pada 2026-08-03; dua OPC kosong tetap tidak mempunyai mapping.

| Sheet workbook | Row | Plant kandidat | `sample_definitions.name` kandidat | Kelas mapping | Pertanyaan |
|---|---:|---|---|---|---|
| `FM2(OPC)` | 0 | TONASA 23 | — belum terdaftar | Unresolved/fail-closed | `PSD-Q-001` answered; bukan MERDEKA |
| `FM3(OPC)` | 0 | TONASA 23 | — belum terdaftar | Unresolved/fail-closed | `PSD-Q-001` answered; bukan MERDEKA |
| `FM419(OPC)` | 10 | TONASA 4 | `CM 419 OPC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM420(OPC)` | 20 | TONASA 4 | `CM 420 OPC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM2(PCC)` | 13 | TONASA 23 | `CM 2 PCC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM3(PCC)` | 3 | TONASA 23 | `CM 3 PCC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM2(PCC) SM` | 7 | TONASA 23 | `CM 2 SPK` | Alias bisnis | Production exactly-one verified |
| `FM3(PCC) SM` | 10 | TONASA 23 | `CM 3 SPK` | Alias bisnis | Production exactly-one verified |
| `FM419(PCC)` | 2 | TONASA 4 | `CM 419 PCC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM420(PCC)` | 0 | TONASA 4 | `CM 420 PCC` | Normalisasi FM→CM | Production exactly-one verified; baseline empty |
| `FM552(PCC)` | 16 | TONASA 5 | `CM 552 PCC` | Normalisasi FM→CM | Production exactly-one verified |
| `FM553(PCC)` | 22 | TONASA 5 | `CM 553 PCC` | Normalisasi FM→CM | Production exactly-one verified |

### 6.1 Aturan resolution

1. Alias workbook dikonfigurasi sebagai natural key `(plant_name,
   cement_sample_name)`, bukan UUID.
2. Query live mengikuti hierarchy:

```text
plants → units → sub_units → sample_definitions
```

3. Candidate wajib memenuhi:
   - plant cocok case-insensitive setelah trim;
   - nama sample cocok exact case-insensitive setelah trim;
   - `is_active = true`;
   - kategori `cement` atau `semen`;
   - hasil tepat satu row.
4. Nol atau lebih dari satu hasil membatalkan seluruh batch.
5. Import manifest mencatat resolved UUID, tetapi source config tetap menyimpan
   natural key agar tidak mengikat environment.
6. Tidak ada fuzzy match, cross-plant fallback, atau pewarisan mapping.
7. Sheet kosong tetap diverifikasi untuk future workbook, tetapi menghasilkan
   nol row upload pada baseline ini.

### 6.2 Evidence yang harus disimpan

- waktu dan environment preflight;
- plant/name input;
- resolved `sample_definition_id`;
- category, active status, dan hierarchy path;
- reviewer mapping;
- workbook SHA-256;
- jumlah valid/rejected per sheet.

---

## 7. Grain, Tanggal, dan Idempotensi

### 7.1 Grain

```text
psd_analysis_key = cement_sample_id + sample_date + source_sample_name
```

`source_sample_name` dipertahankan persis seperti workbook. Kolom normalized
boleh ditambahkan, tetapi tidak menggantikan raw value.

### 7.2 Tanggal

- Tahun dan bulan berasal dari metadata import yang dikonfirmasi, bukan hanya
  filename.
- Hari dibaca dari suffix `dd/mm` pada `Sample Name`.
- Kolom A harus sama dengan hari yang diparse.
- Tanggal harus berada dalam periode workbook/import batch.
- Mismatch masuk validation error; tidak dikoreksi otomatis.
- `sample_date` PSD adalah tanggal sampel/pengukuran, lalu dijoin ke
  `production_date` Evaluasi Mutu Semen sesuai timezone/changeover yang sama.

### 7.3 Idempotensi dan correction policy

Unique key yang diusulkan:

```text
(cement_sample_id, sample_date, source_sample_name)
(source_file_sha256, source_sheet_name, source_excel_row)
```

- File identik: skip/no-op.
- Business key identik dan record hash identik: skip/no-op.
- Business key identik tetapi payload berbeda: conflict; jangan overwrite
  otomatis.
- Correction membutuhkan workflow yang dipilih pada `PSD-Q-009`.

---

## 8. Schema Database yang Diusulkan

### 8.1 `public.psd_cements_analysis`

Satu row mewakili satu pengukuran PSD.

#### Identity, relation, dan provenance

- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`;
- `cement_sample_id UUID NOT NULL REFERENCES sample_definitions(id) ON DELETE RESTRICT`;
- `sample_date DATE NOT NULL`;
- `source_day SMALLINT NOT NULL`;
- `source_sample_name TEXT NOT NULL`;
- `normalized_sample_name TEXT`;
- `source_sheet_name TEXT NOT NULL`;
- `source_excel_row SMALLINT NOT NULL`;
- `source_workbook_name TEXT NOT NULL`;
- `source_file_sha256 TEXT NOT NULL`;
- `record_hash TEXT NOT NULL`;
- `validation_issues JSONB NOT NULL DEFAULT '[]'`;
- `created_at`, `updated_at`, `created_by`, `updated_by`.

#### Context/quality columns dari workbook

- `source_kt_3d`;
- `source_kt_7d`;
- `source_kt_28d`;
- `source_residue_45_um_pct`;
- `source_blaine`;
- `source_btl`;
- `source_loi`.

Prefix `source_` menegaskan bahwa kolom tersebut adalah konteks dalam file PSD,
bukan authority outcome Evaluasi Mutu Semen.

#### Core PSD columns

- `dx_10_um`, `dx_50_um`, `dx_90_um`;
- `below_3_um_pct`, `below_30_um_pct`;
- `range_3_30_formula_pct`;
- `above_45_um_pct`;
- `span`;
- `weighted_residual_pct`;
- `d_4_3_um`;
- `laser_obscuration_pct`;
- `asd_3_um`;
- `gsd_3`;
- `result_in_range_3_30_pct`;
- `span_30_3`;
- `specific_surface_area`;
- `uniformity`;
- `d_3_2_um`.

#### Distribution

```text
result_sizes JSONB NOT NULL
```

JSON object berisi 42 canonical key ukuran ke nilai persen. Contoh:

```json
{
  "0.1": 1.23,
  "0.2": 1.81,
  "3": 2.31,
  "30": 5.12,
  "250": 0
}
```

### 8.2 Constraint yang wajib diuji

- source string tidak blank;
- `source_day BETWEEN 1 AND 31`;
- `extract(day from sample_date) = source_day`;
- `dx_10_um < dx_50_um < dx_90_um`;
- percent fields berada pada 0–100;
- `abs(range_3_30_formula_pct - (below_30_um_pct - below_3_um_pct)) <= 0.02`;
- `abs(result_in_range_3_30_pct - range_3_30_formula_pct) <= 0.02`;
- span cocok dengan `(Dx90 - Dx10) / Dx50` dalam tolerance yang disetujui;
- `result_sizes` object mempunyai 42 key canonical;
- seluruh value distribusi finite dan 0–100;
- jumlah distribusi 99,5–100,5;
- unique business key dan file-row key.

### 8.3 Index

- `(cement_sample_id, sample_date DESC)`;
- `(sample_date DESC)`;
- `(source_file_sha256)`;
- GIN `result_sizes` hanya bila profiling membuktikan query JSONB memerlukan.

### 8.4 RLS dan mutation boundary

- SELECT: authenticated user dengan permission `analysis.psd_analysis` dan
  scope plant/sample yang sesuai; admin bypass eksplisit.
- Upload/correction: admin/manager, dengan keputusan manager scope dari
  `PSD-Q-010`.
- Direct browser `INSERT/UPDATE/DELETE` tidak diberikan untuk MVP.
- Upload batch berjalan melalui REST transaction atau transactional Supabase RPC
  dengan identity JWT dan audit attribution.
- Tidak membaca atau menyimpan auth secret pada importer/docs.

### 8.5 Sinkronisasi schema

- migration versioned di `supabase/migrations/`;
- schema bootstrap yang setara di `server/src/db/init.sql`;
- migration contract dan disposable PostgreSQL assertions;
- tidak ada remote apply tanpa instruksi eksplisit user.

### 8.6 Status implementasi lokal M2

- Migration `20260803160000_create_psd_cements_analysis.sql` membuat:
  - `psd_cement_import_batches` untuk manifest/hash/reviewer/count audit;
  - `psd_cements_analysis` untuk typed metrics, 42-bin JSONB, provenance, dan
    version lineage `supersedes_id`/`superseded_by_id`.
- Unique business/file-row indexes hanya berlaku pada versi `ACTIVE`, sehingga
  correction mempertahankan histori lalu membuat satu versi aktif baru.
- RLS read memakai permission `analysis.psd_analysis` dan plant scope;
  admin bypass, manager mutation tetap memerlukan feature permission + scope.
- Direct DML `authenticated` dicabut. Mutation browser hanya melalui
  `commit_psd_cement_import(JSONB)` yang memvalidasi exactly-one mapping,
  all-or-nothing payload, idempotensi, conflicts, dan explicit supersede.
- `server/src/db/init.sql` mempunyai schema/index/validation/audit yang setara
  untuk provider REST; transaction service REST selesai pada M3.
- Tidak ada unit seed, sample seed, remote apply, atau data upload pada M2.

---

## 9. Importer dan Upload Pipeline

### 9.1 Tahap parser

1. Verifikasi workbook filename, period metadata, dan SHA-256.
2. Allowlist 12 sheet; exclude `Sheet1`.
3. Hard-limit range `A1:BQ34`.
4. Validasi two-level header dan accepted alias `FM553(PCC)`.
5. Abaikan baris bila `Sample Name` kosong.
6. Parse date dan natural sample key.
7. Konversi seluruh nilai numerik tanpa locale-string coercion tersembunyi.
8. Bentuk 42-key `result_sizes`.
9. Jalankan row validation dan cross-row duplicate checks.

### 9.2 Dry-run manifest

Dry-run minimum menampilkan:

- workbook hash;
- mapping sheet → plant/sample/UUID;
- valid, warning, dan rejected count per sheet;
- issue code per rejected/warning row;
- duplicate/conflict comparison dengan database;
- insert/skip/conflict totals;
- tidak mencetak token, connection string, atau row user/auth.

Baseline sebelum koreksi tanggal:

```text
valid candidate: 101
rejected/blocking: 2
warning name/sequence: 3+ sesuai keputusan normalisasi
empty sheets: 3
excluded summary sheets: 1
```

Default yang direkomendasikan: initial upload bersifat all-or-nothing. Bila ada
dua rejected row, transaksi tidak dijalankan sampai data dikoreksi/diotorisasi.

### 9.4 Status implementasi dan rollout

- `services/domain/psdCementAnalysis/parser.ts` membaca workbook hanya pada
  `A1:BQ34`, memvalidasi signature, menjalankan row gate, date/correction
  policy, numeric/formula checks, 42-bin checks, dan cross-row warnings.
- `workbookSchema.ts` menyimpan allowlist 12 sheet, natural-key candidates,
  baseline row count, serta dua correction manifest yang disetujui user.
- `hash.ts` menghasilkan SHA-256 file/record dengan canonical JSON.
- `dryRunManifest.ts` menghasilkan action `INSERT`, `SKIP_IDENTICAL`, `REJECT`,
  atau `CONFLICT` dan memblokir batch secara all-or-nothing.
- `PsdImportDialog` melakukan file selection, period inference, live mapping,
  local parse, remote dry-run, per-sheet review, explicit supersede approval,
  dan commit melalui provider/RPC.
- `tabularParser.ts` mendeteksi flat `.xlsx`/`.csv`/`.tsv` 62 kolom seperti
  export instrumen Agustus, memetakan header, mengarahkan setiap natural Sample
  Name ke product canonical, mengisi context C:I sebagai null/warning, dan
  menghitung range 3–30 dari below30-below3.
- `Dashboard → PSD Data Entry` pada `/dashboard/input/psd` menyediakan Glide grid yang mendukung
  Ctrl+V dari Excel, file load, editing cell, snapshot CSV, lalu memakai
  `PsdImportDialog` yang sama; tidak ada bypass dry-run atau commit boundary.
- Kolom konteks non-authoritative C:I boleh kosong dan dipertahankan sebagai
  `null` dengan warning; hanya nilai kosong yang diterima, sedangkan text
  non-numeric tetap error. Kolom PSD J:BQ tetap required numeric.
- Baseline aktual direkonsiliasi menjadi 103 row, 7 warning, 0 reject, dan 0
  conflict; commit production menghasilkan 103 active row. Upload ulang
  menghasilkan 103 `SKIP_IDENTICAL` dan idempotent no-op.
- Production 2026-08-10 mempunyai tiga batch Juni/Juli/Agustus dengan 181
  active row; dry-run ulang snapshot tabular Agustus menghasilkan 8 skip.

### 9.3 Upload

1. Preflight live sample mapping read-only.
2. Query conflict existing rows.
3. Tampilkan final plan insert/skip/conflict.
4. Minta approval named environment.
5. Upload dalam satu transaksi.
6. Postflight counts, hash, sample mapping, RLS, dan spot-check.
7. Catat migration status dan hasil upload di Changelog.

---

## 10. API dan Provider Contract

### 10.1 Type contract baru

File yang diimplementasikan:

```text
types/psdCementAnalysis.ts
```

Contract minimum:

- `PsdCementAnalysisRow`;
- `PsdParameterDefinition`;
- `PsdAnalysisQuery`;
- `PsdAnalysisResponse`;
- `PsdImportDryRunResult`;
- `PsdImportCommitInput/Result`.

`types/psdCementAnalysis.ts` juga mendefinisikan issue catalog, parsed row,
resolved mapping evidence, correction manifest, existing-record comparison,
dan review-row contract untuk modal verifikasi sebelum commit.

### 10.2 Provider-neutral API

```text
ApiProvider.psdCementAnalysis
  getReport(query)
  getParameters(sampleId?)
  dryRunImport(normalized payload)
  commitImport(approved manifest)
```

REST endpoints yang diimplementasikan:

```http
GET  /api/psd-cements-analysis
GET  /api/psd-cements-analysis/parameters
POST /api/psd-cements-analysis/import/dry-run
POST /api/psd-cements-analysis/import/commit
```

Parser workbook tetap provider-neutral dan menghasilkan payload JSON
ternormalisasi; binary workbook tidak dikirim ke REST/Supabase API pada M3.
REST melakukan scoped query dan transactional commit PostgreSQL, sedangkan
direct Supabase melakukan scoped RLS read dan RPC transactional. Keduanya
menghasilkan response, katalog 67 parameter, dry-run manifest/hash, conflict,
dan explicit supersede contract yang identik.

---

## 11. Halaman PSD Analysis

Route:

```text
/dashboard/analysis/psd-analysis
```

Permission:

```text
analysis.psd_analysis
```

Default off untuk non-admin sampai UAT selesai.

### 11.1 Filter

- plant;
- finished-cement product;
- sample date range;
- sample name search;
- validation warning;
- parameter/column selection.

### 11.2 Report table

Kolom sticky:

- tanggal;
- plant/produk;
- source sample name.

Preset:

- **Ringkas**: Dx10/50/90, below-3, below-30, range 3–30, above-45, span,
  SSA, uniformity;
- **Quality Link**: KT3D/7D/28D, Residu45, Blaine, BTL, LOI + core PSD;
- **Full Distribution**: 42 size bins + seluruh calculated metrics;
- **Custom**: parameter dipilih user.

### 11.3 Detail

- provenance workbook/sheet/row/hash;
- seluruh parameter;
- distribution table atau curve;
- validation issues;
- mapping cement sample;
- compare source context dengan QA/QC authority bila tersedia.

### 11.4 States

- loading;
- empty period;
- no PSD for selected product;
- partial source;
- permission/scope denied;
- config/mapping missing;
- import dry-run warning/rejected/conflict;
- stale/import freshness.

### 11.5 Entry tabular pada Dashboard

- child route **Dashboard → PSD Data Entry** berada pada
  `/dashboard/input/psd`, sejajar dengan Input Data dan Analysis;
- menu, route, dan page wrapper fail-closed untuk role selain admin/manager;
- grid canonical mengikuti urutan 62 kolom export instrumen;
- paste Excel menerima blok dengan atau tanpa header;
- load menerima `.csv`, `.tsv`, dan flat `.xlsx`;
- Record Number dan Measurement Date Time tidak mengganti business date dari
  suffix Sample Name dan belum menjadi typed persistence field;
- tombol **Review & dry-run** membuat snapshot CSV lalu meneruskan ke workflow
  import all-or-nothing yang sama.

---

## 12. Integrasi dengan Evaluasi Mutu Semen

### 12.1 Contract

Tambahkan:

```ts
type CementEvaluationSourceType =
  | 'CEMENT_QC'
  | 'CEMENT_QA'
  | 'FEEDER'
  | 'XRD'
  | 'PSD';

interface CementEvaluationRow {
  // existing groups...
  psd: Record<string, EvaluatedValue>;
}
```

Response perlu menyertakan catalog metadata agar UI tidak menebak label/unit:

```ts
interface PsdParameterDefinition {
  code: string;
  displayName: string;
  unit: string | null;
  group: 'CONTEXT' | 'CORE' | 'DISTRIBUTION' | 'DERIVED';
  defaultVisible: boolean;
}
```

### 12.2 Canonical code

Contoh:

```text
PSD_DX10, PSD_DX50, PSD_DX90,
PSD_BELOW_3, PSD_BELOW_30, PSD_RANGE_3_30, PSD_ABOVE_45,
PSD_SPAN, PSD_WEIGHTED_RESIDUAL, PSD_D43, PSD_D32,
PSD_SSA, PSD_UNIFORMITY,
PSD_SIZE_0_1 ... PSD_SIZE_250,
PSD_FILE_KT3D, PSD_FILE_KT7D, PSD_FILE_KT28D,
PSD_FILE_BLAINE, PSD_FILE_BTL, PSD_FILE_LOI
```

Namespace PSD mencegah collision dengan QC, QA, feeder, atau XRD.

### 12.3 Mapping/config

`cement_evaluation_parameter_map` perlu diperluas secara versioned:

- `source_type = 'PSD'`;
- source role `CEMENT`;
- source field/path yang dapat membaca typed column atau `result_sizes` key;
- aggregation method explicit;
- unit/range/include-zero/effective dates;
- no-active-overlap constraint tetap berlaku.

### 12.4 Join dan aggregation

- Join berdasarkan `production_date × cement_sample_id`.
- Baseline workbook memiliki maksimal satu measurement per produk/tanggal.
- Future multiple measurement memakai aggregation method dari mapping;
  recommended default `MEAN` dengan `validCount/totalCount`.
- Missing PSD tidak mengubah PASS menjadi FAIL.
- Sebelum PSD berlaku untuk produk/periode: `NOT_APPLICABLE`.
- Setelah PSD diharapkan tetapi hilang: `MISSING/PARTIAL`; dampaknya pada
  completeness/insight confidence menunggu jawaban `PSD-Q-013`.

### 12.5 UI

- Tambahkan group toggle `PSD`.
- Column picker menampilkan seluruh mapped parameter.
- Preset `Proses` dapat diberi default core PSD setelah disetujui.
- Selection display dapat disimpan sebagai user preference, tetapi tidak boleh
  mengubah effective-dated domain mapping.
- Export Evaluasi Mutu Semen menyertakan parameter PSD yang aktif, source count,
  dan provenance date.

### 12.6 Insight guardrail

- PSD menjadi evidence pendukung, bukan root-cause authority.
- Tidak ada direction/threshold association tanpa approval process owner.
- KT dalam file PSD tetap `PSD_FILE_KT*`, bukan `outcomes.KT*`.
- Missing PSD dapat menurunkan confidence bila rule memang membutuhkan PSD,
  tetapi tidak membuat target outcome gagal.

---

## 13. Open Questions yang Harus Diisi User

Isi kolom **Jawaban user**. Pertanyaan berlabel blocking harus diselesaikan
sebelum schema seed/import commit dibuat.

| ID | Blocking | Pertanyaan | Rekomendasi/default | Jawaban user |
|---|---|---|---|---|
| `PSD-Q-001` | Tidak | Apakah `FM2(OPC)`→`CM 2 MERDEKA` dan `FM3(OPC)`→`CM 3 MERDEKA` benar? | Konfirmasi dengan process owner; jangan seed sebelum jawab | beda, memang saat ini belum ada sampel 'OPC' di FM2/FM3, untuk saat ini di-skip saja |
| `PSD-Q-002` | Ya | Apakah `FM2(PCC) SM`→`CM 2 SPK` dan `FM3(PCC) SM`→`CM 3 SPK` benar? | Konfirmasi arti `SM`; jangan fuzzy map | ya sama; arti 'SM'= semen merdeka yang saat ini menjadi SPK|
| `PSD-Q-003` | Ya | Apakah `28/08` harus dikoreksi menjadi `28/06`? | Koreksi hanya setelah konfirmasi | benar, perlu dicatat potensi salah ketik nama/tanggal masih akan terjadiu di masa depan |
| `PSD-Q-004` | Ya | Apakah `19/02` harus dikoreksi menjadi `19/06`? | Koreksi hanya setelah konfirmasi | benar, perlu dicatat potensi salah ketik nama/tanggal masih akan terjadiu di masa depan |
| `PSD-Q-005` | Ya | Bagaimana menangani `PCC FM 5.53//90 11/06`? | Simpan raw; normalized name memakai satu slash setelah approval | betul, normalisasi himpan satyu slash |
| `PSD-Q-006` | Ya | Konfirmasi bahwa seluruh data setelah BQ dan `Sheet1` tidak di-upload. | Ya, exclude permanen dari importer A:BQ | ya, exclude permanen dari importer A:BQ|
| `PSD-Q-007` | Ya | Apa unit resmi KT, Residu45, Blaine, BTL, LOI, ASD/GSD, SSA, dan uniformity? | Ambil dari metode/instrument specification terkendali |  Ambil dari metode/instrument specification terkendali |
| `PSD-Q-008` | Ya | Apakah initial import harus all-or-nothing atau boleh 101 valid + 2 quarantine? | All-or-nothing untuk import pertama | All-or-nothing untuk import pertama, mungkin perlu juga pop-up modal review ketika data sudah diupload untuk melakukan verifikasi/data cleaning sebelum disimpan ke database |
| `PSD-Q-009` | Ya | Bila workbook revisi mengubah row existing, apakah correction membuat versi baru, update audited, atau retire+insert? | Retire/supersede + insert versi baru; hindari silent overwrite | Retire/supersede + insert versi baru; hindari silent overwrite |
| `PSD-Q-010` | Ya | Siapa boleh upload/correct data: admin saja atau admin+manager sesuai plant scope? | Admin + plant-scoped manager setelah UAT | role admin dan manager |
| `PSD-Q-011` | Tidak | Apakah nama halaman/route **PSD Analysis** dan `/dashboard/analysis/psd-analysis` diterima? | Terima proposal | Terima proposal |
| `PSD-Q-012` | Tidak | Parameter PSD apa yang default tampil di Evaluasi Mutu Semen? | Dx10/50/90, below-3, range 3–30, above-45, span, SSA, uniformity | Dx10/50/90, below-3, range 3–30, above-45, span, SSA, uniformity|
| `PSD-Q-013` | Ya | Jika PSD tidak ada pada hari produksi, apakah completeness turun atau PSD hanya optional evidence? | Optional untuk outcome; turunkan confidence hanya pada rule yang membutuhkan PSD | sesuai rekomendasi |
| `PSD-Q-014` | Ya | Jika ada >1 PSD per produk/tanggal di masa depan, pakai mean, last, atau tampilkan semua? | Daily `MEAN` + count untuk Evaluasi Mutu; raw rows tetap di halaman PSD | sesuai rekomendasi |
| `PSD-Q-015` | Tidak | Apakah KT/Blaine/LOI dari file boleh ditampilkan sebagai context comparison? | Ya dengan namespace `PSD_FILE_*`; tidak menjadi authority | Sesuai rekomendasi |
| `PSD-Q-016` | Tidak | Berapa lama source workbook dan import manifest harus disimpan? | Minimal mengikuti retention audit QC; hash disimpan permanen | setelah data confirmed tersimpan di database; sebagai informasi workbook existing adalah contoh workbook yang akan diupload setiap bulan dan setiap hari atau beberapa hari untuk bulan berjalan |
| `PSD-Q-017` | Ya | Environment pertama untuk apply/UAT: local, staging project, atau production? | Local/disposable DB → staging → production | sesuai rekomendasi |
| `PSD-Q-018` | Tidak | Apakah warning nomor sampel yang berulang pada tanggal berbeda dapat diterima? | Terima; uniqueness menyertakan tanggal | sesuai rekomendasi |

### 13.1 Template jawaban ringkas

User dapat menjawab dengan format:

```text
PSD-Q-001: ...
PSD-Q-002: ...
PSD-Q-003: ...
...
```

Jawaban yang mengubah keputusan dimasukkan ke Decision Log dan Changelog pada
sesi yang sama.

---

## 14. Task Board

Status:

- `[ ]` belum dikerjakan;
- `[-]` sedang dikerjakan — hanya satu task utama pada satu sesi;
- `[x]` selesai dengan evidence;
- `[!]` blocked oleh keputusan/data/otorisasi eksternal.

### M0 — Discovery dan guidance

- [x] `PSD-001` Analisis workbook, sheet, header, row, tipe, formula, distribusi,
  dan anomali.
- [x] `PSD-002` Buat SSOT implementation plan dan entry point `SYSTEM_MAP.md`.
- [!] `PSD-003` Selesaikan open questions dan sign-off mapping/units.
  - Jawaban user dan live mapping selesai; unit resmi masih pending, tetapi
    `DEC-036` mengizinkan integrasi fail-safe dengan unit `null` tanpa label tebakan.
- [x] `PSD-004` Live Supabase read-only sample-resolution preflight dan simpan
  evidence exactly-one mapping.
  - Evidence production 2026-08-03: seluruh sepuluh natural key live resolve
    tepat satu sample aktif; `FM2(OPC)`/`FM3(OPC)` tetap fail-closed dan kosong.

### M1 — Data contract dan parser

- [x] `PSD-101` Buat types dan canonical parameter catalog.
- [x] `PSD-102` Buat parser two-level header untuk `A1:BQ34`.
- [x] `PSD-103` Implement row gate `Sample Name` nonblank.
- [x] `PSD-104` Implement date parsing dan period validation.
- [x] `PSD-105` Implement 42-bin distribution extraction dan checks.
- [x] `PSD-106` Implement issue catalog, dry-run manifest, hash, dan conflict
  detection.
- [x] `PSD-107` Golden test fixture tanpa bergantung pada file user mutable.
  - Evidence M1: 13/13 PSD tests dan `npm run typecheck:psd-analysis` lulus.

### M2 — Schema, RLS, dan import mutation

- [x] `PSD-201` Buat migration lokal `psd_cements_analysis`.
- [x] `PSD-202` Tambah constraints, indexes, audit trigger, dan RLS.
- [x] `PSD-203` Sinkronkan `server/src/db/init.sql`.
- [x] `PSD-204` Buat transactional import RPC/REST transaction.
  - Direct Supabase RPC selesai pada M2; REST transaction selesai pada M3
    bersama route/repository `PSD-302`.
- [x] `PSD-205` Cabut direct authenticated DML untuk mutation path browser.
- [x] `PSD-206` Disposable PostgreSQL migration/assertion/rollback tests.
  - Evidence: PostgreSQL 16 forward/assertion/rollback lulus (`rollback=ok`).
    Supabase CLI terhubung ke DB disposable, tetapi lint PL/pgSQL tidak tersedia
    karena extension `plpgsql_check` tidak terpasang pada PostgreSQL standalone.

### M3 — API dan provider

- [x] `PSD-301` Tambah `PsdCementAnalysisProvider`.
- [x] `PSD-302` Implement REST repository/routes.
- [x] `PSD-303` Implement direct Supabase provider/RPC.
- [x] `PSD-304` Provider parity, permission, scope, range, empty, dan conflict
  tests.
  - Evidence M3: 22/22 focused PSD tests, 71/71 full tests, PSD typecheck,
    server build, production frontend build, dan `git diff --check` lulus.

### M4 — PSD Analysis UI

- [x] `PSD-401` Tambah permission `analysis.psd_analysis` default off.
- [x] `PSD-402` Tambah lazy route/navigation/breadcrumb.
- [x] `PSD-403` Buat filters dan query state.
- [x] `PSD-404` Buat grouped report table dan column picker.
- [x] `PSD-405` Buat presets Ringkas/Quality Link/Full/Custom.
- [x] `PSD-406` Buat detail/provenance/distribution view.
- [x] `PSD-407` Buat export sesuai filter/visible columns.
- [x] `PSD-408` Loading/error/empty/partial/RLS/config states dan accessibility.
  - Evidence M4: focused PSD 28/28, full suite 77/77, focused typecheck, dan
    production frontend build lulus.
- [x] `PSD-409` Ganti grafik detail dengan kurva kumulatif Q₃ pada sumbu ukuran
  logaritmik, histogram distribusi, panduan d10/d50/d90, dan tabel kumulatif.
  - Evidence refinement: helper prefix-sum teruji, full suite 85/85, PSD
    typecheck, production build terisolasi, dan visual browser smoke lulus.
- [x] `PSD-410` Tambah **PSD Data Entry** dengan grid 62
  kolom, copy-paste Excel, load CSV/TSV/flat XLSX, cell review, dan handoff ke
  import dry-run/commit existing.
  - Evidence: actual August reference 8/8 row `READY_FOR_REVIEW`, browser QA
    grid/file/modal, focused typecheck, full test, dan production build lulus.

- [x] `PSD-411` Terapkan Ventriloc pada halaman laporan PSD dan gulir tabel mobile.
  - Bukti Chrome dengan provider sintetis pada 1440 px terang dan 320 px gelap. Typecheck PSD lulus.

### M5 — Cement Evaluation integration

- [x] `PSD-501` Extend source type/map constraint dengan `PSD`.
- [x] `PSD-502` Query/aggregate PSD pada grain daily × cement sample.
- [x] `PSD-503` Extend provider-neutral response dengan group `psd` dan catalog.
- [x] `PSD-504` Tambah PSD group/parameter multiselect/preset pada combined table.
- [x] `PSD-505` Extend detail drawer/export/data-quality metadata.
- [x] `PSD-506` Tambah insight guardrail dan confidence tests.
  - Evidence M5 lokal: 9 default approved metrics di-seed effective-dated dengan
    `MEAN`; Span/SSA/Uniformity tetap ber-unit `null`; provider parity, picker,
    provenance, export, optional completeness, dan PASS/FAIL guardrail teruji.
  - Migration `20260804100000_integrate_psd_cement_evaluation.sql` dilaporkan
    user sudah diterapkan manual di Supabase; postflight remote belum
    diverifikasi sesi ini.

### M6 — Upload, reconciliation, dan rollout

- [x] `PSD-601` Dry-run baseline dan rekonsiliasi 103 row.
- [x] `PSD-602` Apply schema ke named staging setelah otorisasi eksplisit.
  - Tidak ada staging bernama pada linked project; sesuai otorisasi eksplisit
    user, rollout dilakukan langsung pada named production setelah transactional
    rollback dry-run dan preflight production lulus.
- [x] `PSD-603` Upload staging dan authenticated smoke/UAT.
  - Superseded oleh authenticated smoke pada named production yang tersedia;
    UI membuktikan mapping/dry-run/review/commit end-to-end.
- [x] `PSD-604` Production apply/upload setelah sign-off terpisah.
  - User memberi instruksi eksplisit production mutation pada 2026-08-03.
- [x] `PSD-605` Postflight counts/hash/RLS/provider parity dan rollback readiness.
- [x] `PSD-606` Dokumentasi user/admin/import operator.
- [x] `PSD-607` Perbaiki parser/API/report/schema lokal agar context C:I nullable
  tanpa melemahkan validasi numeric PSD J:BQ.
- [x] `PSD-608` Rekonsiliasi dan rollout workbook Juli.
  - Production preflight 2026-08-10 menemukan batch Juli sudah committed
    dengan 70 row. Row `FM2(PCC) SM!6` memakai source day 3/sample date
    2026-07-03 dan normalized name `03/07` dengan warning audit; raw name
    `02/07` dipertahankan.
- [x] `PSD-609` Tambah action **Perbaiki** pada row REJECT, editor identity +
  seluruh parameter, overlay correction audit, dan parse/dry-run ulang otomatis.
  - Actual July verification: koreksi source day `3→2` pada row bermasalah
    menghasilkan 70/70 insert-ready, 0 REJECT/CONFLICT tanpa mengubah raw name
    atau source file hash.
- [x] `PSD-610` Implement adapter flat 62 kolom dan schema provenance lokal.
  - Parser/header/product routing/provider guard/server bootstrap/migration dan
    disposable PostgreSQL row-2 assertion selesai lokal.
- [x] `PSD-611` Apply migration provenance row dan authenticated tabular UAT.
  - Migration applied manual ke production setelah read-only preflight dan
    rollback-only dry-run; constraint menjadi 2–32767 tanpa mengubah 173 row
    existing. Batch Agustus committed 8 insert/0 supersede dan dry-run ulang
    menghasilkan 8 skip.
- [x] `PSD-612` Pindahkan entry tabular dari Configuration menjadi child route
  Dashboard `/dashboard/input/psd`, top-level navigation sibling Input Data dan
  Analysis, dengan guard admin/manager pada navigation, route, dan page.
- [x] `PSD-613` Rekonsiliasi manual apply migration tabular pada remote history.
  - Version `20260810100000` ditandai applied tanpa menjalankan ulang DDL;
    checksum lokal, constraint 2–32767, dan 181 row analisis terverifikasi.
- [x] `PSD-614` Ambil konteks Quality Link standalone dari QA `lab_results`.
  - Direct Supabase dan REST menghidrasi KT3D/7D/28D, Res45, Blaine, BTL,
    dan LOI dengan exact key tanggal + nama produk; raw workbook C:I tetap
    provenance dan missing product tidak memakai fallback.

---

## 15. Code Change Map

Gunakan daftar ini sebelum melakukan pencarian repository luas.

### File existing yang diperkirakan berubah

| Path | Peran |
|---|---|
| `router.tsx` | Lazy page dan guarded route PSD |
| `config/navigationConfig.ts` | Menu Analysis |
| `types/users.ts` | Permission `psd_analysis` |
| `services/permissions.ts` | Default-off dan permission listing |
| `components/configuration/PermissionConfigModal.tsx` | Label/toggle permission |
| `router.tsx` | Child route `/dashboard/input/psd` dan guard admin/manager |
| `config/navigationConfig.ts` | Top-level navigation PSD Data Entry |
| `pages/Dashboard.tsx` | Breadcrumb Data Entry → PSD |
| `pages/PsdDataEntryPage.tsx` | Metadata/provider/toast wrapper dan role guard |
| `services/providers/types.ts` | Provider interface |
| `services/providers/rest/index.ts` | REST provider |
| `services/providers/supabase/index.ts` | Direct provider |
| `server/src/index.ts` | Mount PSD route |
| `server/src/db/init.sql` | Bootstrap schema |
| `types/cementEvaluation.ts` | Source type dan `psd` group |
| `services/api/cementEvaluation.ts` | Direct source query |
| `server/src/services/cementEvaluation.ts` | REST source query |
| `server/src/services/cementEvaluationEngine.ts` | Daily PSD aggregation |
| `services/domain/cementEvaluation/*` | Provider-neutral build/data quality/export |
| `pages/CementEvaluationPage.tsx` | PSD group, picker, drawer, export |
| `cement_eval_implementation_plan.md` | Cross-feature SSOT sync |
| `docs/cement-evaluation.md` | User/admin behavior |
| `SYSTEM_MAP.md` | Route/table/data-flow map |

### File baru yang diperkirakan

```text
types/psdCementAnalysis.ts
services/domain/psdCementAnalysis/*
services/api/psdCementAnalysis.ts
server/src/routes/psdCementAnalysis.ts
server/src/services/psdCementAnalysis.ts
pages/PsdAnalysisPage.tsx
components/psdAnalysis/*
components/dashboard/PsdDataEntry.tsx
pages/PsdDataEntryPage.tsx
services/domain/psdCementAnalysis/tabularParser.ts
supabase/migrations/<timestamp>_create_psd_cements_analysis.sql
supabase/migrations/<timestamp>_add_psd_to_cement_evaluation.sql
supabase/migrations/<timestamp>_allow_tabular_psd_entry.sql
tests/psdCementAnalysis/*
docs/psd-analysis.md
```

Nama final boleh menyesuaikan pola repository, tetapi perubahan path harus
dicatat di Changelog dan `SYSTEM_MAP.md`.

---

## 16. Test Strategy

### Unit/parser

- two-level header dan accepted FM553 aliases;
- exact 69-column schema;
- row gate pada `Sample Name`;
- empty sheet formula tidak membuat row palsu;
- date suffix, month/year, dan day-column match;
- 42 size keys dan sum tolerance;
- finite/type/range/order/formula checks;
- double slash/raw-normalized behavior;
- duplicate sequence pada tanggal berbeda;
- file/record hashing dan idempotensi.

### Database/migration

- FK/restrict behavior;
- unique file-row dan business key;
- check constraints;
- audit trigger;
- RLS permission off/on, matching/nonmatching scope, admin/manager;
- direct DML denied, RPC authorized;
- transaction rollback pada satu invalid row;
- migration forward/rollback pada disposable PostgreSQL.

### Provider/API

- REST/direct response parity;
- date/sample filters;
- selected parameter catalog;
- empty/partial/missing mapping;
- dry-run vs commit manifest hash;
- conflict/no-op/revision behavior;
- max range/payload validation.

### UI

- route/permission default off;
- table/group/preset/custom columns;
- 42-bin display tidak merusak horizontal navigation;
- detail provenance/distribution;
- export visible columns;
- loading/error/empty/RLS/mapping/conflict states;
- responsive dan keyboard accessibility.

### Cement Evaluation

- one PSD row per daily grain baseline;
- multiple future rows mengikuti configured aggregation;
- namespace mencegah collision;
- missing PSD tidak mengubah target PASS menjadi FAIL;
- counts/freshness/completeness behavior;
- detail/export/provider parity;
- insight tidak membuat causal claim.

### Reconciliation

- count expected per sheet: `10,20,13,3,7,10,2,16,22` untuk sembilan sheet
  berisi data;
- total 103 setelah dua tanggal diselesaikan;
- minimum dua spot-check per non-empty sheet;
- verify exact source row, business key, metric values, distribution sum, dan
  FK sample;
- re-run importer menghasilkan 0 insert baru.

---

## 17. Rollout dan Rollback

### Rollout

1. Jawab open questions dan sign-off mapping/unit.
2. Parser + migration + tests lokal.
3. Disposable DB dry-run.
4. Staging schema apply setelah named authorization.
5. Staging dry-run/import + authenticated UAT.
6. Permission tetap off untuk non-UAT user.
7. Production schema apply dengan rollback owner/restore point.
8. Production upload sebagai approval terpisah dari schema apply.
9. Postflight dan gradual permission enablement.

### Rollback

Urutan least-destructive:

1. matikan `analysis.psd_analysis`;
2. hentikan pemuatan group PSD di Cement Evaluation;
3. rollback application sambil mempertahankan additive table;
4. retire/supersede import batch salah tanpa hard delete bila memungkinkan;
5. drop object baru hanya setelah dependency/data review dan otorisasi
   destruktif eksplisit.

Data `analysis_records`, `lab_results`, config target, dan source QC/QA tidak
termasuk scope rollback PSD.

---

## 18. Current Handoff

### Kondisi saat ini

- Laporan PSD memakai navigasi Analysis sesuai izin, filter ringkas, dan tabel yang bisa digulir di ponsel. Chrome memuat baris sintetis pada 1440 px terang dan 320 px gelap. Typecheck PSD dan suite regresi lulus. UAT tampilan memakai data plant aktual masih terbuka.

- Workbook baseline telah dianalisis read-only.
- Terdapat 12 sheet kandidat produk, sembilan non-empty, dan 103 row pengukuran.
- Struktur semantik adalah header row 1–2, technical table header row 3, dan
  data slots row 4–34.
- Dua tanggal di luar Juni telah disetujui sebagai typo dan tersedia sebagai
  exact-match correction manifest; raw name tidak pernah ditimpa.
- `Sheet1`, empty placeholder rows, dan range setelah BQ telah dikonfirmasi
  sebagai excluded scope dan guardrail tersebut sudah diuji.
- Alias `PCC SM` ke `SPK` disetujui. Sheet `FM2(OPC)`/`FM3(OPC)` tetap tanpa
  mapping karena sample OPC berbeda dan belum terdaftar; future row fail-closed.
- Types, 67-entry canonical catalog, parser, validation, SHA-256, correction
  manifest, dry-run review, dan synthetic golden fixture selesai lokal.
- Migration versioned, bootstrap REST schema, constraints, indexes, audit, RLS,
  transactional Supabase import RPC, direct-DML revocation, dan rollback test
  selesai. Migration telah diterapkan ke production dan tercatat pada migration
  history dengan file hash yang direview.
- Provider contract, empat endpoint REST, scoped/paginated report repository,
  katalog parameter, normalized dry-run, transactional REST commit, direct
  Supabase RLS read/RPC adapter, dan parity tests selesai lokal.
- Standalone UI M4/M6 selesai lokal: permission default-off, lazy route/navigation/
  breadcrumb, filter/query/pagination, grouped table, canonical column picker,
  empat preset, detail provenance + histogram/kurva kumulatif Q₃ pada sumbu
  logaritmik + panduan d10/d50/d90 + tabel distribusi/kumulatif, filter-wide
  export, freshness/partial/error states, keyboard/screen-reader affordances,
  serta admin/manager workbook upload + dry-run/review/commit dialog.
- Production mempunyai tiga batch Juni/Juli/Agustus dengan 181 active row.
  Baseline Juni tetap 103 row dan hash file
  `59510aa6ce663270e9a84477b151b5548d5000e96830b658257be02c81582055`.
- Upload ulang terautentikasi menghasilkan 103 skip dan idempotent no-op pada
  batch yang sama; tidak ada batch/row tambahan.
- Cement-evaluation integration M5 selesai lokal. Response provider-neutral
  membawa group `psd`, catalog, daily `MEAN`+count, dan provenance; combined UI
  mempunyai group/picker/preset Proses/detail/export. PSD tidak masuk denominator
  completeness dan missing PSD tidak mengubah PASS/FAIL.
- Migration M5 dilaporkan user sudah diterapkan manual di Supabase; postflight
  remote belum diverifikasi sesi ini. Unit controlled-spec tetap pending;
  Span/SSA/Uniformity disajikan tanpa unit (`null`) dan tidak ditebak.
- Workbook Juli terverifikasi production sebagai batch
  `89a3db8c-01df-4208-b221-e5bc395c4ea4` dengan 70 row. Row mismatch
  `FM2(PCC) SM!6` memakai source day 3/sample date 2026-07-03 dan normalized
  name `03/07`; raw name `02/07` serta warning koreksi tetap tersimpan.
- Row REJECT sekarang mempunyai action **Perbaiki**. Editor dapat mengoreksi
  hari sumber, nama sample, dan seluruh parameter C:BQ, lalu memparse ulang
  workbook asli dan meneruskan ke remote dry-run hanya ketika local review siap.
- Koreksi disimpan sebagai overlay audit: raw source name dan file hash tetap,
  sedangkan nilai koreksi menghasilkan warning `SOURCE_VALUE_CORRECTED`.
- Reference baru `Hasil data analisa PSD Agustus 2026.xlsx` adalah flat export
  satu sheet dengan 62 kolom dan delapan row, bukan workbook legacy A:BQ.
- `/dashboard/input/psd` selesai sebagai child Dashboard: grid Glide mendukung
  paste Excel, load CSV/TSV/flat XLSX, edit cell, period selection, snapshot
  CSV, dan handoff ke review/dry-run/commit existing. Navigation, route, dan
  page wrapper membatasi akses ke admin/manager.
- Adapter tabular mengarahkan natural Sample Name ke product canonical secara
  exact/fail-closed, menyimpan tujuh context legacy sebagai null/warning, dan
  menghitung range 3–30. Actual reference lulus 8/8 insert-ready, 56 context
  warning, 0 error/reject.
- Migration `20260810100000_allow_tabular_psd_entry.sql` diterapkan manual ke
  production pada 2026-08-10 melalui SQL Editor role `postgres`, setelah
  rollback-only dry-run. Constraint 2–32767 terverifikasi dan 173 row existing
  tidak berubah. Version `20260810100000` direkonsiliasi sebagai applied pada
  2026-08-11 tanpa menjalankan ulang DDL; checksum dan 181 row final cocok.
- Batch Agustus `88a15c43-f594-42bb-9a69-075465306990` committed dengan 8
  insert, 0 skip, 0 supersede, lima routing produk, source row 2–9, dan hash
  `264be8dfb71a0ea3aff68dfa9efbdcacc550f20f38b4f72fa4e733800296aaeb`.
  Dry-run ulang menghasilkan 0 insert/8 skip dan report menampilkan kedelapan
  row tanggal 2026-08-01 sampai 2026-08-02.
- Standalone preset Quality Link sekarang menampilkan konteks QA dari
  `lab_results` berdasarkan exact `sampleDate + cementSampleName`. Nilai mentah
  C:I tetap disimpan pada PSD untuk audit, sedangkan produk/date tanpa pasangan
  QA tampil null. Implementasi provider parity dan pure hydration lulus 97 test,
  focused PSD typecheck, serta server TypeScript no-emit.

### Task berikutnya

1. Jalankan postflight migration
   `20260804100000_integrate_psd_cement_evaluation.sql`, reconciliation count,
   dan authenticated UAT REST/Supabase parity.
2. Dapatkan unit resmi dari controlled method/instrument specification; katalog
   sengaja mempertahankan unit yang belum terverifikasi sebagai `null`.
4. Dapatkan sample definition resmi sebelum sheet OPC FM2/FM3 berisi row.

### Blocker

- Sample OPC FM2/FM3 belum terdaftar dan tidak boleh diarahkan ke MERDEKA.
- Unit resmi KT, Residu45, Blaine, BTL, LOI, ASD/GSD, SSA, uniformity, dan
  metric terkait masih harus diambil dari controlled specification.

Blocker di atas tidak menghalangi standalone PSD entry/report. Unit tetap
memblokir pelabelan unit resmi, OPC memblokir future row kedua sheet tersebut,
dan remote rollout combined M5 memerlukan review terpisah.

### File yang perlu dibuka untuk task berikutnya

- `AGENTS.md`
- `SYSTEM_MAP.md`
- `task_psd_implementation.md`
- `cement_eval_implementation_plan.md`
- `supabase/migrations/20260729120000_create_cement_evaluation_config.sql`
- `supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql`
- `types/cementEvaluation.ts`
- `types/psdCementAnalysis.ts`
- `services/domain/psdCementAnalysis/*`
- `services/api/psdCementAnalysis.ts`
- `services/providers/types.ts`
- `services/providers/rest/index.ts`
- `services/providers/supabase/index.ts`
- `server/src/routes/psdCementAnalysis.ts`
- `server/src/services/psdCementAnalysis.ts`
- `server/src/services/psdParameterCatalog.ts`
- `tests/psdCementAnalysis/*`
- `supabase/migrations/20260803160000_create_psd_cements_analysis.sql`
- `supabase/migrations/20260803170000_allow_nullable_psd_context.sql`
- `supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql`
- `services/domain/cementEvaluation/buildEvaluationRows.ts`
- `services/domain/cementEvaluation/exportRows.ts`
- `server/src/services/cementEvaluationEngine.ts`
- `server/src/services/cementEvaluation.ts`
- `services/api/cementEvaluation.ts`
- `pages/CementEvaluationPage.tsx`
- `tests/cementEvaluation/psdIntegrationContract.test.ts`
- `server/src/db/init.sql`
- `router.tsx`
- `config/navigationConfig.ts`
- `types/users.ts`
- `services/permissions.ts`
- `components/configuration/PermissionConfigModal.tsx`
- `pages/PsdAnalysisPage.tsx`
- `components/psdAnalysis/*`

### Verifikasi terakhir

- Workbook inspection: 13 sheet, 12 candidate product sheets, 9 non-empty,
  103 measurement rows.
- Complete numeric payload: 103/103 row untuk A:BQ.
- Distribution sum range: 99,50–100,05.
- Dx order, below order, range formula, span tolerance, dan percent range:
  seluruh 103 row lulus.
- Non-June anomalies: 2.
- Summary formula errors: `Sheet1!K5`, `K6`, `K8` — excluded.
- Final M6 repository verification mencakup runtime, test, typecheck, server
  build, production frontend build, dan diff hygiene.
- M1 local verification 2026-08-03: 13/13 PSD tests lulus;
  `npm run typecheck:psd-analysis` lulus; full suite/build dicatat pada
  changelog sesi ini.
- Baseline workbook aktual direkonsiliasi pada 2026-08-03: 103 normalized row,
  7 warning, 0 reject/conflict, dan hash
  `59510aa6ce663270e9a84477b151b5548d5000e96830b658257be02c81582055`.
- M2 local verification 2026-08-03:
  - 16/16 focused PSD tests, PSD typecheck, dan full `npm test` 65/65 lulus;
  - `npm run build` lulus dengan warning dependency/eval/dynamic-import/chunk-size
    yang sama dengan baseline;
  - PostgreSQL 16 disposable forward/RLS/RPC/assertion/rollback lulus dengan
    hasil `rollback=ok`;
  - Supabase CLI 2.62.10 terkonfirmasi dan berhasil terhubung ke disposable DB;
    `db lint` tidak dapat mengaktifkan `plpgsql_check` karena extension tersebut
    tidak tersedia pada PostgreSQL standalone, sehingga executable assertions
    menjadi verification authority M2;
  - tidak ada remote database yang diakses atau dimutasi.
- M3 local verification 2026-08-03:
  - 22/22 focused PSD tests dan 71/71 full tests lulus;
  - `npm run typecheck:psd-analysis` dan `server/npm run build` lulus;
  - `npm run build` lulus; warning annotation dependency, legacy `eval`,
    dynamic-import, dan chunk-size sama dengan kategori baseline;
  - provider parity membuktikan katalog 67 parameter, query guard, row mapping,
    insert/skip/conflict manifest hash, explicit supersede, permission
    default-off/scope, empty/max payload, dan distribution guard identik;
  - `git diff --check` lulus dengan warning line-ending existing;
  - final frontend build ke `.tmp/codex-psd-m3-final` lulus, tetapi Windows
    menolak cleanup subfolder `assets`; target diabaikan Git dan tidak mengubah
    artefak versioned;
  - tidak ada database remote yang diakses atau dimutasi.
- M4 local verification 2026-08-03:
  - focused PSD `28/28` dan full `npm test` `77/77` lulus;
  - `npm run typecheck:psd-analysis` lulus dan kini mencakup komponen PSD M4;
  - production frontend build lulus; chunk lazy `PsdAnalysisPage` terbentuk;
  - warning dependency annotation, legacy `eval`, dynamic-import, dan chunk-size
    tetap kategori baseline/non-blocking;
  - tidak ada database remote yang diakses, diterapkan, atau dimutasi.
- M6 production verification 2026-08-03:
  - migration SHA-256
    `65566c7078fc6e3cd8709b8e2662cfbdadcf507770d093d4fd28cf2b754fc41a`
    lulus exact transactional `BEGIN/ROLLBACK`, lalu diterapkan dalam
    `BEGIN/COMMIT` ke project `hbdpqdqtmgvcefrlrgki`;
  - RLS aktif pada kedua tabel, tujuh index dan tujuh trigger tersedia, direct
    authenticated DML false, RPC execute authenticated true dan anon false;
  - batch `8ff6bcc3-b23c-4b4f-aaa4-209d3f098432` berstatus `COMMITTED` dengan
    103 insert, 0 skip, 0 supersede; 103 active business/source key unik,
    satu source hash, sembilan sheet, dan tujuh issue item;
  - authenticated upload ulang menghasilkan 0 insert/103 skip pada dry-run dan
    idempotent no-op terhadap batch yang sama;
  - focused PSD `31/31` dan full `npm test` `80/80` lulus;
  - `npm run typecheck:psd-analysis`, `npm --prefix server run build`, dan
    `npm run build` lulus; warning frontend tetap kategori baseline/non-blocking.
- PSD-609 local verification 2026-08-03:
  - actual workbook Juli dengan overlay source day `3→2` menghasilkan
    `READY_FOR_REVIEW`, 70 insert, 0 reject, 0 conflict; raw source name tetap
    `PCC FM 2/119 SM 02/07` dan correction warning tercatat;
  - focused parser/UI 9/9, full `npm test` 84/84, PSD typecheck, server build,
    production frontend build, dan `git diff --check` lulus;
  - migration follow-up dicatat applied berdasarkan laporan user, bukan
    independent remote verification pada sesi ini.
- M5 local verification 2026-08-04:
  - focused Cement Evaluation 52/52 dan full suite 88/88 lulus;
  - Cement Evaluation dan PSD typecheck, server build, serta production frontend
    build lulus; warning frontend tetap kategori baseline;
  - disposable PostgreSQL mengeksekusi seluruh migration sampai assertion akhir:
    `profiles=12 maps=426 targets=2 audit=440`; 108 mapping PSD adalah 12 profile
    × 9 parameter; rerun final di `C:\tmp` exit 0 dan membersihkan cluster.
    Percobaan sandbox awal menyisakan satu direktori ignored `.tmp` karena ACL;
  - tidak ada database remote yang diakses, diterapkan, atau dimutasi.

---

## 19. Decision Log

Decision Log append-only. Keputusan proposed berubah menjadi accepted hanya
setelah user/process owner menjawab atau implementasi terotorisasi memberi
evidence.

| ID | Tanggal | Keputusan | Alasan | Status |
|---|---|---|---|---|
| `PSD-DEC-001` | 2026-08-03 | Nama tabel utama adalah `psd_cements_analysis`. | Diminta eksplisit oleh user. | Accepted |
| `PSD-DEC-002` | 2026-08-03 | Halaman baru bernama PSD Analysis dan terintegrasi dengan Evaluasi Mutu Semen. | Diminta eksplisit oleh user. | Accepted; route detail pending `PSD-Q-011` |
| `PSD-DEC-003` | 2026-08-03 | Grain proposed adalah satu pengukuran × cement sample × sample date. | Sesuai struktur workbook dan kebutuhan raw report. | Proposed |
| `PSD-DEC-004` | 2026-08-03 | Importer membaca A:BQ, mengecualikan `Sheet1`, dan mengabaikan row tanpa Sample Name. | Mencegah helper/summary/placeholder menjadi data. | Proposed; confirm `PSD-Q-006` |
| `PSD-DEC-005` | 2026-08-03 | FK diselesaikan dari natural key plant+sample, bukan UUID hardcoded/fuzzy match. | Portabel antar-environment dan fail-closed. | Proposed |
| `PSD-DEC-006` | 2026-08-03 | Core metrics disimpan typed; 42-bin distribution disimpan JSONB dalam main row. | Menjaga one-row grain dan dynamic parameter selection. | Proposed |
| `PSD-DEC-007` | 2026-08-03 | KT/Blaine/LOI dari workbook memakai namespace `PSD_FILE_*` dan bukan authority outcome. | Mencegah konflik dengan `lab_results`/QC. | Proposed |
| `PSD-DEC-008` | 2026-08-03 | Fitur mengikuti provider-neutral contract dan permission default off. | Konsisten dengan arsitektur aplikasi dan rollout aman. | Proposed |
| `PSD-DEC-009` | 2026-08-03 | Missing PSD tidak boleh mengubah PASS menjadi FAIL. | PSD adalah evidence pendukung. | Proposed; detail pending `PSD-Q-013` |
| `PSD-DEC-010` | 2026-08-03 | Tidak ada remote apply/upload tanpa instruksi explicit untuk named environment. | Kontrak database safety repository. | Accepted guardrail |
| `PSD-DEC-011` | 2026-08-03 | Dua month typo dikoreksi melalui exact-match correction manifest, double slash dinormalisasi hanya pada normalized name, dan `Sheet1`/BR:EM dikecualikan permanen. | Jawaban user `PSD-Q-003`–`PSD-Q-006`; raw provenance tetap harus dipertahankan. | Accepted and implemented locally |
| `PSD-DEC-012` | 2026-08-03 | `FM2/3(PCC) SM` memetakan natural key ke `CM 2/3 SPK`; `FM2/3(OPC)` tidak boleh dipetakan ke MERDEKA karena sample OPC berbeda dan belum terdaftar. | Jawaban user `PSD-Q-001`/`PSD-Q-002`; mapping harus fail-closed. | Accepted; live UUID preflight pending |
| `PSD-DEC-013` | 2026-08-03 | Initial import all-or-nothing dengan review manifest sebelum commit; correction memakai supersede+insert; mutation role admin dan manager sesuai scope plant. | Jawaban user `PSD-Q-008`–`PSD-Q-010`; mencegah partial/silent write. | Accepted; mutation belum diimplementasikan |
| `PSD-DEC-014` | 2026-08-03 | PSD optional terhadap outcome, missing hanya memengaruhi confidence rule terkait; future daily aggregation memakai `MEAN`+count dan raw rows tetap tersedia. | Jawaban user `PSD-Q-013`/`PSD-Q-014`. | Accepted; cement-evaluation integration pending |
| `PSD-DEC-015` | 2026-08-03 | Canonical catalog mempunyai 67 parameter pada C:BQ; sembilan default-visible mengikuti jawaban user, sedangkan unit yang belum dibuktikan controlled specification tetap `null`. | Mencegah UI/API menampilkan satuan tebakan sambil membuka implementasi parser lokal. | Accepted implementation contract |
| `PSD-DEC-016` | 2026-08-03 | Route `/dashboard/analysis/psd-analysis` diterima; file context tetap ber-namespace `PSD_FILE_*`; workbook sumber boleh dilepas setelah data terkonfirmasi, tetapi hash/manifest audit dipertahankan; rollout mengikuti local→staging→production. | Jawaban user `PSD-Q-011`, `PSD-Q-015`–`PSD-Q-017`. | Accepted; route implemented local, storage/rollout pending |
| `PSD-DEC-017` | 2026-08-03 | Schema lokal memakai main table `psd_cements_analysis` plus `psd_cement_import_batches`; uniqueness berlaku pada versi `ACTIVE`, sedangkan correction menyimpan bidirectional supersede lineage. | Memenuhi audit retention dan keputusan retire/supersede+insert tanpa mengorbankan satu active business/file-row. | Accepted and executable-tested locally |
| `PSD-DEC-018` | 2026-08-03 | Direct authenticated DML PSD dicabut; browser commit hanya melalui `commit_psd_cement_import(JSONB)` yang memeriksa role, feature permission, plant scope, exactly-one live mapping, conflicts, dan atomicity. | Menjaga RLS/provider neutrality serta mencegah partial atau forged browser writes. | Accepted and executable-tested locally |
| `PSD-DEC-019` | 2026-08-03 | Supabase CLI digunakan untuk workflow lokal, tetapi keberadaan CLI tidak menggantikan kewajiban konektor read-only untuk inspeksi production dan tidak memberi otorisasi remote apply. | Memisahkan tooling lokal dari database-safety authority repository. | Accepted guardrail |
| `PSD-DEC-020` | 2026-08-03 | Boundary M3 menerima normalized JSON payload hasil parser, bukan binary workbook; REST commit memakai satu transaksi PostgreSQL dan direct Supabase commit memakai RPC M2. | Menjaga parser/manifest identik lintas provider, menghindari multipart/storage decision prematur, dan mempertahankan atomicity. | Accepted and parity-tested locally |
| `PSD-DEC-021` | 2026-08-03 | M4 memakai katalog canonical sebagai authority kolom/unit; Ringkas berisi 10 parameter standalone, Quality Link menambah tujuh context file, Full Distribution memuat core+derived+42 bin tanpa context file, dan manual selection menjadi Custom. Export membaca seluruh page yang cocok dengan filter tetapi hanya kolom parameter visible; freshness menampilkan lag tanggal secara netral tanpa threshold mutu. | Memenuhi kontrak report/preset/export/freshness tanpa menebak unit atau membuat status mutu baru. | Accepted and UI-contract-tested locally |
| `PSD-DEC-022` | 2026-08-04 | M5 boleh diimplementasikan dengan unit controlled-spec yang belum tersedia tetap `null`; sembilan parameter default di-map effective-dated mulai baseline 2026-06-01, PSD tetap di luar denominator completeness, dan missing PSD tidak mengubah PASS/FAIL. | Instruksi user untuk melanjutkan M5 bersama keputusan lama `PSD-DEC-014`/`015` memberi jalur fail-safe tanpa mengarang unit atau authority outcome. | Accepted and implemented locally; remote rollout pending |
| `PSD-DEC-022` | 2026-08-03 | Linked Supabase hanya mempunyai named production `hbdpqdqtmgvcefrlrgki`; setelah otorisasi eksplisit user, M6 dijalankan langsung ke production dengan preflight read-only, exact migration hash, transactional rollback dry-run, rollback plan, apply, dan postflight. | Tidak ada named staging yang dapat dituju; langkah keselamatan tetap dipertahankan dan scope tidak diperluas ke tabel lain. | Accepted and production-verified |
| `PSD-DEC-023` | 2026-08-03 | Upload UI melakukan parse lokal, live exactly-one mapping, remote dry-run, explicit review/supersede approval, lalu RPC commit; file identik boleh di-commit ulang hanya sebagai idempotent no-op. | Menyediakan workflow operator yang terlihat pada halaman tanpa memberi browser direct DML atau silent overwrite. | Accepted and authenticated-smoke-tested |
| `PSD-DEC-024` | 2026-08-03 | Workbook context C:I bersifat nullable/non-authoritative: blank disimpan `null` dengan warning, nonblank non-numeric tetap error, dan PSD J:BQ tetap required numeric. | Workbook Juli membuktikan strength 3/7/28 hari serta satu row context lain belum tersedia saat PSD measurement sudah valid; memaksa angka atau zero akan merusak provenance. | Accepted and executable-tested; remote apply user-reported, postflight unverified |
| `PSD-DEC-025` | 2026-08-03 | Source-day mismatch tetap fail-closed dan tidak dikoreksi otomatis. | Tanggal adalah bagian business key; workbook Juli mempunyai satu konflik A=`3` vs suffix `02/07` yang memerlukan keputusan process owner. | Reaffirmed; July upload blocked pending confirmation |
| `PSD-DEC-026` | 2026-08-03 | Row REJECT dapat dikoreksi melalui overlay manual saat dry-run; workbook asli, raw source name, dan file hash tidak diubah, setiap numeric override menjadi warning audit, dan parse/local/remote dry-run harus diulang sebelum commit. | Memberi operator jalur perbaikan langsung tanpa silent workbook mutation atau melemahkan all-or-nothing/import provenance. | Accepted and actual-workbook verified locally |
| `PSD-DEC-027` | 2026-08-03 | Grafik detail PSD memakai histogram distribusi dan kurva kumulatif Q₃ yang dinormalisasi terhadap total 42 bin, sumbu-X logaritmik, serta panduan d10/d50/d90 dari metric authoritative record. | Permintaan eksplisit user dan referensi visual; normalisasi menjaga endpoint kumulatif 100% saat total bin valid berada dalam toleransi 99,5–100,5%. | Accepted and UI/model-tested locally |
| `PSD-DEC-028` | 2026-08-10 | Flat instrument export 62 kolom diterima melalui Configuration grid/paste/CSV/XLSX lalu memakai review/commit existing; natural Sample Name menentukan canonical product secara exact, context C:I menjadi null/warning, range 3–30 derived, dan business date tetap suffix Sample Name. Record Number/Measurement Date Time tidak menjadi authority atau typed persistence field. | Reference Agustus berbeda dari legacy A:BQ dan mencampur produk dalam satu sheet; adapter eksplisit mempertahankan provider/RLS/idempotency guardrail tanpa fuzzy mapping atau schema metric baru. | Accepted and implemented locally; provenance-row migration remote pending |
| `PSD-DEC-029` | 2026-08-10 | PSD Data Entry dipindahkan dari Configuration menjadi child Dashboard `/dashboard/input/psd`, sejajar dengan Input Data dan Analysis; menu, route, dan page tetap admin/manager-only. Migration provenance kemudian diterapkan dan snapshot Agustus di-commit melalui import RPC existing. | Entry data adalah workflow operasi harian, bukan konfigurasi master; pemindahan route tidak boleh melemahkan role, scope, dry-run, RLS, idempotency, atau audit boundary. | Accepted, production-applied, and authenticated-smoke-tested |
| `PSD-DEC-030` | 2026-08-11 | Tujuh kolom context pada report standalone memakai authority QA `lab_results`, dijoin exact pada tanggal sampel + nama produk semen. Raw workbook C:I tidak ditimpa; kode legacy `PSD_FILE_*` dipertahankan untuk kompatibilitas import dan tidak ada fallback lintas produk. | Memenuhi permintaan agar KT/Res45/Blaine/BTL/LOI berasal dari data QA tanpa merusak provenance, business key, atau audit import existing. | Accepted, implemented, and authenticated-browser-verified |

---

## 20. Aturan Pemeliharaan Dokumen

Pada setiap sesi implementasi PSD:

1. update metadata/status/milestone/task berikutnya;
2. ubah hanya satu task utama menjadi `[-]`;
3. catat jawaban user pada Open Questions;
4. append Decision Log bila ada keputusan baru;
5. update Current Handoff sebelum selesai;
6. append Changelog dengan file, migration status, verification, blocker, dan
   next task;
7. sinkronkan `cement_eval_implementation_plan.md` bila integration contract,
   source, data quality, UI, export, atau insight berubah;
8. update `SYSTEM_MAP.md` bila route/service/table/alur aktual berubah;
9. jangan menandai task selesai tanpa evidence.

---

## 21. Changelog

### 2026-08-03 — `PSD-001` / `PSD-002` — Discovery dan SSOT awal

- Menganalisis workbook `06. Hasil Uji PSD Sample SEMEN (JUNI 2026).xlsx` secara
  read-only.
- Menetapkan baseline 12 candidate product sheets, 9 non-empty, 103 row, dan
  scope `A1:BQ34`.
- Mencatat dua tanggal anomali, satu double slash, dua repeated sequence, tiga
  empty sheets, perbedaan header FM553, extra used ranges, dan error summary.
- Menyusun candidate sample mapping terhadap natural keys Tonasa 4/5/23.
- Menyusun proposed schema, importer, provider API, UI, cement evaluation
  integration, tests, rollout, rollback, task board, decision log, dan open
  questions.
- File:
  - `task_psd_implementation.md`;
  - `SYSTEM_MAP.md`;
  - `cement_eval_implementation_plan.md`.
- Migration status: tidak dibuat dan tidak diterapkan.
- Remote status: tidak ada read/write/apply PSD.
- Verification: review dokumentasi dan `git diff --check`; tidak ada runtime
  test/build karena sesi hanya mengubah documentation plan.
- Next: user mengisi open questions, lalu live sample-resolution preflight.

### 2026-08-03 — `PSD-101`–`PSD-107` — Data contract dan parser lokal

- Mencatat seluruh jawaban user dan mengunci keputusan mapping SPK, unresolved
  OPC, date corrections, double-slash normalization, import atomicity,
  supersede correction, mutation roles, daily mean, dan missing semantics.
- Menambahkan provider-neutral types untuk row/query/response, parameter
  catalog, issue, mapping evidence, correction, parsed row, dry-run review, dan
  commit result.
- Menambahkan 67-entry canonical catalog untuk C:BQ: 7 context, 18 core/derived,
  dan 42 distribution bins; sembilan default PSD sesuai jawaban user.
- Menambahkan parser fixed-range, signature check, Sample Name row gate,
  explicit date correction, numeric/formula validation, distribution checks,
  duplicate/warning checks, canonical SHA-256, dan all-or-nothing dry-run
  conflict classification.
- Menambahkan programmatic golden workbook sehingga test tidak bergantung pada
  workbook user yang mutable/tidak tersedia di workspace.
- File:
  - `types/psdCementAnalysis.ts` dan `types/index.ts`;
  - `services/domain/psdCementAnalysis/*`;
  - `tests/psdCementAnalysis/*`;
  - `tsconfig.psd-analysis.json` dan `package.json`.
- Migration/remote status: tidak ada migration, schema apply, query produksi,
  atau upload data. Supabase MCP read-only tidak tersedia pada sesi ini.
- Verification:
  - `npx tsx --test tests/psdCementAnalysis/**/*.test.ts`: 13/13 lulus;
  - `npm run typecheck:psd-analysis`: lulus;
  - full `npm test`: 62/62 lulus;
  - `npm run build`: lulus; warning Rollup annotation, legacy `eval`, dynamic
    import, dan chunk size sama dengan baseline/non-blocking;
  - `git diff --check`: lulus (warning line-ending CRLF existing tidak
    memengaruhi validitas diff).
- Next: live mapping/unit evidence, lalu `PSD-201` migration lokal.

### 2026-08-03 — `PSD-201`–`PSD-206` — Schema/RLS/RPC lokal

- Menambahkan migration lokal
  `20260803160000_create_psd_cements_analysis.sql` tanpa seed atau remote apply.
- Schema:
  - `psd_cement_import_batches` menyimpan file/manifest hash, period, mapping
    evidence, reviewer, status, dan counts;
  - `psd_cements_analysis` menyimpan 25 typed metrics, 42-bin JSONB, raw/file
    provenance, validation issues, serta correction lineage.
- Integrity/security:
  - exact 42-key/sum checks, finite numeric, Dx/range/span/percent constraints;
  - partial active business/file-row unique indexes;
  - RLS feature + plant scope, admin bypass, plant-scoped manager mutation;
  - direct authenticated DML dicabut dan audit trigger aktif.
- Mutation:
  - `commit_psd_cement_import(JSONB)` memvalidasi payload numerik, error-free
    issues, active cement sample, exactly-one live mapping evidence, scope,
    duplicates, no-op, conflict, dan explicit supersede dalam satu transaksi;
  - `PsdImportCommitInput` membawa normalized payload, dan dry-run review row
    menyertakan `existingRecordId` untuk workflow approval correction.
- Bootstrap REST `server/src/db/init.sql` disinkronkan dengan table, helper,
  constraints, indexes, versioning, updated-at, dan audit trigger.
- Tests:
  - static schema/RPC/bootstrap contract menambah focused total menjadi 16;
  - PostgreSQL 16 disposable membuktikan forward migration, RLS off/on/scope,
    manager commit, identical no-op, analyst denial, direct-DML denial,
    invalid two-row rollback, explicit correction lineage, audit, dan exact
    object rollback (`rollback=ok`).
- Supabase CLI:
  - versi terpasang `2.62.10`;
  - CLI berhasil terhubung ke PostgreSQL disposable setelah TLS local diatur;
  - lint PL/pgSQL tidak tersedia karena PostgreSQL standalone tidak memasang
    extension `plpgsql_check`; executable SQL assertions tetap lulus.
- Remote status: tidak ada query production, migration apply, schema mutation,
  seed, atau upload PSD.
- Final repository verification: 16/16 focused PSD tests, 65/65 full tests,
  PSD typecheck, dan production build lulus; warning build hanya kategori
  baseline/non-blocking.
- Known environment cleanup issue: percobaan disposable pertama di
  `.tmp/psd-eval-pg-d78af7c830984a24bb8f6597f2346e15` meninggalkan direktori
  yang tidak dapat dihapus karena Windows menolak akses ke `pg_wal`; rerun final
  memakai `C:\tmp` dan dibersihkan otomatis.
- Next: M3 provider/REST/direct-Supabase implementation lokal.

### 2026-08-03 — `PSD-301`–`PSD-304` — API/provider M3 lokal

- Menambahkan `PsdCementAnalysisProvider` ke provider root dengan method report,
  parameter catalog, normalized dry-run, dan reviewed commit.
- Direct Supabase:
  - memverifikasi session/profile dan permission default-off;
  - memakai helper RLS sample access/manage untuk scope;
  - membaca active row secara paginated dengan filter tanggal, plant, sample,
    source name, issue severity, parameter selection, dan deterministic sort;
  - membangun dry-run terhadap active business/file-row serta commit melalui
    `commit_psd_cement_import`.
- REST:
  - menambahkan empat endpoint `/api/psd-cements-analysis*`;
  - menerapkan filter/range/page-size guard, scoped hierarchy query, dan katalog
    67 parameter yang diproteksi parity test;
  - menerapkan dry-run manifest/hash identik serta all-or-nothing PostgreSQL
    transaction untuk insert, identical skip, dan explicit supersede+insert;
  - mengikat audit actor melalui transaction-local `app.user_id`.
- Boundary upload M3 adalah normalized JSON hasil parser; binary workbook tidak
  dikirim atau disimpan oleh API/provider.
- File:
  - `services/domain/psdCementAnalysis/providerContract.ts` dan barrel;
  - `services/api/psdCementAnalysis.ts`;
  - `services/providers/types.ts`, `rest/index.ts`, `supabase/index.ts`;
  - `server/src/services/psdParameterCatalog.ts`;
  - `server/src/services/psdCementAnalysis.ts`;
  - `server/src/routes/psdCementAnalysis.ts`;
  - `server/src/index.ts` dan `server/src/middleware/auth.ts`;
  - `tests/psdCementAnalysis/providerContract.test.ts`;
  - `tsconfig.psd-analysis.json`, `SYSTEM_MAP.md`, dan kedua SSOT plan.
- Migration/remote status:
  - migration M2 tetap lokal dan tidak diubah pada M3;
  - tidak ada query/apply/upload/seed staging atau production;
  - REST transaction menargetkan bootstrap self-hosted, sedangkan direct mode
    tetap memakai RPC Supabase yang sudah executable-tested pada M2.
- Verification:
  - focused PSD `22/22` lulus;
  - full `npm test` `71/71` lulus;
  - `npm run typecheck:psd-analysis` lulus;
  - `server/npm run build` lulus;
  - `npm run build` lulus dengan warning baseline dependency annotation,
    legacy `eval`, dynamic-import, dan chunk-size;
  - `git diff --check` lulus; warning line-ending existing non-blocking.
- Known environment cleanup issue:
  - final build diarahkan ke `.tmp/codex-psd-m3-final` agar tracked `dist` tidak
    berubah; build lulus, tetapi Windows menolak enumerasi/penghapusan folder
    `assets` bahkan setelah retry/escalation;
  - `.tmp` diabaikan Git, sehingga residue ini tidak memengaruhi source atau
    artefak versioned.
- Blocker tetap: live exactly-one sample mapping, controlled units, sample OPC
  FM2/FM3, named environment authorization, dan baseline workbook 103-row yang
  tidak tersedia di workspace sesi ini.
- Next: M4 permission/route/report UI/detail/export lokal; `CEM-EVAL-803` tetap
  menunggu live mapping dan controlled-unit evidence.

### 2026-08-03 — `PSD-401`–`PSD-408` — PSD Analysis UI M4 lokal

- Menambahkan permission `analysis.psd_analysis` default-off untuk non-admin,
  toggle admin, guarded lazy route, sidebar navigation, dan breadcrumb.
- Menambahkan halaman PSD Analysis dengan filter plant/produk/tanggal/nama
  sumber/validation issue, pagination, sort, debounce search, dan query state
  provider-neutral.
- Report UI:
  - tiga identity column sticky, parameter header berkelompok, canonical column
    picker, dan preset Ringkas/Quality Link/Full Distribution/Custom;
  - detail drawer menyertakan mapping, raw/normalized provenance, file/record
    hash, correction lineage, validation issue, seluruh parameter, serta curve
    dan table 42-bin;
  - export Excel mengambil seluruh page sesuai filter dan hanya parameter yang
    visible, bukan hanya row halaman aktif;
  - loading, empty period, no-product-data, permission/session/config/error,
    partial-source, dan neutral freshness-lag states tersedia;
  - dialog/label/live-region serta tombol detail native menyediakan keyboard dan
    screen-reader affordances.
- Pure UI model mengekstrak preset, grouping, value lookup, export row, error
  classification, dan freshness agar dapat diuji tanpa DOM.
- File:
  - `pages/PsdAnalysisPage.tsx`;
  - `components/psdAnalysis/*`;
  - `services/domain/psdCementAnalysis/uiModel.ts` dan barrel;
  - `types/users.ts`, `services/permissions.ts`;
  - `router.tsx`, `config/navigationConfig.ts`, `pages/Dashboard.tsx`;
  - `components/configuration/PermissionConfigModal.tsx`;
  - `tests/psdCementAnalysis/uiModel.test.ts`, `permissions.test.ts`, dan
    `uiContract.test.ts`;
  - `tsconfig.psd-analysis.json`, `SYSTEM_MAP.md`, dan kedua SSOT plan.
- Migration/remote status:
  - migration M2 tetap lokal dan tidak diubah pada M4;
  - tidak ada remote query/apply/upload/seed atau mutation database;
  - permission UI tidak mengaktifkan user existing secara otomatis.
- Verification:
  - focused PSD `28/28` lulus;
  - full `npm test` `77/77` lulus;
  - `npm run typecheck:psd-analysis` lulus;
  - production build lulus dengan warning baseline/non-blocking dan lazy chunk
    `PsdAnalysisPage` terbentuk.
- Blocker tetap: live exactly-one mapping, controlled units, OPC FM2/FM3 sample,
  named environment authorization, dan baseline workbook 103-row yang tidak ada
  di workspace sesi implementasi ini.
- Next: live read-only mapping/unit evidence, lalu M5 cement-evaluation
  integration; remote apply/upload tetap memerlukan otorisasi terpisah.

### 2026-08-03 — `PSD-601`–`PSD-606` — Upload UI dan production rollout M6

- Menambahkan workflow **Upload workbook** untuk admin/manager pada
  `PsdAnalysisPage`:
  - file `.xlsx`, period inference, live natural-key mapping, local parse, dan
    remote dry-run;
  - summary source/insert/skip/warning/reject/conflict dan review per sheet;
  - explicit review checkbox, explicit supersede approval, dan atomic provider/
    RPC commit;
  - success/no-op state yang mempertahankan batch/provenance.
- Parser diperbaiki untuk workbook aktual yang memakai vertically merged
  semantic header dan technical header `Column142` pada O3. Validasi tetap
  strict terhadap seluruh urutan A3:BQ3.
- Rekonsiliasi baseline aktual:
  - SHA-256
    `59510aa6ce663270e9a84477b151b5548d5000e96830b658257be02c81582055`;
  - 13 sheet, 9 non-empty, 103 source/normalized row, 269 empty slots, satu
    excluded `Sheet1`, 7 warning, 0 reject, dan 0 conflict;
  - 10 live mappings resolve exactly-one; `FM2(OPC)`/`FM3(OPC)` tetap
    unresolved/fail-closed dan kosong.
- Production migration:
  - target `form_qc/main` production project `hbdpqdqtmgvcefrlrgki`;
  - migration `20260803160000_create_psd_cements_analysis`, SHA-256
    `65566c7078fc6e3cd8709b8e2662cfbdadcf507770d093d4fd28cf2b754fc41a`;
  - exact `BEGIN/ROLLBACK` dry-run lulus, kemudian exact `BEGIN/COMMIT`
    diterapkan dan migration history direkonsiliasi pada 2026-08-03 sekitar
    16:08 WITA;
  - rollback plan: hentikan upload, lalu drop RPC/table PSD dalam urutan yang
    direview hanya dengan otorisasi destructive terpisah.
- Production upload:
  - authenticated admin commit melalui `commit_psd_cement_import` pada
    2026-08-03 16:09 WITA;
  - batch `8ff6bcc3-b23c-4b4f-aaa4-209d3f098432`, status `COMMITTED`, 103 insert,
    0 skip, 0 supersede;
  - postflight 103 total/active row, 103 unique active business key, 103 unique
    source-row key, satu file hash, sembilan source sheet, dan tujuh issue item;
  - RLS tetap aktif, direct authenticated DML tetap dicabut, RPC hanya untuk
    authenticated dan tidak untuk anon;
  - upload ulang: remote dry-run 0 insert/103 skip dan commit idempotent no-op
    terhadap batch yang sama.
- File:
  - `pages/PsdAnalysisPage.tsx`;
  - `components/psdAnalysis/PsdImportDialog.tsx` dan barrel;
  - `services/domain/psdCementAnalysis/importModel.ts`, parser, fixture, dan
    barrel;
  - `scripts/psd/reconcileWorkbook.ts`, `package.json`;
  - `tests/psdCementAnalysis/importModel.test.ts`, `uiContract.test.ts`;
  - `docs/psd-analysis.md`, `SYSTEM_MAP.md`, dan kedua SSOT plan.
- Migration status: applied production; tidak ada seed sample/unit dan tidak ada
  mutasi terhadap tabel Evaluasi Mutu Semen atau data QC/QA existing.
- Verification final: focused PSD 31/31 dan full suite 80/80 lulus; focused
  typecheck, server build, dan production frontend build lulus. Warning build
  tetap kategori baseline/non-blocking.
- Next: controlled-unit evidence, lalu M5/CEM-EVAL-803–805.

### 2026-08-03 — `PSD-607` / `PSD-608` — Kompatibilitas workbook Juli

- Mereproduksi workbook aktual
  `07. Hasil Uji PSD Sample SEMEN (JULI 2026).xlsx` secara read-only: hash
  `8bf3da598961d165a4cdc769c3321552b9295f67336c3bf46bf5f6ed61624dda`,
  70 measurement row, delapan sheet non-empty, 10 mapping resolved, 125 blank
  context cells C:I, dan satu source-day mismatch.
- Parser kini menerima blank C:I sebagai `null` + `CONTEXT_VALUE_MISSING`
  warning. Text non-numeric pada C:I dan seluruh invalid/missing J:BQ tetap
  menghasilkan error/REJECT.
- Provider Supabase/REST, server validation, report/detail/export, canonical
  catalog, hashing, dan database mappers mempertahankan nilai nullable tanpa
  mengubah `null` menjadi zero.
- Upload dialog tidak lagi menonaktifkan parse berdasarkan row count baseline;
  mapping unresolved hanya memblokir bila sheet aktual berisi row. Pesan local
  block sekarang menampilkan jumlah REJECT dan issue code.
- Menambahkan migration lokal additive
  `20260803170000_allow_nullable_psd_context.sql` untuk drop `NOT NULL` C:I,
  finite guard nullable, serta RPC JSON number-or-null; bootstrap REST sinkron.
- Rekonsiliasi setelah fix: 69 insert-ready, 70 warning row, satu REJECT pada
  `FM2(PCC) SM!6` karena kolom A=`3` tetapi suffix nama `02/07`. Tidak ada
  correction otomatis dan tidak ada remote dry-run/commit.
- File: types/catalog/parser/import/provider/UI/server/bootstrap, migration
  nullable, tests, reconciliation script, operator docs, `SYSTEM_MAP.md`, dan
  kedua implementation plan.
- Migration status: dibuat dan executable-tested lokal; belum diterapkan ke
  staging/production. Baseline migration/data Juni production tidak diubah.
- Verification: focused PSD 33/33, full suite 82/82, PSD typecheck, server
  build, production frontend build, dan PostgreSQL disposable forward/RPC/
  rollback (`rollback=ok`) lulus. Supabase lint hanya melewatkan
  `plpgsql_check` yang tidak tersedia pada PostgreSQL standalone.
- Next: process owner mengonfirmasi tanggal row mismatch; setelah itu review
  dan otorisasi explicit diperlukan sebelum apply migration/dry-run/upload Juli.

### 2026-08-03 — `PSD-609` — Action koreksi row REJECT saat dry-run

- Menambahkan action **Perbaiki** pada setiap row berstatus `REJECT` yang
  berasal dari hasil parse lokal. Editor menampilkan penyebab reject, identity
  kolom A/B, alasan koreksi, serta seluruh 67 parameter C:BQ per grup.
- Save membentuk correction overlay per sheet/row, memparse ulang binary
  workbook asli, membangun ulang record/manifest hash, menjalankan local
  dry-run, dan hanya meneruskan remote dry-run bila tidak ada reject lokal.
- Parser mendukung `correctedSourceDay` dan `correctedValues`; baseline dan
  correction manual pada row yang sama digabung. Numeric override dicatat
  sebagai warning `SOURCE_VALUE_CORRECTED` beserta approval reference/alasan.
- Guardrail: raw `sourceSampleName` dan `sourceFileSha256` tidak ditimpa;
  required J:BQ tetap numerik; context nullable boleh dikosongkan menjadi
  `null`; action tidak memilih business date otomatis.
- Actual workbook Juli dengan correction verifikasi A6 `3→2` menghasilkan
  `READY_FOR_REVIEW`, 70 insert, 0 reject, 0 conflict, raw name tetap
  `PCC FM 2/119 SM 02/07`, dan record hash baru yang valid. Ini membuktikan
  mekanisme editor, bukan keputusan process owner atas tanggal final.
- File: `types/psdCementAnalysis.ts`, parser, `PsdImportDialog.tsx`,
  `PsdRejectEditor.tsx`, barrel component, parser/UI tests, operator docs,
  `SYSTEM_MAP.md`, dan kedua implementation plan.
- Migration status: user melaporkan
  `20260803170000_allow_nullable_psd_context.sql` sudah diterapkan; tidak ada
  remote apply, upload, atau postflight database yang dilakukan sesi ini.
- Verification: focused parser/UI 9/9, full suite 84/84,
  `npm run typecheck:psd-analysis`, server build, production frontend build,
  actual-workbook reconciliation, dan diff hygiene lulus. Warning frontend
  tetap kategori baseline/non-blocking.
- Next: process owner memakai action untuk memilih koreksi final, operator
  memeriksa warning/hash/count pada remote dry-run, lalu commit Juli hanya bila
  70/70 row tidak REJECT/CONFLICT.

### 2026-08-03 — `PSD-409` — Kurva kumulatif pada detail PSD

- Mengganti SVG distribusi sederhana pada modal **Detail PSD & provenance**
  dengan grafik ECharts gabungan: histogram distribusi per ukuran dan kurva
  kumulatif Q₃ merah pada sumbu ukuran partikel logaritmik.
- Menambahkan panduan berwarna d10/d50/d90 beserta nilai µm, dual y-axis,
  crosshair/tooltip, keterangan normalisasi, empty-state, dan kolom kumulatif
  pada tabel 42 ukuran.
- Helper `buildPsdCumulativeDistribution` mengurutkan ukuran, menghitung
  prefix-sum, dan menormalisasi endpoint menjadi 100% terhadap total bin;
  nilai distribusi mentah tetap ditampilkan tanpa diubah.
- Guard skala log mengabaikan percentile nol/nonpositif untuk batas/marker,
  sehingga record historis tidak dapat menghasilkan domain log invalid.
- File: `components/psdAnalysis/PsdDetailDrawer.tsx`,
  `services/domain/psdCementAnalysis/uiModel.ts`, UI model/contract tests, dan
  `task_psd_implementation.md`. Tidak ada perubahan schema, route, service,
  permission, provider, atau remote database.
- Migration status: tidak ada migration dan tidak ada remote mutation.
- Verification: focused UI/model 6/6, full suite 85/85,
  `npm run typecheck:psd-analysis`, production build ke output terisolasi, dan
  visual browser smoke (grafik, tooltip, label, runtime console) lulus. Warning
  build tetap kategori dependency/eval/dynamic-import/chunk-size baseline.
- Next tetap: process owner memilih koreksi tanggal row Juli, lalu operator
  menjalankan remote dry-run dan commit hanya bila 70/70 row siap.

### 2026-08-04 — `PSD-501`–`PSD-506` — M5 Cement Evaluation integration lokal

- Contract/engine:
  - menambahkan source type `PSD`, source field typed/result-size, group row
    `psd`, response catalog, dan provenance per production date;
  - direct Supabase dan REST membaca active PSD row pada grain
    `sample_date × cement_sample_id`, lalu mengagregasi future multi-row dengan
    mapping `MEAN` serta valid/total/excluded count;
  - PSD optional tidak masuk denominator completeness; state membedakan
    `NOT_APPLICABLE`, missing/stale, partial, dan complete tanpa mengubah outcome.
- UI/export:
  - combined table mempunyai group PSD, parameter multiselect berbasis catalog,
    sembilan default pada preset Proses, evidence detail, provenance, dan export
    yang hanya membawa parameter PSD terpilih;
  - unit pending tampil tanpa suffix unit dan diberi guardrail supporting-only.
- Migration/bootstrap:
  - menambahkan
    `supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql`;
  - memperluas constraint map, men-seed 108 mapping (12 profile × 9 default),
    serta menambah RLS SELECT policy scoped melalui permission Cement Evaluation;
  - `server/src/db/init.sql` disinkronkan; target dan data QC/QA tidak dimutasi;
  - migration dilaporkan user sudah diterapkan manual di Supabase; sesi ini
    belum menjalankan postflight remote.
- File utama: `types/cementEvaluation.ts`, provider/engine REST dan Supabase,
  `pages/CementEvaluationPage.tsx`, export helper, migration/bootstrap, test
  engine/migration/UI contract, `SYSTEM_MAP.md`, kedua implementation plan, dan
  `docs/cement-evaluation.md`.
- Migration status: executable-tested local dan dilaporkan user sudah diterapkan
  manual di Supabase; sesi ini belum menjalankan remote postflight.
- Migration SHA-256:
  `b6e97644e163364c62a315d308b04f1724313acba9b1bcf8ac43e4e73a7a326f`.
- Verification: focused Cement Evaluation 52/52, full suite 88/88, kedua focused typecheck,
  server build, dan production frontend build lulus. Disposable PostgreSQL
  mencapai `profiles=12 maps=426 targets=2 audit=440`; rerun final exit 0 dan
  cleanup cluster lulus.
- Next: jalankan checksum/reconciliation/RLS postflight, lalu authenticated
  combined-evaluation UAT lintas plant.

### 2026-08-10 — `PSD-410` / `PSD-610` — Entry tabular PSD dari Excel/CSV

- Reference inspection:
  - `Hasil data analisa PSD Agustus 2026.xlsx` terverifikasi read-only sebagai
    satu flat sheet `A1:BJ9`, 62 kolom, dan delapan measurement row;
  - kolom terdiri dari Record Number, Sample Name, Measurement Date Time,
    17 metric, serta 42 size bin 0.1–250 µm.
- Parser/domain:
  - menambahkan `tabularParser.ts` untuk auto-detect flat XLSX/CSV/TSV,
    header alias resolution, decimal-comma numeric parsing, canonical product
    routing dari Sample Name, context-null warnings, range 3–30 derivation,
    file/record hash, dan CSV snapshot;
  - actual reference menghasilkan 8 row, lima canonical product source, 56
    context warning, 0 error/reject, dan status `READY_FOR_REVIEW`.
- UI:
  - menambahkan tab **Configuration → PSD Data Entry** dan Glide grid 62 kolom
    dengan paste Excel, file load, inline invalid-cell state, period selector,
    reset, serta **Review & dry-run**;
  - import dialog kini menerima `.xlsx/.csv/.tsv`, auto-detect legacy/flat,
    menerima initial grid snapshot, dan dirender melalui portal agar tidak
    terjepit container Configuration yang bertransformasi.
- Schema/provider:
  - guard REST/direct provider dan bootstrap menerima provenance row 2–32767;
  - migration baru
    `supabase/migrations/20260810100000_allow_tabular_psd_entry.sql` hanya
    mengganti check constraint row provenance dan tidak memutasi data.
- File utama: `components/configuration/PsdDataEntry.tsx`,
  `components/configuration/redesign/ConfigNavigation.tsx`,
  `pages/Configuration.tsx`, `components/psdAnalysis/PsdImportDialog.tsx`,
  `services/domain/psdCementAnalysis/tabularParser.ts`, parser/schema/provider
  helpers, server service/bootstrap, migration, tests, `docs/psd-analysis.md`,
  `SYSTEM_MAP.md`, dan kedua implementation plan.
- Migration status: executable-tested local; belum diterapkan atau diuji pada
  remote environment karena tidak ada otorisasi remote pada sesi ini.
- Migration SHA-256:
  `c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`.
- Verification: focused tabular/migration/UI 13/13, full suite 93/93, focused
  PSD typecheck, server TypeScript no-emit, production Vite build terisolasi,
  actual-file parse 8/8, disposable PostgreSQL forward/assertion/rollback
  (`rollback=ok`), dan authenticated local browser QA grid/file/modal tanpa
  console warning/error lulus.
- Next: review dan apply migration provenance hanya setelah instruksi explicit,
  lalu lakukan authenticated dry-run/UAT tabular tanpa melewati all-or-nothing
  dan conflict/supersede approval guardrail.

### 2026-08-10 — `PSD-611` / `PSD-612` — Dashboard relocation dan production commit Agustus

- UI/route:
  - memindahkan `PsdDataEntry` ke `components/dashboard/PsdDataEntry.tsx`;
  - menambahkan page wrapper `pages/PsdDataEntryPage.tsx`, child route
    `/dashboard/input/psd`, top-level navigation sibling Input Data/Analysis,
    breadcrumb, dan role guard admin/manager pada navigation/route/page;
  - menghapus tab/import dependency dari Configuration.
- Remote preflight dan migration:
  - project production terkonfirmasi `hbdpqdqtmgvcefrlrgki`;
  - preflight: constraint 4–34, 173 active row, dua batch existing, 0 row
    Agustus, dan migration version belum tercatat;
  - rollback-only dry-run mengubah constraint sementara ke 2–32767 lalu kembali
    ke 4–34; apply final mempertahankan 173 row existing dan menghasilkan
    constraint 2–32767;
  - migration `20260810100000_allow_tabular_psd_entry.sql` diterapkan manual
    melalui Supabase SQL Editor role `postgres`; SHA-256
    `c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`;
  - karena apply melalui SQL Editor, version tidak tercatat pada
    `supabase_migrations.schema_migrations`; future CLI push harus direkonsiliasi.
- Production data:
  - authenticated dry-run snapshot Agustus: 8 insert, 0 skip/reject/conflict,
    lima exact product routing, dan warning hanya context legacy nullable;
  - commit batch `88a15c43-f594-42bb-9a69-075465306990`: 8 insert, 0 skip,
    0 supersede, source row 2–9, sample date 2026-08-01 sampai 2026-08-02;
  - source SHA-256
    `264be8dfb71a0ea3aff68dfa9efbdcacc550f20f38b4f72fa4e733800296aaeb`,
    manifest commit SHA-256
    `606f744c67450961ba2572f867b438616cf4274beca853f5ca79da09f42443a4`;
  - postflight: tiga batch, 181 total/active row, 8 distinct record hash dan
    business key; dry-run ulang menghasilkan 0 insert/8 skip;
  - report PSD terautentikasi menampilkan seluruh delapan row Agustus. Preflight
    juga mengonfirmasi batch Juli existing 70 row dan provenance koreksi
    `FM2(PCC) SM!6` tetap auditabel.
- File utama: `router.tsx`, `config/navigationConfig.ts`, `pages/Dashboard.tsx`,
  `pages/PsdDataEntryPage.tsx`, `components/dashboard/PsdDataEntry.tsx`,
  `services/permissions.ts`, UI contract/typecheck config, `SYSTEM_MAP.md`,
  `docs/psd-analysis.md`, dan kedua implementation plan.
- Verification: focused PSD UI/parser/migration 9/9, full suite 94/94, focused
  PSD typecheck, server TypeScript no-emit, production build, local Dashboard
  route/file/modal QA, serta remote rollback/apply/dry-run/commit/postflight/
  idempotency/report smoke lulus tanpa console error. Warning build tetap pada
  kategori dependency/eval/dynamic-import/chunk-size baseline.
- Next: postflight dan UAT combined M8 serta controlled-unit review.

### 2026-08-11 — `PSD-613` — Rekonsiliasi migration history tabular

- Project production: `hbdpqdqtmgvcefrlrgki` (`main`).
- Preflight memastikan version `20260810100000` belum ada pada
  `supabase_migrations.schema_migrations`, sedangkan constraint production sudah
  `source_excel_row BETWEEN 2 AND 32767` dan 181 row analisis tetap tersedia.
- History ditandai applied tanpa menjalankan ulang DDL, dengan nama
  `allow_tabular_psd_entry`, actor `codex-sql-editor`, dan provenance checksum
  `sha256:c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`.
- Postflight mengonfirmasi tepat satu record history, checksum cocok dengan file
  lokal, constraint tetap 2–32767, dan jumlah row analisis tetap 181.
- Dampak data/schema: tidak ada DDL, DML hanya satu record migration history;
  tidak ada perubahan measurement, batch, target, mapping, atau permission.
- Next: postflight/UAT combined M8 dan controlled-unit review.

### 2026-08-11 — `PSD-614` — Quality Link memakai konteks QA lab_results

- Report standalone direct Supabase dan REST menghidrasi `KT3D`, `KT7D`,
  `KT28D`, `Res45`, `Blaine`, `BTL`, dan `LOI` dari `lab_results` berdasarkan
  exact `sampleDate + cementSampleName` pada row PSD yang sudah lolos scope.
- Nilai mentah workbook C:I tetap disimpan sebagai provenance; UI/export memakai
  read-model QA, kode legacy `PSD_FILE_*` tetap kompatibel, missing/invalid value
  menjadi null, dan tidak ada fallback antarproduk.
- File utama: `types/psdCementAnalysis.ts`, domain `qaContext.ts`, `uiModel.ts`,
  kedua parameter catalog/provider, detail drawer, test PSD, `SYSTEM_MAP.md`,
  `docs/psd-analysis.md`, dan kedua implementation plan.
- Migration/remote status: tidak ada schema migration, DDL, atau DML remote.
  Inspeksi production dilakukan read-only untuk memastikan nama parameter dan
  unit QA aktual.
- Verification: 97/97 test, focused PSD typecheck, server TypeScript no-emit,
  production build, dan authenticated browser UAT lulus. Quality Link menampilkan
  contoh CM553 2026-08-03: Res45 10,99; Blaine 468; BTL 4,21; LOI 14,16,
  sementara CM3 SPK tanpa pasangan QA tetap `—`; console warning/error kosong.
- Next: postflight/UAT combined M8 dan controlled-unit review.

### 2026-11-27 — `PSD-411` — Ventriloc untuk PSD Analysis

- `pages/PsdAnalysisPage.tsx`, `components/psdAnalysis/PsdReportTable.tsx`, `pages/Dashboard.tsx`, dan `components/dashboard/Analysis.css` mengatur navigasi, filter, dan gulir tabel. Kolom tanggal tetap terlihat pada ponsel.
- Migration tidak diperlukan. Typecheck PSD dan build Vite lulus. Browser memakai provider sintetis untuk menguji navigasi, izin, dan tampilan tabel di desktop dan ponsel.
