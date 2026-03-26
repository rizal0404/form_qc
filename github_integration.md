# 🚀 GitHub Integration & Vercel Rollout Guide

Panduan ini berisi langkah-langkah untuk melakukan commit, push, dan manajemen deployment di Vercel dengan aman.

---

## 🛡️ 1. Keamanan & Data Sensitif
Sebelum melakukan push, pastikan data sensitif (seperti API Key, password, database URL) tidak ikut ter-push ke repository publik.

### ✅ Langkah Pencegahan:
- **Cek `.gitignore`**: Pastikan file seperti `.env`, `.env.local`, dan `.env.production` sudah terdaftar. (Sudah dilakukan di update terakhir).
- **Gunakan Vercel Environment Variables**: Jangan menyimpan rahasia di dalam kode. Input semua API Key melalui dashboard Vercel (**Settings > Environment Variables**).
- **Hapus File Besar**: File binary atau tarball (`*.tar`, `*.zip`) sebaiknya tidak di-push ke GitHub untuk menjaga ukuran repo tetap ringan.

---

## 📤 2. Langkah Commit & Push
Ikuti urutan perintah berikut di terminal:

```powershell
# 1. Cek status file (pastikan tidak ada file sensitif yang "untracked")
git status

# 2. Tambahkan perubahan ke staging area
git add .

# 3. Commit dengan pesan yang jelas
git commit -m "feat: [deskripsi perubahan singkat]"

# 4. Push ke branch utama (biasanya main atau master)
git push origin main
```

> [!TIP]
> Jika Anda ragu file apa saja yang akan ter-push, jalankan `git status` berulang kali untuk memastikan staging area sudah bersih dari file yang tidak diinginkan.

---

## 🔄 3. Rollout & Rollback di Vercel
Jika terjadi error setelah deployment otomatis di Vercel, jangan panik. Anda bisa kembali ke versi sebelumnya dengan cepat.

### ⏪ Cara Rollback (Dashboard Vercel):
1. Buka dashboard/proyek Anda di [Vercel](https://vercel.com).
2. Pilih tab **Deployments**.
3. Cari deployment terakhir yang **berhasil (Ready)** sebelum error terjadi.
4. Klik ikon **titik tiga (...)** di sebelah kanan deployment tersebut.
5. Pilih **Instant Rollback**.
6. Konfirmasi. Vercel akan langsung mengarahkan traffic ke versi stabil tersebut.

### 🛠️ Cara Rollback via Git (Manual):
Jika Anda ingin "membatalkan" commit yang salah di branch GitHub:
```powershell
# Kembali ke commit sebelumnya (menghapus perubahan terakhir)
git reset --hard HEAD~1

# Push paksa untuk mengupdate GitHub (HATI-HATI: rekan tim lain akan terpengaruh)
git push origin main --force
```

---

## 🆘 Apa yang harus dilakukan jika data sensitif terlanjur ter-push?
1. **Segera ubah (rotate)** API Key/password yang bocor tersebut.
2. Gunakan tools seperti [BFG Repo-Cleaner](https://rtyley.github.io/bfg-repo-cleaner/) atau `git filter-repo` untuk membersihkan history Git.
3. Hubungi admin GitHub jika diperlukan.

> [!IMPORTANT]
> Selalu lakukan review kode sebelum menjalankan `git commit`.
