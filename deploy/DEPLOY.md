# CemLab QC — Panduan Deploy ke VPS (Step-by-Step)

> Panduan lengkap untuk deploy aplikasi **CemLab QC** dari komputer lokal ke VPS menggunakan Docker.

---

## 📋 Prasyarat

| Item | Detail |
|------|--------|
| **VPS** | Minimal 1 vCPU, 1GB RAM, 25GB SSD, Debian 11/12 atau Ubuntu 22.04 |
| **Akses** | SSH root atau user dengan sudo |
| **Domain** | (Opsional) Domain yang sudah diset DNS A record ke IP VPS |
| **Repository** | Project sudah di-push ke GitHub |

---

## 🗺️ Arsitektur Deployment

```
┌─────────────────────────────────────────────────────┐
│  VPS (1GB RAM)                                      │
│                                                     │
│  ┌──────────┐   ┌──────────┐   ┌───────────────┐   │
│  │  Nginx   │──▶│  Express  │──▶│  PostgreSQL   │   │
│  │  (web)   │   │  (api)    │   │  (db)         │   │
│  │  :80/:443│   │  :3001    │   │  :5432        │   │
│  │  64MB    │   │  256MB    │   │  256MB        │   │
│  └──────────┘   └──────────┘   └───────────────┘   │
│       ▲                                             │
│       │  HTTP                                       │
│    [User]                                           │
└─────────────────────────────────────────────────────┘
```

| Service | Container | RAM Limit | Keterangan |
|---------|-----------|-----------|------------|
| PostgreSQL 16 | `cemlab-db` | 256MB | shared_buffers=64MB, max_conn=30 |
| Express API | `cemlab-api` | 256MB | Backend Node.js |
| Nginx | `cemlab-web` | 64MB | Static SPA + reverse proxy |
| **Total** | | **576MB** | Sisa ~400MB untuk OS |

---

## Fase 1: Persiapan VPS

### 1.1 — Login ke VPS

```bash
# Dari komputer lokal
ssh root@IP_VPS_ANDA

# Atau jika pakai SSH key
ssh -i ~/.ssh/id_rsa root@IP_VPS_ANDA
```

### 1.2 — Buat User Non-Root (Rekomendasi Keamanan)

```bash
# Buat user baru
adduser cemlab

# Beri akses sudo
usermod -aG sudo cemlab

# Pindah ke user baru
su - cemlab
```

### 1.3 — Update Sistem

```bash
sudo apt update && sudo apt upgrade -y
```

### 1.4 — Install Docker & Docker Compose

```bash
# Install Docker dengan script resmi
curl -fsSL https://get.docker.com | sh

# Tambahkan user ke group docker (agar tidak perlu sudo)
sudo usermod -aG docker $USER

# PENTING: Logout dan login ulang agar group aktif
exit
ssh cemlab@IP_VPS_ANDA

# Verifikasi instalasi
docker --version
docker compose version
```

> [!IMPORTANT]
> Anda **harus logout dan login ulang** setelah menambahkan user ke group docker. Jika tidak, command `docker` akan error permission denied.

### 1.5 — Install Tools Pendukung

```bash
sudo apt install -y git nano htop curl
```

### 1.6 — Konfigurasi Firewall (UFW)

```bash
# Aktifkan firewall
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS (jika pakai SSL)
sudo ufw enable

# Verifikasi
sudo ufw status
```

### 1.7 — Setup Swap (Penting untuk VPS 1GB RAM)

```bash
# Cek apakah sudah ada swap
sudo swapon --show

# Jika belum ada, buat swap 1GB
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile

# Buat permanen (tetap aktif setelah reboot)
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Tuning swap (lebih sedikit swap = lebih baik)
echo 'vm.swappiness=10' | sudo tee -a /etc/sysctl.conf
sudo sysctl -p

# Verifikasi
free -h
```

> [!TIP]
> Swap sangat penting untuk VPS 1GB RAM. Tanpa swap, Docker build bisa gagal karena kehabisan memory (OOM Kill).

---

## Fase 2: Upload Project ke VPS

### Opsi A: Clone dari GitHub (Rekomendasi)

```bash
# Login ke VPS
ssh cemlab@IP_VPS_ANDA

# Clone repository
cd /home/cemlab
git clone https://github.com/USERNAME/REPO_NAME.git cemlab
cd cemlab

# Verifikasi file penting
ls -la docker-compose.yml Dockerfile server/Dockerfile deploy/nginx.conf
```

> [!NOTE]
> Jika repo private, gunakan HTTPS + Personal Access Token:
> ```bash
> git clone https://<TOKEN>@github.com/USERNAME/REPO_NAME.git cemlab
> ```

### Opsi B: Upload Manual via SCP

