# Dokumentasi QAF Report (Quality Assurance Factor)

Dokumen ini menjelaskan alur kerja dan mekanisme perhitungan yang ada di dalam komponen `QAFReportTab.tsx` dan struktur data terkait laporan _Quality Assurance Factor_ (QAF).

## 1. Pendahuluan
Laporan QAF adalah alat ukur yang digunakan untuk menilai seberapa baik kualitas produksi (berdasarkan sampel dan parameternya) dibandingkan dengan target kualitas sasaran pada tingkat **Unit Kerja** (_Business Unit_). Data disajikan dalam bentuk rekapitulasi bulanan hingga YTD (_Year-To-Date_).

## 2. Struktur Data dan Hierarki
Laporan QAF menggunakan hierarki pengelolaan data sebagai berikut:
- **Plant**: Lokasi pabrik secara keseluruhan.
- **Unit Kerja (Business Unit)**: Pengelompokkan area atau unit kerja target (Misal: RKC 4, Raw Mill, CM 23). Tiap Unit Kerja memiliki **Target QAF** masing-masing.
- **Sampel**: Titik sampel laboratorium yang direlasikan ke Unit Kerja. Masing-masing sampel memiliki metrik realisasi Produksi (Tonase).
- **Attribute / Parameter**: Metrik pengecekan sampel (misal: Kadar Air, Residu, SiO2) yang mempunyai ambang batas kelulusan standar mutu (`min_value` dan `max_value`) untuk evaluasi.

---

## 3. Mekanisme Perhitungan (Formula)

Berdasarkan definisi interaksi antar komponen dalam kode, perhitungan QAF dilangsungkan secara bertingkat dari lapisan spesifik (Parameter) hingga rekapitulasi level atas (Unit Kerja).

### 3.1. QAF Attribute (Level Parameter)
Nilai persentase keberhasilan setiap parameter sampel dalam memenuhi batas spesifikasi target bulanan.
> **QAF Attribute (%)** = `(Total Uji Parameter yang Sesuai Spesifikasi / Total Keseluruhan Uji Parameter) * 100`

### 3.2. Sub-Total QAF (Level Sampel)
Merupakan tingkat kualitas rata-rata penyusun satu jenis sampel secara agregat.
> **Sub-Total QAF (%)** = `Rata-rata dari nilai semua "QAF Attribute" pada sampel tersebut`
*(Contoh: Jika sampel Semen Portland mempunyai 4 Attribute Target, maka nilai Sub-Total adalah agregasi dari jumlah nilai keempat persentase QAF tersebut dibagi 4).*

### 3.3. QAF Proporsional (Level Unit Kerja)
Nilai persentase QAF akhir untuk suatu Unit Kerja yang dikalkulasi secara proporsional (_weighted average_) dengan mengutamakan sampel yang memiliki realisasi volume Produksi (Tonase) lebih dominan:

> **QAF Proporsional Bulan-n (%)** = 
`Σ (Sub-Total QAF Sampel-A * Tonase Bulan-n Sampel-A)` 
`----------------------------------------------------`
`    Σ (Tonase Keseluruhan Sampel dalam Unit Kerja)    `

*(Sistem menimbang bahwa nilai QAF dari sampel pabrik yang tonase produksinya ribuan ton per bulan akan mengontrol lebih banyak sentimen persentase pada Unit Kerja dibandingkan area lab dengan tonase kecil).*

### 3.4. Fulfillment (Tingkat Pencapaian)
Mengukur seberapa besar QAF aktual (Proporsional) telah mencapai target baku mutu yang dijaminkan (komitmen).
> **Fulfillment (%)** = `(QAF Proporsional aktual / Target QAF Unit Kerja) * 100`

Indikator warna UI (`getFulfillmentColor` & `getQafColor`):
- **Hijau (≥ 100%)**: Pencapaian maksimal, _Full-fulfillment_, QAF tercapai.
- **Kuning (90% - 99%)**: Terdikotomi di batas krusial target mutu.
- **Merah (< 90%)**: Gagal atau *Under-performance* target.

### 3.5. Year-to-Date (YTD)
Setiap parameter, sampel total, QAF proporsional, dan pemenuhan (fulfillment) menyertakan kalkulasi sepanjang tahun (_Year-To-Date / YTD_).
- Nilai **YTD Tonnage** adalah akumulasi berlanjut beban produksi tahunan.
- Nilai **YTD QAF/Fulfillment** divalidasi kembali menggunakan formula berbobot berdasar penjumlahan rata-rata proporsional secara penuh hingga periode aktual bulan tersebut pada tahun berjalan.

---

## 4. Cara Kerja Komponen `QAFReportTab.tsx`

`QAFReportTab.tsx` di sisi Frontend berperan sebagai antarmuka komprehensif yang menampilkan struktur Laporan QAF.
Fitur utama dan state management yang digunakan adalah:

### A. Pengambilan Data & Layer _Caching_ (View Tab)
Fungsi `fetchReport` (`api.qafReport?.getReport(year, plant_id)`) memanggil data laporan. Menariknya, fungsi ini menggunakan lapis **_Caching_ Backend** agar tidak memberatkan server saat merekonstruksi hitungan proporsional ribuan hasil uji dalam database di on-load halaman.
- Data disajikan dengan hierarki komponen `BusinessUnitSection`.
- View dapat di-tweak antara laporan tunggal ("Satu Plant") atau Agregasi Total Laporan ("Semua Plant").

### B. Kalkulasi Ulang Spesifik (Refresh & Recalculation)
Karena menggunakan metrik riwayat caching, apabila terdapat perubahan realita uji input terbaru di lapangan, pengguna dapat menggunakan tombol `RefreshCw`:
- Opsi `Refresh Bulan Ini`, `2 Bulan Terakhir`, atau `Seluruh Tahun (12 bulan)`. 
- Menjalankan endpoint Backend di `api.qafReport?.recalculateMonths(...)` untuk memaksa agregasi ulang pada rentang bulan spesifik. Hal ini sangat efisien secara sinkronasi data.

### C. Konfigurasi Modal (`QAFConfigModal`)
Modal _Settings_ independen berisi 3 pilar fungsional konfigurasi QAF:
1. **Tab Unit Kerja**: Menu form pengelolaan `BusinessUnits` (Penamaan unit, setting Target QAF patokan %, serta tombol Assign/Mapping Sampel mana saja yang berafiliasi mutlak pada unit tersebut). Ada fitur Pindah (_Move Unit_) guna mutasi unit antar Pabrik (Plant).
2. **Tab Attribute Target**: Mendefinisikan matriks spesifikasi setiap parameter (`min_value` & `max_value`) pada sampel. Berguna mendefinisikan "apa saja target yang akan digabung ke hitungan QAF?".
3. **Tab Tonase Produksi**: Form matriks kalender _spreadsheet style_ untuk entri data Tonase (volume produksi) masing-masing sampel bulan demi bulan. Penting sebagai kalkulator "Multiplier Bobot" pada hitungan QAF Proporsional.

### D. Export Excel (Report Generation)
Modul utilitas `handleExport` mempergunakan library `ExcelJS` untuk me-molding layout UI persis ke dalam format report *.xlsx* secara *Zero API dependency*. Semua baris hierarki (Level Parameter -> Tonase Mutu -> Sub Total -> Proporsional & Fulfillment bulanan/YTD) di-*stylize* _Background Fill_ warna, border, dan ditebalkan teksnya dalam file yang dihasilkan secara _in-browser_.
