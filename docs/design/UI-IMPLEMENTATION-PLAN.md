# Rencana Desain UI CemLab QC

**Tanggal** 27 November 2026 · **Status** Ringkasan Dasbor, navigasi, Input Data Hourly/Daily, dan Laporan Data Mutu Ventriloc diverifikasi lokal

**Tujuan**  
Membantu operator, analis, dan QA/QC membaca hasil, mengenali kondisi yang perlu diperiksa, dan melanjutkan pekerjaan dari konteks plant, shift, atau periode yang tepat.

**Pendekatan**  
Gunakan gaya editorial data Ventriloc untuk pilot `/dashboard`, mulai dari `MainDashboard`. Petakan token referensi ke CSS yang hanya berlaku di area pilot, lalu uji pola yang sama pada navigasi, formulir, tabel, dan grafik. Urutan ini memberi satu halaman utuh untuk menilai keterbacaan sebelum perubahan masuk ke alur input dan validasi.

**Stack**  
React 19, Vite, TypeScript, Tailwind CSS 3, TanStack Router, ECharts, dan Glide Data Grid.

**Rujukan**  
Empat ekspor asli tersedia di folder ini. [Pedoman visual](DESIGN.md), [CSS Variables](variables.css), [Tailwind v4](theme.css), [Design Tokens](tokens.json), [Ventriloc di Refero](https://styles.refero.design/style/f99aca3e-5289-4595-a7cc-77a72052f4b8), [peta aplikasi](../../SYSTEM_MAP.md).

## Arah desain

CemLab QC adalah ruang kerja operasional. Dalam satu pandangan, pengguna perlu tahu cakupan dan periode data, apakah data tersedia, dan tindakan apa yang bisa mereka ambil sesuai perannya. Konteks plant dan shift tampil pada alur yang memakainya. Gunakan judul tipis, bidang datar, dan aksen hangat dari Ventriloc. Pertahankan struktur navigasi CemLab QC dan tampilkan grafik atau tabel yang menjawab pekerjaan QC di tempat yang paling relevan.

| Elemen | Usulan untuk CemLab QC |
| --- | --- |
| Permukaan | Canvas White `#ffffff`, panel Ash `#efefef`, permukaan sekunder Fog `#f5f5f5`, dan sesekali Ivory `#ebe6dd`. Mist `#e8e8e8` untuk pemisah dekoratif. Gunakan batas kontrol yang lebih kontras bila garis diperlukan untuk mengenali input. |
| Tipografi | Manrope 400 yang sudah dimuat aplikasi untuk judul 28 px pada layar sempit dan 32 px pada desktop, dengan tracking `-0.02em`. Inter 14–16 px untuk teks, label dan kontrol. Gunakan `tabular-nums` untuk KPI dan kolom numerik. |
| Bentuk | Tombol utama Graphite dengan teks putih dan radius 0. Tombol sekunder bergaris. Gunakan potongan sudut `6px 0 0` pada panel sorotan, radius 8 px untuk panel umum, dan 20 px untuk widget grafik. Bentuk pil cocok untuk indikator dan pilihan ringkas. |
| Aksen dan status | Ember `#ff682c` untuk aksen dekoratif kecil. Gunakan turunan `#ae3c10` untuk garis atau teks aksen yang membawa informasi pada permukaan terang. Pakai Graphite atau Steel untuk teks bantuan. Status QC memakai label dan ikon yang dapat dibedakan tanpa warna. |
| Grafik | Tampilkan nama seri, unit, periode, dan status data. Bedakan aktual, proyeksi, dan batas lewat label serta bentuk garis. Gunakan Graphite untuk seri utama dan turunan Ember atau Brass untuk seri sekunder sesuai kontras terhadap permukaan. |
| Kepadatan | Mulai dengan padding konten 16 px pada ponsel dan 24 px pada desktop. Gunakan jeda 20–24 px antarpanel. Lebar konten Dashboard sekitar 1200 px. Laporan lebar memakai ruang yang tersedia, dengan scroll horizontal di area tabel. |
| Tema | Siapkan pemetaan terang dan gelap untuk area pilot. Sambungkan ke mode `light`, `dark`, dan `system` di `ThemeProvider`. Gunakan alias `--qc-*` pada root pilot dan hormati preferensi aksen aplikasi untuk kontrol yang memang dikendalikan preferensi itu. |

Pada Canvas White, Slate `#828282` memiliki kontras **3,84:1** dan Ember `#ff682c` **2,89:1**. Turunan Ember `#ae3c10` mencapai **6,08:1** pada putih, **5,29:1** pada Ash, dan **4,89:1** pada Ivory. Gunakan angka warna tersebut sebagai acuan awal dan cek kembali setiap pasangan aktual di mode terang dan gelap. [WCAG 2.2 — Kontras teks](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [Kontras nonteks](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).

## Pilot Dashboard

Urutan baca yang diusulkan untuk desktop.

```text
┌─────────────────────┬───────────────────────────────────────────────────────┐
│ Navigasi CemLab QC  │ Breadcrumb · Sesi dan shift                           │
│                     │                                                       │
│ Grup sesuai izin    │ Ringkasan Dasbor                      Status layanan  │
│                     │                                                       │
│                     │ QAF Ekspor     QISI       Sampel Diproses           │
│                     │ Bulan ini      Bulan ini  Hari ini                    │
│                     │                                                       │
│                     │ Tren & Prognosa Penyimpanan │ Penyimpanan dan Arsip  │
│                     │ Periode · unit · aktual/proyeksi │ Estimasi kapasitas│
└─────────────────────┴───────────────────────────────────────────────────────┘
```

- Tempatkan tiga KPI yang sudah ada di awal. Tampilkan periode dan cakupan sesuai sumbernya. QAF dan QISI berasal dari agregat bulanan atas sampel klinker yang dapat diakses, sedangkan jumlah sampel berasal dari penghitung hari ini. Pemilih plant tersedia pada child route input. Tampilkan nol untuk respons nol yang valid, `—` untuk nilai kosong, dan placeholder berukuran tetap saat memuat.
- Tampilkan `Memuat` sebelum pemeriksaan selesai. Label `Aktif` atau `Tidak terhubung` mengikuti hasil untuk layanan yang benar-benar diperiksa. Gunakan status arsip dari respons `get-db-stats`, dengan `Status belum diketahui` ketika data status arsip belum tersedia.
- Tempatkan tren penyimpanan dan estimasi kapasitas setelah KPI. Bagian analisis berikutnya memakai tautan yang jelas hanya jika tujuan yang relevan tersedia untuk peran pengguna.
- Di ponsel, urutkan konteks sesi, judul dan status, KPI, lalu grafik dan kapasitas. Sidebar memakai drawer yang sudah ada. Di tablet, KPI boleh mengalir ke dua kolom saat label dan satuan mulai rapat.
- Pertahankan cakupan peran, sumber data, aturan hitung, dan perilaku ekspor melalui komponen dan store saat ini. Gunakan `variables.css` dan `tokens.json` untuk memetakan alias ke Tailwind v3. `theme.css` menjadi acuan nilai dan nama untuk ekspor v4.

## Tahapan implementasi

### 1. Baseline dan token

**Area** [index.css](../../index.css), [tailwind.config.js](../../tailwind.config.js), [ThemeProvider.tsx](../../components/ThemeProvider.tsx).

- [x] Rekam tampilan Dashboard saat ini di desktop, tablet, serta ponsel dengan fixture lokal, dalam mode terang dan gelap. Catat urutan, metrik, unit dan status yang muncul pada tiap skenario untuk pembanding.
- [x] Tambahkan alias yang dipakai pilot ke `index.css` di bawah `[data-qc-theme="refero"]` dan buat override `.dark` untuk selector yang sama. Pertahankan API `useTheme()` beserta penyimpanan preferensi yang ada.
- [x] Verifikasi nilai token pada computed styles, mode system mengikuti preferensi OS, dan halaman di luar scope pilot memakai styling semula. Jalankan `npm run build`.

### 2. Pilot Dashboard

**Area** [MainDashboard.tsx](../../components/dashboard/MainDashboard.tsx), [MainDashboard.css](../../components/dashboard/MainDashboard.css).

- [x] Terapkan scope tema pada root `MainDashboard`; gunakan susunan KPI, hierarki judul, dan panel penyimpanan dari sketsa. Pakai varian kelas statis atau CSS variables agar Tailwind v3 menyertakan kelas hasil build.
- [x] Petakan respons sukses, respons kosong dan kegagalan dari pemanggilan yang sudah ada ke state tampilan. Jalur REST penghitung sampel saat ini memberi angka nol pada kegagalan dan perlu menampilkan status gagal. Gunakan label dan pola garis untuk aktual, proyeksi dan batas. Pertahankan permintaan data, satuan, periode, izin dan sumber angka.
- [x] Verifikasi fixture bernilai `0`, termuat tanpa data, gagal, dan loading pada REST dan Supabase. Pastikan respons arsip dan koneksi utama bisa tampil berbeda. Cek ukuran 320, 390, 768, 1024 dan 1440 CSS px. Periksa label panjang, tooltip, legenda, serta kontras di kedua tema. Jalankan `npm test` dan `npm run build`.

### 3. Navigasi dan input utama

**Area** [AppLayout.tsx](../../components/layout/AppLayout.tsx), [Sidebar.tsx](../../components/Sidebar.tsx), [Dashboard.tsx](../../pages/Dashboard.tsx), [InputData.tsx](../../components/dashboard/InputData.tsx), [AnalysisModal.tsx](../../components/AnalysisModal.tsx).

- [x] Setelah Dashboard lulus review, terapkan gaya shell pada sidebar, breadcrumb, pemilih plant, dan ringkasan shift. Gunakan sumber navigasi, route guard, dan filter izin yang sudah ada.
- [x] Terapkan gaya kontrol ke Input Hourly dan Daily, lalu uji pemilihan slot, input unit dan nilai, validasi, simpan, kegagalan simpan, serta percobaan ulang. Pertahankan konteks dan nilai input ketika alur yang ada mengizinkannya.
- [ ] Bandingkan visibilitas menu pada akun fixture Operator, Analis, Manager, dan Admin. Uji deep link yang ditolak, pengaturan shift, keyboard sidebar dan fokus yang kembali setelah dialog ditutup. Sertakan smoke test `/mobile` karena memiliki layout sendiri.

### 4. Laporan, analisis, dan perluasan

**Area** [Report.tsx](../../pages/Report.tsx), [SpreadsheetView.tsx](../../components/dashboard/SpreadsheetView.tsx), [TrendsView.tsx](../../components/dashboard/TrendsView.tsx).

- [x] Terapkan shell Laporan bersama, filter, dan tabel rapat pada Laporan Data Mutu. Pertahankan satuan di tabel, pengurutan, dan format ekspor XLSX. Gunakan scroll internal pada tabel lebar.
- [x] Terapkan gaya Ventriloc pada subhalaman Moisture, Mutu Semen, QAF Clinker, QISI, dan QAF Report.
- [x] Terapkan pola filter, grafik, dan tabel Ventriloc pada sembilan halaman Analysis.
- [ ] Petakan alur lain menggunakan hasil pilot dan tracker domain masing-masing. Smart Assistant mengikuti tracker desainnya. Telaah acceptance modul sebelum membuat tiket UI dan gunakan dokumen pemilik sebagai acuan aturan dan statusnya. [Evaluasi Mutu Semen](../../cement_eval_implementation_plan.md), [PSD](../../task_psd_implementation.md), [Smart Assistant](../smart-assistant-redesign-plan.md).
- [x] Saat implementasi menyentuh Evaluasi Mutu Semen, ikuti kontrak dokumentasi repo. Sertakan fixture untuk `PENDING`, `OVERDUE_MISSING`, `NO_TARGET`, nol valid, coverage, dan akses lintas plant sesuai kontrak modul, lalu jalankan `npm run typecheck:cement-evaluation` dan tes domain terkait. Jalankan `npm run typecheck:psd-analysis` atau `npm run typecheck:smart-assistant-ui` pada gelombang modul terkait.

## Bukti verifikasi pilot — 27 November 2026

- Enam screenshot baseline dan 20 skenario Chrome dengan fixture REST/Supabase. Lebar 320, 390, 768, 1024 dan 1440 CSS px, kedua tema, perubahan tema sistem, nol valid, kosong, gagal, memuat, dan kegagalan sebagian diuji pada komponen Dashboard asli. Pemeriksaan mencakup tooltip, legenda lewat keyboard, tabel data grafik, dan target sentuh pada ponsel emulasi.
- Kontras aksen status terhadap latar Ivory mencapai 4,89:1 pada tema terang dan 6,78:1 pada tema gelap. Detektor Impeccable melaporkan nol temuan pada file pilot.
- Build Vite lulus. Suite `npm test` melaporkan 524 lulus, satu dilewati. TypeScript memberikan nol diagnostik pada Dashboard dan 78 diagnostik di luar Dashboard yang identik dengan baseline.
- Verifikasi menggunakan shell simulasi dan respons data sintetis. Pengujian akun serta data plant aktual masih terbuka. Pada saat verifikasi pilot, cakupan pengujian berfokus pada Ringkasan Dasbor.

## Bukti verifikasi navigasi — 27 November 2026

- Sidebar, breadcrumb, pemilih plant, dan konteks sesi memakai token Ventriloc. Pencarian bekerja pada menu yang lolos filter izin. Grup tanpa submenu yang dapat diakses disembunyikan.
- Tombol di layout privat membuka dialog navigasi ponsel. Escape mengembalikan fokus ke tombol. Pemilihan menu atau subunit menutup drawer. Mode ringkas desktop membuka kembali sidebar saat grup dipilih.
- Lima skenario Chrome dengan fixture Admin, Manager, Analis, dan Operator lulus pada lebar 320, 390, 768, 1280, dan 1440 px. Skenario memeriksa menu Evaluasi Mutu, penolakan grup tanpa akses, halaman aktif, pilihan plant, pemilihan subunit, dan tema.
- Build Vite dan suite regresi lulus dengan 524 tes lulus dan satu dilewati. TypeScript melaporkan 78 diagnostik yang sama dengan baseline.
- Uji browser memakai komponen navigasi dan izin yang asli dengan sesi, metadata, dan tujuan route sintetis. Guard URL privat dan sesi riil berada di luar uji ini. Perubahan formulir input tetap menunggu tahap berikutnya.

## Bukti verifikasi Input Data — 27 November 2026

- Ventriloc diterapkan pada toolbar, filter tanggal/shift, kartu slot, dan dialog analisis. Mode tabel tetap tersedia melalui toolbar. Status slot menggunakan teks serta ikon. Pesan validasi dan kegagalan simpan tampil di dialog.
- Empat skenario Chrome dengan komponen asli dan metadata sintetis lulus. Cakupan meliputi Hourly dan Daily pada lebar 320, 390, 768, dan 1440 px, mode terang dan gelap, pembukaan slot lewat keyboard, satuan parameter, penolakan nilai di luar batas, kegagalan simpan, percobaan ulang, nilai nol, Escape, dan pengembalian fokus.
- Build Vite lulus. Suite regresi mencatat 524 tes lulus dan satu dilewati. TypeScript mencatat 70 diagnostik lama, berkurang delapan dari baseline navigasi.
- Penyimpanan diuji dengan provider sintetis. Pengujian end-to-end dengan akun dan data plant aktual masih terbuka.

## Bukti verifikasi laporan tabular — 27 November 2026

- Header bersama Laporan memakai Ventriloc. Pada `/reports`, filter plant, unit, subunit, sampel dan periode, toolbar, serta tabel Glide memakai tema terang dan gelap. Sampel historis tetap dapat dipilih. Tabel menampilkan kondisi memuat, kosong, dan gagal secara berbeda.
- Empat skenario Chrome dengan data sintetis lulus pada lebar 320, 390, 768, dan 1440 px. Pemeriksaan mencakup rentang tanggal, pemilih kolom lewat keyboard, pengurutan waktu, scroll internal, kondisi gagal/kosong, serta unduhan XLSX yang mempertahankan header dan nilai nol.
- Build lulus. Suite regresi mencatat 524 lulus dan satu dilewati. TypeScript tetap melaporkan 70 diagnostik baseline.
- Uji browser menggunakan Glide dan generator XLSX asli dengan provider sintetis. Grafis dan isi laporan khusus dijadwalkan pada tahap lanjutan. Pengujian laporan dengan akun dan data produksi masih terbuka.

- Revisi setelah tinjauan pengguna. Header semua varian Laporan memakai breadcrumb ringkas. Judul yang berulang pada Moisture, Mutu Semen, QAF Clinker, QISI, dan tampilan mobile disembunyikan dari halaman. Judul QISI tetap tersedia pada hasil salin gambar. Filter laporan dipadatkan menjadi 30 px untuk desktop dan 36 px untuk layar sentuh. Tabel menggunakan ruang vertikal yang tersisa. Sorot target aktif sejak laporan dibuka dan masih dapat dinonaktifkan lewat tombolnya.
- Verifikasi revisi. Empat skenario Chrome tabular dengan data sintetis lulus pada 320–1440 px. Sorotan terlihat pada parameter dengan target fixture. Build Vite dan suite regresi lulus dengan 524 tes lulus dan satu dilewati. TypeScript menunjukkan 70 diagnostik baseline yang sama setelah posisi baris diabaikan.

## Bukti verifikasi subhalaman laporan — 27 November 2026

- Moisture, Mutu Semen (Cement Quality Report), QAF Clinker, QISI, dan QAF Report mengikuti toolbar ringkas dan tema terang/gelap Laporan. Tabel lebar tetap dapat digulir di panelnya. Grafik QISI memakai palet yang diselaraskan, dengan aturan ambang dan seri yang sama. Tombol Salin gambar ditempatkan di toolbar QISI.
- Sepuluh skenario Chrome dengan komponen asli dan provider sintetis lulus pada 320 px gelap dan 1440 px terang. Cakupan mencakup pemilihan bulan, mode Daily, pemilihan sampel dan grafik QISI, buka/tutup unit kerja QAF, scroll internal, serta unduhan XLSX Moisture, QAF Clinker, dan QAF Report.
- Hari Moisture tanpa pembacaan outlet kini tampil kosong. Pembacaan nol tetap ditampilkan. Build dan suite regresi lulus dengan 524 tes lulus serta satu dilewati. TypeScript melaporkan 69 diagnostik baseline tersisa, tanpa tambahan.
- Uji sesi dan data plant aktual serta validasi clipboard gambar QISI belum dijalankan.

## Bukti verifikasi Analysis — 27 November 2026

- Sembilan halaman Analysis berbagi breadcrumb dan navigasi yang mengikuti izin. Filter dan panel hasil memakai tema terang dan gelap. Tren mengelompokkan filter lokasi, periode, parameter, dan jenis grafik. Tabel Evaluasi Mutu Semen dan PSD menggunakan gulir internal. Pada 320 px, kolom tanggal tetap terlihat selama tabel digulir.
- Chrome dengan komponen asli dan provider sintetis memeriksa sembilan halaman pada 1440 px terang dan 320 px gelap. Skenario mencakup navigasi dan izin, grafik Tren, mode komparasi, periode kustom, serta gulir tabel berisi data sintetis pada Evaluasi Mutu dan PSD.
- Build Vite, typecheck fokus Evaluasi Mutu dan PSD, serta suite regresi lokal lulus dengan 524 tes lulus dan satu dilewati. TypeScript global masih mencatat 69 diagnostik baseline. Pengujian akun dan data plant aktual masih terbuka.

## Bukti verifikasi Configuration — 27 November 2026

- Empat belas bagian di `/config` menggunakan breadcrumb Ventriloc, navigasi berkelompok di desktop, dan pemilih bagian pada layar sempit. Formulir, tabel, dan pilihan aktif memakai token terang dan gelap.
- Structure menampilkan jumlah plant, unit, dan sampel aktif dari data konfigurasi. Pencarian hierarki mempertahankan cabang induk dari hasil yang cocok. Tabel sampel memakai gulir internal. Layar memuat dan kegagalan awal mempunyai status tersendiri serta tindakan untuk mencoba kembali.
- Chrome menjalankan 28 pemeriksaan bagian pada 1440 px terang dan 320 px gelap dengan komponen asli serta provider sintetis. Uji mencakup pemilihan bagian, pencarian tanpa hasil, membuka cabang dengan keyboard, penambahan sampel, percobaan memuat ulang setelah gagal, dan gulir tabel sampel.
- Build Vite lulus. Suite regresi mencatat 524 tes lulus dan satu dilewati. TypeScript global tetap mencatat 69 diagnostik baseline. Pengujian dengan akun dan data plant aktual masih terbuka.

## Kriteria penerimaan

| Bidang | Bukti saat implementasi |
| --- | --- |
| Alur utama | Operator dan analis dapat memilih plant/shift, membuka slot, memvalidasi input, lalu menyimpan sesuai izin. QA/QC dapat menemukan laporan, mengganti filter, serta mengekspor bila diizinkan. |
| Integritas tampilan | Nilai, satuan, zona waktu dan periode sesuai fixture. Nol, kosong, loading, error, dan stale tampil berbeda ketika state tersedia. Nama seri dan status bermakna dapat dibaca tanpa warna. |
| Aksesibilitas | Kontras WCAG AA minimum 4,5:1 untuk teks biasa, 3:1 untuk teks besar dan cue nonteks yang relevan. Fokus terlihat dan tidak tertutup. Dialog dapat ditutup dengan Escape dan mengembalikan fokus. Gunakan target sentuh 44 × 44 px untuk kontrol utama bila ruang memungkinkan. |
| Responsif | Navigasi, filter, dan dialog dapat digunakan pada 320 CSS px serta desktop dengan zoom sampai ekuivalen 320 CSS px. Tabel yang memerlukan dua dimensi memakai scroll pada kontainernya. Preset tema system dan preferensi reduced motion diuji. |
| Regresi | Perintah build dan tes lulus, diff screenshot ditinjau, izin setara dengan baseline, dan dokumen domain mencatat bukti bila cakupannya tersentuh. |

[WCAG 2.2 — Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [Ukuran target](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

Simpan setiap tahap sebagai perubahan yang dapat direview dan dikembalikan secara mandiri. Untuk pilot, pemulihan cukup mengembalikan perubahan kelas dan token yang memperkenalkan scope tema. Gunakan `SYSTEM_MAP.md` untuk perubahan arsitektur, route, service, tabel atau alur.

## Skill proyek

- Impeccable `4.11.1` dipasang di `.agents/skills/impeccable` dari commit `2fc5e1459efbbf06d92c7306517c286bf12490cf`. Gunakan prinsip Operate untuk UI kerja, lalu jalankan audit terhadap file pilot dan tinjau hasil render setelah implementasi. Buka `docs/design/DESIGN.md` secara eksplisit saat memakai skill. Pemeriksaan `context` menemukan implementasi Dashboard dan mencari dokumen konteks pada root proyek. [Sumber Impeccable](https://github.com/pbakaus/impeccable/tree/2fc5e1459efbbf06d92c7306517c286bf12490cf).
- Lima belas skill Superpowers tersedia di `.agents/skills` dari commit `22f0b463e7a5e579904dd6211a520321035526f7`. Gunakan `writing-plans` untuk merinci setiap tahap dan `verification-before-completion` saat mengumpulkan bukti. [Sumber Superpowers](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7).