```bash
# Dari KOMPUTER LOKAL (bukan di VPS)
# Compress dulu untuk upload lebih cepat
tar --exclude='node_modules' --exclude='.git' --exclude='dist' \
    -czf cemlab.tar.gz -C /path/to form_qc_lokal

# Upload ke VPS
scp cemlab.tar.gz cemlab@IP_VPS_ANDA:/home/cemlab/

# Login ke VPS dan extract
ssh cemlab@IP_VPS_ANDA
cd /home/cemlab
tar -xzf cemlab.tar.gz
mv form_qc_lokal cemlab
rm cemlab.tar.gz
```

---

## Fase 3: Konfigurasi Environment

### 3.1 — Buat File `.env`

```bash
cd /home/cemlab/cemlab

# Copy template
cp .env.production .env

# Edit file .env
nano .env
```

### 3.2 — Isi Variabel Environment

Edit file `.env` dengan nilai yang aman:

```env
# ============================================================================
# CEMLAB QC — Environment Variables
# ============================================================================

# Database — GANTI dengan password yang kuat!
DB_PASSWORD=GantiDenganPasswordKuat123!@#

# JWT Authentication — GANTI dengan string random minimal 32 karakter!
JWT_SECRET=GantiDenganStringRandomYangSangatPanjangDanAman2026

# WhatsApp (WuzAPI) — isi jika digunakan
WUZAPI_URL=
WUZAPI_TOKEN=

# PowerBI Push URL — isi jika digunakan
POWERBI_PUSH_URL=
```

> [!CAUTION]
> **JANGAN gunakan password default!** Generate password yang aman:
> ```bash
> # Generate DB password random
> openssl rand -base64 24
>
> # Generate JWT secret random
> openssl rand -base64 48
> ```

### 3.3 — Verifikasi File .env

```bash
# Pastikan file .env sudah terisi
cat .env

# Pastikan TIDAK ada placeholder "ganti_" tersisa
grep -i "ganti" .env
# Jika ada output, artinya masih ada yang belum diubah!
```

---

## Fase 4: Build & Deploy

### 4.1 — Build Docker Images

```bash
cd /home/cemlab/cemlab

# Build semua service (pertama kali akan memakan waktu ~5-10 menit)
docker compose build

# Jika build OOM (out of memory), coba satu per satu:
docker compose build db
docker compose build api
docker compose build web
```

> [!WARNING]
> Pada VPS 1GB RAM, build bisa lambat. Pastikan swap sudah aktif (lihat Fase 1.7).
> Jika masih gagal, pertimbangkan untuk build image di lokal dan push ke Docker Hub.

### 4.2 — Jalankan Semua Services

```bash
# Start semua container di background
docker compose up -d

# Tunggu beberapa detik sampai semua service ready
sleep 10

# Cek status semua container
docker compose ps
```

**Output yang diharapkan:**
```
NAME          IMAGE             STATUS                    PORTS
cemlab-db     postgres:16       Up (healthy)              0.0.0.0:5432->5432/tcp
cemlab-api    cemlab-cemlab-api  Up (healthy)              0.0.0.0:3001->3001/tcp
cemlab-web    cemlab-cemlab-web  Up                        0.0.0.0:80->80/tcp
```

> [!IMPORTANT]
> Pastikan semua container berstatus **Up** dan **healthy**. Jika ada yang restart loop, cek logs (lihat Troubleshooting di bawah).

### 4.3 — Verifikasi Deployment

```bash
# 1. Test health endpoint
curl http://localhost/api/health
# Expected: {"status":"ok",...}

# 2. Test halaman frontend
curl -s http://localhost | head -20
# Expected: HTML dari React SPA

# 3. Test dari luar VPS (buka browser)
#    http://IP_VPS_ANDA
```

### 4.4 — Lihat Logs

```bash
# Semua logs
docker compose logs -f

# Per service
docker compose logs -f api    # Backend logs
docker compose logs -f db     # Database logs
docker compose logs -f web    # Nginx logs

# Ctrl+C untuk keluar dari logs
```

---

## Fase 5: Migrasi Data dari Supabase

> Langkah ini hanya diperlukan jika Anda memigrasikan data dari Supabase Cloud ke PostgreSQL lokal.
> Jika ini deployment baru tanpa data lama, **lewati fase ini**.

### 5.1 — Persiapan Script Migrasi (di Komputer Lokal)

```bash
# Di komputer lokal
cd scripts/

# Install dependencies
npm install

# Copy dan isi .env
cp .env.example .env
nano .env
```

Isi file `scripts/.env`:
```env
# Sumber data (Supabase)
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_KEY=eyJhbGci...

# Target database (PostgreSQL di VPS)
DATABASE_URL=postgresql://cemlab:PASSWORD_VPS@IP_VPS:5432/cemlab_qc

# Password default untuk user yang dimigrasi
DEFAULT_USER_PASSWORD=CemLab2026!
```

