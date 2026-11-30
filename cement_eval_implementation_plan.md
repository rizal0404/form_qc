# Cement Quality Evaluation — Implementation Plan

> Dokumen ini adalah **single source of truth (SSOT)** untuk pengembangan modul Evaluasi Mutu Semen.
> Sesi Codex baru harus membaca bagian **Quick Start**, **Current Handoff**, **Task Board**, dan **Decision Log** sebelum membuka file lain.

| Metadata | Nilai |
|---|---|
| Status | Selector/profile/mapping Tonasa 5/4/2/3 aktif production; target/UAT pending; PSD combined selesai lokal; standalone PSD Quality Link memakai QA `lab_results`; tabular PSD Dashboard/migration/batch Agustus production-verified |
| Terakhir diperbarui | 2026-11-29 (Asia/Makassar) |
| Milestone aktif | Tampilan Ventriloc dan navigasi Analysis untuk Evaluasi Mutu diverifikasi lokal dengan fixture. Perbaikan P1 konsistensi sesi di workspace. Postflight dan UAT combined, controlled-unit review, serta target lintas plant masih pending. Scope QC granular aktif dan lulus matriks SQL pada staging self-hosted |
| Task berikutnya | Lanjutkan postflight PSD combined M8 dan authenticated UAT lintas provider/plant, termasuk navigasi Analysis dan tampilan tabel Ventriloc. Untuk self-hosted, verifikasi hasil Evaluasi Mutu dengan grant plant, unit dan sub-unit yang disetujui pada staging self-hosted yang sudah menjalankan overlay granular. Pertahankan bukti P1 desktop dengan akun Supabase produksi. |
| Baseline Git yang diaudit | `205f0ae` |
| Database terakhir diverifikasi | 2026-08-11 09:49 WITA melalui Supabase Dashboard SQL Editor production |
| Pemilik keputusan mutu | QA/QC process owner |
| Pemilik implementasi | Tim pengembang CemLab QC |

---

## 1. Quick Start untuk Sesi Codex Baru

Tujuan bagian ini adalah agar sesi baru bisa langsung bekerja tanpa memindai seluruh repository.

