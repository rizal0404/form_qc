# Panduan Publish Aplikasi ke Google Cloud Platform (GCP)

Dokumen ini berisi langkah-langkah untuk memindahkan aplikasi Anda dari status **"Testing"** ke **"In Production"** di Google Cloud Console. Langkah ini **WAJIB** dilakukan agar Google Refresh Token tidak kedaluwarsa setiap 7 hari.

## Tahap 1: Persiapan Domain & Legal

Aplikasi ini sudah diperbarui dengan:
1.  **Halaman Privacy Policy**: Dapat diakses di `https://domain-anda.com/#privacy`
2.  **Halaman Terms of Service**: Dapat diakses di `https://domain-anda.com/#terms`

> [!IMPORTANT]
> Pastikan Anda memiliki akses ke **Google Search Console** untuk domain aplikasi Anda (misal: `laphar.rzl.my.id`). Google akan meminta verifikasi kepemilikan domain.

---

## Tahap 2: Pengaturan di Google Cloud Console

1.  Buka [Google Cloud Console](https://console.cloud.google.com/) dan pilih proyek Anda.
2.  Buka menu **APIs & Services > OAuth consent screen**.

### 1. Edit App Registration
*   Klik **EDIT APP**.
*   **App Information**: Masukkan Nama Aplikasi, User Support Email, dan Logo (opsional).
*   **App Domain**:
    *   **Application Homepage**: Masukkan URL domain Anda (misal: `https://laphar.rzl.my.id`).
    *   **Privacy Policy Link**: Masukkan `https://laphar.rzl.my.id/#privacy`.
    *   **Terms of Service Link**: Masukkan `https://laphar.rzl.my.id/#terms`.
*   **Authorized Domains**: Tambahkan domain utama Anda (misal: `rzl.my.id`).
*   **Developer Contact Information**: Masukkan email Anda.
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