### 5.2 — Jalankan Migrasi

```bash
# Export dari Supabase + Import ke PostgreSQL VPS
npm run migrate

# Atau step-by-step:
npm run export-only    # Step 1: Export ke JSON
npm run import-only    # Step 2: Import ke PostgreSQL
```

### 5.3 — Verifikasi Data

```bash
# Masuk ke database di VPS
ssh cemlab@IP_VPS_ANDA
docker exec -it cemlab-db psql -U cemlab cemlab_qc

# Cek jumlah data
SELECT 'plants' AS tbl, COUNT(*) FROM plants
UNION ALL SELECT 'units', COUNT(*) FROM units
UNION ALL SELECT 'sample_definitions', COUNT(*) FROM sample_definitions
UNION ALL SELECT 'analysis_records', COUNT(*) FROM analysis_records
UNION ALL SELECT 'users', COUNT(*) FROM users;

# Keluar dengan \q
```

---

## Fase 6: Setup Domain & SSL (Opsional)

### 6.1 — Arahkan Domain ke VPS

1. Login ke panel DNS domain Anda (Cloudflare, Namecheap, dll.)
2. Tambahkan **A Record**:
   - **Name**: `@` atau `cemlab` (subdomain)
   - **Value**: `IP_VPS_ANDA`
   - **TTL**: Auto / 300

3. Tunggu propagasi DNS (biasanya 5-15 menit)
4. Verifikasi:
```bash
# Cek DNS
nslookup domain-anda.com
# atau
dig domain-anda.com +short
```

### 6.2 — Install Certbot & SSL Certificate

```bash
# Install Certbot
sudo apt install -y certbot python3-certbot-nginx

# Stop Nginx container sementara (Certbot butuh port 80)
docker compose stop web

# Generate SSL certificate
sudo certbot certonly --standalone -d domain-anda.com

# Catat lokasi sertifikat:
#   /etc/letsencrypt/live/domain-anda.com/fullchain.pem
#   /etc/letsencrypt/live/domain-anda.com/privkey.pem
```

### 6.3 — Update Nginx untuk HTTPS

Buat file baru `deploy/nginx-ssl.conf`:

```nginx
# Redirect HTTP → HTTPS
server {
    listen 80;
    server_name domain-anda.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name domain-anda.com;

    ssl_certificate     /etc/letsencrypt/live/domain-anda.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/domain-anda.com/privkey.pem;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    # Gzip
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript text/xml;

    # API Proxy
    location /api/ {
        proxy_pass http://api:3001/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 30s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
        client_max_body_size 10M;
    }

    # Static files
    location / {
        root /usr/share/nginx/html;
        index index.html;
        try_files $uri $uri/ /index.html;

        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf)$ {
            expires 7d;
            add_header Cache-Control "public, immutable";
        }
    }

    location /health {
        access_log off;
        return 200 'ok';
    }
}
```

### 6.4 — Update docker-compose.yml untuk SSL

Ubah bagian `web` di `docker-compose.yml`:

```yaml
  web:
    # ... (sama seperti sebelumnya)
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./deploy/nginx-ssl.conf:/etc/nginx/conf.d/default.conf:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
```

### 6.5 — Restart & Verifikasi SSL

```bash
docker compose up -d --build web

# Test HTTPS
curl https://domain-anda.com/api/health
```

### 6.6 — Auto-Renew SSL Certificate

```bash
# Tambahkan cron job untuk auto-renew
sudo crontab -e

# Tambahkan baris ini (renew setiap hari jam 3 pagi):
0 3 * * * certbot renew --quiet --pre-hook "docker compose -f /home/cemlab/cemlab/docker-compose.yml stop web" --post-hook "docker compose -f /home/cemlab/cemlab/docker-compose.yml start web"
```

---

## Fase 7: Backup & Maintenance

### 7.1 — Setup Backup Otomatis

```bash
# Buat direktori backup
mkdir -p /home/cemlab/backups

# Buat script backup
cat > /home/cemlab/backup.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/home/cemlab/backups"
DATE=$(date +%Y%m%d_%H%M)
KEEP_DAYS=7

# Backup database
docker exec cemlab-db pg_dump -U cemlab cemlab_qc | gzip > "$BACKUP_DIR/cemlab_$DATE.sql.gz"

# Hapus backup lama (> 7 hari)
find "$BACKUP_DIR" -name "cemlab_*.sql.gz" -mtime +$KEEP_DAYS -delete

echo "[$(date)] Backup done: cemlab_$DATE.sql.gz"
EOF

chmod +x /home/cemlab/backup.sh

# Test backup
/home/cemlab/backup.sh

# Verifikasi file backup
ls -lh /home/cemlab/backups/
```

### 7.2 — Schedule Backup Harian

