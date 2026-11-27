# Peta frontend Form QC

Snapshot kode workspace pada 27 November 2026, branch `feat/local-postgres-migration`, HEAD `d2ecc5d3`. Peta mencakup perubahan lokal yang sedang dikerjakan. Gunakan [peta backend](form-qc-backend-map.md) untuk endpoint, hak akses server, dan pemilik data. Untuk status fitur, rujuk [Evaluasi Mutu Semen](../cement_eval_implementation_plan.md), [PSD](../task_psd_implementation.md), dan [RBAC](../rbac_implementation_plan.md).

## Struktur dan batas kode

```mermaid
flowchart TD
    A["index.tsx → App.tsx"] --> B["QueryClient, theme, toast, bootstrap sesi"]
    B --> C["TanStack Router → AppLayout atau Mobile"]
    C --> D["Pages → komponen fitur"]
    D --> E["Hooks, state UI, dan aturan domain"]
    E --> F["ApiProvider"]
    F --> G["Adapter REST → Express"]
    F --> H["Adapter Supabase → Data API, RPC, Edge"]
    D -. "Jalur legacy yang perlu diinventarisasi" .-> I["Service spesifik atau Supabase langsung"]
```

| Lapisan | File yang diperiksa saat refactor | Tanggung jawab |
|---|---|---|
| Bootstrap | [index.tsx](../index.tsx), [App.tsx](../App.tsx), [Vite](../vite.config.ts), [Vercel](../vercel.json) | Mount React, inisialisasi sesi sebelum router, sediakan satu QueryClient, tema, toast, dan SPA rewrite. Query default memakai stale time 5 menit, satu retry, tanpa refetch on focus. |
| Route dan shell | [router.tsx](../router.tsx), [AppLayout](../components/layout/AppLayout.tsx), [Sidebar](../components/Sidebar.tsx), [navigationConfig](../config/navigationConfig.ts) | Route tree, lazy page, layout, redirect, menu, dan breadcrumb. Uji URL langsung serta klik menu ketika guard diubah. |
| Halaman dan komponen | [pages](../pages), [dashboard](../components/dashboard), [reports](../components/reports), [mobile](../pages/mobile) | Halaman mengoordinasikan filter, data, dan workflow. Komponen merender tabel, chart, form, dialog, serta ekspor. Desktop dan mobile memiliki route serta komposisi sendiri. |
| State | [authStore](../stores/authStore.ts), [appStore](../stores/appStore.ts), [hooks](../hooks) | Zustand menyimpan state aplikasi dan konteks auth/shift. TanStack Query menangani data server pada hook yang memakainya. Beberapa screen legacy masih memakai efek dan state lokal untuk fetch. |
| Kontrak dan transport | [apiProvider](../services/apiProvider.ts), [ApiProvider](../services/providers/types.ts), [REST](../services/providers/rest/index.ts), [Supabase](../services/providers/supabase/index.ts) | `VITE_API_PROVIDER` memilih adapter saat build, dengan `rest` sebagai fallback. REST menerjemahkan metode ke HTTP. Supabase mendelegasikan ke service dalam `services/api`. |
| Aturan domain | [Evaluasi semen](../services/domain/cementEvaluation), [PSD](../services/domain/psdCementAnalysis), [waktu produksi](../services/timeUtils.ts), [kontrak Assistant](../shared/smartAssistant) | Fungsi kalkulasi, validasi, parsing, dan model hasil yang dapat diuji di luar UI. Sebagian fungsi diimpor backend sehingga perubahan kontrak bisa memengaruhi kedua runtime. |

## Route dan workflow per fitur

