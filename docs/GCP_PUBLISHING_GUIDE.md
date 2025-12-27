# Panduan Publish Aplikasi ke Google Cloud Platform (GCP)

Dokumen ini berisi langkah-langkah untuk memindahkan aplikasi Anda dari status **"Testing"** ke **"In Production"** di Google Cloud Console. Langkah ini **WAJIB** dilakukan agar Google Refresh Token tidak kedaluwarsa setiap 7 hari.

## Tahap 1: Persiapan Domain & Legal

Aplikasi ini telah diperbarui untuk memenuhi persyaratan ketat Google:
1.  **Halaman Privacy Policy Baru**: Sekarang memiliki URL unik di `https://laphar.rzl.my.id/privacy.html` (Bukan lagi berupa hash `#privacy`).
2.  **Halaman Terms Baru**: Sekarang memiliki URL unik di `https://laphar.rzl.my.id/terms.html`.
3.  **Public Landing Page**: Halaman utama (`https://laphar.rzl.my.id/`) sekarang menunjukkan informasi aplikasi **tanpa harus login terlebih dahulu**.

> [!IMPORTANT]
> **Verifikasi Domain**: Anda wajib memverifikasi kepemilikan domain di [Google Search Console](https://search.google.com/search-console/about). Tanpa verifikasi ini, Google akan menolak token Anda.
> 1. Pilih jenis properti "Domain" atau "URL prefix".
> 2. Ikuti instruksi verifikasi (biasanya via DNS record atau mengunggah file HTML).

---

## Tahap 2: Pengaturan di Google Cloud Console

1.  Buka [Google Cloud Console](https://console.cloud.google.com/) dan pilih proyek Anda.
2.  Buka menu **APIs & Services > OAuth consent screen**.

### 1. Edit App Registration
*   **App Information**: 
    *   **App name**: Ubah nama aplikasi di GCP menjadi **CemLab QC** agar sama persis dengan yang tertulis di website. Google menolak jika nama di GCP ('form_qc') berbeda dengan di website.
*   **App Domain**:
    *   **Application Homepage**: Masukkan `https://laphar.rzl.my.id/`.
    *   **Privacy Policy Link**: Masukkan `https://laphar.rzl.my.id/privacy.html`.
    *   **Terms of Service Link**: Masukkan `https://laphar.rzl.my.id/terms.html`.
*   **Authorized Domains**: Pastikan `rzl.my.id` sudah terdaftar.
*   Klik **SAVE AND CONTINUE**.

### 2. Scopes
*   Pastikan scope berikut sudah ditambahkan:
    *   `.../auth/drive.file`
    *   `.../auth/spreadsheets`
*   Google akan menandai ini sebagai **Sensitive Scopes**.

---

## Tahap 3: Publish ke Production

1.  Kembali ke halaman dashboard **OAuth consent screen**.
2.  Di bagian **Publishing status**, klik tombol **PUBLISH APP**.
3.  Konfirmasi status menjadi **In Production**.

---

## Tahap 4: Proses Verifikasi (Penting!)

Karena aplikasi menggunakan scope "Sensitive" (Google Sheets & Drive), Google akan memberikan peringatan *"Unverified App"* jika belum diverifikasi secara manual.

### Langkah Verifikasi Manual:
1.  Klik **PREPARE FOR VERIFICATION** di halaman OAuth consent screen.
2.  **Video Demonstrasi**: Anda harus membuat video (bisa diunggah ke YouTube sebagai unlisted) yang menunjukkan:
    *   Proses login/OAuth consent screen (harus terlihat Client ID di URL bar).
    *   Cara kerja aplikasi saat mengekspor data ke Google Sheets.
3.  **Justifikasi Penggunaan Data**: Jelaskan bahwa data digunakan hanya untuk mempermudah pelaporan harian pabrik semen ke Google Sheets bagi tim manajemen.

> [!TIP]
> Proses verifikasi manual oleh tim Google biasanya memakan waktu 3-7 hari kerja. Selama proses ini, aplikasi tetap bisa digunakan, namun pengguna baru mungkin akan melihat peringatan "Google hasn't verified this app".

---

## Link Penting
- [Google Branding Guidelines](https://about.google/brand-resource-center/guidance/apis/)
- [Search Console (Verifikasi Domain)](https://search.google.com/search-console/about)