```bash
# Tambahkan ke crontab
crontab -e

# Backup setiap hari jam 2 pagi:
0 2 * * * /home/cemlab/backup.sh >> /home/cemlab/backups/backup.log 2>&1
```

### 7.3 — Restore Backup

```bash
# Restore dari file backup
gunzip -c /home/cemlab/backups/cemlab_20260226_0200.sql.gz | \
  docker exec -i cemlab-db psql -U cemlab cemlab_qc
```

---

## Fase 8: Update Aplikasi

### 8.1 — Update Rutin

```bash
ssh cemlab@IP_VPS_ANDA
cd /home/cemlab/cemlab

# 1. Backup dulu!
/home/cemlab/backup.sh

# 2. Pull kode terbaru
git pull origin main

# 3. Rebuild & restart
docker compose up -d --build

# 4. Cek status
docker compose ps
curl http://localhost/api/health
```

### 8.2 — Rollback Jika Gagal

```bash
# Lihat commit sebelumnya
git log --oneline -5

# Rollback ke commit tertentu
git checkout <COMMIT_HASH>

# Rebuild
docker compose up -d --build

# Restore database jika perlu
gunzip -c /home/cemlab/backups/cemlab_TERAKHIR.sql.gz | \
  docker exec -i cemlab-db psql -U cemlab cemlab_qc
```

---

## Fase 9: Monitoring & Troubleshooting

### 9.1 — Monitor Resources

```bash
# Cek RAM & CPU
htop

# Cek disk usage
df -h

# Cek Docker disk usage
docker system df

# Cek container resource usage (real-time)
docker stats --no-stream
```

### 9.2 — Troubleshooting Umum

#### ❌ Container terus restart

```bash
# Lihat logs error
docker compose logs --tail=50 api
docker compose logs --tail=50 db

# Restart service tertentu
docker compose restart api
```

#### ❌ Database connection refused

```bash
# Cek apakah db container healthy
docker compose ps db

# Masuk ke db container
docker exec -it cemlab-db psql -U cemlab cemlab_qc

# Cek koneksi dari api container
docker exec -it cemlab-api node -e "
  const { Pool } = require('pg');
  new Pool({connectionString: process.env.DATABASE_URL})
    .query('SELECT 1')
    .then(() => console.log('OK'))
    .catch(e => console.error(e.message))
"
```

#### ❌ Out of Memory (OOM)

```bash
# Cek dmesg untuk OOM events
sudo dmesg | grep -i "out of memory"

# Cek swap usage
free -h

# Jika perlu, scale down resource limits di docker-compose.yml
```

#### ❌ Disk penuh

```bash
# Cek apa yang menghabiskan disk
du -sh /home/cemlab/*
du -sh /var/lib/docker/*

# Bersihkan Docker cache
docker system prune -a    # HATI-HATI: hapus semua image unused
docker volume prune        # HATI-HATI: hapus volume unused
```

#### ❌ Port 80 sudah dipakai

```bash
# Cek siapa yang pakai port 80
sudo lsof -i :80
# atau
sudo ss -tlnp | grep ':80'

# Stop service yang menggunakan port tersebut
sudo systemctl stop apache2   # Jika Apache
sudo systemctl stop nginx     # Jika Nginx system
```

### 9.3 — Akses Database Langsung

```bash
# Masuk ke PostgreSQL console
docker exec -it cemlab-db psql -U cemlab cemlab_qc

# Query contoh:
SELECT COUNT(*) FROM analysis_records;
SELECT email, role FROM users u JOIN user_profiles p ON u.id = p.id;

# Keluar: \q
```

---

## 📝 Checklist Deploy

Gunakan checklist ini untuk memastikan semua langkah sudah dilakukan:

- [ ] VPS sudah diupdate (`apt update && upgrade`)
- [ ] Docker & Docker Compose terinstall
- [ ] Firewall (UFW) sudah dikonfigurasi
- [ ] Swap sudah diaktifkan (1GB)
- [ ] Project sudah di-upload/clone ke VPS
- [ ] File `.env` sudah dibuat dan password sudah diganti
- [ ] `docker compose build` berhasil
- [ ] `docker compose up -d` berhasil
- [ ] Semua container berstatus **healthy**
- [ ] `curl http://localhost/api/health` return OK
- [ ] Bisa akses web via browser `http://IP_VPS`
- [ ] Login berhasil dengan user `admin@cemlab.local` / `admin123`
- [ ] Data migrasi selesai (jika applicable)
- [ ] Backup script sudah dibuat & dijadwalkan (crontab)
- [ ] (Opsional) Domain & SSL sudah dikonfigurasi

---

## 🔐 Info Login Default

| Field | Value |
|-------|-------|
| **URL** | `http://IP_VPS_ANDA` |
| **Email** | `admin@cemlab.local` |
| **Password** | `admin123` |

> [!CAUTION]
> **Segera ganti password admin setelah login pertama!**