1. Baca `AGENTS.md`.
2. Baca dokumen ini, terutama:
   - metadata di atas;
   - [Current Handoff](#18-current-handoff);
   - [Task Board](#13-task-board);
   - [Decision Log](#17-decision-log);
   - [Known Issues](#7-known-issues-yang-harus-dibereskan).
3. Jalankan `git status --short` untuk melindungi perubahan user yang belum di-commit.
4. Buka hanya file yang disebut pada task aktif di [Code Change Map](#12-code-change-map).
5. Gunakan `SYSTEM_MAP.md` bila perlu memahami alur aplikasi yang lebih luas. Jangan scan seluruh codebase kecuali dokumen ini terbukti tidak sesuai dengan kode.
6. Jika perlu memeriksa data produksi, gunakan Supabase MCP ber-role read-only. Jangan membaca tabel auth/user atau data sensitif yang tidak diperlukan.
7. Sebelum mengakhiri sesi, wajib jalankan protokol pada [Aturan Pemeliharaan Dokumen](#19-aturan-pemeliharaan-dokumen).

Perintah orientasi minimum:

```powershell
git status --short
rg -n "CEM-EVAL-|Current Handoff|Decision Log|Changelog" cement_eval_implementation_plan.md
```

Jika task hanya menyentuh modul ini, daftar file pada dokumen ini lebih berwenang daripada melakukan pencarian repository secara menyeluruh. Jika ditemukan perbedaan dengan kode aktual, perbarui dokumen ini dalam sesi yang sama.

---

## 2. Goal Produk

Membuat halaman **Evaluasi Mutu Semen** yang menggabungkan data berikut pada satu grain harian:

- data semen QC dari `analysis_records`;
- data semen QA dari `lab_results`;
- data feeder clinker, limestone, gypsum, trass, dan bila tersedia CKD;
- data XRD clinker yang telah mempertimbangkan jeda penyimpanan/transport clinker;
- target mutu utama: `KT3D`, `KT7D`, `KT28D`, `SetAwal`, dan `SetAkhir`;
- satu kolom **Insight Summary** yang menjelaskan penyimpangan target, kandidat driver, dan keterbatasan data.

Hasil harus membantu QA/QC menjawab:

1. Apakah hasil kuat tekan dan setting time memenuhi target?
2. Parameter proses/material apa yang bergerak bersamaan dengan hasil tersebut?
3. Apakah kesimpulan cukup kuat atau masih dibatasi missing data, data belum matang, coverage rendah, atau ketidakpastian lag XRD?
4. Data apa yang harus diperiksa lebih lanjut oleh analyst?

### Non-goals versi pertama

- Tidak melakukan closed-loop control ke cement mill.
- Tidak menyatakan hubungan sebab-akibat hanya dari korelasi.
- Tidak menggantikan keputusan teknis QA/QC.
- Tidak memakai LLM sebagai penentu status lulus/gagal atau root cause.
- Tidak mengubah data sumber QC/QA.
- Tidak membuat satu tabel denormalisasi permanen sebelum kebutuhan audit/performance terbukti.

---

## 3. Definition of Success

MVP dianggap berhasil jika:

- tersedia satu row per `production_date × cement_sample/product`;
- row menampilkan outcome QA, QC, QA pembanding, feeder, XRD window, target, dan data quality;
- target yang belum matang tampil `PENDING`, bukan gagal;
- target yang sudah jatuh tempo tetapi belum ada tampil `OVERDUE_MISSING`;
- nilai valid `0` tidak dibuang dari agregasi;
- tanggal konsisten dengan timezone dan `day_changeover_time` dari `app_settings`;
- alias parameter QA dinormalisasi, minimal `NC` dan `NC ( % )`;
- XRD tidak di-join secara naif ke tanggal yang sama tanpa informasi lag/confidence;
- insight selalu dapat ditelusuri ke rule dan nilai input;
- user dapat melihat count/coverage data harian;
- permission, REST provider, dan Supabase provider tetap sinkron;
- build, unit test domain, integration test API, dan test UI kritikal lulus.

---

## 4. Grain, Istilah, dan Semantik Waktu

### 4.1 Grain utama

```text
evaluation_key = production_date + cement_sample_id
```

Untuk baseline saat ini:

- `CM 552 PCC`
- `CM 553 PCC`

Jika pada masa depan satu mill menghasilkan lebih dari satu product dalam satu hari, `cement_sample_id` tetap membedakan row.

### 4.2 Istilah

| Istilah | Definisi |
|---|---|
| `production_date` | Tanggal produksi semen dalam timezone aplikasi dan batas hari produksi yang dikonfigurasi. |
| `sample_date` QA | Kolom `lab_results.date`; berdasarkan pola maturity saat ini diperlakukan sebagai tanggal sampel/produksi, bukan tanggal pengujian. |
| `scheduled_time` | Timestamp record QC/XRD dalam UTC; harus dikonversi ke timezone aplikasi. |
| `data_as_of` | Waktu maksimum data yang benar-benar dimuat untuk response, bukan hanya waktu browser. |
| `due_date` | `production_date + maturity_days` untuk outcome kuat tekan. |
| `source_freshness` | Selisih antara waktu sekarang dan import/record terbaru suatu sumber. |
| `coverage` | Jumlah observasi valid dibanding observasi yang diharapkan atau running slots yang diketahui. |
| `XRD candidate window` | Tanggal-tanggal produksi clinker yang mungkin dikonsumsi pada production date semen. |

### 4.3 Semantik maturity QA

Pola data yang diverifikasi pada 2026-07-25:

- `KT3D` terakhir memiliki `sample_date` 2026-07-22;
- `KT7D` terakhir memiliki `sample_date` 2026-07-18;
- `KT28D` terakhir memiliki `sample_date` 2026-06-27.

Pola ini tepat mengikuti umur pengujian 3/7/28 hari. Karena `lab_results` belum mempunyai kolom eksplisit `test_date`, implementasi awal memakai:

```text
due_date = production_date + maturity_days
```

Status outcome:

| Kondisi | Status |
|---|---|
| Nilai tersedia | `AVAILABLE` |
| Nilai belum tersedia dan belum mencapai due date | `PENDING_NOT_MATURE` |
| Sudah due, source QA fresh, nilai tidak tersedia | `OVERDUE_MISSING` |
| Sudah due tetapi source QA secara keseluruhan stale | `SOURCE_STALE` |
| Nilai tidak dapat diparse/di luar aturan validitas | `INVALID` |

Jangan menampilkan nilai `PENDING_NOT_MATURE` sebagai merah atau gagal.

---

## 5. Baseline Aplikasi dan Database yang Sudah Diverifikasi

Snapshot ini adalah orientasi, bukan fixture permanen. Data produksi akan terus bertambah.

### 5.1 Arsitektur aplikasi relevan

- React 19 + Vite + TypeScript.
- TanStack Router, Query, dan Table.
- API provider ganda:
  - REST Express/PostgreSQL untuk deployment default;
  - direct Supabase provider.
- Database PostgreSQL di Supabase.
- Data QC disimpan di `analysis_records.values` dan `production_values` sebagai JSONB.
- Data QA disimpan long-form di `lab_results`.
- Konfigurasi laporan semen berada di `cement_report_conf`.

### 5.2 Tabel dan volume saat audit

| Tabel | Snapshot |
|---|---:|
| `sample_definitions` | 79 row |
| `parameters` | 890 row |
| `analysis_records` | 57.417 row |
| `lab_results` | 11.349 row |
| Unit QA distinct | 11 |
| Parameter QA distinct | 16, dengan satu alias duplikat |

Rentang `lab_results` yang terlihat saat audit: 2026-01-01 sampai 2026-07-25.

### 5.3 Setting waktu database

| Setting | Nilai terverifikasi |
|---|---|
| `timezone` | `Asia/Makassar` |
| `day_changeover_time` | `00:00` |

Catatan: beberapa fallback server masih memakai `07:00`; lihat Known Issues.

### 5.4 Mapping sumber CM 552

| Role | Sample | `sample_definition_id` | Parameter utama |
|---|---|---|---|
| Cement QC | CM 552 PCC | `7566f7bf-3652-49ef-99d0-a6255c887e44` | SO3, Blaine, Res45, FCaO, H2O, BTL, LOI, IKest, persCL, persGY, persLS, persTR, CKD |
| Clinker feeder | CL 552 | `25e9ea81-9a80-4ba8-9b43-3669dedbddff` | C3S, C2S, C3A, C4AF, FCaO |
| Gypsum feeder | GY 552 | `23262a6b-48b3-4a0a-b574-587704c0a1e1` | H2O |
| Limestone feeder | LS 552 | `93fc3040-029f-4407-b93b-1f5203504971` | H2O |
| Trass feeder | TR 552 | `44ce3762-b9e5-4bf7-9411-c88b6c0fb3f2` | H2O |
| QA | unit `CM 552 PCC` | join by name pada baseline | KT3D, KT7D, KT28D, SetAwal, SetAkhir, dan parameter QA lain |
| XRD clinker | CL 5 XRD (D) | `4bad550b-44df-4e1d-849d-c508568b8a4c` | Alite, belite, C3A, FCaO, sulfate phases, dll. |

### 5.5 Mapping sumber CM 553

| Role | Sample | `sample_definition_id` | Parameter utama |
|---|---|---|---|
| Cement QC | CM 553 PCC | `5575dc59-53f4-44f6-924e-19f4e45eaa66` | SO3, Blaine, Res45, FCaO, H2O, BTL, LOI, IKest, persCL, persGY, persLS, persTR, CKD |
| Clinker feeder | CL 553 | `5d2376fb-3da7-4ff2-8d66-51ffb3d50392` | C3S, C2S, C3A, C4AF, FCaO |
| Gypsum feeder | GY 553 | `bf6bd979-53d2-41e1-8e58-64bf3d5eb0a8` | H2O |
| Limestone feeder | LS 553 | `c3c4f3a8-e3f9-4662-9003-7b3e63ee5b49` | H2O |
| Trass feeder | TR 553 | `0ec8470a-01f2-4f64-9928-bce6dd2e7e60` | H2O |
| QA | unit `CM 553 PCC` | join by name pada baseline | KT3D, KT7D, KT28D, SetAwal, SetAkhir, dan parameter QA lain |
| XRD clinker | CL 5 XRD (D) | `4bad550b-44df-4e1d-849d-c508568b8a4c` | Alite, belite, C3A, FCaO, sulfate phases, dll. |

CKD feeder ada sebagai sample definition, tetapi saat audit hanya mempunyai 0–1 record sehingga belum layak dijadikan driver moisture.

### 5.6 Parameter QA terverifikasi

```text
Blaine, BTL, FCaO, IK_feed, IKest, KT28D, KT3D, KT7D,
LOI, NC, NC ( % ), Res45, SetAkhir, SetAwal, SO3, TotalAlkali
```

`NC` dan `NC ( % )` harus dinormalisasi ke satu canonical code. Unit KT belum tersimpan eksplisit di `lab_results`; jangan mengasumsikan unit di UI sebelum process owner mengonfirmasi.

### 5.7 Parameter XRD CL 5 terverifikasi

```text
Alite-M3, Alite-M1,
C2S-Beta, C2S-Alpha, C2S-Gamma,
C4AF-Ferrite, C3A-Cubic, C3A-Ortho,
FCaO, Portlandite, Periclase,
Arcanite, Thenardite, Aphthitalite,
Calciolangbeinite, Spurrite
```

XRD adalah composite 24 jam dari clinker kiln. Clinker dapat berada di dome/silo sebelum dikonsumsi cement mill, sehingga tanggal XRD bukan join key deterministik ke tanggal semen.

### 5.8 Coverage awal

| Source coverage | CM 552 | CM 553 |
|---|---:|---:|
| Hari QC | 139 | 148 |
| Rata-rata record QC/hari | 9,5 | 9,7 |
| Hari QA | 131 | 138 |
| Hari KT3D | 113 | 125 |
| Hari KT7D | 109 | 119 |
| Hari KT28D | 88 | 104 |
| Hari setting lengkap | 116 | 125 |
| Hari semua feeder utama tersedia | 128 | 139 |

Interval nominal cement QC adalah 2 jam atau 12 slot/hari. Rata-rata di bawah 12 dapat berarti downtime atau product switching; jangan otomatis menyebutnya missing tanpa konteks running mill.

### 5.9 Catatan contoh 27 Juni 2026

Nilai yang diberikan saat brainstorming diperlakukan sebagai contoh bisnis. Snapshot database yang diaudit menghasilkan angka berbeda untuk 2026-06-27. Kemungkinan penyebab:

- contoh bersifat ilustratif;
- snapshot/import QA telah direvisi;
- metode pembatasan waktu atau validasi nilai berbeda;
- sample/product berbeda.

Konsekuensi implementasi:

- aturan agregasi harus eksplisit dan diuji;
- UI harus menampilkan `count`, `data_as_of`, serta metode agregasi;
- jangan membuat fixture yang menganggap angka contoh user adalah nilai database yang tetap.

---

## 6. Arsitektur yang Direkomendasikan

```mermaid
flowchart LR
    QC["analysis_records<br/>Cement QC"] --> AGG["Daily aggregation<br/>timezone + changeover"]
    FD["analysis_records<br/>Feeder QC"] --> AGG
    QA["lab_results<br/>QA outcomes"] --> MAP["Canonical parameter mapping<br/>+ maturity state"]
    XRD["analysis_records<br/>Clinker XRD"] --> LAG["XRD candidate window<br/>lag + confidence"]
    CFG["Profiles + targets<br/>effective dated"] --> ENG["Evaluation engine"]
    AGG --> ENG
    MAP --> ENG
    LAG --> ENG
    ENG --> API["Provider-neutral API contract"]
    API --> UI["Combined table<br/>detail drawer + export"]
```

### 6.1 Prinsip implementasi

1. **Pure domain functions lebih dulu.** Normalisasi, aggregation, target evaluation, maturity, dan insight rules harus dapat dites tanpa React/Supabase.
2. **Provider-neutral contract.** Komponen UI hanya memakai `api.cementEvaluation`, bukan query Supabase langsung.
3. **Server-side aggregation untuk REST.** Hindari mengirim ribuan raw record ke browser untuk rentang panjang.
4. **Supabase provider tetap didukung.** Implementasi direct provider harus menghasilkan response contract yang sama.
5. **On-demand rows untuk MVP.** Tidak menyimpan hasil evaluasi atau insight yang dapat dihitung ulang. Tambah cache/materialized view hanya jika profiling membuktikan perlu.
6. **Config over hardcode.** Mapping source, alias, unit, lag, dan target harus dapat dikonfigurasi serta memiliki effective date bila berdampak pada interpretasi historis.
7. **Explainable insight.** Setiap insight memiliki `rule_id`, parameter pendukung, nilai, target, severity, dan confidence.

### 6.2 Modul domain yang diusulkan

```text
services/domain/cementEvaluation/
  aggregateDaily.ts
  canonicalParameters.ts
  evaluateTargets.ts
  maturity.ts
  xrdLag.ts
  insightRules.ts
  buildEvaluationRows.ts
```

Jika struktur aktual saat implementasi sudah berubah, pertahankan pemisahan concern di atas dan catat path baru pada dokumen ini.

---

## 7. Known Issues yang Harus Dibereskan

Masalah berikut dapat membuat insight salah jika diabaikan:

1. `components/reports/CementQualityReportTab.tsx` saat ini hanya memasukkan nilai `> 0` pada agregasi harian. Nilai nol yang valid menjadi hilang dan rata-rata dapat bias.
2. Beberapa path memakai batas hari `00:00–23:59`, sedangkan fallback backend masih `07:00`.
3. `server/src/routes/records.ts`, `server/src/routes/reports.ts`, `server/src/routes/system.ts`, dan `server/src/db/init.sql` mempunyai fallback `07:00`, sementara database terverifikasi `00:00`.
4. Join QA saat ini bergantung pada `lab_results.unit = sample_definitions.name`; perubahan nama sample dapat memutus join.
5. Alias `NC` dan `NC ( % )` menghasilkan parameter ganda.
6. Unit QA tidak disimpan per parameter pada `lab_results`.
7. Target outcome KT/setting belum tersedia pada `quality_targets`.
8. Ada dua sumber target (`quality_targets` dan `qaf_attribute_targets`) dengan nilai yang dapat bertentangan.
9. Ditemukan target mencurigakan, antara lain Blaine CM419 PCC maksimum `4900`; jangan memperluas target legacy ke modul baru sebelum validasi.
10. `cement_report_conf.feeder_config` CM552/CM553 baru memetakan H2O feeder serta C3S/FCaO clinker; C2S dan C3A belum masuk.
11. Belum ada test framework/source test yang konsisten di repository.
12. REST dan Supabase provider harus diubah bersama agar behavior tidak berbeda antar deployment.

---

## 8. Aturan Data dan Kalkulasi

### 8.1 Normalisasi nilai

Nilai valid default:

```text
value !== null
AND value !== undefined
AND Number.isFinite(value)
```

- Jangan memakai `value > 0` sebagai validasi umum.
- Batas fisik per parameter, bila dibutuhkan, disimpan pada parameter mapping/data quality rule.
- Outlier tidak boleh diam-diam dihapus. Tandai dan tampilkan status; pengecualian hanya boleh terjadi dengan rule terdokumentasi.
- Simpan `valid_count`, `total_count`, `excluded_count`, dan alasan exclusion.

### 8.2 Batas hari

Gunakan:

```text
timezone = app_settings.timezone
day_changeover_time = app_settings.day_changeover_time
```

Semua source harus memakai fungsi pembentukan production date yang sama. Jangan menulis offset `+08:00` atau jam `00:00` di banyak service.

### 8.3 Agregasi QC dan feeder

Default MVP:

- arithmetic mean dari observasi valid;
- nilai QC dan `production_values` tetap dibedakan sampai canonical mapping selesai;
- count per parameter;
- min/max/std opsional untuk detail drawer;
- expected slots dihitung dari interval sample definition jika mill dianggap running;
- coverage diberi label `UNKNOWN` bila running state tidak tersedia.

### 8.4 Canonical parameter

Minimal canonical codes:

| Group | Canonical code | Alias/source umum |
|---|---|---|
| Outcome | `KT3D` | `KT3D` |
| Outcome | `KT7D` | `KT7D` |
| Outcome | `KT28D` | `KT28D` |
| Outcome | `SET_AWAL` | `SetAwal` |
| Outcome | `SET_AKHIR` | `SetAkhir` |
| QA/QC | `SO3` | `SO3` |
| QA/QC | `BLAINE` | `Blaine` |
| QA/QC | `RES45` | `Res45` |
| QA/QC | `FCAO_CEMENT` | `FCaO` pada sample semen |
| QA/QC | `H2O_CEMENT` | `H2O` pada sample semen |
| QA/QC | `BTL` | `BTL` |
| QA/QC | `LOI` | `LOI` |
| QA/QC | `IKEST` | `IKest` |
| Composition | `CL_PCT` | `persCL`, `CL` |
| Composition | `GY_PCT` | `persGY`, `GY` |
| Composition | `LS_PCT` | `persLS`, `LS` |
| Composition | `TR_PCT` | `persTR`, `TR` |
| Composition | `CKD_PCT` | `CKD` |
| Feeder | `CLINKER_C3S` | `C3S` pada CL feeder |
| Feeder | `CLINKER_C2S` | `C2S` pada CL feeder |
| Feeder | `CLINKER_C3A` | `C3A` pada CL feeder |
| Feeder | `CLINKER_FCAO` | `FCaO` pada CL feeder |
| Feeder | `LS_H2O` | `H2O` pada LS feeder |
| Feeder | `GY_H2O` | `H2O` pada GY feeder |
| Feeder | `TR_H2O` | `H2O` pada TR feeder |
| XRD | `ALITE_M1` | `Alite-M1` |
| XRD | `ALITE_M3` | `Alite-M3` |
| XRD | `C2S_BETA` | `C2S-Beta` |
| XRD | `C2S_GAMMA` | `C2S-Gamma` |
| XRD | `C3A_CUBIC` | `C3A-Cubic` |
| XRD | `C3A_ORTHO` | `C3A-Ortho` |
| QA | `NC` | `NC`, `NC ( % )` |

Nama parameter saja tidak cukup untuk membedakan `FCaO` semen, clinker feeder, dan XRD. Canonical mapping harus mempertimbangkan `source_role`.

### 8.5 QA vs QC

Untuk parameter yang tersedia pada QA dan QC:

```text
delta_abs = qc_daily_avg - qa_value
delta_pct = qa_value == 0 ? null : delta_abs / abs(qa_value) * 100
```

Delta bukan gagal/lulus kecuali terdapat rule agreement/tolerance yang disetujui.

### 8.6 Target

Target harus memiliki:

- sample/product scope;
- canonical parameter;
- minimum, maximum, dan/atau nominal;
- unit;
- `effective_from` dan `effective_to`;
- severity atau tipe specification;
- sumber/nomor dokumen spesifikasi;
- approver dan waktu approval.

Urutan evaluasi:

1. Cari target yang aktif pada `production_date`.
2. Validasi unit nilai dan target.
3. Jika outcome belum matang, status tetap `PENDING_NOT_MATURE`.
4. Jika target tidak ada, status `NO_TARGET`, bukan `PASS`.
5. Jika data invalid/missing, status mengikuti data state, bukan `FAIL`.
6. Hanya nilai tersedia + target valid yang dapat menjadi `PASS`, `WARN`, atau `FAIL`.

### 8.7 XRD lag

Strategi MVP yang aman:

- untuk semen tanggal `D`, muat kandidat XRD `D`, `D-1`, dan `D-2`;
- tampilkan window serta masing-masing nilai di detail;
- hitung weighted feature hanya jika bobot telah dikonfigurasi;
- simpan/return `lag_method`, `candidate_dates`, `weights`, dan `confidence`;
- insight menyebut “berasosiasi/kandidat driver”, bukan “menyebabkan”.

Tahap lanjutan:

1. Estimasi lag empiris dengan cross-correlation terhadap feeder clinker/QC.
2. Gunakan volume dome/silo, inflow clinker, dan konsumsi mill untuk mass-balance.
3. Backtest lag per periode operasi.
4. Versioning model lag karena pola operasi dapat berubah.

### 8.8 Insight deterministic

Insight engine berjalan berurutan:

1. tentukan outcome status;
2. identifikasi target miss;
3. cek completeness/freshness;
4. ambil driver rules yang relevan;
5. urutkan kandidat berdasarkan severity, data confidence, dan kekuatan association;
6. hasilkan summary ringkas dan evidence terstruktur.

Contoh bentuk output:

```text
KT3D di bawah target. Kandidat driver: Blaine menurun dan C3S feeder lebih rendah
dari band referensi. XRD menggunakan window D-2 s.d. D dengan confidence rendah;
perlu konfirmasi histori konsumsi dome.
```

Rule awal yang perlu divalidasi process owner:

| Outcome | Kandidat driver untuk evaluasi association |
|---|---|
| KT3D | Blaine, Res45, SO3, C3S feeder, Alite-M1/M3, clinker factor, FCaO |
| KT7D | Blaine, Res45, SO3, C3S/C2S, alite/belite, clinker factor |
| KT28D | Res45/PSD proxy, C2S-beta, clinker factor, limestone/trass proportion, LOI |
| SetAwal/SetAkhir | SO3, C3A feeder, C3A-Cubic/Ortho, gypsum proportion/moisture, sulfate phases |

Rule di atas belum menentukan arah atau threshold numerik. Threshold baru boleh aktif setelah review process owner dan tercatat di Decision Log.

---

## 9. Kontrak Data

Kontrak awal TypeScript:

```ts
type EvaluationValueState =
  | 'AVAILABLE'
  | 'PENDING_NOT_MATURE'
  | 'OVERDUE_MISSING'
  | 'SOURCE_STALE'
  | 'INVALID'
  | 'NO_TARGET';

type EvaluationSeverity = 'OK' | 'INFO' | 'WARN' | 'FAIL' | 'UNKNOWN';

interface EvaluatedValue {
  value: number | null;
  unit: string | null;
  targetMin: number | null;
  targetMax: number | null;
  state: EvaluationValueState;
  severity: EvaluationSeverity;
  validCount?: number;
  totalCount?: number;
  sourceUpdatedAt?: string | null;
}

interface InsightEvidence {
  ruleId: string;
  canonicalCode: string;
  observedValue: number | null;
  referenceMin: number | null;
  referenceMax: number | null;
  sourceDate: string | null;
  relation: 'ABOVE' | 'BELOW' | 'WITHIN' | 'MISSING' | 'ASSOCIATED';
}

interface CementEvaluationRow {
  key: string;
  productionDate: string;
  cementSampleId: string;
  cementSampleName: string;
  outcomes: Record<string, EvaluatedValue>;
  cementQc: Record<string, EvaluatedValue>;
  cementQa: Record<string, EvaluatedValue>;
  qaQcDelta: Record<string, number | null>;
  feeders: Record<string, EvaluatedValue>;
  xrd: {
    values: Record<string, EvaluatedValue>;
    method: 'NONE' | 'CANDIDATE_WINDOW' | 'WEIGHTED_WINDOW' | 'MASS_BALANCE';
    candidateDates: string[];
    weights: number[] | null;
    confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
  };
  dataQuality: {
    completenessPct: number;
    sourceStates: Record<string, string>;
    warnings: string[];
  };
  insight: {
    severity: EvaluationSeverity;
    summary: string;
    ruleIds: string[];
    evidence: InsightEvidence[];
  };
  dataAsOf: string;
}
```

Endpoint yang direncanakan:

```http
GET /api/cement-evaluation?sample_id=<uuid>&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
GET /api/cement-evaluation/config/:sampleId
PUT /api/cement-evaluation/config/:sampleId
GET /api/cement-evaluation/targets/:sampleId
PUT /api/cement-evaluation/targets/:sampleId
```

Semua endpoint mutasi config/target harus memakai role admin/manager, validasi server, dan audit log.

---

## 10. Model Konfigurasi dan Database

Nama final dapat berubah saat desain migration, tetapi capability berikut wajib ada.

### 10.1 `cement_evaluation_profiles`

Satu profile aktif per cement sample/product:

- `id`
- `cement_sample_id`
- `qa_unit`
- `xrd_sample_id`
- `timezone_override` nullable
- `xrd_lag_method`
- `xrd_lag_config` JSONB
- `is_active`
- `effective_from`
- `effective_to`
- audit columns

Feeder mapping dapat dibaca dari `cement_report_conf.feeder_config` pada MVP, tetapi profile harus bisa memvalidasi role source. Jangan menggandakan mapping tanpa alasan.

### 10.2 `cement_evaluation_parameter_map`

- `source_type`: `CEMENT_QC`, `CEMENT_QA`, `FEEDER`, `XRD`
- `source_role`: misalnya `CLINKER`, `GYPSUM`, `LIMESTONE`, `TRASS`
- `source_parameter`
- `canonical_code`
- `display_name`
- `unit`
- `conversion_factor`
- `aggregation_method`
- `valid_min`, `valid_max`
- `include_zero`
- effective dates

Unique constraint harus mencegah dua mapping aktif untuk kombinasi source yang sama.

### 10.3 `cement_evaluation_targets`

- `cement_sample_id`
- `canonical_code`
- `min_value`, `max_value`, `nominal_value`
- `warn_min`, `warn_max`
- `unit`
- `effective_from`, `effective_to`
- `specification_ref`
- `approval_status`
- `approved_by`, `approved_at`
- audit columns

Target draft tidak boleh dipakai oleh engine. Hindari overlap effective date untuk sample + canonical code.

### 10.4 Persistence yang tidak dibuat pada MVP

- Jangan menyimpan `insight.summary` sebagai source of truth.
- Jangan menyalin seluruh daily result ke tabel baru.
- Jika performance membutuhkan cache, cache harus menyimpan `calculation_version`, `source_max_updated_at`, dan dapat di-invalidasi.

### 10.5 RLS dan migration

- Read: user authenticated sesuai scope plant/sample.
- Write profile/target: admin/manager.
- Semua DDL harus dibuat sebagai migration versioned di `supabase/migrations/`.
- Sinkronkan schema bootstrap REST di `server/src/db/init.sql`.
- Current Supabase MCP adalah read-only. Jangan mencoba apply migration remote tanpa instruksi eksplisit dan akses write terpisah.
- Sebelum apply remote: local lint/test, review SQL, backup/rollback plan, lalu approval user.

---

## 11. Desain Halaman

Route yang direkomendasikan:

```text
/analysis/cement-evaluation
```

Label sidebar: **Evaluasi Mutu Semen**.

Permission baru: `analysis.cement_evaluation`. Selama migration permission, default harus mengikuti kebijakan permission aplikasi yang disepakati; jangan diam-diam membuka akses lebih luas.

### 11.1 Filter

- production date range;
- cement sample/product;
- outcome status;
- insight severity;
- data completeness;
- opsi tampilkan/hilangkan parameter group.

### 11.2 Combined table

Urutan kelompok kolom:

1. Tanggal, cement sample, overall status.
2. Goal/outcome: KT3D, KT7D, KT28D, SetAwal, SetAkhir.
3. Semen QC.
4. Semen QA.
5. Delta QA–QC.
6. Feeder clinker dan moisture bahan.
7. XRD effective/candidate window.
8. Data Quality.
9. **Insight Summary**.

Karena kolom sangat banyak:

- gunakan grouped headers;
- sticky identifier dan insight columns;
- column visibility preset;
- horizontal virtualization bila perlu;
- jangan memaksa seluruh evidence masuk satu cell;
- klik row membuka detail drawer.

### 11.3 Detail drawer

Menampilkan:

- target dan effective date;
- raw daily counts;
- nilai yang excluded beserta alasan;
- maturity/due date;
- XRD candidate dates, weight, dan confidence;
- insight evidence + rule ID;
- mini trend D-7 s.d. D+7 atau range relevan;
- source freshness.

### 11.4 Visual state

- `PASS`: hijau;
- `WARN`: amber;
- `FAIL`: merah;
- `PENDING_NOT_MATURE`: biru/neutral;
- missing/stale/invalid: abu-abu dengan icon dan tooltip;
- warna tidak boleh menjadi satu-satunya pembeda.

---

## 12. Code Change Map

File existing yang relevan dan alasan membukanya:

| Path | Peran |
|---|---|
| `components/reports/CementQualityReportTab.tsx` | Referensi agregasi/report dan lokasi bug filter `> 0`. |
| `services/api/labComparison.ts` | Referensi join QA/QC dan daily aggregation. |
| `services/api/cementReportConfig.ts` | Mapping feeder existing. |
| `services/apiProvider.ts` | Factory provider utama. |
| `services/providers/types.ts` | Contract yang harus ditambah untuk provider baru. |
| `services/providers/rest/index.ts` | REST client implementation. |
| `services/providers/supabase/index.ts` | Direct Supabase implementation. |
| `server/src/routes/records.ts` | Raw records dan fallback changeover. |
| `server/src/routes/reports.ts` | Pola endpoint report. |
| `server/src/routes/domains.ts` | Pola config/target domain; hindari menambah monolit bila route baru lebih bersih. |
| `server/src/index.ts` | Mount route baru. |
| `server/src/db/init.sql` | Bootstrap schema REST. |
| `types/system.ts` | Existing target/time types. |
| `types/users.ts` | Tambah permission `cement_evaluation`. |
| `services/permissions.ts` | Permission check/list. |
| `components/configuration/PermissionConfigModal.tsx` | UI permission. |
| `config/navigationConfig.ts` | Sidebar route. |
| `router.tsx` | Route + guard. |
| `SYSTEM_MAP.md` | Daftar isi arsitektur; update bila route/schema aktif. |

File baru yang diperkirakan:

```text
types/cementEvaluation.ts
services/domain/cementEvaluation/*
server/src/routes/cementEvaluation.ts
server/src/services/cementEvaluation/*
pages/CementEvaluation.tsx
components/cementEvaluation/*
supabase/migrations/<timestamp>_create_cement_evaluation_config.sql
```

Nama/path final boleh menyesuaikan pola kode saat implementasi; catat perubahan di Changelog.

---

## 13. Task Board

Status:

- `[ ]` belum dikerjakan;
- `[-]` sedang dikerjakan — hanya satu task utama pada satu sesi;
- `[x]` selesai dan memiliki evidence test/review;
- `[!]` blocked — alasan harus ditulis di Current Handoff.

### M0 — Discovery dan guidance

- [x] Terapkan dan verifikasi scope granular pada `analysis_records` di staging self-hosted. Matriks 68 granular dan 151 plant lulus setelah commit.
- [ ] Jalankan UAT halaman Evaluasi Mutu dengan grant granular akun operasional yang disetujui.

Regresi dependensi staging: RLS baca `analysis_records` lulus uji lintas plant dan 52 tes Evaluasi Mutu lulus. UAT halaman Evaluasi Mutu dengan akun staging dan scope aktual masih terbuka.

- [x] `CEM-EVAL-001` Audit struktur aplikasi, data source, sample mapping, coverage, maturity, target, dan XRD.
  - Evidence: audit read-only 2026-07-29; ringkasan ada di bagian 5–7.
- [x] `CEM-EVAL-002` Buat SSOT implementation plan, task board, decision log, handoff, dan changelog.
  - Evidence: dokumen ini.
- [x] `CEM-EVAL-003` Tambahkan entry point dokumentasi untuk sesi Codex baru.
  - Evidence: `AGENTS.md` dan link di `SYSTEM_MAP.md`.

### M1 — Data contract dan aggregation foundation

- [x] `CEM-EVAL-101` Buat `types/cementEvaluation.ts` dan fixture CM552/CM553 yang tidak bergantung pada data produksi mutable.
  - Acceptance: state, severity, evidence, XRD metadata, count, dan `dataAsOf` tercakup.
  - Evidence: `types/cementEvaluation.ts`, fixture synthetic CM552/CM553, dan contract test.
- [x] `CEM-EVAL-102` Ekstrak helper production date berbasis timezone + changeover yang dipakai bersama.
  - Acceptance: test boundary sebelum/pada/setelah changeover dan DST-safe untuk timezone lain.
  - Evidence: helper IANA timezone + half-open UTC range; test Asia/Makassar dan DST New York.
- [x] `CEM-EVAL-103` Buat pure daily aggregator yang menerima zero dan mengembalikan count/exclusion.
  - Acceptance: test null, zero, negative sesuai rule, NaN/infinite, `values`, dan `production_values`.
  - Evidence: pure aggregator mengembalikan valid/total/excluded count dan alasan exclusion.
- [x] `CEM-EVAL-104` Buat canonical mapping/alias layer.
  - Acceptance: `NC` dan `NC ( % )` menjadi satu canonical parameter; FCaO berbeda menurut source role.
  - Evidence: canonical alias dan source-role tests lulus.
- [x] `CEM-EVAL-105` Buat maturity state engine KT3/7/28.
  - Acceptance: available, pending, overdue, source stale, dan invalid teruji.
  - Evidence: maturity tests mencakup KT7D, zero, pending, overdue, stale, dan invalid.
- [x] `CEM-EVAL-106` Perbaiki agregasi existing yang membuang zero tanpa mengubah output valid lain.
  - Acceptance: regression check Cement Quality Report dan Lab Comparison.
  - Evidence: kedua jalur memakai shared adapter; regression test zero/non-zero/non-finite lulus.

### M2 — Config, target, dan database

- [!] `CEM-EVAL-201` Finalisasi schema profile, parameter map, dan target bersama DBA/process owner.
  - Blocker: QA/QC process-owner sign-off selesai; co-sign DBA, Application Owner, Compliance/waiver, dan Data Owner belum tersedia.
  - Progress: `docs/cement-evaluation-schema-review.md` menyiapkan review matrix `SR-01`–`SR-10`, checklist DBA/process owner, staging gate, smoke checklist, rollback readiness, dan sign-off record.
  - Progress: M. Rizal M. menandatangani seluruh keputusan sebagai QA/QC Process Owner; approver admin/manager, self-approval, editable approved targets, plant-scoped manager after UAT, QA name join sampai 2026-12-31, candidate XRD, dan transactional RPC tercatat.
- [x] `CEM-EVAL-202` Tambah migration lokal + RLS + constraint effective date.
  - Evidence: migration additive dengan scoped RLS, effective-date exclusion, dan audit trigger.
- [x] `CEM-EVAL-203` Sinkronkan `server/src/db/init.sql`.
  - Evidence: tiga tabel dan index identik tersedia pada bootstrap REST.
- [x] `CEM-EVAL-204` Seed mapping CM552/CM553 secara natural key; jangan hardcode generated ID pada data migration.
  - Evidence: PostgreSQL test menghasilkan 2 profile dan 82 mapping tanpa UUID produksi.
- [!] `CEM-EVAL-205` Masukkan target outcome yang telah disetujui, unit, dan specification reference.
  - Blocker: angka resmi baru mencakup Tonasa 5; unit setting, effective period, specification reference/revision, dan authenticated approver action belum lengkap. Target resmi Tonasa 2/3 dan Tonasa 4 belum diberikan.
  - Progress: angka Tonasa 5 CM552/CM553 untuk KT3D/7D/28D dan setting dicatat pada intake sheet dan tersedia sebagai local UI draft loader; production terakhir memiliki satu KT3D DRAFT yang belum diaudit ulang, tetapi belum ada set target APPROVED yang lengkap.
  - Progress 2026-07-31: halaman dan modal target memiliki selector Plant → Produk berbasis hierarchy aktual untuk Tonasa 5, Tonasa 4, dan Tonasa 2/3. Produk feeder dikeluarkan dari katalog; plant selain Tonasa 5 tetap memakai form kosong dan tidak menerima salinan intake Tonasa 5.
- [x] `CEM-EVAL-206` Tambah validation untuk overlap target, unit mismatch, dan target range tidak logis.
  - Evidence: constraint/trigger database dan pure domain validation tests lulus.
- [x] `CEM-EVAL-207` Local DB lint/test dan dokumentasikan rollback.
  - Evidence: migration + assertion SQL lulus pada disposable PostgreSQL 16; rollback manual tercatat di migration.
- [x] `CEM-EVAL-208` Tambah tabel input target plant-aware di frontend dan simpan melalui provider ke `cement_evaluation_targets`.
  - Acceptance: admin/manager dapat memilih Plant → Produk pada halaman maupun modal, membuat draft/effective-dated target, memvalidasi metadata approval, dan menyimpan melalui REST maupun Supabase provider.
  - Guardrail: intake Tonasa 5 tidak disalin otomatis ke Tonasa 2/3 atau Tonasa 4; tidak ada remote apply/write pada implementasi lokal.
  - Evidence: `CementTargetConfigDialog` memakai `getTargets`/`saveTargets`, selector lintas plant, validation domain, effective-dated status, retire tanpa hard delete, dan Tonasa 5 draft loader; product-catalog test, UI contract, typecheck, test, production build, serta authenticated browser QA lulus.
- [x] `CEM-EVAL-209` Perbaiki HTTP 403 akibat persisted UI profile yang tidak cocok dengan Supabase session.
  - Evidence: `AppLayout` membuang profile/shift cache lintas akun; direct Supabase target-save memverifikasi session, authenticated user, dan role database admin/manager sebelum POST serta memetakan error `42501`.
  - Remote evidence: connected project memiliki grant/policy/helper RLS yang benar, 2 profile, 82 mapping, dan 0 target; tidak ada policy yang dilonggarkan dan tidak ada remote write pada diagnosis.
- [x] `CEM-EVAL-210` Ganti direct Supabase target upsert dengan transactional RPC sesuai `SR-10`.
  - Progress: migration lokal `save_cement_evaluation_targets(UUID, JSONB)` memverifikasi JWT admin/manager, mengatribusikan approval di database, melakukan atomic upsert, dan mencabut direct target DML dari role `authenticated`; client kini hanya memanggil RPC.
  - Evidence: contract tests 42/42, targeted typecheck, production build, serta disposable PostgreSQL assertion admin-success/analyst-denied/direct-DML-denied lulus.
  - Production evidence: diterapkan 2026-07-30 11:29 WITA ke `hbdpqdqtmgvcefrlrgki` melalui SQL Editor dalam transaksi eksplisit setelah waiver tanpa platform backup; postflight dan rollback-only smoke test lulus, target count tetap 0.

### M3 — Evaluation API dan provider

- [x] `CEM-EVAL-301` Implement query/repository untuk QC daily, feeder, QA, dan XRD window.
  - Evidence: repository direct Supabase dan REST membaca source mapped, QA unit, serta window XRD effective-date aware.
- [x] `CEM-EVAL-302` Implement `buildEvaluationRows` end-to-end.
  - Evidence: pure engine menghasilkan satu row per grain, count/exclusion, maturity, target, delta, candidate lag, data quality, dan insight.
- [x] `CEM-EVAL-303` Tambah REST route read-only + validation + scope authorization.
  - Evidence: UUID/date/max-range validation, permission `analysis.cement_evaluation`, dan sample scope middleware terpasang.
- [x] `CEM-EVAL-304` Tambah config/target endpoints dengan admin/manager guard dan audit.
  - Evidence: transaksi PostgreSQL, server validation, approval attribution, dan `auditSecurityEvent`.
- [x] `CEM-EVAL-305` Tambah `ApiProvider.cementEvaluation`.
- [x] `CEM-EVAL-306` Implement REST provider.
- [x] `CEM-EVAL-307` Implement Supabase provider dengan contract identik.
- [x] `CEM-EVAL-308` Tambah integration tests untuk permission, date range, empty data, dan provider parity.
  - Evidence: provider contract/parity, RLS permission on/off SQL assertion, production range tests, dan partial/empty-source state tests.
- [x] `CEM-EVAL-309` Sinkronkan profile auth dengan identity database dan hentikan silent empty saat RLS menolak profile.
  - Evidence: bootstrap serta tombol Refresh memakai forced profile refresh, cache identity mismatch ditolak, direct Supabase read memanggil `can_access_cement_evaluation_sample`, dan zero effective profile berubah menjadi diagnostic error.
  - Guardrail: tidak ada policy/grant yang dilonggarkan dan tidak ada remote database write.
- [x] `CEM-EVAL-310` Sinkronkan kehilangan sesi dengan UI Evaluasi Mutu dan PSD.
  - Browser smoke desktop dan mobile pada localhost lulus dengan Supabase sintetis. Uji desktop dengan sesi admin Supabase produksi juga lulus untuk akses data, pengakhiran sesi lokal, dan guard URL privat.
- [x] `CEM-EVAL-313` Verifikasi dependensi bersama setelah pembaruan keamanan P1.
  - Build frontend dan 525 tes lulus dari instalasi bersih. Regresi XLSX dan PDF sintetis lulus. Audit produksi menyisakan 8 temuan moderat frontend dan 0 temuan server.
- [x] `CEM-EVAL-311` Verifikasi akses menu Evaluasi Mutu pada shell Ventriloc.
  - Bukti lokal. Admin dan Manager dengan izin eksplisit dapat menemukan menu. Analis dan Operator dengan izin ditolak tidak melihatnya. Menu Admin membuka tujuan sintetis dari drawer dan menandai breadcrumb aktif.
- [x] `CEM-EVAL-312` Terapkan Ventriloc pada filter dan tabel Evaluasi Mutu Semen.
  - Bukti lokal. Admin fixture membuka tabel di Chrome 1440 px terang dan 320 px gelap. Uji pada 320 px memeriksa gulir internal dan kolom selain tanggal yang dapat ikut bergulir.
- [x] `CEM-EVAL-211` Perbaiki helper RLS read yang memakai variabel `current_role` bertabrakan dengan keyword PostgreSQL `CURRENT_ROLE`.
  - Implementasi: migration versioned mengganti variabel menjadi `profile_role`, mempertahankan admin bypass sebelum hierarchy lookup, memvalidasi feature/scope non-admin, dan membuat execute grant eksplisit.
  - Evidence lokal: contract tests 43/43 dan disposable PostgreSQL assertion membuktikan admin membaca 2 profile, permission-off analyst membaca 0, serta permission-on scoped analyst membaca 2.
  - Evidence production: applied 2026-07-30 19:44 WITA; postflight menunjukkan collision false, repair true, authenticated execute true, anon execute false, admin helper true; browser account `rizal` memuat 8/8 row CM552.
- [x] `CEM-EVAL-212` Tambah profile dan parameter mapping Tonasa 4/Tonasa 2/3 dari konfigurasi report/sample aktual.
  - Implementasi: migration menyelesaikan 10 finished-cement sample melalui natural key, menurunkan mapping feeder dari `cement_report_conf.feeder_config`, dan menurunkan parameter QC/XRD dari konfigurasi aktual; UUID serta target tidak di-hardcode/disalin lintas plant.
  - XRD: Tonasa 4 memakai `CL 4 XRD (D)` dengan candidate D/D-1/D-2. Tonasa 2/3 tidak memiliki sample XRD terdaftar, sehingga memakai `xrd_lag_method = NONE`, `xrd_sample_id = NULL`, dan XRD dikeluarkan dari denominator completeness sebagai `NOT_APPLICABLE`.
  - Evidence lokal: 49/49 test, targeted typecheck, dan disposable PostgreSQL 16 lulus dengan `profiles=12 maps=318 targets=2 audit=332`; fixture mencerminkan empty feeder config CM2/CM3 SPK dan tidak menambah target.
  - Deployment: diterapkan ke production project `hbdpqdqtmgvcefrlrgki` pada 2026-07-31 15:20 WITA setelah preflight dan rollback-only dry-run; postflight `profiles=12 maps=539 targets=5`, RLS tetap aktif, dan browser smoke CM2 SPK/CM3 PCC/CM419 OPC lulus 8/8 row.

### M4 — Combined table UI

- [x] `CEM-EVAL-401` Tambah permission type/config/guard.
  - Evidence: rollout-gated default off untuk non-admin, permission modal, route guard, REST nested permission, dan RLS.
- [x] `CEM-EVAL-402` Tambah route dan navigation item.
  - Evidence: `/dashboard/analysis/cement-evaluation` di router, sidebar, dan breadcrumb.
- [x] `CEM-EVAL-403` Buat filter + query state.
- [x] `CEM-EVAL-404` Buat grouped/virtualized combined table.
  - Evidence: grouped headers, sticky identifiers/insight, column presets, horizontal scroll, dan browser-native `content-visibility`.
- [x] `CEM-EVAL-405` Buat maturity, target, severity, dan data-quality cell renderers.
- [x] `CEM-EVAL-406` Buat detail drawer.
- [x] `CEM-EVAL-407` Tambah loading, error, empty, partial-data, dan stale states.
- [x] `CEM-EVAL-408` Accessibility dan responsive verification.
  - Evidence: state text + icon (warna bukan satu-satunya sinyal), label form/dialog, responsive grid/drawer, UI contract test, dan production build.

### M5 — Insight engine

- [!] `CEM-EVAL-501` Finalisasi rule catalog bersama QA/QC process owner.
  - Blocker: arah dan threshold numerik kandidat driver belum disetujui.
- [x] `CEM-EVAL-502` Implement deterministic target-miss rules.
  - Evidence: FAIL/WARN/overdue/no-target/pending rules memiliki stable rule ID dan evidence.
- [!] `CEM-EVAL-503` Implement driver association ranking dengan evidence.
  - Blocker: ranking sengaja tidak diaktifkan tanpa direction/threshold process-owner; summary eksplisit tidak membuat klaim sebab-akibat.
- [x] `CEM-EVAL-504` Implement confidence downgrade saat coverage/freshness/lag lemah.
- [x] `CEM-EVAL-505` Tampilkan Insight Summary dan evidence drawer.
- [x] `CEM-EVAL-506` Buat golden tests untuk wording/status; LLM tidak diperlukan pada MVP.
  - Evidence: golden wording/evidence/confidence tests dan REST/direct parity lulus.

### M6 — XRD lag

- [x] `CEM-EVAL-601` Implement candidate window D, D-1, D-2.
- [x] `CEM-EVAL-602` Tampilkan kandidat tanpa mengklaim effective clinker tunggal.
- [!] `CEM-EVAL-603` Backtest fixed/weighted lag terhadap histori.
  - Blocker: memerlukan histori tervalidasi dan review process owner.
- [!] `CEM-EVAL-604` Tambah weighted strategy setelah bobot disetujui.
  - Blocker: eksekusi weighted sudah tersedia dan memvalidasi weight sum = 1, tetapi tidak diaktifkan/di-seed karena bobot resmi belum disetujui.
- [!] `CEM-EVAL-605` Rancang mass-balance integration jika volume dome/silo tersedia.
  - Blocker: volume/inflow/consumption dome-silo belum tersedia dalam scope data.

### M7 — Release

- [x] `CEM-EVAL-701` Export Excel dengan metadata target, lag, dan data quality.
  - Evidence: workbook filtered rows memiliki Evaluation Values, Row Metadata, dan Insight Evidence.
- [x] `CEM-EVAL-702` Performance test untuk 31, 90, dan 365 hari.
  - Evidence: pure-engine benchmark terotomasi; 365 hari jauh di bawah batas 5 detik pada verifikasi lokal.
- [!] `CEM-EVAL-703` UAT CM552 dan CM553 bersama QA/QC.
  - Blocker: memerlukan peserta QA/QC, target resmi, dan jadwal UAT.
- [x] `CEM-EVAL-704` Dokumentasi user dan konfigurasi admin.
  - Evidence: `docs/cement-evaluation.md`.
- [!] `CEM-EVAL-705` Staging migration + smoke test.
  - Blocker: belum ada instruksi eksplisit apply remote/staging dan sign-off.
- [!] `CEM-EVAL-706` Production rollout, monitoring, dan rollback readiness.
  - Blocker: menunggu staging, UAT, approval rollout, dan external monitoring window.

### M8 — PSD supporting source integration

- [x] `CEM-EVAL-801` Dokumentasikan product direction dan baseline workbook PSD.
  - Evidence: `task_psd_implementation.md`; 12 candidate product sheets,
    9 non-empty, dan 103 measurement rows tercatat.
- [!] `CEM-EVAL-802` Finalisasi sample aliases, unit, date corrections, missing
  semantics, dan daily aggregation bersama user/process owner.
  - Jawaban user sudah mengunci alias SPK, unresolved OPC, date corrections,
    missing semantics, dan daily mean. Standalone M1–M4 kini mencakup contract,
    parser, schema, RLS, audit, version lineage, transactional RPC/REST commit,
    empat endpoint, provider parity, permission/route, report/detail/export UI,
    visual/a11y state, nullable context C:I, serta action audited correction
    untuk row REJECT. Live mapping sudah exactly-one; blocker tersisa adalah
    unit controlled-spec dan keputusan satu source-day mismatch pada workbook
    Juli sebelum upload follow-up. Migration nullable dilaporkan applied user,
    tetapi postflight tidak diverifikasi pada sesi editor ini.
- [x] `CEM-EVAL-803` Extend source type/config/repository/engine dengan group
  `PSD` yang provider-neutral dan effective-dated.
- [x] `CEM-EVAL-804` Tambah PSD group dan parameter multiselect pada combined
  table/detail/export.
- [x] `CEM-EVAL-805` Tambah data-quality/confidence/insight guardrail untuk PSD;
  missing PSD tidak boleh mengubah PASS menjadi FAIL.
- [!] `CEM-EVAL-806` Provider parity, migration, reconciliation, UAT, dan
  controlled rollout extension PSD.
  - Provider parity, migration lokal, executable assertion, dan UI contract
  selesai; remote apply/reconciliation/authenticated UAT menunggu review dan
  otorisasi eksplisit.
- [x] `CEM-EVAL-807` Sinkronkan standalone PSD tabular entry dengan supporting
  source contract tanpa mengubah combined outcome/completeness.
  - Dashboard grid/paste/CSV/flat XLSX memakai canonical catalog dan import
    boundary existing; context tidak tersedia tetap null/warning, daily
    combined source tetap membaca row committed yang sama, dan tidak ada
    perubahan target/insight/outcome.
  - Migration provenance row, authenticated UAT, batch Agustus, idempotency,
    dan report smoke production selesai; combined outcome tetap tidak berubah.
- [x] `CEM-EVAL-808` Relokasi entry PSD ke child Dashboard dan production
  commit standalone tanpa mengubah source type/map/target/outcome/completeness.
- [x] `CEM-EVAL-809` Rekonsiliasi history migration tabular PSD sebagai applied
  tanpa menjalankan ulang DDL atau mengubah source/target/outcome/completeness.
- [x] `CEM-EVAL-810` Sinkronkan authority konteks standalone PSD ke
  `lab_results` tanpa mengubah kontrak combined evaluation.
  - Quality Link standalone memakai exact tanggal + produk untuk tujuh nilai QA;
    raw workbook tetap provenance dan engine/target/outcome/completeness combined
    tidak berubah.

SSOT rinci untuk seluruh task PSD tetap `task_psd_implementation.md`; task M8
hanya melacak dampaknya pada Evaluasi Mutu Semen.

---

## 14. Test Strategy

### 14.1 Unit tests

- production date pada boundary timezone/changeover;
- daily average menerima zero;
- invalid numeric handling;
- source-role-aware parameter mapping;
- QA alias;
- maturity 3/7/28 hari;
- effective-dated target selection;
- overlapping target rejection;
- PASS/WARN/FAIL/NO_TARGET;
- XRD candidate window dan weight sum;
- insight evidence dan confidence.

### 14.2 Integration tests

- query JSONB `values` dan `production_values`;
- hot/cold records bila endpoint existing menggabungkannya;
- QA long-form pivot;
- CM552/CM553 source mapping;
- API authorization dan sample scope;
- REST vs Supabase response parity;
- empty/partial/stale source.

### 14.3 UI tests

- grouped columns dan visibility;
- sticky date/insight;
- pending tidak tampil sebagai fail;
- drawer evidence;
- filters;
- horizontal keyboard navigation;
- export mencerminkan row/filter.

### 14.4 Data reconciliation/UAT

Untuk minimal 5 production date per mill:

1. hitung manual source QC;
2. cocokkan QA source;
3. cocokkan feeder;
4. tampilkan semua kandidat XRD;
5. konfirmasi target effective date;
6. review insight bersama process owner.

Jangan memakai satu tanggal saja sebagai bukti benar.

---

## 15. Rollout dan Rollback

### Rollout

1. Feature flag atau permission off by default.
2. Deploy schema/config tanpa mengaktifkan menu.
3. Backfill mapping dan target yang approved.
4. Jalankan reconciliation report.
5. Aktifkan untuk admin/manager di staging.
6. UAT.
7. Aktifkan bertahap ke analyst/guest sesuai permission.

### Rollback

- Menu/route dapat dimatikan melalui permission/feature flag.
- Migration table baru harus additive; jangan mengubah source data QC/QA.
- Endpoint lama tidak dihapus pada fase MVP.
- Jika migration perlu rollback, hapus hanya object baru setelah memastikan tidak ada dependent object/data config yang dibutuhkan.
- Insight calculation dapat dimatikan terpisah sambil mempertahankan combined table.

---

## 16. Open Questions dan Default Sementara

Pertanyaan ini memerlukan keputusan process owner, tetapi tidak menghalangi pembuatan foundation:

| Pertanyaan | Default sementara |
|---|---|
| Berapa target resmi KT3D/7D/28D dan setting per produk? | Angka Tonasa 5 CM552/553 telah diterima pada CEM-EVAL-205; metadata wajib belum lengkap dan target Tonasa 2/3 serta Tonasa 4 belum diberikan. |
| Unit resmi KT? | kg/cm2 |
| Apakah tanggal QA pasti sample date? | Ya |
| Lag clinker CL5 ke CM552/553? | Candidate window D sampai D-2, confidence low. |
| Bobot XRD? | Tidak ada weighted value sebelum disetujui. |
| Apakah CKD/FA feeder/moisture masuk? | moisture CKD/FA hardcode '0.5%' |
| Expected QC slots ketika mill stop? | Coverage `UNKNOWN` sampai running state/production context tersedia. |
| Route di Analysis atau Reports? | `/analysis/cement-evaluation`. |
| Permission terpisah? | Ya, `analysis.cement_evaluation`. |
| Insight memakai AI/LLM? | Tidak untuk MVP; deterministic rules. next update baru memakai AI/LLM |

---

## 17. Decision Log

Decision Log bersifat append-only. Koreksi keputusan lama dengan entry baru yang merujuk ID sebelumnya.

| ID | Tanggal | Keputusan | Alasan | Status |
|---|---|---|---|---|
| `DEC-001` | 2026-07-29 | Grain adalah `production_date × cement_sample_id`. | QA outcome dan seluruh driver perlu dibandingkan pada level produksi semen harian. | Accepted |
| `DEC-002` | 2026-07-29 | Combined table dihitung on demand pada MVP, bukan disimpan sebagai tabel snapshot. | Menghindari duplikasi dan invalidation sebelum kebutuhan performance terbukti. | Accepted |
| `DEC-003` | 2026-07-29 | Insight status dan evidence bersifat deterministic. | Auditability; LLM tidak boleh menentukan lulus/gagal atau root cause. | Accepted |
| `DEC-004` | 2026-07-29 | XRD memakai candidate lag window dan confidence. | Clinker berada di dome/silo sehingga same-day join tidak reliabel. | Accepted |
| `DEC-005` | 2026-07-29 | QA `lab_results.date` sementara dianggap sample/production date. | Maturity data terakhir tepat mengikuti 3/7/28 hari. | Provisional |
| `DEC-006` | 2026-07-29 | Nilai nol valid tidak dibuang oleh aggregator umum. | Filter `> 0` dapat membias rata-rata. | Accepted |
| `DEC-007` | 2026-07-29 | Target tanpa konfigurasi menghasilkan `NO_TARGET`, bukan `PASS`. | Mencegah false assurance. | Accepted |
| `DEC-008` | 2026-07-29 | REST dan Supabase provider harus memberikan contract identik. | Aplikasi mendukung dua mode deployment. | Accepted |
| `DEC-009` | 2026-07-29 | Angka brainstorming 27 Juni tidak dijadikan fixture database. | Snapshot database aktual berbeda; metode agregasi harus menjadi sumber kebenaran. | Accepted |
| `DEC-010` | 2026-07-29 | Route awal di `/analysis/cement-evaluation` dengan permission terpisah. | Ini adalah fungsi evaluasi/analisis, bukan pengganti Cement Quality Report. | Proposed |
| `DEC-011` | 2026-07-29 | Boundary production date memakai IANA timezone, configured changeover, dan half-open UTC range. | Menghilangkan ketergantungan host timezone serta aman pada DST. | Accepted |
| `DEC-012` | 2026-07-29 | Parameter map menyimpan `source_sample_id` dan `source_field`. | Legacy feeder config tidak lengkap dan tidak membedakan `values`, `production_values`, serta `lab_results` secara cukup untuk evaluasi auditabel. | Accepted |
| `DEC-013` | 2026-07-29 | Implementasi route aktif memakai `/dashboard/analysis/cement-evaluation`, menggantikan proposal `DEC-010`. | Seluruh child analysis aktual berada di bawah Dashboard shell TanStack Router. | Accepted |
| `DEC-014` | 2026-07-29 | Permission `analysis.cement_evaluation` default off untuk non-admin; scope sample tetap wajib. | Rollout bertahap dan mencegah fitur baru terbuka melalui fallback permission legacy. | Accepted |
| `DEC-015` | 2026-07-29 | Insight hanya mengaktifkan target-miss dan limitation rules; driver ranking ditahan. | Arah/threshold kandidat driver belum disetujui process owner sehingga klaim driver/kausal belum auditabel. | Accepted |
| `DEC-016` | 2026-07-29 | Weighted XRD dihitung hanya bila jumlah bobot valid, non-negatif, dan totalnya 1. | Mencegah effective value dari konfigurasi bobot yang tidak sah; tidak ada bobot yang di-seed sebelum approval. | Accepted |
| `DEC-017` | 2026-07-29 | Effective dates tetap inklusif; perubahan material source/lag harus menutup profile lama dan membuat versi baru; hard delete hanya untuk rollback/data repair. | Menjaga histori konfigurasi dan membatasi operasi destruktif. | QA/QC accepted; DBA co-sign pending |
| `DEC-018` | 2026-07-29 | Admin dan manager boleh approve, self-approval diperbolehkan, dan target approved boleh diedit oleh admin/manager dengan re-attribution audit. | Process owner memilih workflow MVP sederhana yang sesuai behavior saat ini. | QA/QC accepted; DBA/compliance co-sign pending |
| `DEC-019` | 2026-07-29 | Mutation oleh manager harus mengikuti plant scope setelah UAT. | Hak konfigurasi perlu mengikuti cakupan operasional user. | QA/QC accepted; Application Owner co-sign pending |
| `DEC-020` | 2026-07-29 | Join QA berbasis nama diterima hanya sampai 2026-12-31; M. Rizal M. menjadi owner follow-up stable identifier. | Join nama masih rapuh terhadap rename dan membutuhkan batas transisi eksplisit. | QA/QC accepted; Data Owner co-sign pending |
| `DEC-021` | 2026-07-29 | Mutation konfigurasi direct Supabase wajib memakai transactional RPC. | Menyamakan atomicity dengan REST dan mencegah partial profile/mapping update. | QA/QC accepted; DBA/Application Owner co-sign pending |
| `DEC-022` | 2026-07-29 | Process owner mengonfirmasi candidate XRD D/D-1/D-2 tanpa effective clinker tunggal. | Mengonfirmasi keputusan `DEC-004` untuk MVP. | Accepted by QA/QC Process Owner |
| `DEC-023` | 2026-07-29 | Target tetap disimpan pada satu tabel `cement_evaluation_targets` dengan scope `cement_sample_id`; plant diturunkan dari sample hierarchy dan target tidak disalin lintas plant. | Menghindari duplikasi schema per plant sekaligus menjaga target Tonasa 5, Tonasa 2/3, dan Tonasa 4 independen sesuai produk aktual. | Accepted as implementation of process-owner proposal |
| `DEC-024` | 2026-07-30 | Authorization UI wajib terikat pada `session.user.id`; persisted profile dari user lain tidak boleh dipakai, dan direct Supabase target write wajib preflight session + database role tanpa melonggarkan RLS. | RLS remote menolak POST secara benar ketika profil admin yang tampil tidak sama dengan identity JWT yang melakukan request. | Accepted security correction |
| `DEC-025` | 2026-07-30 | Direct Supabase target mutation wajib melalui `SECURITY DEFINER` transactional RPC yang memeriksa `auth.uid()` dan role database; role `authenticated` tidak memiliki DML langsung pada tabel target. | Mengimplementasikan pilihan `SR-10` untuk target-save, memastikan attribution/atomicity di database, dan menghilangkan ketergantungan browser pada direct PostgREST upsert. | Implemented locally; DBA/Application Owner co-sign and remote apply pending |
| `DEC-026` | 2026-07-30 | Production apply CEM-EVAL-210 boleh berjalan tanpa platform backup dengan exact preflight DDL state dan rollback SQL sebagai satu-satunya restore mechanism. | Project menampilkan “No backups”; migration tidak memutasi data, hanya membuat satu fungsi dan mencabut tiga grant, serta rollback owner M. Rizal M. menerima risiko secara eksplisit. | Accepted by M. Rizal M.; applied and smoke-tested |
| `DEC-027` | 2026-07-30 | Profile cache tidak boleh menjadi authorization authority; bootstrap/refresh wajib membaca profile database untuk session user dan direct Supabase evaluation read wajib fail closed dengan pemeriksaan helper RLS eksplisit. | Query profile yang ditolak RLS mengembalikan HTTP 200 `[]`, sehingga sebelumnya tidak dapat dibedakan dari konfigurasi yang tidak ada dan UI dapat memakai role/access rules stale. | Implemented locally; authenticated verification pending |
| `DEC-028` | 2026-07-30 | Helper RLS tidak boleh memakai identifier `current_role` sebagai variabel PL/pgSQL; gunakan `profile_role` dan assertion admin eksplisit. | `CURRENT_ROLE` adalah keyword PostgreSQL. Authenticated browser menunjukkan profile role `admin` tetapi helper false, dan disposable PostgreSQL mereproduksi kegagalan sampai variabel diganti. | Fix validated locally; production apply pending |
| `DEC-029` | 2026-07-30 | CEM-EVAL-211 diterapkan ke production sebagai function/grant-only migration dengan exact rollback function, M. Rizal M. sebagai rollback owner, dan tanpa data mutation. | User memberi otorisasi eksplisit setelah local migration, regression test, checksum, dan rollback scope ditinjau; postflight serta authenticated browser smoke membuktikan repair. | Accepted, applied, and smoke-tested |
| `DEC-030` | 2026-07-31 | Profile/mapping lintas plant diturunkan dari hierarchy sample, `cement_report_conf.feeder_config`, dan metadata `parameters`; Tonasa 4 memakai `CL 4 XRD (D)`, sedangkan Tonasa 2/3 memakai XRD `NONE`/`NOT_APPLICABLE` karena tidak ada sample XRD terdaftar. | Menjaga mapping sesuai konfigurasi report aktual, mencegah UUID/cross-plant guess, dan membedakan sumber yang tidak berlaku dari data XRD yang hilang. | Accepted, applied, and smoke-tested |
| `DEC-031` | 2026-07-31 | `cement_report_conf.feeder_config.paramCodes` adalah source of truth mapping feeder walau baris metadata `parameters` belum ada; array feeder kosong adalah konfigurasi valid dan menghasilkan nol mapping feeder. | Production memiliki H2O clinker yang dipakai report tetapi tidak terdaftar di `parameters`, serta CM2 SPK/CM3 SPK dengan feeder array kosong. Mengikuti report config mencegah mapping tebakan sekaligus mempertahankan produk yang memang tanpa feeder. | Accepted during authorized apply; applied and smoke-tested |
| `DEC-032` | 2026-08-03 | PSD Cement Analysis direncanakan sebagai source group pendukung baru dengan table utama `psd_cements_analysis` dan parameter yang dapat dipilih pada combined evaluation; nilai KT/Blaine/LOI dari workbook PSD tidak menggantikan authority QA/QC. | User meminta halaman PSD, relasi ke sample existing, dan selectable PSD variables; namespace/source authority harus mencegah collision dan false assurance. | Product direction accepted; schema, aliases, unit, missing semantics, dan implementation pending `task_psd_implementation.md` |
| `DEC-033` | 2026-08-03 | PSD tetap optional terhadap outcome; parameter default adalah Dx10/50/90, below-3, range 3–30, above-45, span, SSA, uniformity; future daily grain memakai `MEAN`+count, dan unit belum terverifikasi tetap `null`. | Jawaban user `PSD-Q-012`–`PSD-Q-014` serta guardrail controlled specification mencegah false unit/causal assurance. | Accepted in standalone PSD contract; engine/UI integration pending `CEM-EVAL-803`–`805` |
| `DEC-034` | 2026-08-03 | Fondasi persistence PSD memakai tabel batch + tabel analysis, satu versi aktif per business key, explicit `supersedes_id` untuk koreksi, direct authenticated DML dicabut, dan commit dilakukan melalui transactional `SECURITY DEFINER` RPC. | Import file harus idempotent, conflict/correction auditabel, scoped oleh sample/plant, dan atomic pada direct Supabase provider tanpa mengubah authority atau runtime Evaluasi Mutu Semen. | Implemented and executable-tested locally; no remote apply/data upload; evaluation integration pending |
| `DEC-035` | 2026-08-03 | Context workbook PSD C:I boleh `null` dengan data-quality warning; missing context tidak menjadi zero/FAIL dan nilai PSD J:BQ tetap required numeric. | Workbook Juli mempunyai hasil maturity/context yang belum tersedia, sedangkan PSD measurement lengkap; konteks file bukan authority outcome QA/QC. | Accepted in standalone contract; remote apply user-reported, postflight unverified; M5 semantics synchronized |
| `DEC-036` | 2026-08-04 | Extension PSD dapat berjalan dengan unit controlled-spec yang belum tersedia tetap `null`; sembilan parameter default di-map effective-dated mulai 2026-06-01, PSD tidak masuk denominator completeness, dan missing PSD tidak mengubah PASS/FAIL. | Instruksi user untuk melanjutkan M5 dan `DEC-033` memberi jalur implementasi fail-safe tanpa label unit tebakan atau perubahan authority outcome. | Accepted and implemented locally; migration user-reported applied manually; postflight pending |
| `DEC-037` | 2026-08-10 | Entry flat PSD dari Configuration/paste/CSV/XLSX harus berakhir pada normalized PSD import contract dan row committed yang sama; format input baru tidak membuat source authority, target, completeness, atau insight path baru pada Cement Evaluation. | Menjaga combined provider parity dan outcome guardrail ketika source instrumen berbeda dari workbook legacy. | Accepted and implemented locally; tabular provenance migration/UAT pending remote |
| `DEC-038` | 2026-08-10 | Relokasi PSD Data Entry ke child Dashboard `/dashboard/input/psd` dan commit batch Agustus tidak mengubah kontrak combined: Cement Evaluation tetap membaca active standalone PSD row melalui mapping effective-dated dengan agregasi `MEAN`+count dan semantics supporting-only. | Memisahkan workflow operasi entry dari konfigurasi master sambil mempertahankan provider parity, target authority, completeness, insight, dan RLS boundary. | Accepted and production-verified for standalone ingest; combined postflight/UAT pending |
| `DEC-039` | 2026-08-11 | Konteks KT/Res45/Blaine/BTL/LOI pada report standalone PSD membaca authority QA `lab_results` dengan exact date + cement product; perubahan read-model ini tidak masuk source group PSD combined dan tidak mengubah outcome, target, completeness, atau insight Evaluasi Mutu Semen. | Menghilangkan duplikasi authority pada tampilan standalone sambil mempertahankan raw workbook sebagai provenance dan semantics combined existing. | Accepted, implemented, and standalone-browser-verified |
| `DEC-040` | 2026-11-27 | Lifecycle sesi dikelola di root aplikasi. Role aktif dimuat untuk identitas sesi saat ini. Invalidasi sesi membersihkan profil, konteks shift, dan cache query privat sebelum kembali ke login. | Guard desktop dan mobile bergantung pada identitas yang sama dengan query data. Evaluasi dan PSD memakai pemeriksaan sesi Supabase yang sama. | Implemented locally |
| `DEC-041` | 2026-11-27 | Navigasi Ventriloc mencari menu setelah filter izin dan menggunakan route Evaluasi Mutu yang ada. Pada ponsel, layout privat membuka drawer yang menutup ketika pengguna memilih tujuan. | Pencarian dan drawer mengikuti visibilitas menu untuk profil aktif. | Implemented and fixture-verified locally |
| `DEC-042` | 2026-11-27 | Evaluasi Mutu menggunakan breadcrumb dan navigasi bersama Analysis. Kolom tanggal menjadi satu-satunya kolom tetap pada ponsel. | Pengguna dapat mencapai kolom metrik dengan gulir horizontal pada layar sempit. | Implemented and fixture-verified locally |
| `DEC-043` | 2026-11-29 | Pada staging self-hosted, baca `analysis_records` mengikuti scope plant profil. | Provider Supabase Evaluasi Mutu membaca tabel QC bersama. Regresi halaman perlu mencakup akun dengan akses plant yang sesuai. | Diterapkan dan diuji pada staging; UAT halaman masih terbuka |
| `DEC-044` | 2026-11-29 | Kandidat staging membatasi pembacaan sumber QC sesuai irisan plant, unit dan sub-unit. Grant kategori membatasi perubahan nilai masukan. | Evaluasi Mutu membaca semua kategori pada record yang masih berada dalam scope hierarki profil. | SQL diuji dengan rollback. UAT halaman dan apply staging permanen masih terbuka. |
| `DEC-045` | 2026-11-29 | Terapkan scope `DEC-044` pada staging self-hosted loopback. | Aktivasi yang diminta menggunakan overlay dan rollback yang lulus uji pada database staging. Daftar unit dan sub-unit kosong mempertahankan scope plant profil lama. | Diterapkan dan diverifikasi dengan fixture. Grant akun operasional dan UAT halaman masih terbuka. |

---

## 18. Current Handoff

> Bagian ini selalu menggambarkan kondisi paling akhir. Ganti isinya pada akhir setiap sesi; histori tetap ada di Changelog.

### Kondisi saat ini

- RLS plant, unit dan sub-unit untuk sumber QC aktif pada staging self-hosted. Semua kategori tetap terbaca pada record dalam scope. Matriks SQL lulus setelah commit. UAT halaman masih perlu memakai akun berizin yang mencakup sumber semen, feeder dan XRD lintas unit.

- Overlay RLS self-hosted membatasi baca record QC yang digunakan oleh provider Supabase Evaluasi Mutu. Uji PostgreSQL/PostgREST untuk scope plant dan 52 tes Evaluasi Mutu lulus. UAT halaman Evaluasi Mutu di staging masih terbuka.

- Pembaruan dependensi P1 tersedia di workspace. Audit lockfile frontend dan server tidak mendeteksi temuan kritis atau tinggi. Temuan moderat frontend berada pada rantai Glide Data Grid/Linaria dan ExcelJS.

- UI Evaluasi Mutu mengikuti Ventriloc pada filter, tindakan, dan permukaan tabel. Navigasi Analysis memakai konfigurasi izin sidebar. Tabel fixture dapat digulir di Chrome 320 px gelap. Build, typecheck fokus, dan suite regresi lulus lokal. UAT akun dan plant aktual tetap terbuka.

- Shell Ventriloc untuk Evaluasi Mutu lulus uji navigasi sintetis. Admin dan Manager dengan izin eksplisit dapat menemukan menu. Uji Admin menjangkau tujuan sintetis dan menandai breadcrumb. Analis dan Operator dengan izin ditolak tidak menerima hasil pencarian untuk menu tersebut. UAT sesi dan plant aktual tetap mengikuti pekerjaan aktif.

- P1 konsistensi sesi diterapkan di workspace. Bootstrap menunggu verifikasi sesi dan profil sebelum membuka route privat. Sesi yang hilang atau ditolak menghapus role di layar. Skenario regresi lokal mencakup rotasi token, pergantian akun, respons terlambat, dan gangguan jaringan.

- SSOT `task_psd_implementation.md` kini mencatat jawaban user dan standalone
  PSD M1–M4 plus rollout M6: provider-neutral contract, 67-entry catalog, parser,
  correction/validation, SHA-256, dry-run review, schema, RLS, audit, active
  version lineage, transactional RPC/REST commit, scoped/paginated report API,
  empat endpoint, direct adapter, permission/route, filters, grouped table,
  presets/picker, provenance/distribution detail, export, visual/a11y states,
  upload review UI, reconciliation script, serta golden/migration/provider/UI
  fixtures selesai lokal.
- Extension PSD M8 selesai lokal: types, effective-dated mapping, direct/REST
  repository, daily `MEAN`+count engine, response catalog, combined group/
  multiselect/preset/detail/export, provenance, dan data-quality guardrail telah
  diimplementasikan. Outcome QA/QC dan denominator completeness tidak berubah.
  Migration extension dilaporkan user sudah diterapkan manual di Supabase; sesi
  ini belum menjalankan postflight remote.
- Quality Link standalone PSD kini menghidrasi KT3D/7D/28D, Res45, Blaine,
  BTL, dan LOI dari `lab_results` memakai exact sample date + cement product.
  Perubahan hanya pada read-model standalone; raw workbook, combined source
  mapping/agregasi, target, outcome, completeness, confidence, dan insight tidak
  berubah. Provider parity, 97 test, focused PSD typecheck, dan server no-emit
  typecheck lulus lokal.
- Alias SPK, unresolved OPC, dua date corrections, correction policy, daily
  mean, dan missing semantics sudah diputuskan. Sepuluh live mapping telah
  exactly-one verified. Unit controlled-spec tetap pending, tetapi `DEC-036`
  menetapkan unit tersebut `null` sehingga tidak lagi memblokir implementasi.
- Follow-up standalone Juli terverifikasi existing di production sebagai batch
  70 row. Mismatch `FM2(PCC) SM!6` disimpan auditabel sebagai source day 3,
  sample date 2026-07-03, normalized name `03/07`, dan raw name `02/07`.
- Implementasi lokal selesai untuk seluruh scope yang tidak memerlukan angka resmi, stakeholder, atau apply remote.
- Paket eksekusi `CEM-EVAL-201` kini tersedia di `docs/cement-evaluation-schema-review.md`; paket ini membedakan review/sign-off dari otorisasi apply remote.
- M. Rizal M., Manager of QC 4/5, telah menyelesaikan sign-off `SR-01`–`SR-10` sebagai QA/QC Process Owner; co-sign teknis lintas peran masih pending.
- M1: domain contract, timezone/changeover, aggregation zero-safe, canonical alias, maturity, dan regression adapter selesai.
- M2: migration additive, RLS permission/scope, audit, validation, bootstrap REST, serta natural-key seed selesai dan executable; disposable database kini memiliki 12 profile/330 mapping.
- M3: repository/engine/API/config-target mutation dan provider REST/Supabase contract identik selesai.
- M4: route guarded, navigation, filter, grouped table, state renderer, partial/stale UI, serta evidence drawer dengan mini trend selesai.
- M5: deterministic target-miss + limitation evidence selesai; driver association ranking sengaja belum aktif.
- M6: candidate D/D-1/D-2 dan conditional weighted strategy selesai; tidak ada bobot resmi yang di-seed.
- M7 lokal: export Excel, performance test, dan user/admin documentation selesai.
- M2 tambahan: halaman dan modal input target memiliki selector terpisah Plant → Produk untuk admin/manager. Katalog memakai hierarchy metadata aktual, hanya memuat finished-cement sample, tetap mengikuti plant scope, dan existing target hanya dapat di-retire dari UI.
- Authenticated browser QA 2026-07-31 pada `127.0.0.1:5173` membuktikan opsi `TONASA 4`, `TONASA 5`, dan `TONASA 23`; produk yang tampil masing-masing hanya sample semen aktual (`CM 419/420`, `CM 552/553`, dan `CM 2/3 ...`), tanpa `CL/GY/LS/TR/FA`.
- Modal dapat berpindah plant/produk secara independen. Tonasa 4 dan Tonasa 2/3 menampilkan empty-state spesifikasi resmi; tombol **Muat draft intake Tonasa 5** hanya tersedia pada Tonasa 5. Perubahan draft mengunci selector sampai disimpan/dihapus.
- Audit report/config aktual menemukan feeder CM419/420 dan CM2/CM3 tersimpan pada `cement_report_conf.feeder_config`; Tonasa 4 mempunyai `CL 4 XRD (D)`, sedangkan hierarchy Tonasa 2/3 tidak mempunyai sample XRD aktif.
- Migration `20260731120000_add_cross_plant_cement_evaluation_profiles.sql` diterapkan ke production pada 2026-07-31 15:20 WITA. Production bertambah menjadi 12 profile/539 mapping; target tetap 5 dan tidak dimutasi migration.
- Production reconciliation menerima empty feeder config CM2 SPK/CM3 SPK sebagai konfigurasi valid dan memakai `feeder_config.paramCodes` untuk H2O clinker yang belum mempunyai metadata `parameters`.
- Engine/provider kini menerima profile tanpa XRD hanya ketika `xrd_lag_method = NONE`; state XRD menjadi `NOT_APPLICABLE`, tidak dianggap missing, dan tidak menurunkan completeness.
- Angka target resmi yang diterima baru mencakup CM552/CM553 Tonasa 5. Angka tersebut dicatat di intake sheet dan local draft loader; unit setting, periode efektif, specification reference/revision, serta authenticated approval action masih wajib dilengkapi.
- Target Tonasa 2/3 dan Tonasa 4 belum diberikan dan tidak disalin dari Tonasa 5.
- Retry menggunakan profile `rizal` ber-role admin membuktikan direct PostgREST target upsert masih ditolak `42501`, jadi cache profile bukan satu-satunya penyebab.
- Connected remote Supabase project `hbdpqdqtmgvcefrlrgki` kini memiliki 12 profile, 539 mapping, dan 5 target; diagnostic active-profile-missing Tonasa 4/2/3 telah hilang.
- `CEM-EVAL-210` selesai lokal dan production: direct Supabase target save memakai `save_cement_evaluation_targets`, approval attribution dilakukan di database, dan DML target langsung untuk `authenticated` dicabut.
- M. Rizal M. mengotorisasi production project `hbdpqdqtmgvcefrlrgki`, menjadi rollback owner, lalu menerima penggunaan exact DDL rollback sebagai satu-satunya restore mechanism setelah dashboard menunjukkan “No backups”.
- Migration SHA-256 `7a9f3df6ef24ed267e4e836efc6fb6a538ec0c6427a4a230aded3d445ff2bf6a` diterapkan melalui Supabase Dashboard SQL Editor role `postgres` dalam `BEGIN/COMMIT`; operator execution adalah Codex berdasarkan otorisasi M. Rizal M.
- Postflight production: RPC ada, `SECURITY DEFINER=true`, owner `postgres`, execute `authenticated=true`, execute `anon=false`, target RLS tetap aktif, SELECT authenticated tetap ada, dan direct INSERT/UPDATE/DELETE semuanya false.
- Rollback-only smoke test production lulus: admin RPC berhasil, forged `approved_by` diabaikan dan diganti identity JWT, analyst ditolak, direct DML tetap dicabut, serta target count kembali 0 setelah rollback.
- PostgREST schema cache menerima `NOTIFY pgrst, 'reload schema'` dengan hasil sukses agar endpoint RPC baru segera tersedia.
- Smoke attempt pertama hanya menghasilkan parse error `42601` pada snippet editor yang tertumpuk; PostgreSQL tidak mengeksekusi batch tersebut. Rerun pada query baru yang bersih lulus.
- Migration history dashboard tidak memuat base migration evaluasi 20260729 maupun CEM-EVAL-210 karena DDL diterapkan melalui SQL Editor, bukan CLI/MCP migration API; catat manual apply ini sebelum future `db push`.
- Dashboard Advisor tetap memiliki satu critical finding lama untuk SECURITY DEFINER view `public.distinct_lab_results_units`; finding ini tidak dibuat atau diubah oleh CEM-EVAL-210 dan perlu remediation terpisah.
- CEM-EVAL-211 tidak menulis target/data QC/QA. Postflight menemukan satu target KT3D berstatus DRAFT untuk CM552 yang sudah dibuat 2026-07-30 11:36 WITA, lebih dari delapan jam sebelum repair diterapkan; target count production saat postflight adalah 1.
- User memverifikasi request CM552 memakai UUID expected `7566f7bf-3652-49ef-99d0-a6255c887e44`, tetapi endpoint profile mengembalikan HTTP 200 `[]`; ini mengonfirmasi RLS/profile visibility sebagai gate sebelum data source.
- `CEM-EVAL-309` selesai lokal: `AppLayout` selalu force-refresh profile database untuk session user, kegagalan profile fetch menjadi guest fail-closed, tombol Refresh menyinkronkan profile, dan direct Supabase read memeriksa `can_access_cement_evaluation_sample` sebelum query profile.
- Empty profile setelah access helper lolos kini menjadi error konfigurasi aktif/effective date; access helper false menjadi error permission/scope. Tidak ada RLS, grant, schema, atau data remote yang diubah.
- Authenticated browser verification sebelum apply memakai account `rizal` menunjukkan database profile role `admin`, tetapi `can_access_cement_evaluation_sample` tetap false; UI menampilkan error RLS eksplisit.
- Disposable PostgreSQL mereproduksi defect yang sama: variabel PL/pgSQL `current_role` pada helper bertabrakan dengan keyword `CURRENT_ROLE`, sehingga branch admin tidak membaca nilai profile. Mengganti nama variabel menjadi `profile_role` membuat assertion admin lulus.
- `CEM-EVAL-211` migration `20260730150000_repair_cement_evaluation_read_access.sql`, SHA-256 `379a35130d72b3d79b6cdee39cac3107ca54995cba1f6a71364a452d1580ecbe`, diterapkan ke production project `hbdpqdqtmgvcefrlrgki` pada 2026-07-30 19:44 WITA melalui SQL Editor role `postgres` dalam `BEGIN/COMMIT`.
- Postflight production: `SECURITY DEFINER=true`, owner `postgres`, collision false, repair true, execute authenticated true, execute anon false, dan admin helper untuk CM552 true.
- Authenticated browser smoke setelah apply: account `rizal` berhasil memuat 8/8 baris CM552 tanggal 2026-07-23 sampai 2026-07-30; error RLS hilang dan Export Excel aktif.
- Percobaan apply pertama gagal parse `42601` karena batch tersisip pada query preflight; seluruh batch ditolak sebelum transaksi/DDL dimulai. Rerun dari query kosong berhasil.
- Standalone PSD kini menerima flat instrument export melalui child route
  **Dashboard → PSD Data Entry** (`/dashboard/input/psd`): paste Excel atau load CSV/TSV/XLSX
  menghasilkan normalized import payload yang sama dengan workbook legacy.
- Reference Agustus 2026 terverifikasi 8/8 row insert-ready dan 0 reject.
  Context legacy yang tidak tersedia tetap null/warning; product routing exact
  dari Sample Name dan combined source tetap membaca row committed yang sama.
- Migration `20260810100000_allow_tabular_psd_entry.sql` hanya memperluas batas
  provenance source row ke 2–32767. Rollback-only dry-run dan apply production
  lulus tanpa mengubah 173 row existing; version `20260810100000` direkonsiliasi
  sebagai applied pada 2026-08-11 tanpa menjalankan ulang DDL.
- Batch Agustus `88a15c43-f594-42bb-9a69-075465306990` committed 8 insert,
  0 supersede; production menjadi 181 active row/3 batch. Dry-run ulang 8 skip
  dan report standalone menampilkan seluruh row Agustus. Tidak ada target,
  mapping combined, outcome, completeness, atau insight yang dimutasi.

### Task berikutnya

1. Audit 5 target production existing melalui UI/RPC dan verifikasi status, reference, period, audit row, serta attribution tanpa membuat duplikat.
2. Lengkapi unit setting, periode efektif, specification reference/revision, dan approval resmi CEM-EVAL-205 untuk Tonasa 5; masukkan target resmi Tonasa 4 dan Tonasa 2/3 saat dokumen terkendali diberikan.
3. Jalankan authenticated UAT CM553, CM419/420, CM2/3 MERDEKA/PCC, serta behavior no-feeder CM2/CM3 SPK.
4. Rekonsiliasi manual SQL Editor apply CEM-EVAL-210/211/212 sebelum future `supabase db push`, lalu lanjutkan co-sign teknis dan transactional RPC profile/mapping sesuai `SR-10`. Migration PSD tabular `20260810100000` sudah direkonsiliasi.
5. Jalankan postflight migration PSD M8, checksum/reconciliation/RLS, lalu UAT
   combined table pada provider Supabase dan REST. Controlled-unit review tetap
   diperlukan untuk melengkapi label unit yang sekarang sengaja `null`.

### Blocker

- Sign-off QA/QC Process Owner selesai; co-sign DBA, Application Owner, Compliance/waiver, dan Data Owner belum tersedia.
- Direct-mode profile/mapping mutation masih terdiri dari beberapa operasi dan belum memenuhi seluruh cakupan `SR-10`; target mutation saja yang sudah transactional secara lokal.
- Metadata target Tonasa 5 belum lengkap; target resmi Tonasa 2/3 dan Tonasa 4 belum tersedia.
- Target resmi dan specification metadata lintas plant masih belum lengkap; profile/mapping remote tidak lagi menjadi blocker.
- Arah/threshold numeric driver association.
- Histori tervalidasi dan bobot XRD; volume dome/silo untuk mass-balance.
- Peserta/jadwal UAT terautentikasi dan frontend production rollout.
- Extension PSD: sample OPC FM2/FM3 belum terdaftar dan unit controlled-spec
  belum tersedia. OPC tidak menghalangi baseline karena kedua sheet kosong dan
  tetap fail-closed; unit tidak memblokir runtime karena tetap `null`, tetapi
  memblokir pelabelan unit resmi. Postflight remote M8 belum dijalankan sesi ini.
- Database existing belum menerima flat source row 2 sampai migration tabular
  diterapkan pada named environment; remote apply tidak diotorisasi sesi ini.

### File yang perlu dibuka untuk task berikutnya

- `cement_eval_implementation_plan.md`
- `task_psd_implementation.md`
- `types/psdCementAnalysis.ts`
- `services/domain/psdCementAnalysis/*`
- `services/api/psdCementAnalysis.ts`
- `server/src/routes/psdCementAnalysis.ts`
- `server/src/services/psdCementAnalysis.ts`
- `router.tsx`
- `config/navigationConfig.ts`
- `types/users.ts`
- `services/permissions.ts`
- `components/configuration/PermissionConfigModal.tsx`
- `pages/PsdAnalysisPage.tsx` (baru)
- `components/psdAnalysis/*` (baru)
- `docs/psd-analysis.md`
- `scripts/psd/reconcileWorkbook.ts`
- `supabase/migrations/20260803160000_create_psd_cements_analysis.sql`
- `supabase/migrations/20260803170000_allow_nullable_psd_context.sql`
- `supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql`
- `tests/psdCementAnalysis/sql/migrationAssertions.sql`
- `tests/psdCementAnalysis/runMigrationTest.ps1`
- `docs/cement-evaluation.md`
- `docs/cement-evaluation-schema-review.md`
- `supabase/migrations/20260729120000_create_cement_evaluation_config.sql`
- `supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql`
- `supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql`
- `supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql`
- `tests/cementEvaluation/sql/migrationAssertions.sql`
- `tests/cementEvaluation/sql/migrationPrerequisites.sql`
- `services/domain/cementEvaluation/insightRules.ts`
- `services/domain/cementEvaluation/buildEvaluationRows.ts`
- `services/domain/cementEvaluation/exportRows.ts`
- `server/src/services/cementEvaluationEngine.ts`
- `services/domain/cementEvaluation/xrdLag.ts`
- `pages/CementEvaluationPage.tsx`
- `components/cementEvaluation/CementTargetConfigDialog.tsx`
- `tests/cementEvaluation/uiContract.test.ts`
- `services/api/cementEvaluation.ts`
- `services/api/auth.ts`
- `components/layout/AppLayout.tsx`
- `tests/cementEvaluation/providerContract.test.ts`

### Verifikasi terakhir

- PSD M6 production 2026-08-03:
  - migration `20260803160000_create_psd_cements_analysis` diterapkan ke
    project `hbdpqdqtmgvcefrlrgki` setelah read-only preflight dan exact
    transactional rollback dry-run;
  - RLS/grant/RPC/index/trigger postflight lulus; direct authenticated DML tetap
    dicabut dan anon tidak dapat execute RPC;
  - baseline Juni 2026 menghasilkan batch
    `8ff6bcc3-b23c-4b4f-aaa4-209d3f098432`, 103 active/unique row, 7 warning,
    0 supersede; upload ulang menghasilkan 103 skip dan idempotent no-op;
  - focused PSD 31/31, full suite 80/80, PSD typecheck, server build, dan
    production frontend build lulus;
  - tidak ada perubahan pada config, target, outcome, engine, atau tabel data
    Evaluasi Mutu Semen.
- PSD July compatibility local 2026-08-03: 70 row, 125 blank context C:I
  menjadi warning/null, 69 row insert-ready, satu source-day mismatch REJECT;
  focused PSD 33/33, full suite 82/82, typecheck, server/frontend build, dan
  PostgreSQL disposable migration/RPC/rollback lulus. Tidak ada remote apply,
  dry-run, upload, atau perubahan runtime Evaluasi Mutu Semen.
- PSD M2 local 2026-08-03: 16/16 focused tests, 65/65 full tests, PSD
  typecheck, production build, dan disposable PostgreSQL forward/RLS/RPC/
  rollback (`rollback=ok`) lulus; warning build hanya kategori baseline.
- Tidak ada Supabase remote query/apply/upload pada PSD M2. CLI `2.62.10`
  dipakai hanya terhadap database disposable; lint PL/pgSQL tidak tersedia
  karena instance standalone tidak mempunyai `plpgsql_check`.
- Planning PSD 2026-08-03: dokumentasi-only; tidak ada runtime/schema change,
  test/build tidak diperlukan. Baseline workbook tercatat 13 sheet, 12
  candidate products, 9 non-empty, 103 row, dan dua date blockers.
- CEM-EVAL-212 local verification final: `npm test` 49/49 lulus dan `npm run typecheck:cement-evaluation` lulus.
- CEM-EVAL-212 production build: `npm run build` lulus; warning Rollup annotation, legacy `eval`, dynamic import, dan bundle size sama dengan baseline.
- CEM-EVAL-212 disposable PostgreSQL 16 final: `profiles=12 maps=318 targets=2 audit=332`; dua target hanya fixture assertion dan migration tetap tidak menambah target.
- CEM-EVAL-212 migration SHA-256: `02040c4b9c7e2e702af9ff4f3f97cffa6d11328330dc94d281b1399fa3eef145`; diterapkan production project `hbdpqdqtmgvcefrlrgki` pada 2026-07-31 15:20 WITA melalui SQL Editor role `postgres` dalam `BEGIN/COMMIT`.
- Remote rollback-only dry-run lulus dan mengembalikan state awal `profiles=2 maps=82 targets=5`, `xrd_sample_id NOT NULL=true`, serta constraint baru belum ada.
- Production postflight: `profiles=12 maps=539 targets=5`, 10 profile lintas plant, Tonasa 4 candidate-XRD=4, Tonasa 2/3 XRD NONE=6, SPK feeder maps=0, XRD check valid, nullable XRD aktif, dan RLS ketiga tabel tetap true.
- Authenticated browser smoke pada `127.0.0.1:5173`: CM2 MERDEKA, CM2 SPK, CM3 PCC, dan CM419 OPC masing-masing memuat 8/8 row; active-profile-missing hilang dan Export Excel aktif.
- `npm test`: 45/45 tests lulus; mencakup domain, product catalog lintas plant, parity, permission, UI contract, export, insight, lag, performance, target RPC, dan migration repair contract.
- `npm run typecheck:cement-evaluation`: lulus.
- Global TypeScript check terfilter pada file CEM-EVAL-209/210 yang disentuh: 0 error; global command tetap exit 2 karena baseline error legacy di luar scope.
- `server/npm run build`: lulus.
- `npm run build`: lulus; warning bundle/eval berasal dari baseline dependency/legacy files.
- Authenticated browser QA selector lintas plant pada `127.0.0.1:5173`: `TONASA 4`, `TONASA 5`, dan `TONASA 23` tersedia; feeder sample tidak masuk dropdown; modal berpindah ke Tonasa 4/23/5, Tonasa 5 saja mempunyai draft-loader, dan console warning/error kosong.
- CEM-EVAL-309 local verification: `npm test` 42/42 lulus, `npm run typecheck:cement-evaluation` lulus, dan `npm run build` lulus dengan warning baseline yang sama.
- Browser QA publik: landing page tanpa console warning/error dan route resmi `/dashboard/analysis/cement-evaluation` mengarah ke `/login`; target editor setelah login belum diuji karena tidak ada kredensial UAT pada sesi ini.
- Browser QA CEM-EVAL-309: route lokal pada browser tanpa session merender halaman login; browser terautentikasi user tetap diperlukan untuk membuktikan cabang RLS-denied versus active-profile-missing.
- Authenticated browser CEM-EVAL-211 diagnosis: account `rizal`, database role `admin`, helper access false, error RLS eksplisit, dan tidak ada console warning/error.
- CEM-EVAL-211 local verification: `npm test` 43/43 lulus; disposable PostgreSQL migration/assertions lulus dengan `profiles=2 maps=82 targets=2 audit=86`; admin helper/read=pass setelah `profile_role` rename.
- CEM-EVAL-211 production apply: 2026-07-30 19:44 WITA, project `hbdpqdqtmgvcefrlrgki`, SQL Editor role `postgres`, explicit `BEGIN/COMMIT`, SHA-256 `379a35130d72b3d79b6cdee39cac3107ca54995cba1f6a71364a452d1580ecbe`.
- CEM-EVAL-211 production postflight: security definer true, owner postgres, collision false, repair true, authenticated execute true, anon execute false, admin helper true, active CM552 profile 1, mappings 82, target count 1.
- Authenticated browser CEM-EVAL-211 smoke: account `rizal`, CM552 2026-07-23 sampai 2026-07-30, 8/8 row, error RLS hilang, Export Excel aktif.
- Disposable PostgreSQL 16 migration + assertions: `profiles=2 maps=82 targets=2 audit=86`; target count 2 berasal dari assertion approved+draft, sedangkan seed migration tetap 0 target.
- RPC assertions: admin call berhasil dalam rollback-only transaction, forged client approval attribution diabaikan dan diganti `auth.uid()`, analyst mendapat `42501`, direct authenticated target DML tidak tersedia, dan trigger validasi/audit tetap lulus.
- Migration runner memakai system temp ber-ACL dan graceful PostgreSQL shutdown; rerun lulus serta cluster disposable dibersihkan.
- RLS assertion: permission-off analyst membaca 0 profile; permission-on scoped analyst membaca 2 profile.
- Supabase production apply: CEM-EVAL-210 diterapkan 2026-07-30 11:29 WITA dalam transaksi eksplisit; SHA-256 migration `7a9f3df6ef24ed267e4e836efc6fb6a538ec0c6427a4a230aded3d445ff2bf6a`.
- Production postflight: RPC/owner/security-definer/execute grants benar, authenticated direct target DML false, RLS/SELECT tetap aktif, dan target count 0.
- Production smoke rollback-only: admin pass, approval attribution pass, analyst denied pass, direct DML revoked true, target count after rollback 0.
- PostgREST schema-cache refresh: `NOTIFY pgrst, 'reload schema'` sukses.
- Review readiness: sign-off QA/QC Process Owner lengkap; `SR-08` berlaku sampai 2026-12-31 dan transactional RPC dipilih; final lintas-peran menunggu co-sign teknis.
- CEM-EVAL-803–805 local verification 2026-08-04: focused Cement Evaluation
  52/52, full suite 88/88, Cement Evaluation/PSD typecheck, server build, dan production frontend
  build lulus. Disposable PostgreSQL mencapai assertion akhir
  `profiles=12 maps=426 targets=2 audit=440`; 108 mapping baru berasal dari 12
  profile × 9 default PSD. Rerun final di `C:\tmp` exit 0 dan cleanup cluster
  lulus; tidak ada remote access/apply/mutation.

---

## 19. Aturan Pemeliharaan Dokumen

Aturan ini wajib untuk setiap sesi yang menyentuh modul Evaluasi Mutu Semen.

### Saat memulai

- baca Current Handoff dan task aktif;
- cek `git status --short`;
- jangan mengulang audit database kecuali task memerlukan data terbaru atau ditemukan konflik;
- tandai satu task utama `[-]` bila implementasi dimulai.

### Saat bekerja

- setiap keputusan baru yang memengaruhi data, target, UX, schema, atau insight masuk Decision Log;
- jika mapping/schema aktual berbeda, perbarui bagian baseline/code map;
- jangan menandai task selesai tanpa evidence;
- migration lokal dan apply remote adalah dua aksi berbeda; catat keduanya secara eksplisit.

### Sebelum mengakhiri sesi

Wajib:

1. ubah checkbox/status task;
2. perbarui metadata `Terakhir diperbarui`, milestone, dan task berikutnya;
3. ganti isi Current Handoff;
4. append satu entry Changelog;
5. tulis test/build/query yang dijalankan dan hasilnya;
6. tulis file yang berubah;
7. catat migration status: belum dibuat, dibuat lokal, diterapkan staging, atau diterapkan production;
8. update `SYSTEM_MAP.md` jika route, service, tabel, atau alur arsitektur berubah.

### Format entry Changelog

```text
### YYYY-MM-DD — <Task ID> — <judul>

- Perubahan:
- File:
- Database/migration:
- Verifikasi:
- Keputusan/blocker:
- Next:
```

Jangan menghapus entry lama. Jika entry salah, append koreksi.

---

## 20. Changelog

### 2026-07-29 — `CEM-EVAL-001` s.d. `CEM-EVAL-003` — Discovery dan SSOT

- Perubahan:
  - mendokumentasikan goal, scope, grain, maturity, aggregation, target, XRD lag, insight engine, UI, API contract, schema proposal, task board, dan rollout;
  - mencatat mapping serta coverage database yang terverifikasi;
  - menambahkan protokol handoff antarsesi Codex.
- File:
  - `cement_eval_implementation_plan.md` dibuat;
  - `AGENTS.md` dibuat;
  - `SYSTEM_MAP.md` ditautkan ke guidance aktif.
- Database/migration:
  - tidak ada perubahan database;
  - tidak ada migration dibuat atau diterapkan;
  - seluruh inspeksi Supabase bersifat read-only.
- Verifikasi:
  - struktur repo dan relevant code paths diperiksa;
  - role Supabase read-only telah dikonfirmasi pada audit sebelumnya;
  - dokumentasi diperiksa ulang terhadap hasil audit 2026-07-29.
- Keputusan/blocker:
  - foundation dapat dimulai;
  - target numerik, unit KT, dan bobot XRD menunggu process owner.
- Next:
  - `CEM-EVAL-101`.

### 2026-07-29 — `CEM-EVAL-101` s.d. `CEM-EVAL-704` — Implementasi lokal end-to-end

- Perubahan:
  - menambahkan provider-neutral row/config/target contract, zero-safe aggregation, canonical alias, maturity, target evaluation, deterministic insight, XRD lag validation, dan export normalization;
  - memperbaiki agregasi zero pada Cement Quality dan Lab Comparison tanpa mengubah output finite lain;
  - menambahkan migration additive/RLS/audit/effective-date constraints dan natural-key seed CM552/CM553;
  - menambahkan repository/engine, REST routes, Supabase/REST provider, config-target mutation guard/audit, dan permission/sample scope;
  - menambahkan route/navigation/filter/grouped table/state cell/evidence drawer dengan mini trend/export Excel;
  - menambahkan dokumentasi pengguna/admin serta test domain, provider parity, permission/RLS, UI contract, SQL migration, dan performance.
- File:
  - domain/type: `types/cementEvaluation.ts`, `services/domain/cementEvaluation/*`, `services/timeUtils.ts`;
  - provider/API: `services/api/cementEvaluation.ts`, `services/providers/{types,rest,supabase}`, `services/api/index.ts`;
  - REST backend: `server/src/routes/cementEvaluation.ts`, `server/src/services/cementEvaluation*.ts`, auth/error middleware, `server/src/index.ts`;
  - UI/RBAC: `pages/CementEvaluationPage.tsx`, `router.tsx`, `config/navigationConfig.ts`, `types/users.ts`, `services/permissions.ts`, permission modal;
  - database: `supabase/migrations/20260729120000_create_cement_evaluation_config.sql`, `server/src/db/init.sql`;
  - verification/docs: `tests/cementEvaluation/*`, `tsconfig.cement-evaluation.json`, `docs/cement-evaluation.md`, `SYSTEM_MAP.md`.
- Database/migration:
  - migration dibuat dan divalidasi **lokal saja** pada disposable PostgreSQL 16;
  - hasil final: 2 profile, 82 mapping, 0 target dari seed; assertion menambah 1 approved + 1 draft target dan menghasilkan 86 audit rows;
  - RLS permission off/on serta scope diuji;
  - **tidak diterapkan** ke staging atau production dan tidak ada source QC/QA yang diubah;
  - rollback comment tersedia pada migration.
- Verifikasi:
  - `npm test`: 41/41 test lulus, termasuk benchmark 31/90/365 hari;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build` frontend: lulus;
  - `npm run build` pada `server/`: lulus;
  - migration runner `tests/cementEvaluation/runMigrationTest.ps1`: lulus;
  - global TypeScript repository tetap memiliki baseline error legacy di luar modul; targeted typecheck dan production builds lulus.
- Keputusan/blocker:
  - permission default off untuk non-admin;
  - driver ranking, target seed, bobot XRD, remote apply, UAT, dan rollout ditahan sampai approval/data resmi tersedia.
- Next:
  - `CEM-EVAL-201` + `CEM-EVAL-205`, kemudian catalog rules/lag backtest dan staging/UAT dengan instruksi eksplisit.

### 2026-07-29 — `CEM-EVAL-201` + `CEM-EVAL-205` — Paket review schema dan target intake

- Perubahan:
  - menyiapkan review matrix `SR-01`–`SR-10` untuk effective dates, versioning, approval authority, maker–checker, revisi target approved, manager scope, hard delete, QA join, XRD, dan atomicity direct Supabase;
  - menambahkan checklist DBA/process owner, target-intake sheet CM552/CM553, staging readiness gate, smoke checklist, rollback readiness, dan sign-off record;
  - menautkan review pack dari dokumentasi admin tanpa menandai sign-off eksternal selesai.
- File:
  - `docs/cement-evaluation-schema-review.md` dibuat;
  - `docs/cement-evaluation.md` dan `cement_eval_implementation_plan.md` diperbarui;
  - `.gitignore` mengabaikan root `.tmp/` untuk disposable local-test artifacts;
  - `tests/cementEvaluation/runMigrationTest.ps1` memakai system temp yang mendukung ACL PostgreSQL, graceful `pg_ctl` shutdown, wait, dan retry cleanup terbatas agar hasil test tidak gagal karena restricted-token/lock `pg_wal` pada filesystem workspace.
- Database/migration:
  - migration tetap dibuat dan divalidasi lokal saja;
  - tidak ada target resmi/ sementara dimasukkan;
  - tidak ada apply atau write ke staging/production.
- Verifikasi:
  - `npm test`: 41/41 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build`: lulus dengan warning dependency/legacy baseline;
  - `server/npm run build`: lulus;
  - disposable PostgreSQL migration pertama menyelesaikan seluruh assertion (`profiles=2 maps=82 targets=2 audit=86`) tetapi runner gagal membersihkan `pg_wal` pada filesystem workspace tanpa dukungan ACL;
  - residu run pertama tinggal direktori PostgreSQL kosong/restricted pada `.tmp/` di exFAT dan tidak lagi dipakai runner; `.tmp/` kini diabaikan Git;
  - setelah runner dipindahkan ke system temp dengan graceful shutdown, migration + assertions rerun lulus (`profiles=2 maps=82 targets=2 audit=86`) dan cluster run baru dibersihkan.
- Keputusan/blocker:
  - current code memakai approver = authenticated saving user, memperbolehkan self-approval dan revisi approved in-place; model final menunggu keputusan process owner;
  - direct Supabase config mutation terdiri dari beberapa operasi dan belum atomic seperti REST; resolusi menunggu keputusan DBA/application owner.
- Next:
  - isi dan tandatangani `SR-01`–`SR-10`;
  - lengkapi target-intake sheet dengan data resmi;
  - setelah itu minta instruksi eksplisit untuk apply staging dan smoke test.

### 2026-07-29 — `CEM-EVAL-201` — Pencatatan sign-off parsial

- Perubahan:
  - mencatat submission M. Rizal M., Manager of QC 4/5, bertanggal 2026-07-29 15:04 WITA sebagai evidence parsial;
  - mencatat preferensi `SR-05` bahwa target approved boleh diedit oleh admin/manager;
  - mempertahankan status pending untuk role penandatangan, `SR-01`–`SR-04`, `SR-07`–`SR-10`, dan wording `SR-06` yang belum memilih satu keputusan.
- File:
  - `docs/cement-evaluation-schema-review.md`;
  - `cement_eval_implementation_plan.md`.
- Database/migration:
  - tidak ada perubahan schema/data dan tidak ada apply staging/production;
  - migration tetap lokal saja.
- Verifikasi:
  - keputusan dibandingkan terhadap teks submission tanpa mengasumsikan pilihan dari slash/placeholder;
  - validasi struktur review pack dan dokumentasi dijalankan pada sesi ini.
- Keputusan/blocker:
  - evidence identitas/pernyataan diterima, tetapi belum cukup untuk final sign-off;
  - `SR-05` belum diimplementasikan sebagai keputusan final sampai authority role, approver, dan maker–checker diklarifikasi.
- Next:
  - kirim role yang diwakili dan satu jawaban final tanpa slash/ellipsis untuk setiap SR.

### 2026-07-29 — `CEM-EVAL-201` — Klarifikasi kedua sign-off

- Perubahan:
  - mencatat persetujuan rekomendasi `SR-01` dan `SR-02`;
  - mencatat self-approval diperbolehkan (`SR-04`), target approved boleh diedit admin/manager (`SR-05`), manager mengikuti scope plant hasil UAT (`SR-06`), hard delete terbatas rollback/data repair (`SR-07`), dan kandidat XRD D/D-1/D-2 diterima (`SR-09`);
  - mencatat M. Rizal M. sebagai owner follow-up QA join pada `SR-08`.
- File:
  - `docs/cement-evaluation-schema-review.md`;
  - `cement_eval_implementation_plan.md`.
- Database/migration:
  - tidak ada perubahan schema/data dan tidak ada apply staging/production;
  - migration tetap lokal saja.
- Verifikasi:
  - setiap pilihan dibandingkan terhadap follow-up submission;
  - validasi struktur review pack dan dokumentasi dijalankan pada sesi ini.
- Keputusan/blocker:
  - keputusan tercatat sebagai evidence parsial, belum final karena role penandatangan belum dipilih;
  - `SR-03`, batas waktu/milestone `SR-08`, dan `SR-10` tetap unresolved.
- Next:
  - berikan empat klarifikasi tersisa dalam format satu baris per item tanpa placeholder/slash.

### 2026-07-29 — `CEM-EVAL-201` — Sign-off QA/QC Process Owner lengkap

- Perubahan:
  - mencatat M. Rizal M., Manager of QC 4/5, sebagai QA/QC Process Owner;
  - menetapkan admin dan manager sebagai approver, self-approval diperbolehkan, serta approved target boleh diedit admin/manager;
  - menetapkan QA join nama berlaku sampai 2026-12-31 dengan M. Rizal M. sebagai follow-up owner;
  - memilih transactional RPC untuk direct Supabase dan mengonfirmasi manager plant scope setelah UAT serta candidate XRD D/D-1/D-2.
- File:
  - `docs/cement-evaluation-schema-review.md`;
  - `cement_eval_implementation_plan.md`.
- Database/migration:
  - tidak ada perubahan schema/data dan tidak ada apply staging/production;
  - migration tetap lokal saja.
- Verifikasi:
  - seluruh `SR-01`–`SR-10` memiliki keputusan QA/QC Process Owner;
  - validasi struktur review pack, Decision Log, dan dokumentasi dijalankan pada sesi ini.
- Keputusan/blocker:
  - QA/QC Process Owner sign-off selesai;
  - final CEM-EVAL-201 tetap menunggu co-sign DBA, Application Owner, Compliance/waiver, dan Data Owner sesuai ownership matrix.
- Next:
  - kumpulkan co-sign teknis lintas peran;
  - lengkapi target resmi `CEM-EVAL-205`.

### 2026-07-29 — `CEM-EVAL-208` — Tabel input target per plant

- Perubahan:
  - menambahkan editor target berbentuk tabel untuk admin/manager dengan field batas, warning band, unit, effective dates, specification reference/revision, dan approval status;
  - memberi label plant pada selector produk serta membatasi pilihan ke scope plant user;
  - memakai contract provider-neutral `getTargets`/`saveTargets` untuk persistence ke `cement_evaluation_targets`;
  - menambahkan loader draft intake Tonasa 5 tanpa menyalin target ke Tonasa 2/3 atau Tonasa 4;
  - mencatat bahwa angka resmi baru mencakup Tonasa 5 dan metadata mandatory CEM-EVAL-205 masih belum lengkap.
- File:
  - `components/cementEvaluation/CementTargetConfigDialog.tsx` dibuat;
  - `pages/CementEvaluationPage.tsx`, `tests/cementEvaluation/uiContract.test.ts`, `docs/cement-evaluation.md`, `docs/cement-evaluation-schema-review.md`, `SYSTEM_MAP.md`, dan dokumen ini diperbarui.
- Database/migration:
  - memakai schema lokal `cement_evaluation_targets` yang sudah tersedia; tidak membuat migration baru;
  - tidak ada target yang ditulis dan tidak ada migration yang diterapkan ke staging/production.
- Verifikasi:
  - `npm test`: 41/41 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build`: lulus dengan warning dependency/legacy baseline;
  - browser QA memastikan landing page sehat dan route protected mengarah ke login; authenticated target-editor UAT masih pending karena tidak ada kredensial uji.
- Keputusan/blocker:
  - `DEC-023`: target memakai satu tabel dengan scope sample; plant diturunkan dari sample hierarchy;
  - target Tonasa 5 masih membutuhkan unit setting, effective period, specification reference/revision, dan approval action;
  - target resmi Tonasa 2/3 dan Tonasa 4, technical co-sign, serta remote-apply authorization belum tersedia.
- Next:
  - lengkapi CEM-EVAL-205 lintas plant;
  - jalankan authenticated UAT;
  - minta otorisasi eksplisit untuk named staging hanya setelah readiness gate terpenuhi.

### 2026-07-30 — `CEM-EVAL-209` — Perbaikan 403 target-save

- Perubahan:
  - mendiagnosis response 403 direct Supabase tanpa menurunkan keamanan RLS;
  - memperbaiki `AppLayout` agar persisted `userProfile` hanya dipakai bila ID-nya sama dengan `session.user.id`; profile/shift lintas akun dibuang dan dimuat ulang;
  - menambahkan preflight session, verified user, serta database role admin/manager pada direct Supabase target-save;
  - menambahkan pesan khusus untuk session expired, role tidak berwenang, dan Postgres `42501`.
- File:
  - `components/layout/AppLayout.tsx`;
  - `services/api/cementEvaluation.ts`;
  - `tests/cementEvaluation/providerContract.test.ts`;
  - `docs/cement-evaluation.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - connected remote telah memiliki 2 profile, 82 mapping, 0 target, grant lengkap, dan RLS aktif;
  - tidak ada migration baru, apply remote, perubahan policy, atau remote data write pada sesi diagnosis ini.
- Verifikasi:
  - Supabase MCP read-only memverifikasi policy target, table/function privilege, RLS status, role distribution, dan target count;
  - helper manager mengembalikan `true` untuk JWT representative manager pada diagnostic transaction;
  - `npm test`: 41/41 lulus;
  - global TypeScript check terfilter pada file yang disentuh: 0 error;
  - `npm run build`: lulus dengan warning dependency/legacy baseline.
- Keputusan/blocker:
  - `DEC-024`: UI profile harus terikat pada identity session; RLS tetap menjadi enforcement boundary;
  - retry dengan akun admin/manager dan identifikasi connected remote environment masih diperlukan.
- Next:
  - logout/login ulang, reload, lalu simpan satu target DRAFT;
  - bila gagal, catat pesan baru beserta kode error;
  - setelah berhasil, lanjutkan CEM-EVAL-205 dan authenticated UAT.

### 2026-07-30 — `CEM-EVAL-210` — Transactional RPC untuk target-save

- Perubahan:
  - mengonfirmasi retry direct PostgREST tetap menghasilkan `403/42501` pada profile admin yang benar;
  - mengganti direct Supabase target upsert dengan RPC transactional `save_cement_evaluation_targets(UUID, JSONB)`;
  - memindahkan role check dan approval attribution ke database, serta mencabut direct `INSERT/UPDATE/DELETE` target dari role `authenticated`;
  - mempertahankan RLS, trigger validation, dan audit tanpa pelonggaran policy;
  - menambahkan pesan client khusus bila RPC belum tersedia pada project remote.
- File:
  - `supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql`;
  - `services/api/cementEvaluation.ts`;
  - `tests/cementEvaluation/providerContract.test.ts`;
  - `tests/cementEvaluation/migrationContract.test.ts`;
  - `tests/cementEvaluation/runMigrationTest.ps1`;
  - `tests/cementEvaluation/sql/migrationPrerequisites.sql`;
  - `tests/cementEvaluation/sql/migrationAssertions.sql`;
  - `docs/cement-evaluation.md`, `docs/cement-evaluation-schema-review.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - migration CEM-EVAL-210 dibuat dan diuji **lokal saja**;
  - rollback comment mengembalikan DML target ke `authenticated` lalu menghapus fungsi RPC;
  - migration belum diterapkan ke project `hbdpqdqtmgvcefrlrgki`, tidak ada remote write, dan target remote tetap 0.
- Verifikasi:
  - `npm test`: 42/42 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - global TypeScript check terfilter pada file yang disentuh: 0 error; global exit 2 berasal dari baseline legacy di luar scope;
  - `npm run build`: lulus dengan warning dependency/legacy baseline;
  - disposable PostgreSQL 16 migration + assertions lulus: `profiles=2 maps=82 targets=2 audit=86`;
  - assertion RPC membuktikan admin berhasil, forged `approved_by` client diabaikan, analyst ditolak, direct authenticated DML dicabut, dan seluruh perubahan RPC di-rollback dari cluster uji.
- Keputusan/blocker:
  - `DEC-025` mengimplementasikan `SR-10` untuk target-save; profile/mapping RPC tetap menjadi follow-up;
  - error pada connected remote belum dapat selesai sampai migration RPC diterapkan dengan named-environment authorization, backup/restore point, rollback owner, dan review/co-sign yang berlaku.
- Next:
  - minta user mengklasifikasikan project sebagai staging/production dan memberikan otorisasi apply eksplisit;
  - setelah apply, jalankan smoke test RPC dan simpan satu target DRAFT sebelum melanjutkan CEM-EVAL-205/UAT.

### 2026-07-30 — `CEM-EVAL-210` — Otorisasi production diterima, apply menunggu autentikasi

- Perubahan:
  - mencatat otorisasi eksplisit M. Rizal M. untuk production project `hbdpqdqtmgvcefrlrgki`;
  - mencatat migration target, rollback owner M. Rizal M., restore-point label “versi sebelumnya”, dan reviewer description “QA/QC manager”;
  - membedakan otorisasi operasional tersebut dari named DBA/Application Owner technical co-sign yang masih pending.
- File:
  - `docs/cement-evaluation-schema-review.md`;
  - `cement_eval_implementation_plan.md`.
- Database/migration:
  - tidak ada DDL atau remote data write;
  - Supabase connector gagal refresh OAuth, linked CLI tidak memiliki access token, dan dashboard production belum login;
  - migration CEM-EVAL-210 tetap belum diterapkan dan target remote terakhir terverifikasi tetap 0.
- Verifikasi:
  - local link `supabase/.temp/project-ref` cocok dengan `hbdpqdqtmgvcefrlrgki`;
  - Supabase CLI 2.62.10 tersedia tetapi `migration list --linked` berhenti sebelum koneksi karena access token tidak tersedia;
  - dashboard mengarah ke halaman sign-in dengan return path project yang benar;
  - tidak ada preflight SQL yang dieksekusi karena autentikasi belum tersedia.
- Keputusan/blocker:
  - otorisasi production diterima;
  - restore point “versi sebelumnya” harus diverifikasi sebagai backup nyata sebelum DDL;
  - apply diblokir hanya oleh autentikasi Supabase dan preflight production.
- Next:
  - user login ke dashboard yang dibuka atau menyambungkan ulang Supabase connector, lalu memberi tahu bahwa login selesai;
  - jalankan preflight read-only, apply migration tunggal, dan smoke test rollback-only.

### 2026-07-30 — `CEM-EVAL-210` — Production preflight dan temuan tanpa backup

- Perubahan:
  - melanjutkan setelah user login dan memeriksa project overview, migration history, serta schema/grant target melalui SQL Editor;
  - merekam exact logical pre-change state sebagai rollback evidence;
  - menahan DDL karena label restore point “versi sebelumnya” tidak cocok dengan dashboard yang menampilkan “No backups”.
- File:
  - `docs/cement-evaluation-schema-review.md`;
  - `cement_eval_implementation_plan.md`.
- Database/migration:
  - tidak ada DDL atau remote data write;
  - RPC `save_cement_evaluation_targets(UUID, JSONB)` belum ada;
  - target count tetap 0 dan authenticated direct DML belum berubah;
  - CEM-EVAL-210 belum tercatat dalam migration history.
- Verifikasi:
  - project: `form_qc`, ref `hbdpqdqtmgvcefrlrgki`, `main Production`, status Healthy;
  - PostgreSQL 17.6, target RLS aktif, table owner `postgres`;
  - policy SELECT/INSERT/UPDATE/DELETE dan trigger audit/updated-at/unit-validation tersedia;
  - role `authenticated` mempunyai SELECT/INSERT/UPDATE/DELETE sebelum migration;
  - dashboard menampilkan `Last backup: No backups`;
  - Supabase connector tetap memerlukan OAuth ulang sehingga dashboard SQL Editor menjadi satu-satunya execution surface yang tersedia.
- Keputusan/blocker:
  - exact rollback dapat memulihkan state schema/privilege karena migration hanya membuat satu fungsi dan mencabut tiga grant, serta tidak memutasi target data;
  - risiko tanpa platform backup harus diterima eksplisit sebelum production DDL.
- Next:
  - user memilih membuat backup terlebih dahulu atau memberi waiver eksplisit untuk rollback-only;
  - jika waiver diberikan, apply dalam transaksi eksplisit dan jalankan smoke test rollback-only.

### 2026-07-30 — `CEM-EVAL-210` — Production apply dan smoke test selesai

- Perubahan:
  - mencatat waiver eksplisit M. Rizal M. untuk production apply tanpa platform backup dengan exact DDL rollback sebagai restore mechanism;
  - menerapkan transactional target RPC dan mencabut direct authenticated target DML;
  - memverifikasi postflight serta menjalankan admin/analyst/approval-attribution smoke test dalam transaksi rollback-only.
- File:
  - database candidate: `supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql`;
  - runtime client: `services/api/cementEvaluation.ts`;
  - documentation: `docs/cement-evaluation.md`, `docs/cement-evaluation-schema-review.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - applied production project `hbdpqdqtmgvcefrlrgki` pada 2026-07-30 11:29 WITA melalui Supabase Dashboard SQL Editor role `postgres`;
  - operator execution: Codex berdasarkan otorisasi M. Rizal M.; rollback owner: M. Rizal M.;
  - file SHA-256: `7a9f3df6ef24ed267e4e836efc6fb6a538ec0c6427a4a230aded3d445ff2bf6a`;
  - DDL dibungkus `BEGIN/COMMIT`; rollback tidak dijalankan karena postflight dan smoke test lulus;
  - migration tidak muncul pada `supabase_migrations` dashboard history karena execution surface adalah SQL Editor; future migration reconciliation wajib memperhitungkan manual apply ini;
  - tidak ada target permanen atau data QC/QA yang ditulis; target count final 0.
- Verifikasi:
  - postflight: RPC exists, security definer true, owner postgres, authenticated execute true, anon execute false;
  - privilege: authenticated SELECT true, INSERT/UPDATE/DELETE false, RLS tetap true;
  - smoke test final: `admin_rpc=passed`, `approval_attribution=passed`, `analyst_denied=passed`, `direct_dml_revoked=true`, `target_count_after_rollback=0`;
  - PostgREST schema cache direfresh dengan `NOTIFY pgrst, 'reload schema'` dan SQL Editor mengembalikan sukses;
  - existing Advisor finding `public.distinct_lab_results_units` dicatat sebagai isu terpisah, bukan regresi migration ini;
  - smoke attempt pertama gagal parse `42601` karena snippet SQL Editor tertumpuk; tidak ada statement pada batch tersebut yang dieksekusi. Rerun pada query baru bersih lulus.
- Keputusan/blocker:
  - `DEC-026`: risiko tanpa platform backup diterima untuk migration additive tanpa data mutation;
  - CEM-EVAL-210 selesai; frontend bundle/reload dan authenticated DRAFT UAT menjadi langkah berikutnya;
  - co-sign lintas peran dan profile/mapping RPC masih pending untuk menyelesaikan seluruh CEM-EVAL-201/SR-10.
- Next:
  - deploy/reload frontend terbaru dan pastikan network request memakai `/rest/v1/rpc/save_cement_evaluation_targets`;
  - simpan satu target DRAFT, verifikasi audit, lalu lanjutkan target resmi CEM-EVAL-205 per plant.

### 2026-07-30 — `CEM-EVAL-309` — Sinkronisasi profile auth dan diagnostic RLS read

- Perubahan:
  - menindaklanjuti verifikasi user bahwa request CM552 memakai UUID expected tetapi profile response tetap HTTP 200 `[]`;
  - memaksa bootstrap dan tombol Refresh membaca ulang profile database untuk session user, menghapus cache pada forced refresh, dan menolak identity mismatch;
  - mengubah kegagalan profile bootstrap menjadi guest fail-closed, bukan mempertahankan role/access rules stale;
  - menambahkan preflight direct Supabase read melalui `can_access_cement_evaluation_sample` serta error terpisah untuk RLS denial dan missing active/effective profile.
- File:
  - `services/api/auth.ts`;
  - `services/providers/rest/index.ts`;
  - `components/layout/AppLayout.tsx`;
  - `services/api/cementEvaluation.ts`;
  - `pages/CementEvaluationPage.tsx`;
  - `tests/cementEvaluation/providerContract.test.ts`;
  - `docs/cement-evaluation.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - tidak ada migration, perubahan policy/grant, atau remote data write;
  - RLS tetap enforcement boundary dan helper existing hanya dibaca melalui RPC.
- Verifikasi:
  - `npm test`: 42/42 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build`: lulus dengan warning dependency/legacy baseline.
  - browser tanpa session merender login; authenticated read verification tetap pending pada browser user.
- Keputusan/blocker:
  - `DEC-027`: authorization profile wajib berasal dari database/session identity dan empty akibat RLS tidak boleh tampil sebagai no-data;
  - authenticated browser masih harus memastikan apakah session aktual ditolak permission/scope atau active profile tidak ada pada project yang diminta.
- Next:
  - reload frontend, tekan Refresh pada CM552, lalu tindak lanjuti pesan eksplisit yang muncul;
  - setelah row tampil, verifikasi target DRAFT melalui RPC production.

### 2026-07-30 — `CEM-EVAL-211` — Repair collision helper RLS read

- Perubahan:
  - mereproduksi kegagalan pada browser terautentikasi: account `rizal` terbaca
    sebagai role `admin`, tetapi `can_access_cement_evaluation_sample` tetap
    mengembalikan `false`;
  - menemukan collision antara variabel PL/pgSQL `current_role` dan keyword
    PostgreSQL `CURRENT_ROLE`;
  - membuat migration function-only yang mengganti variabel menjadi
    `profile_role`, mempertahankan admin bypass, permission feature, plant scope,
    fail-closed malformed scope, serta grant execute yang terbatas;
  - menambah regression assertion khusus admin agar collision ini tidak kembali.
- File:
  - `supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql`;
  - `tests/cementEvaluation/runMigrationTest.ps1`;
  - `tests/cementEvaluation/sql/migrationAssertions.sql`;
  - `tests/cementEvaluation/migrationContract.test.ts`;
  - `docs/cement-evaluation.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - migration baru hanya mengganti helper function dan grant-nya; tidak memutasi
    data QC, QA, profile, mapping, atau target;
  - SHA-256:
    `379A35130D72B3D79B6CDEE39CAC3107CA54995CBA1F6A71364A452D1580ECBE`;
  - production project `hbdpqdqtmgvcefrlrgki` belum berubah karena apply baru
    boleh dilakukan setelah otorisasi eksplisit.
- Verifikasi:
  - browser authenticated: profile `admin`, helper `false`, dan pesan RLS
    eksplisit tampil tanpa console error;
  - disposable PostgreSQL test awal gagal pada assertion admin dan membuktikan
    defect; setelah rename menjadi `profile_role`, seluruh migration assertion
    lulus dengan `profiles=2 maps=82 targets=2 audit=86`;
  - `npm test`: 43/43 lulus.
- Keputusan/blocker:
  - `DEC-028`: nama variabel helper tidak boleh memakai `current_role`;
  - production apply, postflight, dan authenticated browser smoke menunggu
    otorisasi named environment dari user.
- Next:
  - setelah otorisasi, lakukan preflight read-only, apply migration tunggal dalam
    transaksi eksplisit, postflight helper/grant, tekan **Refresh**, dan pastikan
    baris CM552 muncul;
  - bila postflight gagal, jalankan rollback function-only yang terdokumentasi
    pada migration.

### 2026-07-30 — `CEM-EVAL-211` — Production apply dan authenticated smoke selesai

- Perubahan:
  - mencatat otorisasi eksplisit user untuk project production
    `hbdpqdqtmgvcefrlrgki`, dengan M. Rizal M. sebagai rollback owner;
  - menjalankan preflight definition/owner/security-definer/grant;
  - menerapkan migration repair helper dalam explicit `BEGIN/COMMIT`;
  - menjalankan postflight function/grant/admin-access dan authenticated browser
    smoke pada CM552.
- File:
  - database candidate:
    `supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql`;
  - documentation: `docs/cement-evaluation.md`,
    `docs/cement-evaluation-schema-review.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - applied production pada 2026-07-30 19:44 WITA melalui Supabase Dashboard
    SQL Editor role `postgres`;
  - operator execution: Codex berdasarkan otorisasi user; rollback owner:
    M. Rizal M.;
  - SHA-256:
    `379a35130d72b3d79b6cdee39cac3107ca54995cba1f6a71364a452d1580ecbe`;
  - migration hanya mengganti satu helper function dan execute grants; tidak
    memutasi row data;
  - satu target KT3D DRAFT yang terlihat postflight dibuat pada 11:36 WITA,
    sebelum migration ini; target count postflight 1.
- Verifikasi:
  - preflight: collision present true, repair present false,
    authenticated execute true, anon execute true;
  - postflight: `SECURITY DEFINER=true`, owner `postgres`, collision false,
    repair true, authenticated execute true, anon execute false, admin helper
    true, active CM552 profile 1, mappings 82;
  - browser account `rizal`: CM552 tanggal 2026-07-23 sampai 2026-07-30 memuat
    8/8 row, error RLS hilang, Export Excel aktif;
  - apply attempt pertama gagal parse `42601` karena editor menyisipkan migration
    ke query preflight; PostgreSQL menolak seluruh batch sebelum transaksi/DDL.
    Rerun pada query kosong lulus.
- Keputusan/blocker:
  - `DEC-029`: function/grant-only production apply dengan exact rollback
    diterima dan selesai;
  - tidak ada blocker tersisa untuk read CM552; metadata target resmi, UAT lintas
    plant, co-sign teknis, dan profile/mapping RPC tetap pending.
- Next:
  - verifikasi audit/attribution target KT3D DRAFT existing tanpa membuat
    duplikat;
  - selesaikan target intake resmi dan UAT CM553/lintas plant.

### 2026-07-31 — `CEM-EVAL-205` / `CEM-EVAL-208` — Selector dan target editor lintas plant

- Perubahan:
  - mengganti dropdown gabungan dengan selector eksplisit Plant → Produk pada
    halaman Evaluasi Mutu Semen;
  - menambahkan selector Plant → Produk di dalam modal target agar admin/manager
    dapat menyiapkan target Tonasa 5, Tonasa 4, dan Tonasa 2/3 tanpa menutup
    modal;
  - membangun katalog produk dari hierarchy plant/unit/sub-unit/sample aktual;
  - membatasi katalog ke finished-cement sample berdasarkan nama `CM ...`,
    `PCC/OPC/PPC`, atau `cement/semen`, sehingga feeder `CL/GY/LS/TR/FA` tidak
    ikut muncul;
  - menjaga plant scope: plant tanpa akses terlihat disabled pada halaman dan
    tidak diberikan ke modal;
  - mengunci perpindahan plant/produk saat ada perubahan draft yang belum
    disimpan;
  - mempertahankan draft-loader hanya untuk Tonasa 5; Tonasa 4/Tonasa 2/3
    menampilkan empty-state dan larangan menyalin target lintas plant.
- File:
  - `pages/CementEvaluationPage.tsx`;
  - `components/cementEvaluation/CementTargetConfigDialog.tsx`;
  - `services/domain/cementEvaluation/productCatalog.ts`;
  - `services/domain/cementEvaluation/index.ts`;
  - `tests/cementEvaluation/productCatalog.test.ts`;
  - `tests/cementEvaluation/uiContract.test.ts`;
  - `docs/cement-evaluation.md`;
  - `docs/cement-evaluation-schema-review.md`;
  - `SYSTEM_MAP.md`;
  - dokumen ini.
- Database/migration:
  - tidak ada schema atau migration baru;
  - tidak ada remote database write;
  - tidak ada angka target Tonasa 4/Tonasa 2/3 yang dibuat atau disalin;
  - target resmi tetap menunggu dokumen spesifikasi terkendali dan authenticated
    approval action.
- Verifikasi:
  - `npm test`: 45/45 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build`: lulus dengan warning bundle/eval baseline;
  - authenticated browser QA pada `127.0.0.1:5173`: selector halaman memuat
    `TONASA 4`, `TONASA 5`, `TONASA 23`; produk hanya finished cement; modal
    berhasil berpindah Tonasa 4 → Tonasa 23 → Tonasa 5; draft-loader hanya pada
    Tonasa 5; console warning/error kosong.
- Keputusan/blocker:
  - selector memakai metadata aktual, bukan daftar UUID/hardcode plant;
  - `DEC-023` tetap berlaku: target scoped ke `cement_sample_id` dan tidak
    diwariskan lintas plant;
  - sample Tonasa 4/Tonasa 2/3 belum mempunyai active evaluation profile/mapping,
    sehingga halaman menampilkan diagnostic profile-missing walaupun target
    editor sudah dapat dibuka.
- Next:
  - verifikasi target KT3D DRAFT existing dan audit attribution;
  - terima/lengkapi target resmi beserta unit, periode efektif, reference/revision,
    dan approver;
  - finalisasi profile/mapping produk lintas plant sebelum UAT evaluasi.

### 2026-07-31 — CEM-EVAL-212 — Profile/mapping lintas plant dari konfigurasi aktual

- Perubahan:
  - menambahkan 10 profile evaluasi untuk CM419/420 Tonasa 4 serta
    CM2/CM3 Tonasa 2/3 melalui natural key hierarchy;
  - menurunkan mapping feeder dari `cement_report_conf.feeder_config` dan
    parameter QC/XRD dari metadata `parameters`, tanpa UUID produksi hardcode;
  - memakai `CL 4 XRD (D)` dan candidate D/D-1/D-2 untuk Tonasa 4;
  - mendukung profile Tonasa 2/3 tanpa XRD terdaftar melalui
    `xrd_lag_method = NONE`, nullable `xrd_sample_id`, dan state
    `NOT_APPLICABLE` yang tidak masuk denominator completeness;
  - menambah canonical alias clinker/fly-ash moisture serta test parity
    direct/server untuk profile tanpa XRD.
- File:
  - `supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql`;
  - `server/src/db/init.sql`;
  - `types/cementEvaluation.ts`;
  - `services/api/cementEvaluation.ts`;
  - `server/src/services/cementEvaluation.ts`;
  - `services/domain/cementEvaluation/buildEvaluationRows.ts`;
  - `services/domain/cementEvaluation/xrdLag.ts`;
  - `services/domain/cementEvaluation/insightRules.ts`;
  - `services/domain/cementEvaluation/canonicalParameters.ts`;
  - `server/src/services/cementEvaluationEngine.ts`;
  - `tests/cementEvaluation/*`;
  - `docs/cement-evaluation.md`;
  - `docs/cement-evaluation-schema-review.md`;
  - `SYSTEM_MAP.md`;
  - dokumen ini.
- Database/migration:
  - migration additive, fail-closed, dan idempotent terhadap profile natural key;
  - tidak menambah/menyalin target resmi;
  - SHA-256
    `4ad8e37bf98b2b57932745c958653b11a00fe6cbcd6587178ea90d7560a7ac94`;
  - status local-only; belum ada remote database write/apply.
- Verifikasi:
  - `npm test`: 49/49 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - `npm run build`: lulus dengan warning baseline;
  - disposable PostgreSQL 16: `profiles=12 maps=330 targets=2 audit=344`;
    dua target berasal dari fixture assertion, bukan migration;
  - audit browser terautentikasi pada `127.0.0.1:5173`: report CM419/420
    dan CM2/CM3 memakai feeder config aktual; sample config memperlihatkan
    `CL 4 XRD (D)` pada Tonasa 4 dan tidak ada sample XRD pada Tonasa 2/3.
  - final page inspection masih menunjukkan active-profile-missing untuk CM2,
    sesuai status migration yang belum diterapkan ke remote.
- Keputusan/blocker:
  - `DEC-030` diterapkan;
  - target resmi tetap independen dan masih menunggu spesifikasi terkendali;
  - remote apply memerlukan review, rollback readiness, dan otorisasi eksplisit.
- Next:
  - review/apply CEM-EVAL-212 setelah otorisasi remote terpisah;
  - jalankan postflight RLS/profile/mapping dan authenticated browser smoke
    CM419 serta CM2;
  - lengkapi target resmi Tonasa 5/4/2/3 sebelum UAT.

### 2026-07-31 — CEM-EVAL-212 — Production reconciliation dan remote apply

- Otorisasi:
  - user memberi otorisasi eksplisit untuk menerapkan migration ke Supabase;
  - target project dikonfirmasi pada dashboard sebagai `form_qc` branch `main`,
    project ref `hbdpqdqtmgvcefrlrgki`;
  - eksekusi dilakukan melalui SQL Editor role `postgres` oleh Codex.
- Reconciliation production:
  - preflight awal menemukan 10 produk valid, tetapi CM2 SPK/CM3 SPK memiliki
    `feeder_config=[]`; migration diperbaiki agar empty array valid dan tidak
    menghasilkan mapping feeder tebakan;
  - rollback-only dry-run berikutnya menemukan tujuh penggunaan H2O clinker
    yang valid pada report config tetapi belum mempunyai baris metadata
    `parameters`;
  - `DEC-031` menetapkan `feeder_config.paramCodes` sebagai sumber mapping
    feeder; metadata parameter tetap dipakai bila tersedia untuk name/unit/range,
    dengan fallback unit `%` khusus H2O;
  - fixture migration diselaraskan dengan empty SPK config dan missing clinker
    H2O metadata.
- File:
  - `supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql`;
  - `tests/cementEvaluation/sql/migrationPrerequisites.sql`;
  - `tests/cementEvaluation/migrationContract.test.ts`;
  - `docs/cement-evaluation.md`;
  - `docs/cement-evaluation-schema-review.md`;
  - `SYSTEM_MAP.md`;
  - dokumen ini.
- Verifikasi lokal:
  - `npm test`: 49/49 lulus;
  - `npm run typecheck:cement-evaluation`: lulus;
  - disposable PostgreSQL 16:
    `profiles=12 maps=318 targets=2 audit=332`;
  - SHA-256 final:
    `02040c4b9c7e2e702af9ff4f3f97cffa6d11328330dc94d281b1399fa3eef145`.
- Remote apply:
  - rollback-only dry-run final lulus dan mengembalikan state
    `profiles=2 maps=82 targets=5`;
  - migration diterapkan 2026-07-31 15:20 WITA dalam transaksi eksplisit
    `BEGIN/COMMIT`;
  - target count tetap 5; migration tidak mengubah target.
- Postflight:
  - total `profiles=12 maps=539 targets=5`;
  - 10 profile lintas plant aktif: Tonasa 4 candidate-XRD=4 dan Tonasa 2/3
    XRD NONE/null=6;
  - CM2 SPK/CM3 SPK memiliki nol feeder map sesuai report config;
  - XRD source constraint valid, `xrd_sample_id` nullable, dan RLS profile/map/
    target tetap aktif;
  - browser terautentikasi memuat 8/8 row CM2 MERDEKA, CM2 SPK, CM3 PCC, dan
    CM419 OPC; active-profile-missing hilang dan Export Excel aktif.
- Next:
  - audit 5 target production existing;
  - lengkapi target resmi Tonasa 5/4/2/3 beserta specification metadata dan
    authenticated approval;
  - jalankan UAT lintas produk termasuk behavior no-feeder SPK.

### 2026-08-03 — `CEM-EVAL-801` — PSD supporting source planning sync

- Product direction:
  - user meminta halaman PSD Analysis, tabel `psd_cements_analysis`, relasi ke
    sample existing, dan parameter PSD yang dapat dipilih pada combined cement
    evaluation;
  - `DEC-032` mencatat PSD sebagai supporting source; KT/Blaine/LOI dari file
    PSD tidak menggantikan QA/QC authority.
- Baseline:
  - workbook mempunyai 12 candidate product sheets, 9 non-empty, dan 103
    measurement rows pada scope A:BQ;
  - dua tanggal di luar Juni, empat alias Tonasa 23, unit, correction policy,
    aggregation, dan missing semantics masih memerlukan jawaban.
- File:
  - `task_psd_implementation.md`;
  - `SYSTEM_MAP.md`;
  - dokumen ini.
- Migration status:
  - tidak ada migration PSD yang dibuat atau diterapkan;
  - `psd_cements_analysis`, route, permission, provider, dan group PSD masih
    planned.
- Verifikasi:
  - review dokumentasi dan `git diff --check`;
  - tidak menjalankan runtime tests/build karena perubahan documentation-only.
- Next:
  - user mengisi open questions pada `task_psd_implementation.md`;
  - live Supabase read-only sample-resolution preflight;
  - mulai data contract/parser hanya setelah blocker diselesaikan.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD standalone contract sync

- User decisions now accepted:
  - `PCC SM` maps to SPK; OPC FM2/FM3 is a different, not-yet-registered sample;
  - two month typos use explicit correction manifests and double slash only
    changes normalized provenance;
  - missing PSD is optional for outcome, future daily aggregation is
    `MEAN`+count, and the combined default contains nine approved PSD metrics.
- Standalone PSD implementation:
  - `types/psdCementAnalysis.ts` defines the provider-neutral PSD and review
    contracts;
  - `services/domain/psdCementAnalysis/*` implements the 67-parameter catalog,
    fixed-range parser, validation, SHA-256, allowlist/corrections, and dry-run
    conflict manifest;
  - 13/13 focused PSD tests, 62/62 full tests, PSD typecheck, and production
    build pass; build warnings match the existing baseline categories.
- Cement Evaluation runtime status:
  - `types/cementEvaluation.ts`, repository, engine, UI, export, and insight
    remain unchanged; `CEM-EVAL-803`–`805` have not started;
  - units pending controlled specification stay `null` and cannot be seeded;
  - live sample-resolution is still blocked because Supabase MCP read-only was
    unavailable; no production CLI/secret fallback was used.
- Migration/remote status: no PSD migration, table, RPC, data upload, or remote
  mutation was created or applied.
- Next: obtain live mapping/unit evidence, then implement `CEM-EVAL-803` only
  after the standalone table/provider path exists.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD standalone persistence M2 sync

- Perubahan:
  - standalone PSD kini mempunyai migration additive untuk import batch dan
    analysis rows, typed core metrics, exact 42-bin payload, active-version
    uniqueness, dan explicit correction lineage;
  - RLS read scope, manager/admin commit authorization, audit, direct
    authenticated DML revocation, file idempotency, conflict guard, dan
    all-or-nothing commit diwujudkan pada transactional RPC;
  - `server/src/db/init.sql` disinkronkan untuk deployment REST/self-hosted;
  - contract dry-run/commit diperluas dengan existing record, supersedes, dan
    idempotent no-op evidence.
- File:
  - `types/psdCementAnalysis.ts`;
  - `services/domain/psdCementAnalysis/dryRunManifest.ts`;
  - `supabase/migrations/20260803160000_create_psd_cements_analysis.sql`;
  - `server/src/db/init.sql`;
  - `tests/psdCementAnalysis/*`;
  - `task_psd_implementation.md`, `SYSTEM_MAP.md`, dan dokumen ini.
- Database/migration:
  - migration dibuat dan diuji lokal saja; tidak ada remote apply, data upload,
    seed unit, atau perubahan object Evaluasi Mutu Semen;
  - Supabase CLI `2.62.10` tersedia dan dipakai untuk lint terhadap disposable
    database, tetapi standalone PostgreSQL tidak menyediakan extension
    `plpgsql_check`; executable PostgreSQL assertions menjadi bukti utama;
  - produksi tetap harus diinspeksi read-only melalui Supabase MCP sesuai
    kontrak repo sebelum proposal remote terpisah.
- Verifikasi:
  - 16/16 focused PSD contract tests dan PSD typecheck lulus;
  - full `npm test` 65/65 dan production build lulus; warning build hanya
    kategori dependency/eval/dynamic-import/chunk-size baseline;
  - disposable PostgreSQL 16 lulus forward migration, scoped RLS, authorized
    commit, identical-file no-op, direct-DML/analyst denial, atomic rollback,
    conflict/correction lineage, audit, dan schema rollback (`rollback=ok`);
  - satu direktori test sandbox lama di `.tmp/psd-eval-pg-d78af7c830984a24bb8f6597f2346e15`
    tidak dapat dibersihkan karena ACL Windows; rerun final memakai `C:\tmp` dan
    membersihkan instance disposable yang berhasil.
- Next:
  - lanjutkan standalone provider/API M3 tanpa remote mutation;
  - setelah Supabase MCP tersedia, jalankan exactly-one live sample preflight
    dan controlled-unit review sebelum memulai `CEM-EVAL-803`.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD standalone provider M3 sync

- Perubahan standalone PSD:
  - provider root kini mempunyai contract report/catalog/dry-run/commit;
  - REST mempunyai empat endpoint, scoped paginated repository, normalized
    manifest review, dan one-transaction PostgreSQL commit;
  - direct Supabase mempunyai session/permission/scope checks, RLS report read,
    existing-record comparison, dan commit melalui RPC M2;
  - katalog 67 parameter, query guard, response row, manifest hash,
    insert/skip/conflict, dan explicit supersede dibuktikan identik lintas
    provider.
- Dampak Evaluasi Mutu Semen:
  - `types/cementEvaluation.ts`, repository, engine, combined table, export,
    outcome, confidence, dan insight tidak diubah;
  - `CEM-EVAL-803`–`805` tetap belum dimulai dan tetap menunggu exactly-one
    live mapping serta controlled-unit evidence.
- File:
  - standalone provider/API/route/service dan tests sesuai changelog
    `PSD-301`–`PSD-304` pada `task_psd_implementation.md`;
  - `SYSTEM_MAP.md`, `task_psd_implementation.md`, dan dokumen ini.
- Database/migration:
  - migration M2 tetap lokal; tidak ada migration baru pada M3;
  - tidak ada remote query/apply/upload/seed atau perubahan data evaluasi.
- Verifikasi:
  - focused PSD 22/22 dan full suite 71/71 lulus;
  - PSD typecheck, server build, frontend production build, dan
    `git diff --check` lulus;
  - warning build tetap kategori baseline/non-blocking;
  - build final di `.tmp/codex-psd-m3-final` lulus, tetapi residue ignored
    tersebut tidak dapat dibersihkan karena Windows menolak akses ke `assets`.
- Next:
  - implement standalone PSD UI M4 lokal;
  - jalankan live sample preflight dan controlled-unit review ketika konektor/
    specification tersedia sebelum memulai `CEM-EVAL-803`.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD standalone UI M4 sync

- Perubahan standalone PSD:
  - permission `analysis.psd_analysis` default-off, guarded lazy route,
    navigation, breadcrumb, filter/query/pagination, grouped report, canonical
    picker, dan empat preset selesai lokal;
  - detail memuat mapping, provenance, correction lineage, validation issues,
    seluruh parameter, dan curve/table distribusi;
  - export membaca seluruh page yang cocok dengan filter serta hanya parameter
    visible; loading/empty/partial/access/config/freshness dan a11y states ada.
- Dampak Evaluasi Mutu Semen:
  - `types/cementEvaluation.ts`, repository, engine, combined table, outcome,
    confidence, insight, export, dan data remote tetap tidak berubah;
  - `CEM-EVAL-803`–`805` belum dimulai dan tetap menunggu exactly-one live
    mapping serta controlled-unit evidence.
- File:
  - standalone PSD page/components/UI model/tests sesuai changelog
    `PSD-401`–`PSD-408` pada `task_psd_implementation.md`;
  - `SYSTEM_MAP.md`, `task_psd_implementation.md`, dan dokumen ini.
- Database/migration:
  - migration PSD M2 tetap lokal dan tidak diubah pada M4;
  - tidak ada remote query/apply/upload/seed atau mutation database/evaluation.
- Verifikasi:
  - focused PSD `28/28` dan full suite `77/77` lulus;
  - focused PSD typecheck dan production frontend build lulus;
  - warning build tetap kategori baseline/non-blocking.
- Next:
  - jalankan live sample preflight dan controlled-unit review ketika konektor/
    specification tersedia;
  - baru mulai `CEM-EVAL-803` setelah prerequisite evidence tersebut lengkap.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD standalone M6 production sync

- Standalone PSD memperoleh admin/manager **Upload workbook** dengan local
  parse, live mapping, remote dry-run, per-sheet review, explicit approval, dan
  transactional provider/RPC commit.
- Workbook baseline aktual direkonsiliasi menjadi 103 row, 7 warning, 0 reject,
  dan 0 conflict. Sepuluh mapping live resolve exactly-one; OPC FM2/FM3 tetap
  unresolved/fail-closed dan kosong.
- Migration `20260803160000_create_psd_cements_analysis` diterapkan ke named
  production `hbdpqdqtmgvcefrlrgki` setelah preflight, rollback dry-run, dan
  explicit user authorization.
- Batch production `8ff6bcc3-b23c-4b4f-aaa4-209d3f098432` berisi 103 active
  row. Postflight hash/count/uniqueness/RLS/grant/RPC lulus; authenticated
  upload ulang menghasilkan 103 skip dan idempotent no-op.
- Dampak Evaluasi Mutu Semen:
  - tidak ada perubahan pada `types/cementEvaluation.ts`, repository, engine,
    combined table, target, outcome, insight, confidence, atau data QC/QA;
  - `CEM-EVAL-803`–`805` tetap belum dimulai dan menunggu controlled-unit
    evidence, bukan lagi live mapping.
- Dokumentasi operator standalone tersedia di `docs/psd-analysis.md`.
- File/migration/test lengkap dicatat pada changelog `PSD-601`–`PSD-606` di
  `task_psd_implementation.md`.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD July nullable-context sync

- Standalone PSD sekarang memodelkan context workbook C:I sebagai nullable
  evidence: blank menjadi warning/`null`, bukan zero atau failure; nonnumeric
  nonblank tetap error dan PSD J:BQ tetap required numeric.
- Workbook Juli direkonsiliasi read-only menjadi 70 row, 125 blank context
  cells, 10 mapping resolved, 69 insert-ready, dan satu REJECT karena source day
  berbeda dari suffix tanggal.
- Migration follow-up nullable/RPC dibuat serta lulus PostgreSQL disposable,
  tetapi belum diterapkan ke production; workbook Juli belum remote dry-run atau
  commit.
- Tidak ada perubahan pada evaluation types/repository/engine/UI/outcome/
  confidence/insight, target, atau data QC/QA.
- Verification: focused PSD 33/33, full suite 82/82, PSD typecheck, server
  build, frontend production build, dan disposable rollback `ok`.
- Next: process owner mengonfirmasi business date row mismatch; remote rollout
  standalone memerlukan review dan otorisasi explicit terpisah; M5 tetap
  menunggu controlled-unit evidence.

### 2026-08-03 — `CEM-EVAL-802` progress — PSD REJECT editor sync

- Standalone PSD menambahkan action **Perbaiki** untuk row REJECT. Koreksi hari,
  nama sample, atau parameter C:BQ disimpan sebagai overlay audit dan memicu
  parse/local/remote dry-run ulang tanpa memodifikasi workbook asli.
- Actual workbook Juli dengan overlay verifikasi source day `3→2` menghasilkan
  70 insert-ready, 0 reject, dan 0 conflict; pilihan business date final tetap
  milik process owner, bukan aplikasi.
- Migration nullable dilaporkan sudah diterapkan oleh user. Sesi ini tidak
  melakukan remote apply/postflight atau upload Juli.
- Tidak ada perubahan pada evaluation types, repository, engine, combined UI,
  target, outcome, confidence, insight, atau data QC/QA; `CEM-EVAL-803`–`805`
  tetap menunggu controlled-unit evidence.
- Verification standalone: focused parser/UI 9/9, full suite 84/84, PSD
  typecheck, server/frontend build, actual-workbook reconciliation, dan diff
  hygiene lulus.

### 2026-08-04 — `CEM-EVAL-803`–`CEM-EVAL-805` — PSD combined integration lokal

- Perubahan:
  - source contract/config menerima `PSD` dengan typed metrics/result sizes,
    effective date, aggregation method, unit nullable, dan source role cement;
  - provider REST dan Supabase membaca active PSD row per sample/date; engine
    menghasilkan group `psd`, catalog, daily mean/count, provenance, serta state
    applicable/missing/partial/complete;
  - combined UI mendapat PSD group, parameter multiselect, preset Proses,
    detail provenance, dan selected-parameter export;
  - data PSD tetap supporting-only, tidak masuk denominator completeness,
    tidak mengganti KT/QA/QC authority, dan missing tidak mengubah PASS/FAIL.
- File:
  - types, direct/server provider dan engine, combined page/export helper;
  - `supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql`;
  - `server/src/db/init.sql`, focused engine/migration/UI tests;
  - `SYSTEM_MAP.md`, `docs/cement-evaluation.md`, dan kedua SSOT.
- Database/migration:
  - 9 default mapping effective-dated mulai baseline 2026-06-01 untuk setiap
    active profile; unit Span/SSA/Uniformity tetap `null`;
  - RLS policy baru memakai `can_access_cement_evaluation_sample` dan hanya
    mengekspos row PSD `ACTIVE` untuk supporting read;
  - target serta data QC/QA tidak dimutasi;
  - migration dilaporkan user sudah diterapkan manual di Supabase; sesi ini
    belum menjalankan postflight remote.
  - SHA-256 migration:
    `b6e97644e163364c62a315d308b04f1724313acba9b1bcf8ac43e4e73a7a326f`.
- Verifikasi:
  - focused Cement Evaluation 52/52, full suite 88/88, kedua typecheck, server build, dan frontend
    production build lulus;
  - PostgreSQL disposable menjalankan seluruh SQL/assertion sampai
    `profiles=12 maps=426 targets=2 audit=440`; rerun final di `C:\tmp` exit 0
    dan membersihkan cluster disposable.
- Next:
  - jalankan postflight remote untuk checksum/reconciliation/RLS setelah akses
    inspeksi tersedia;
  - authenticated UAT combined evaluation lintas provider/plant dan verifikasi
    unit pending tampil tanpa label tebakan.

### 2026-08-10 — `CEM-EVAL-807` — Sinkronisasi PSD tabular entry

- Standalone input:
  - Configuration mempunyai PSD Data Entry 62 kolom dengan paste Excel dan
    load CSV/TSV/flat XLSX;
  - adapter mengubah flat source menjadi normalized PSD payload yang sama,
    memakai exact natural-product routing, context null/warning, dan existing
    all-or-nothing dry-run/commit boundary.
- Combined contract:
  - tidak ada source type/map/aggregation/target/outcome/completeness/insight
    baru; Cement Evaluation tetap membaca active committed PSD row dan memakai
    semantics optional `MEAN`+count yang sudah ada;
  - Record Number/Measurement Date Time flat source tidak menjadi QA/QC
    authority atau typed combined field.
- Schema:
  - migration `20260810100000_allow_tabular_psd_entry.sql` hanya memperluas
    check provenance source row 2–32767 tanpa memutasi PSD/QC/QA/target;
  - SHA-256
    `c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`;
  - migration executable-tested local dan belum diterapkan remote.
- Verification: full suite 93/93 termasuk PSD/Cement integration, focused PSD
  typecheck, server no-emit typecheck, production build terisolasi, actual
  August reference 8/8, disposable PostgreSQL rollback `ok`, serta local
  authenticated browser QA tanpa console warning/error.
- Next: apply/UAT tabular hanya setelah explicit authorization, kemudian tetap
  lanjutkan postflight/UAT combined M8 dan controlled-unit review.

### 2026-08-10 — `CEM-EVAL-808` — Dashboard PSD entry dan production ingest Agustus

- Standalone UI dipindahkan dari Configuration ke child Dashboard
  `/dashboard/input/psd`; navigation, route, dan page wrapper tetap
  admin/manager-only. Parser, provider, RPC, RLS, dan canonical record contract
  tidak berubah.
- Migration provenance `20260810100000_allow_tabular_psd_entry.sql` diterapkan
  manual ke production setelah preflight dan rollback-only dry-run. Constraint
  menjadi 2–32767, 173 active row existing tidak berubah, dan version belum
  tercatat pada Supabase migration history.
- Authenticated import batch `88a15c43-f594-42bb-9a69-075465306990` menambah
  8 active row Agustus, 0 supersede/reject/conflict, sehingga production menjadi
  181 active row dalam tiga batch. Dry-run ulang menghasilkan 8 skip dan report
  standalone menampilkan seluruh row baru.
- Dampak combined: tidak ada perubahan source type, effective mapping,
  aggregation, target, outcome, denominator completeness, confidence, insight,
  atau data QC/QA. Cement Evaluation tetap membaca active committed row yang
  sama dengan semantics PSD optional `MEAN`+count.
- File: route/navigation/Dashboard/page/component entry, permission helper,
  PSD UI contract/typecheck config, `SYSTEM_MAP.md`, `docs/psd-analysis.md`, dan
  kedua implementation plan.
- Verification: focused PSD UI/parser/migration 9/9, full suite 94/94, focused
  PSD typecheck, server TypeScript no-emit, production build, authenticated
  Dashboard/file/modal smoke, remote migration rollback/apply/postflight,
  import/idempotency, dan report smoke lulus. Warning build tetap baseline.
- Next: postflight/UAT combined M8 dan controlled-unit review.

### 2026-08-11 — `CEM-EVAL-810` — Authority konteks standalone PSD dari QA

- Tujuh konteks Quality Link standalone sekarang membaca `lab_results` dengan
  exact date + cement product dan mempertahankan raw workbook sebagai provenance.
- Tidak ada perubahan pada source type/map PSD combined, daily `MEAN`+count,
  target, outcome, denominator completeness, confidence, insight, atau data
  QC/QA remote.
- Provider Supabase/REST, pure hydration, null/non-finite handling, dan
  no-cross-product-fallback dilindungi test; 97/97 test, focused PSD typecheck,
  server TypeScript no-emit, production build, serta authenticated standalone
  browser UAT lulus tanpa console warning/error.
- Migration status: tidak ada migration atau remote mutation pada task ini.
- Next: postflight/UAT combined M8 dan controlled-unit review.

### 2026-08-11 — `CEM-EVAL-809` — Rekonsiliasi history migration PSD tabular

- Version `20260810100000` ditandai applied pada production
  `hbdpqdqtmgvcefrlrgki` tanpa menjalankan ulang migration DDL.
- Fail-closed preflight memverifikasi constraint provenance 2–32767 sebelum
  menulis history. Record menyimpan nama `allow_tabular_psd_entry` dan SHA-256
  `c10525a28146afd85e17986aa93ecfd01caf65fc9c1322c7b64fbd2ccf515447`.
- Postflight mempertahankan 181 row analisis dan constraint yang sama. Tidak ada
  perubahan pada combined source type, mapping, target, outcome, completeness,
  confidence, insight, atau data QC/QA.
- Next: postflight/UAT combined M8 dan controlled-unit review.

### 2026-11-27 — `CEM-EVAL-310` — Konsistensi sesi dan akses data

- `App.tsx`, `stores/authStore.ts`, `router.tsx`, layout dan login desktop/mobile menyinkronkan profile dengan sesi. Query cache dibersihkan saat identitas berubah. Profil lama dari penyimpanan diabaikan saat hidrasi.
- `services/supabaseSession.ts`, Supabase client/provider, service Evaluasi dan PSD, serta kedua halaman terkait memakai verifikasi sesi untuk membedakan sesi hilang, penolakan izin, dan gangguan sementara. HTTP client REST hanya menginvalidasi bearer yang masih aktif. Komparasi QA–QC dan Executive Report memakai HTTP client REST yang sama.
- Suite regresi dan build frontend kedua mode provider lulus. Smoke UI browser tertunda karena browser lokal tidak tersedia untuk sesi ini.
- Migration database untuk P1 tidak diperlukan. Implementasi berada di workspace lokal.

### 2026-11-27 — `CEM-EVAL-310` — Verifikasi browser lokal

- Chromium menguji aplikasi Vite di `http://localhost:5173` dengan profil terisolasi dan respons Supabase sintetis. Profil admin tersimpan tanpa sesi diarahkan ke login. Akun admin fixture dapat membuka Evaluasi Mutu Semen, PSD Analysis, dan Tabular Data.
- Sesi yang dicabut mengarahkan desktop dan mobile ke halaman login masing-masing tanpa reload. Akses ulang URL privat tetap diarahkan ke login. Uji desktop terpisah mengonfirmasi respons 401 Data API memicu pemeriksaan sesi dan redirect. Auth 503 sementara mempertahankan halaman laporan.
- Uji browser Supabase nyata dan rollout produksi masih terbuka. Sesi ini mencatat bukti browser tanpa perubahan kode, schema, atau migration.

### 2026-11-27 — `CEM-EVAL-310` — Verifikasi desktop dengan akun Supabase produksi

- Frontend lokal `localhost:5173` menunjuk proyek Supabase produksi `hbdpqdqtmgvcefrlrgki`. Sesi admin yang sudah aktif memuat tabel Evaluasi Mutu Semen, PSD Analysis, dan Tabular Data. Refresh Evaluasi Mutu kembali menampilkan data.
- Logout Supabase dengan `scope: 'local'` mengakhiri sesi browser uji. Laporan yang sedang terbuka berpindah ke login tanpa reload. Pembukaan langsung URL privat Evaluasi Mutu setelah logout juga diarahkan ke login.
- Bukti ini mencakup desktop dengan sesi admin produksi. Verifikasi mobile dan respons 401/503 berasal dari fixture sintetis. UI yang diuji berjalan pada source lokal. Pengujian hanya mengakhiri sesi autentikasi browser uji dan membaca data QC.

### 2026-11-27 — `CEM-EVAL-311` — Navigasi Ventriloc

- File terkait mencakup `components/Sidebar.tsx`, `components/sidebar/SidebarNavItem.tsx`, `components/sidebar/SidebarNavSection.tsx`, `components/sidebar/SidebarPlantTree.tsx`, `components/layout/AppLayout.tsx`, `components/layout/Breadcrumb.tsx`, `components/layout/Navigation.css`, `pages/Dashboard.tsx`, dan `docs/design/UI-IMPLEMENTATION-PLAN.md`.
- Status migration adalah tidak diperlukan untuk perubahan navigasi.
- Build Vite lulus. Suite 524 lulus dan satu dilewati. Lima skenario browser sintetis lulus dengan empat peran. Uji menyasar perilaku menu dan breadcrumb. Verifikasi produksi untuk perubahan ini belum dijalankan.

### 2026-11-27 — `CEM-EVAL-312` — Ventriloc untuk Evaluasi Mutu

- File terkait mencakup `pages/CementEvaluationPage.tsx`, `pages/Dashboard.tsx`, `components/dashboard/Analysis.css`, dan `docs/design/UI-IMPLEMENTATION-PLAN.md`.
- Status migration adalah tidak diperlukan untuk perubahan tampilan.
- Chrome memuat tabel Evaluasi Mutu dengan fixture pada 1440 px terang dan 320 px gelap. Uji ponsel mencakup perpindahan ke kolom metrik melalui gulir internal. Typecheck Evaluasi Mutu dan PSD, build Vite, serta regresi 524 lulus dan satu dilewati. UAT produksi untuk perubahan tampilan masih terbuka.

### 2026-11-27 — `CEM-EVAL-313` — Pembaruan dependensi keamanan

- Memperbarui `package.json`, `package-lock.json`, `server/package.json`, dan `server/package-lock.json`. Dependensi kunci mencakup jsPDF 4.2.1, Seroval 1.8.2, ECharts 6.1.0, Lodash 4.18.1, Express 4.22.3, dan proxy-addr 2.0.8.
- `npm audit --omit=dev` berubah dari 19 ke 8 temuan frontend dan 5 ke 0 temuan server. Glide Data Grid dan ExcelJS dipertahankan pada versi mayor saat ini. Sisa advisori moderat terkait minimatch pada Linaria dan UUID pada ExcelJS.
- Instalasi bersih terisolasi, 525 tes, build frontend, smoke PDF/XLSX, serialisasi Seroval, routing TanStack, dan routing/JSON Express lulus. Build server workspace masih terhambat TS1343 pada `import.meta` di migrator lokal dan Edge probe Smart Assistant sebagaimana audit sebelumnya.
- Migration database tidak diperlukan. Pembaruan ini berada di workspace lokal.

### 2026-11-29 — Scope baca QC pada staging self-hosted

- Overlay `deploy/supabase-self-hosted/qc-plant-scope.staging.sql` membatasi akses plant pada `analysis_records`, salah satu sumber provider Evaluasi Mutu. Perubahan SQL diterapkan pada staging lokal saja, dengan rollback teruji.
- Matriks PostgreSQL 151 kasus, smoke PostgREST, dan 52 tes Evaluasi Mutu lulus. Belum dilakukan UAT halaman Evaluasi Mutu dengan akun staging berizin.

### 2026-11-29 — Kandidat scope unit dan sub-unit self-hosted

- File deployment meliputi `qc-granular-scope.staging.sql`, `qc-granular-scope.staging.rollback.sql` dan `rehearsal/qc_granular_scope_smoke.sql`. `SYSTEM_MAP.md` dan runbook migrasi mencatat jalur pembacaan sumber QC bersama.
- Kandidat dan rollback diuji dalam transaksi PostgreSQL yang dibatalkan. Matriks 68 granular dan 151 plant lulus. Paket Evaluasi Mutu dan input QC lulus 56 tes. Tidak ada migration granular yang diterapkan permanen.
- `DEC-044` menetapkan scope hierarki tersebut untuk dependensi `analysis_records`. Role dengan cakupan lebih sempit perlu memverifikasi kelengkapan sumber semen, feeder, dan XRD sebelum akses LAN. UAT halaman belum dijalankan.

### 2026-11-29 — Aktivasi scope granular pada staging self-hosted

- Overlay `deploy/supabase-self-hosted/qc-granular-scope.staging.sql` diterapkan ke `form-qc-staging-db` pukul 13.17 WITA. Rollback `qc-granular-scope.staging.rollback.sql` telah diuji sebelum apply. Rencana migrasi, runbook dan `SYSTEM_MAP.md` mencatat status penerapan.
- Verifikasi setelah commit lulus 68/68 kasus granular, 151/151 kasus plant, dan 56/56 tes fokus Evaluasi Mutu serta input QC. Koneksi baru mengonfirmasi fungsi scope unit dan sub-unit serta trigger kategori aktif. Profil staging tetap berjumlah 38 setelah rollback fixture.
- `DEC-045` mencatat penerapan staging. UAT halaman dengan grant akun operasional masih terbuka.
