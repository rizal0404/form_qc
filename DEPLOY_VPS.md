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
# Titik (.) artinya clone ke folder saat ini, bukan membuat subfolder 'form_qc'
git clone https://github.com/rizal0404/form_qc.git .

# Atau jika sudah clone tapi salah folder, pindahkan isinya:
# mv ~/formqc_supabase/form_qc/* ~/formqc_supabase/ && rm -rf ~/formqc_supabase/form_qc

# Jika sudah ada, pull update terbaru
git pull origin main
```

---

## 3. Konfigurasi Environment

File `.env.production` sudah ada di repo. Pastikan isinya benar:

```bash
cat .env.production
```

Harus berisi:
```env
VITE_SUPABASE_URL=https://hbdpqdqtmgvcefrlrgki.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_tE5AP3T8HptQNFFQDWIPQg_goWWixtC
GEMINI_API_KEY=
```

> **Penting**: Variabel `VITE_*` di-inject saat **build time** oleh Vite, bukan runtime. Jadi `.env.production` harus ada **sebelum** build Docker.

---

## 4. Build & Run

```bash
cd ~/formqc_supabase

# Build dan jalankan (pertama kali, agak lama ~2-3 menit)
docker compose up -d --build

# Cek status
docker compose ps

# Cek logs
docker compose logs -f web
```

Aplikasi akan berjalan di **http://IP_VPS:80**

---

## 5. Update Aplikasi

Ketika ada perubahan di GitHub:

```bash
cd ~/formqc_supabase

# Pull perubahan terbaru
git pull origin main

# Rebuild dan restart
docker compose up -d --build

# Verifikasi
docker compose ps
```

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
