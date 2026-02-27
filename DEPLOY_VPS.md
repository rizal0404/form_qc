# 🚀 Panduan Deploy CemLab QC ke VPS

Panduan ini untuk deploy di VPS dengan spesifikasi: **1GB RAM / 25GB Storage / 1 CPU**.
Database tetap menggunakan **Supabase existing** (tidak di-host di VPS).

> **Catatan**: Deployment VPS ini adalah **alternatif** dari Vercel. Codebase tetap 100% kompatibel dengan Vercel.

---

## Prasyarat

- VPS dengan Ubuntu 22.04+ (atau Linux lainnya)
- Akses SSH ke VPS
- Docker & Docker Compose terinstall di VPS
- Git terinstall di VPS

---

## 1. Install Docker di VPS (Jika Belum)

```bash
# Login ke VPS sebagai root
ssh root@formqcst

# Install Docker
curl -fsSL https://get.docker.com | sh

# Install Docker Compose plugin
apt install docker-compose-plugin -y

# Tambahkan user cemlab ke group docker (agar bisa jalankan docker tanpa sudo)
usermod -aG docker cemlab

# Logout & login ulang agar group aktif
```

---

## 2. Clone & Setup

```bash
# Switch ke user cemlab
su - cemlab

# Pastikan Anda berada dalam folder formqc_supabase (folder kosong)
cd ~/formqc_supabase

# Clone repository. JANGAN LUPA TANDA TITIK (.) DI AKHIR PERINTAH!
git clone https://github.com/rizal0404/form_qc.git .

# Jika sudah ada, pull update terbaru
git pull origin main
```

---

## 3. Strategi Deployment (Pre-built Lokal)

Karena VPS ini memiliki RAM terbatas (1GB) dan aplikasi memiliki ribuan modul, melakukan `npm run build` di dalam VPS akan menyebabkan error **Out of Memory (OOM)**.

Oleh karena itu, kita menggunakan strategi **Pre-built Lokal**:
1. Lakukan build aplikasi di PC Lokal/Laptop Anda (yang memiliki RAM besar).
2. Push hasil build (folder `dist/`) ke GitHub.
3. VPS hanya melakukan pull dari GitHub dan menjalankan image Nginx ringan.

---

## 4. Langkah Update & Deploy (PENGGUNAAN RUTIN)

Setiap kali Anda selesai melakukan perubahan kode di PC Lokal, ikuti 2 tahap ini:

### TAHAP A: Di PC Lokal (Laptop Anda)
Buka terminal/PowerShell di folder proyek:

```bash
# 1. Pastikan config di .env.production sudah benar (SANGAT PENTING!)
# Pastikan VITE_API_PROVIDER=supabase jika Anda ingin menggunakan database Supabase
# Variabel VITE_* hanya dibaca saat proses build!

# 2. Build aplikasi untuk production
npm run build
# Pastikan tidak ada error dan muncul tulisan "built in ...s"

# 3. Commit dan push folder dist/ ke GitHub
git add dist/ .env.production
git commit -m "build: update frontend dan env untuk deploy"
git push origin main
```

### TAHAP B: Di VPS
Login ke VPS via SSH, lalu jalankan:

```bash
cd ~/formqc_supabase

# 1. Ambil update terbaru dari GitHub (termasuk folder dist/)
git pull origin main

# 2. Rebuild Nginx container dengan file statis terbaru
docker compose up -d --build

# 3. Verifikasi aplikasi berjalan
docker compose ps
```

Aplikasi akan berjalan di **http://IP_VPS:80**

---

## 6. Setup Domain & SSL (Opsional)

Jika ingin menggunakan domain custom dengan HTTPS:

### A. Install Certbot di Host (Bukan di Container)

```bash
# Sebagai root
apt install certbot -y

# Stop container sementara (certbot butuh port 80)
su - cemlab -c "cd ~/formqc_supabase && docker compose down"

# Generate SSL certificate
certbot certonly --standalone -d your-domain.com

# Start ulang container
su - cemlab -c "cd ~/formqc_supabase && docker compose up -d"
```

### B. Atau Gunakan Reverse Proxy

Jika VPS sudah punya Nginx/Caddy di host untuk aplikasi lain, tambahkan config:

```nginx
# /etc/nginx/sites-available/cemlab-qc
server {
    server_name formqc.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> Jika VPS sudah memiliki port 80 dipakai oleh Nginx host, ubah port mapping di `docker-compose.yml` dari `"80:80"` ke `"8080:80"`, lalu arahkan reverse proxy ke `127.0.0.1:8080`.

---

## 7. Monitoring & Maintenance

```bash
# Lihat status container
docker compose ps

# Lihat logs realtime
docker compose logs -f

# Cek penggunaan resource
docker stats cemlab-qc

# Restart container
docker compose restart

# Stop aplikasi
docker compose down

# Hapus image lama (bersihkan disk)
docker image prune -f
```

---

## 8. Troubleshooting

| Masalah | Solusi |
|---------|--------|
| Port 80 sudah dipakai | Ubah port di `docker-compose.yml`: `"8080:80"` |
| Build gagal (out of memory) | Tambah swap: `fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` |
| Halaman blank / 404 | Cek `docker compose logs web` untuk error |
| Supabase connection error | Pastikan `.env.production` benar dan VPS bisa akses internet |
| Disk penuh | Jalankan `docker system prune -a` untuk bersihkan |

---

## Estimasi Resource

| Komponen | RAM | Storage |
|----------|-----|---------|
| OS (Ubuntu minimal) | ~150MB | ~3GB |
| Docker Engine | ~50MB | ~500MB |
| CemLab QC Container (Nginx) | ~15MB | ~30MB |
| **Total** | **~215MB** | **~3.5GB** |
| **Sisa tersedia** | **~785MB** | **~21.5GB** |