| Route | Alur dari UI ke data |
|---|---|
| `/`, `/login`, `/mobile/login`, `/mobile` | Landing dan login menangani masuk atau pemulihan yang didukung provider. Mobile punya dashboard, input, analisis, dan report sendiri, dengan pemeriksaan profil dan kesiapan shift. [Desktop login](../pages/Login.tsx) · [Mobile](../pages/mobile) |
| `/dashboard` | Ringkasan aktivitas QC dan kapasitas. Komponen mengambil KPI, hitungan record, dan statistik penyimpanan melalui beberapa service. Audit sumber dan satuan setiap KPI sebelum memindahkannya ke hook bersama. [Dashboard](../pages/Dashboard.tsx) · [MainDashboard](../components/dashboard/MainDashboard.tsx) |
| `/dashboard/input/hourly`, `/dashboard/input/daily` | Mode route memilih alur input, filter sampel, jadwal, dan record terbaru. `InputData` membuka editor, menyimpan melalui `api.records.save`, lalu memperbarui daftar. Validasi dan penyimpanan adalah tindakan terpisah. [InputData](../components/dashboard/InputData.tsx) · [Service validasi](../services/api/validation.ts) |
| `/dashboard/input/psd`, `/dashboard/analysis/psd-analysis` | Entry memuat metadata plant/sampel, menormalkan input, menampilkan hasil dry-run, lalu commit. Report memakai query katalog dan hasil terfilter dengan detail provenance serta Quality Link QA. [PSD Data Entry](../pages/PsdDataEntryPage.tsx) · [PSD Analysis](../pages/PsdAnalysisPage.tsx) · [Parser](../services/domain/psdCementAnalysis) |
| `/dashboard/analysis/cement-evaluation` | Pilihan plant, produk, dan periode membentuk query evaluasi. Halaman menampilkan outcome, QC, QA, feeder, XRD, PSD pendukung, target, evidence, dan ekspor. Konfigurasi target memiliki alur sendiri. [Halaman evaluasi](../pages/CementEvaluationPage.tsx) |
| `/dashboard/analysis/*` lainnya | Trends, Histogram, Komparasi QA–QC, Executive Summary, Browser Sampel, Abnormalitas, dan Coating Behavior. Router memilih tab atau halaman khusus. Telusuri setiap pemanggil data karena jalur legacy dan adapter masih berdampingan. [Route analisis](../router.tsx#L245) · [Komparasi QA–QC](../services/api/labComparison.ts) |
| `/reports`, `/reports/{moisture,cement-quality,clinker-qaf,qisi,qaf}` | Satu halaman report dengan variasi tab. Filter plant/unit/sampel, periode, shift, dan agregasi menentukan request serta kolom ekspor. [Report](../pages/Report.tsx) · [Komponen report](../components/reports) |
| `/offline-entry` | Metadata melewati `ApiProvider`, tetapi penulisan record QC memakai REST langsung. UI mencoba cek duplikat dan update per ID. Dua route itu belum terdaftar pada router record. Error dalam blok cek/simpan memicu fallback `POST /records`, termasuk bila POST sebelumnya memberi hasil yang tidak pasti. Uji impor ulang slot sampel/waktu yang sama dan hitungan sukses/gagal. [Offline Entry](../pages/OfflineData.tsx#L429) · [Records REST](../server/src/routes/records.ts#L22) |
| `/data-qa` | Workbook QA ditujukan ke `lab_results`. UI mengambil token REST dan mengirim hingga 1.000 baris per batch ke `/api/import-labhar` pada origin halaman. UI memakai kontrak Edge `rows → ok, inserted_or_updated`, sementara handler Express workspace memakai `records → message, count`. Request yang mencapai handler ditolak dengan 400 karena field wajib berbeda. Mengubah request saja masih membuat UI menilai respons sukses sebagai gagal. [Data QA](../pages/DataQA.tsx#L174) · [Handler REST](../server/src/routes/domains.ts#L2178) · [Kontrak Edge](../supabase/functions/import-labhar/index.ts) |
| `/sampel-kontrol` | Konfigurasi tipe, parameter, dan true value memberi konteks input harian, hasil, dan control chart. Rumus saat ini dievaluasi pada form dan chart. [Halaman](../pages/SampelKontrolPage.tsx) · [Form](../components/SampelKontrol/InputData/DailyEntryForm.tsx#L226) · [Chart](../components/SampelKontrol/Visualization/ControlChart.tsx#L95) |
| `/ncqr/incidents`, `/ncqr/config` | Daftar dan detail insiden mengalir ke respons atau verifikasi. Konfigurasi mengelola aturan, parameter, dan assignment. [Insiden](../pages/NcqrIncidentPage.tsx) · [Konfigurasi](../components/ncqr/NcqrConfigPage.tsx) |
| `/config` | Master organisasi dan parameter, aturan akses, setting waktu, konfigurasi laporan, serta backup/restore. Route memeriksa role. Visibilitas tab dan izin operasi memakai pemeriksaan tersendiri. [Configuration](../pages/Configuration.tsx) · [PermissionService](../services/permissions.ts) |
| `/smart-assistant`, `/smart-assistant/config` | Chat, history, evidence, pengaturan, dan probe berjalan lewat gateway. UI mengikat akses pada identitas sesi serta scope dan membuang hasil lama ketika otorisasi berubah. Status ketersediaan berasal dari gateway. [Chat](../pages/SmartAssistantPage.tsx) · [Config](../pages/SmartAssistantConfigPage.tsx) · [Gate](../services/domain/smartAssistant.ts) |

## Autentikasi dan state sesi

1. **Bootstrap dan login.** `App.AuthGuard` memverifikasi sesi serta memuat profil sebelum router membuka halaman privat. Listener root memproses event auth, pemulihan password, serta token Google Sheets. Layout desktop dan mobile merender halaman setelah profil cocok dengan identitas sesi. [App](../App.tsx) · [AppLayout](../components/layout/AppLayout.tsx) · [Auth Supabase](../services/api/auth.ts) · [Auth REST](../services/providers/rest/index.ts#L29)
2. **Identitas dan profil.** Store mengambil role dari profil akun aktif dan hanya menyimpan konteks shift. Kehilangan sesi atau pergantian akun membersihkan profil dan cache query, lalu halaman privat mengarahkan pengguna ke login jika sesi berakhir. Error Supabase sementara dapat dicoba ulang. REST 401 menginvalidasi bearer dari request jika bearer tersebut masih aktif. [Store](../stores/authStore.ts) · [Verifikasi Supabase](../services/supabaseSession.ts) · [REST HTTP client](../services/providers/rest/httpClient.ts)
3. **Konteks shift.** Pemeriksaan shift menentukan operator dan periode input yang berlaku. Rekam sesi, shift kedaluwarsa, pemilihan shift, dan key kompatibilitas `cemlab_operator` atau `cemlab_shift` perlu diuji saat memindahkan state. Perhitungan hari produksi perlu tetap memakai setting waktu aplikasi. [Auto logout shift](../hooks/useShiftAutoLogout.ts) · [InputData](../components/dashboard/InputData.tsx) · [Waktu produksi](../services/timeUtils.ts)
4. **Perubahan akses.** Uji reload, deep link, expired token, logout, pergantian akun, dan perubahan scope selama request berjalan. Jadikan data query bergantung pada identitas/scope yang relevan dan fence hasil request lama ketika akun berubah. Catat perilaku desktop dan mobile dalam tes yang sama agar guard keduanya konsisten.

## RBAC frontend

| Keputusan | Perilaku di workspace |
|---|---|
| Feature level | `PermissionService` memberi admin `full`. Role lain memakai `access_rules.permissions.features` bila ada, lalu default role. `canView`, `canEdit`, dan `canFull` membaca level `none/view/edit/full`. |
| Default role UI | Admin full. Manager umumnya view, report full. Operator default edit hourly dan analyst default edit daily. Guest default view report. Backend mengenal `viewer`, sementara tabel default frontend tidak memiliki entri khusus `viewer`. |
| Scope organisasi | Admin global pada guard generik. Role lain memakai `permissions.scope`, dengan fallback `plants` legacy untuk plant. Unit dan sub-unit kosong memakai perilaku fallback sendiri. Verifikasi kombinasi kosong, wildcard, assignment spesifik, dan lintas plant. |
| Menu, route, dan tindakan | `filterNavByPermissions` menyaring navigasi. Keenam route report masing-masing memeriksa `canView('report')` dan `canAccessReport(...)` di `beforeLoad`, termasuk bila pengguna membuka URL langsung. Izin report individual yang belum diisi memakai fallback allow. [Guard report](../router.tsx#L376) |
| Gate modul baru | Evaluasi Semen dan PSD Analysis memakai gate fitur analisis serta izin subfitur, default off untuk non-admin. PSD Input menerima admin/manager pada route, dengan scope/commit diperiksa lagi di backend. |
| Gate Smart Assistant | Manager atau Admin aktif, versi permission valid, grant dan scope eksplisit. UI konfigurasi juga memerlukan akses use. Keputusan ini memakai helper khusus dan pemeriksaan aktual tetap di gateway. |

Rujukan kode untuk matriks ini ada di [PermissionService](../services/permissions.ts), [kontrak profil](../types/users.ts), [router](../router.tsx), dan [gate Assistant](../services/domain/smartAssistant.ts). Matriks target pada [rencana RBAC](../rbac_implementation_plan.md) adalah arah perubahan. Bandingkan dengan peta backend sebelum memakai matriks UI sebagai spesifikasi izin.

## Urutan refactor frontend

Pada audit browser 27 November, tab sempat menampilkan ADMIN, Evaluasi Mutu melaporkan sesi tidak aktif, dan reload membuka login. Gejala ini teramati pada satu sesi. Diagnosis PSD membutuhkan pengujian ulang memakai sesi aktif serta plant/sampel yang diketahui. Uji perpindahan akun dan kedaluwarsa sesi sebelum menyimpulkan ada kesalahan mapping data atau kebocoran akses.

Pada mode REST, halaman lupa password menampilkan pesan sukses setelah request diterima. Handler server saat ini memberi respons generik dan mengarahkan pemulihan lokal ke administrator. Pengiriman email pemulihan baru dapat dinilai berhasil dengan bukti pengiriman untuk provider terkait. [Login](../pages/Login.tsx#L169) · [Handler REST](../server/src/routes/auth.ts#L326)

1. **Pulihkan baseline build.** Selesaikan kontrak impor `restFetch` di Executive Report dan verifikasi build kedua mode provider. Gunakan satu smoke test untuk route utama Vercel dan konfigurasi REST. [Pemanggil saat ini](../services/api/executiveReport.ts#L2) · [Ekspor HTTP client](../services/providers/rest/httpClient.ts)
2. **Satukan lifecycle sesi.** Tetapkan satu jalur transisi sesi dan profil, serta satu kontrak reset cache yang dipakai desktop dan mobile. Pertahankan callback, pemulihan password, dan konteks shift untuk provider yang mendukungnya.
3. **Uji matriks route, menu, dan aksi.** Cocokkan feature, subfitur, scope, dan peran dengan policy backend. Uji URL langsung, tombol edit/export, dan akses dua plant sebelum merapikan fallback legacy.
4. **Pisahkan fetch, domain, dan tampilan per fitur.** Mulai dari record QC atau report tabular. Migrasikan per workflow, dengan input/output dan hasil ekspor lama sebagai kontrak. Inventarisasi impor langsung dari `services/api` atau `supabaseClient`, termasuk layanan yang masih dipakai adapter REST. Ganti kalkulasi rumus Sampel Kontrol dengan evaluator aritmetika terbatas setelah fixture rumus yang valid tersedia.
5. **Jaga integritas data analisis.** Uji jam changeover, nol versus nilai kosong, status validasi, paginasi, maturity QA, grain evaluasi, dan data PSD yang opsional. Gunakan [tes Evaluasi Semen](../tests/cementEvaluation), [tes PSD](../tests/psdCementAnalysis), dan [tes Assistant](../tests/smartAssistant) sebagai titik awal.
