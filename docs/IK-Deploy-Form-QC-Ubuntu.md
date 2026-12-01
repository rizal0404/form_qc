# Instruksi kerja · Deploy Form QC di Ubuntu dengan data QC dan akun aktif
**Revisi 9 · 2 Desember 2026 WITA**

**Pelaksana** Administrator Ubuntu/Docker dan DBA. Pemilik QC memverifikasi laporan dan hak akses. Administrator jaringan menyiapkan DNS, sertifikat serta Cloudflare Access.

**Hasil yang dituju.** Operator LAN membuka aplikasi melalui HTTPS langsung ke IP privat Ubuntu. Pengguna dari luar kantor melalui Cloudflare Access lalu login Form QC. Kedua jalur melayani frontend, akun dan PostgreSQL yang sama. Server juga menyediakan `http://localhost:15734/login` untuk diagnosis. Saat internet putus, login password dari LAN memerlukan DNS dan trust sertifikat yang tersedia di LAN. Integrasi ke layanan internet tetap memerlukan koneksi.

**Dasar versi dan status.** Panduan mengacu pada [checkpoint Form QC 4fe89a2de](https://github.com/rizal0404/form_qc/tree/4fe89a2deb2756c2e49875c920ab5514c0aa2e96) dan Supabase Docker `self-hosted/v0.8.5`, PostgreSQL 17.6. Staging Windows pernah memulihkan 160.084 baris, 39 akun Auth dan 38 profil dari snapshot 28 November. Angka tersebut bersifat historis. Gunakan manifest baru untuk menentukan jumlah yang harus ada saat pemindahan. Dokumen ini adalah prosedur untuk diuji di Ubuntu. Keputusan tercatat terakhir untuk peralihan produksi adalah **No-Go**. [Catatan operasi dan bukti proyek](https://github.com/rizal0404/form_qc/blob/4fe89a2deb2756c2e49875c920ab5514c0aa2e96/docs/supabase-self-hosted-operations.md)

Restore staging pada Ubuntu lulus pada 30 November. Lihat [Runtime lengkap dan UAT Ubuntu](#11-runtime-lengkap-dan-uat-ubuntu), [Uji integrasi lokal dan pemulihan dari SSD](#12-uji-integrasi-lokal-dan-pemulihan-dari-ssd), dan [Simulasi snapshot final, freeze, dan rollback](#13-simulasi-snapshot-final-freeze-dan-rollback) untuk bukti dan gate yang masih terbuka.

**Host baru dengan Hermes dan snapshot Kingston.** Mulai dari [bagian 15](#15-host-baru-snapshot-kingston-dan-hermes) untuk pemilihan SHA, restore A/B dan tunnel SSH.

## 1. Tetapkan sumber, tujuan dan waktu pengalihan

| Isi sebelum mulai | Contoh atau kriteria |
|---|---|
| Sumber resmi saat ini | Supabase Cloud yang masih menerima input QC, atau staging Windows bila pemilik QC menetapkan salinan tersebut sebagai sumber. Catat ID proyek/label container dan waktu data terakhir. Jika keduanya menerima write, rekonsiliasi selisih sebelum memilih sumber. |
| Host Ubuntu | Ubuntu Server 24.04 LTS, IP LAN tetap, nama host, akun SSH, SSD. Acuan awal stack penuh 4 core, RAM 8 GB dan SSD 80 GB ditambah ruang backup, staging restore dan pertumbuhan. |
| Nama layanan | Contoh `qc.example.org`. Ganti dengan **satu FQDN milik organisasi**. DNS internal memberikan IP LAN Ubuntu, DNS publik memberikan route Tunnel. Pemisahan DNS ini memungkinkan satu URL Auth dan callback. |
| Akses | Tentukan subnet/VLAN yang boleh masuk 443, subnet admin SSH, grup pengguna Access, admin Form QC dan pengguna uji per role. Untuk identitas Cloudflare juga di LAN diperlukan desain Access tersendiri. Jalur LAN langsung memakai login dan RLS aplikasi. |
| Waktu dan batas pemulihan | Tulis waktu freeze WITA/UTC, toleransi downtime, titik rollback, tujuan backup di luar host, pemegang kunci pemulihan dan penanggung jawab persetujuan. |
| Fitur produksi | Centang QC, QA, laporan, histori/Neon, Storage, LIMS, Power BI, WhatsApp, Smart Assistant, OAuth/SMTP serta job yang benar-benar dipakai. Tetapkan pemilik uji tiap fitur. Ekspor Google Sheets dan Archiver dikeluarkan dari cakupan cutover pada 30 November 2026 WITA. |

**Urutan operasi.** Jalankan latihan pada Ubuntu terisolasi, memakai snapshot uji dan hostname pilot. Ukur waktu backup, restore, rekonsiliasi dan rollback. Untuk produksi ulangi dengan target/volume bersih dan snapshot final sesudah freeze. Selama pengujian, arahkan integrasi pengirim ke tujuan uji. Migrasi staging atau produksi dan perubahan DNS aktual memerlukan instruksi operator yang berwenang.

## 2. Siapkan host dan source code

Pasang Docker Engine 28+ dan Compose plugin versi terkini dari repositori APT resmi Docker. Compose harus menerima `!override`, `!reset` dan `gw_priority`. Pasang Node.js 24 beserta npm pada mesin build atau gunakan container Node 24 seperti langkah 6. Perintah berikut memakai Bash dan akun operator dengan akses Docker. [Instalasi Docker Ubuntu](https://docs.docker.com/engine/install/ubuntu/) · [Kebutuhan Supabase](https://supabase.com/docs/guides/self-hosting/docker)

```bash
sudo apt-get update
sudo apt-get install -y git ca-certificates curl jq openssl age
sudo systemctl enable --now docker
docker version
docker compose version
df -h
ip -br -4 addr
```

**Opsi GitHub** pada Ubuntu baru. Gunakan SHA kandidat yang memuat perbaikan login pada bagian 14.

```bash
git clone --single-branch --branch codex/form-qc-self-hosted \
  https://github.com/rizal0404/form_qc.git "$HOME/form_qc"
cd "$HOME/form_qc"
git rev-parse HEAD
git ls-files --error-unmatch .agents/skills/form-qc/SKILL.md \
  services/supabaseAuthLock.ts tests/auth/supabaseAuthLock.test.ts
```

**Opsi dari Windows** untuk versi yang sama. Isi `$sha` dengan SHA lengkap kandidat terverifikasi yang sudah diambil dari GitHub. Jalankan PowerShell berikut dengan akun SSH server yang sesuai. Paket mencakup isi commit terpilih. Pindahkan data dan akun sesuai bagian 4–5 dan 15.2.

```powershell
$paket = Join-Path $env:TEMP 'form-qc-self-hosted.tar.gz'
$sha = Read-Host 'SHA lengkap kandidat self-hosted'
git -C 'F:/ProyekAi/form_qc' archive --format=tar.gz --output="$paket" $sha
if ($LASTEXITCODE -ne 0) { throw 'Git archive gagal' }
Get-FileHash -Algorithm SHA256 -LiteralPath $paket
scp "$paket" operator@IP_UBUNTU:~/
```

Pada Ubuntu periksa `sha256sum ~/form-qc-self-hosted.tar.gz` terhadap hash Windows, lalu ekstrak ke direktori baru dengan `mkdir ~/form_qc && tar -xzf ~/form-qc-self-hosted.tar.gz -C ~/form_qc`. Gunakan clone Git untuk checkout pengembangan Hermes agar skill proyek dapat ditemukan.

## 3. Bootstrap backend privat

Pakai host/VM khusus. Nama container pada overlay rehearsal bersifat tetap. Untuk prosedur ini nama project `form-qc-rehearsal` sengaja dipertahankan agar overlay, volume dan jaringan sesuai. Root `docker-compose.yml` Form QC hanya menyajikan hasil build via Nginx. Backend memakai Compose upstream **bersama** overlay Form QC di bawah.

```bash
export APP="${APP:-$HOME/form_qc}" RT="${RT:-$HOME/form-qc-runtime}"
export QC_HOST="${QC_HOST:-qc.example.org}"    # ganti dengan FQDN pilot/final
(
  set -e
  install -d -m 700 "$RT"
  test ! -e "$RT/upstream"
  # Aset upstream ini dibaca berbagai UID container. Runtime induk tetap privat.
  umask 022
  git clone --depth 1 --branch self-hosted/v0.8.5 --filter=blob:none --sparse \
    https://github.com/supabase/supabase.git "$RT/supabase-src"
  git -C "$RT/supabase-src" sparse-checkout set docker
  test "$(git -C "$RT/supabase-src" rev-parse HEAD)" = 0ee83da5e5c5c406747ffc35d293c81c144ba61f
  cp -a "$RT/supabase-src/docker" "$RT/upstream"
  cd "$RT/upstream"
  # Jalankan hanya satu kali sebelum bootstrap. Pertahankan kunci saat restart.
  umask 077
  test ! -e .env
  install -m 600 .env.example .env
  sh utils/generate-keys.sh --update-env >/dev/null
  test "$(stat -c '%a' .env)" = 600
)
```

Edit `$RT/upstream/.env` secara privat. Isi `SITE_URL` dan `SUPABASE_PUBLIC_URL` dengan origin yang dilihat browser. Isi `API_EXTERNAL_URL` dengan origin yang sama dan path `/auth/v1`. Untuk tunnel SSH pada bagian 15.3, gunakan `QC_ORIGIN` lengkap dengan port `8443`. Cocokkan juga redirect recovery. Set `DISABLE_SIGNUP=true` dan `FUNCTIONS_VERIFY_JWT=true`. Gunakan anon JWT yang dihasilkan script di atas untuk build dan periksa kredensial dashboard, DB dan tenant pooler. Jika organisasi memakai signing key asimetris, ikuti prosedur rilis yang sama untuk mengaktifkan verifikasi JWKS pada semua konsumen. Simpan backup terenkripsi konfigurasi. [Template upstream terpatok](https://github.com/supabase/supabase/blob/0ee83da5e5c5c406747ffc35d293c81c144ba61f/docker/.env.example)

Di shell yang sama, definisikan fungsi berikut. Untuk restore A/B, siapkan `$RT/compose.restore.yml` per runtime dan ikuti pemeriksaan mount sebelum menjalankan blok bootstrap. Saat membuka shell baru, set kembali `APP`, `RT`, `QC_HOST`, origin staging dan definisi fungsi.

```bash
dbstack() {
  local -a restore_overlay=()
  if [[ -f "$RT/compose.restore.yml" ]]; then
    restore_overlay=(-f "$RT/compose.restore.yml")
  fi
  docker compose -p form-qc-rehearsal --env-file "$RT/upstream/.env" \
    -f "$RT/upstream/docker-compose.yml" \
    -f "$APP/deploy/supabase-self-hosted/compose.rehearsal.yml" "${restore_overlay[@]}" "$@"
}
qcsql() {
  dbstack exec -T db psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres "$@"
}
(
  set -e
  dbstack config --quiet
  dbstack pull
  dbstack up -d --wait db auth
  dbstack stop auth
  qcsql -Atc "SELECT version(), current_database(), to_regclass('public.analysis_records'), (SELECT count(*) FROM auth.users)"
)
```

Pastikan target PG17, tabel QC belum ada, Auth sudah bootstrap dengan nol akun, dan hanya DB yang berjalan selama restore. Bila ditemukan data lama, pilih VM/volume baru atau pulihkan backup ke target berbeda. Hindari `down -v` pada lingkungan yang berisi data.

## 4. Ambil data terkini dan buat backup portabel

**Sumber Cloud.** Gunakan identitas ekspor yang dapat membaca seluruh baris yang dicakup RLS, juga data Auth dan sequence. Gunakan koneksi langsung atau session pooler port 5432 dengan CA sumber dan `sslmode=verify-full`. Gunakan sesi read-only. Untuk pekerjaan ini gunakan mekanisme `pg_service.conf` dan `.pgpass` pada workstation Linux migrasi yang terlindungi (mode 0600), service bernama `qc_source`. DBA memasukkan parameter koneksi lewat editor privat. Pastikan `psql`, `pg_dump` dan `pg_restore` versi 17 tersedia, misalnya paket `postgresql-client-17` dari repositori PostgreSQL untuk Ubuntu. [Panduan PostgreSQL Ubuntu](https://www.postgresql.org/download/linux/ubuntu/) · [Restore Supabase ke self-hosted](https://supabase.com/docs/guides/self-hosting/restore-from-platform)

**Sumber Windows Docker.** Bila staging Windows memang sumber resmi, buat service `qc_source` untuk database staging melalui kanal admin terenkripsi atau jalankan klien PG17 di sisi sumber dengan koneksi lokal privat. Cocokkan label proyek `form-qc-staging` dan fingerprint data terbaru. Gateway HTTP `15731` dan proxy `15734` tidak melayani protokol PostgreSQL. Untuk sumber yang telah memiliki overlay hardening, tinjau DDL, ACL, trigger dan publication yang telah terpasang agar tidak menerapkan objek ganda. Pada staging yang diuji, kebijakan RLS QC merujuk tiga fungsi di skema `form_qc_private`. Sertakan skema dan ACL tersebut dalam dump DDL bila skemanya tersedia. Periksa cakupan ekspor data bila inventaris menemukan tabel atau sequence di dalamnya. Dump DPAPI lama hanya dapat dibuka oleh akun Windows pembuatnya. Jalur ekspor logis berikut menghasilkan backup lintas host dengan kunci `age`.

1. Inventaris baca-saja menggunakan `deploy/supabase-self-hosted/inventory.sql` dan manifest branch. Periksa perubahan tabel, ekstensi, Auth/provider, storage bucket/objek, publikasi dan target arsip. Catat jumlah akun tanpa profil serta profil tanpa akun. Tinjau MFA, passkey, SSO dan data penyedia identitas yang telah terisi sejak snapshot lama. Jika faktor/perangkat terdaftar, tinjau kompatibilitas kunci enkripsi dan portabilitas credential, atau latih pendaftaran ulang terkontrol. Jika ada, tambahkan jalur migrasi dan uji login faktor tersebut sebelum final.
2. Untuk **snapshot final**: hentikan write sumber melalui prosedur maintenance yang telah disetujui, termasuk frontend, LIMS/API, Edge, Auth signup/perubahan password, scheduler/writer Cloud dan perubahan DDL. Tunggu transaksi, upload, antrean `pg_net` serta sinkronisasi selesai, lalu catat timestamp dan jumlah sumber. Backup data memakai satu transaksi `pg_dump`. Freeze menyelaraskan DDL, sequence, objek Storage dan nilai pembanding dari sesi terpisah.
3. Jalankan blok berikut pada workstation migrasi dengan checkout branch. Gunakan public recipient `age` milik pemulihan, simpan private key di tempat berbeda. `B` harus baru setiap percobaan. `set -euo pipefail` memastikan kegagalan pg_dump menghentikan proses. Jangan menerbitkan backup, kunci, artefak Auth atau laporan privat ke Git atau chat.

```bash
set -euo pipefail
umask 077
export B="$HOME/qc-backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$B"
read -r -p 'Recipient age untuk pemulihan: ' AGE_RECIPIENT
export PGSERVICE=qc_source PGOPTIONS='-c default_transaction_read_only=on'
psql -XAtc "SELECT current_database(),current_setting('transaction_read_only'),current_timestamp"
M="$APP/deploy/supabase-self-hosted/source-manifest.preflight.json"
jq -r '.application.table_names | to_entries[] | .key as $s | .value[] | $s+"."+.' "$M" \
  | LC_ALL=C sort > "$B/app-tables.txt"
psql -XAtc "SELECT schemaname||'.'||tablename FROM pg_tables WHERE schemaname IN ('public','smart_assistant')" \
  | LC_ALL=C sort > "$B/observed-tables.txt"
diff -u "$B/app-tables.txt" "$B/observed-tables.txt"
# Kedua tabel berikut mempunyai jalur review privat terpisah.
awk '$0!="public.app_settings" && $0!="public.restore_snapshots"' "$B/app-tables.txt" > "$B/data-tables.txt"
printf '%s\n' auth.users auth.identities >> "$B/data-tables.txt"
psql -XAtc "SELECT schemaname||'.'||sequencename FROM pg_sequences WHERE schemaname IN ('public','smart_assistant')" \
  | LC_ALL=C sort > "$B/sequences.txt"
mapfile -t objects < <(cat "$B/data-tables.txt" "$B/sequences.txt")
args=()
for obj in "${objects[@]}"; do args+=("--table=$obj"); done
ddl_schemas=(-n public -n smart_assistant)
has_qc_private="$(psql -XAt -v ON_ERROR_STOP=1 -c "SELECT to_regnamespace('form_qc_private') IS NOT NULL")"
if [[ "$has_qc_private" == t ]]; then
  ddl_schemas+=(-n form_qc_private)
fi
pg_dump --schema-only -Fc "${ddl_schemas[@]}" \
  | age -r "$AGE_RECIPIENT" > "$B/schema.dump.age"
pg_dump --data-only --strict-names -Fc "${args[@]}" \
  | age -r "$AGE_RECIPIENT" > "$B/data.dump.age"
pg_dump --data-only -Fc -t public.app_settings -t public.restore_snapshots \
  | age -r "$AGE_RECIPIENT" > "$B/held.dump.age"
(cd "$B" && sha256sum *.age *.txt > SHA256SUMS)
unset PGSERVICE PGOPTIONS
```

Jika diff berubah, minta DBA mencocokkan daftar **aktual** dan memperbarui allowlist yang direview. Jika hash paket dibuat oleh sistem sumber, bandingkan juga daftar tabel arsip dengan daftar COPY saat restore. Periksa kembali nama/jumlah sequence, tabel partisi, foreign table dan large object bila ada. Simpan backup dan salinan manifest tepercaya di media luar host. Transfer paket terenkripsi ke Ubuntu via SSH. Verifikasi fingerprint SSH serta checksum terhadap salinan manifest yang dibuat di sumber. Migrasikan objek Storage melalui API/S3 dan cek jumlah, ukuran serta hash file. Siapkan Neon/FDW dan histori secara terpisah bila dipakai. Foto metadata bucket, daftar tabel dan konfigurasi job tidak menggantikan isi arsip.

## 5. Restore pada PostgreSQL Ubuntu yang kosong

Pada Ubuntu, gunakan direktori kerja privat di tmpfs yang cukup besar atau filesystem **terenkripsi**. Atur `B` ke direktori paket yang diterima dan `AGE_ID` ke file identitas age dari pengelola backup. Jaga direktori ini tetap di luar repo dan backup rutin. File SQL sementara berisi data personal dan hash password. Perintah `restore_rehearsal.py` milik branch mengikat ID snapshot lama, memakai Windows DPAPI serta membuang cluster uji. Di sini SQL dimuat ke volume persisten yang disiapkan pada langkah 3.

```bash
set -euo pipefail
umask 077
read -r -p 'Direktori paket backup pada Ubuntu: ' B
read -r -p 'Path identitas age: ' AGE_ID
(cd "$B" && sha256sum -c SHA256SUMS)
W=$(mktemp -d /dev/shm/formqc.XXXXXXXX)
df -h "$W"
# Periksa ruang untuk dump terdekripsi, SQL dan bukti sebelum melanjutkan.
for item in schema data; do
  age -d -i "$AGE_ID" "$B/$item.dump.age" > "$W/$item.dump"
  pg_restore -l "$W/$item.dump" > "$W/$item.toc"
  pg_restore -f "$W/$item.sql" "$W/$item.dump"
done
```

DBA membandingkan TOC, DDL aplikasi, ekstensi, owner, ACL dan isi daftar COPY dengan manifest aktual. DDL `auth` dan `storage` disediakan oleh Supabase target. Cocokkan kolom COPY Auth persisten dengan versi GoTrue target. Baca `schema.toc` dan `data.toc` di area privat. Tinjau `SECURITY DEFINER`, default privileges, trigger dan publication. Hentikan restore jika DDL memuat foreign server, user mapping, subscription, event trigger atau outbound hook yang belum ditinjau. Konfigurasikan layanan eksternal secara privat setelah restore. Untuk paket dari Windows yang telah dikeraskan, gunakan daftar ACL aktual sumber, termasuk overlay yang memang dimaksudkan aktif.

Untuk staging dengan `form_qc_private`, periksa bahwa arsip DDL memuat skema, semua fungsi yang dirujuk kebijakan RLS, owner, dan grant-nya. Sesudah restore, cocokkan definisi serta ACL fungsi dengan sumber sebelum mengaktifkan Auth.

Sebelum DDL dijalankan, DBA mengonfirmasi tidak ada trigger database yang mengirim keluar atau menjalankan pekerjaan latar secara otomatis pada target. Untuk ekspor dari sumber dengan perubahan skema setelah freeze, ulangi inventaris dan backup dari satu titik stabil.

**Buat SQL pendamping dari revisi yang sudah ditinjau.** Contoh berikut mengambil pernyataan SQL tetap dari implementasi restore cabang tanpa memuat modul Windows. Jalankan di Ubuntu. Daftar role sumber, membership, hash fungsi hook dan izin harus ditinjau terhadap snapshot baru. Ubah referensi privat jika sumber berubah. Jangan mengganti data referensi hanya agar pengujian lulus.

```bash
export W APP
python3 - <<'PY'
import ast, json, os, re
from pathlib import Path
root, work = Path(os.environ["APP"]), Path(os.environ["W"])
code = ast.parse((root / "scripts/supabase-self-hosted/restore_rehearsal.py").read_text())
wanted = {"RESET_BOOTSTRAP_ACL", "AUTH_RESET", "AUTH_OVERLAY", "FOREIGN_KEYS", "RELATION_ACL"}
parts = {n.targets[0].id: ast.literal_eval(n.value) for n in code.body
         if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name)
         and n.targets[0].id in wanted}
roles = json.loads((root / "deploy/supabase-self-hosted/source-manifest.preflight.json").read_text())["roles"]
names = {r["name"] for r in roles["checked_cloud_only"]} | {"supabase_realtime_admin"}
assert all(re.fullmatch(r"[a-z_][a-z0-9_]*", n) for n in names)
prefix = []
for n in sorted(names):
    prefix.append(f"SELECT 'CREATE ROLE {n} NOLOGIN' WHERE NOT EXISTS "
                  f"(SELECT 1 FROM pg_roles WHERE rolname='{n}')\n\\gexec\n")
for binding in roles["cloud_only_memberships"]:
    r, m = binding["role"], binding["member"]
    if r.startswith("smart_assistant_") and m.startswith("smart_assistant_"):
        assert r in names and m in names
        prefix.append(f"GRANT {r} TO {m} WITH INHERIT {str(binding['inherit']).upper()}, "
                      f"SET {str(binding['set']).upper()};\n")
prefix += [parts["RESET_BOOTSTRAP_ACL"], "\nCREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;\n"]
(work / "before.sql").write_text("".join(prefix))
reset = ", ".join(f"{k}={v}" for k,v in parts["AUTH_RESET"].items())
(work / "after-data.sql").write_text("SET LOCAL session_replication_role=origin;\n"
    + "UPDATE auth.users SET " + reset + ";\n" + parts["AUTH_OVERLAY"])
(work / "fk.sql").write_text(parts["FOREIGN_KEYS"])
(work / "acl.sql").write_text(parts["RELATION_ACL"])
schema = (work / "schema.sql").read_text()
(work / "schema.target.sql").write_text(re.sub(r"(?m)^CREATE SCHEMA public;$",
    "CREATE SCHEMA IF NOT EXISTS public;", schema))
PY
```

Periksa `before.sql` dan `after-data.sql`. Dua trigger Auth mengisi profil dan mencatat login. Publication menambahkan `public.user_profiles` ke Realtime. Bandingkan dengan katalog sumber dan pastikan objek belum ada pada target. Tinjau perbedaan hashing hook menggunakan `md5(prosrc)`, owner dan `prosecdef` terhadap `restore-review.preflight.json` dan sumber aktual. Lakukan impor dengan session admin lokal. Perintah pertama harus sukses sebelum melanjutkan. Simpan stderr privat karena kegagalan COPY dapat memuat nilai data.

```bash
cat "$W/before.sql" "$W/schema.target.sql" \
  | qcsql --single-transaction -f - >"$W/schema.out" 2>"$W/schema.err"
qcsql -AtF '|' -f - < "$W/acl.sql" > "$W/target-acl.txt"
# Pada sumber Cloud yang dibekukan, gunakan file acl.sql yang sama.
PGSERVICE=qc_source PGOPTIONS='-c default_transaction_read_only=on' \
  psql -XAtF '|' -v ON_ERROR_STOP=1 -f "$W/acl.sql" > "$W/source-acl.txt"
cut -d '|' -f3- "$W/source-acl.txt" | jq -e -S 'objects | select(length > 0)' > "$W/source-acl.json"
cut -d '|' -f3- "$W/target-acl.txt" | jq -e -S 'objects | select(length > 0)' > "$W/target-acl.json"
diff -u "$W/source-acl.json" "$W/target-acl.json"
{ printf '%s\n' 'SET LOCAL session_replication_role=replica;'
  cat "$W/data.sql" "$W/after-data.sql"
} | qcsql --single-transaction -f - >"$W/load.out" 2>"$W/load.err"
qcsql -AtF '|' -f - < "$W/fk.sql" > "$W/fk-results.txt"
awk -F'|' 'NF!=2 || $2!="0"{bad=1} END{exit (bad || NR==0)}' "$W/fk-results.txt"
```

`qc_source` perlu tersedia pada mesin yang menjalankan query pembanding. Bila sumber hanya terjangkau dari workstation migrasi, jalankan bagian `psql` di sana saat freeze, lalu salin bukti melalui SSH. Bila restore gagal, pertahankan backup dan log privat, perbaiki penyebab lalu ulangi pada volume tujuan baru. Jalur ini mempertahankan `auth.users.id`, `encrypted_password`, `auth.identities`, profil, role, scope, dan larangan login persisten sumber. Pengguna login ulang. Sesi, refresh token, token sekali pakai dan perubahan alamat tertunda kedaluwarsa secara operasional di host baru. Akun OAuth memerlukan provider serta callback aktif. Pertahankan status blokir yang sah.

**Rekonsiliasi sebelum ada login atau uji tulis.** Hitung fingerprint seluruh baris per tabel pada kedua sisi. Contoh ini mengurutkan hash sehingga urutan fisik tabel bebas berbeda. Pada `auth.users` abaikan hanya kolom sementara yang memang dibersihkan. Gunakan versi klien dan representasi tipe yang seragam. Periksa kecocokan nama/tipe kolom Auth terlebih dahulu. Jika ada kolom tambahan milik bootstrap target, bandingkan proyeksi kolom persisten sumber yang direview.

```bash
python3 - "$B" "$W" "$APP" <<'PY'
import ast, pathlib, re, sys
backup, work, root = map(pathlib.Path, sys.argv[1:])
tree = ast.parse((root / "scripts/supabase-self-hosted/restore_rehearsal.py").read_text())
reset = next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign)
             and isinstance(n.targets[0],ast.Name) and n.targets[0].id=="AUTH_RESET")
sql = ["SET TIME ZONE 'UTC';", "SET extra_float_digits=3;", "SET bytea_output='hex';"]
for line in (backup/"data-tables.txt").read_text().splitlines():
    assert re.fullmatch(r"[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*",line)
    row = "to_jsonb(t)"
    if line=="auth.users":
        row += " - ARRAY[" + ",".join("'" + k + "'" for k in reset) + "]::text[]"
    sql.append(f"SELECT '{line}',count(*),encode(sha256(convert_to(coalesce("
               f"string_agg(h,'' ORDER BY h COLLATE \"C\"),''),'UTF8')),'hex') FROM "
               f"(SELECT encode(sha256(convert_to(({row})::text,'UTF8')),'hex') h FROM {line} t) s;")
for seq in (backup/"sequences.txt").read_text().splitlines():
    assert re.fullmatch(r"[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*",seq)
    sql.append(f"SELECT '{seq}',last_value,is_called FROM {seq};")
sql.append("SELECT 'profil', count(*) FILTER (WHERE p.id IS NULL), count(*) FILTER "
           "(WHERE u.id IS NULL) FROM auth.users u FULL JOIN public.user_profiles p ON u.id=p.id;")
(work/"compare.sql").write_text("\n".join(sql))
PY
PGSERVICE=qc_source PGOPTIONS='-c default_transaction_read_only=on' \
  psql -XqAt -v ON_ERROR_STOP=1 -f "$W/compare.sql" > "$W/source.txt"
qcsql -At -f - < "$W/compare.sql" > "$W/target.txt"
diff -u "$W/source.txt" "$W/target.txt"
qcsql -Atc "SELECT (SELECT count(*) FROM auth.sessions),(SELECT count(*) FROM auth.refresh_tokens),(SELECT count(*) FROM auth.one_time_tokens)"
```

Syarat lulus: diff kosong, tiga hitungan sesi/token nol, nol orphan pada seluruh FK dan seluruh ACL yang disetujui cocok. Periksa role, function grants, kebijakan RLS, provider identity, blokir akun dan hasil laporan per plant/periode. Cocokkan hash hook sumber–target sebelum mengaktifkan Auth. Simpan bukti agregat privat serta jumlah pasangan akun/profil, termasuk pengecualian historis yang sudah dijelaskan pemilik QC.

**Konfigurasi dan histori yang ditahan.** `held.dump.age` menyimpan data `app_settings` dan `restore_snapshots`. DBA mengekstrak di area sementara privat dengan `age -d` dan `pg_restore`, mengklasifikasikan entri, memulihkan konfigurasi aplikasi yang telah diperiksa dan merekam nasib setiap entri. Ganti kredensial, URL dan target eksternal dengan nilai target melalui penyimpanan secret. Pulihkan histori snapshot yang disetujui ke cakupan backup yang sesuai. Bila data/arsip lama tinggal di Neon, lakukan ekspor dan restore terpisah, pasang ulang mapping/FDW dengan kredensial target lalu bandingkan laporan historis. Status **lengkap** menunggu semua dataset yang digunakan direkonsiliasi.

**Pasang proteksi QC pada target terisolasi.** DBA meninjau tiga overlay dan rollback pasangannya pada commit yang dipakai. Untuk sumber Cloud baseline, urutannya sebagai berikut. Untuk sumber staging yang sudah diperketat, bandingkan definisi dan jalankan hanya perubahan yang diperlukan. Jangan menjalankan rollback grant pada layanan yang sudah terbuka untuk pengguna.

```bash
D="$APP/deploy/supabase-self-hosted"
for f in qc-read-access.staging.sql qc-plant-scope.staging.sql qc-granular-scope.staging.sql; do
  qcsql -f - < "$D/$f"
done
qcsql -f - < "$D/rehearsal/qc_scope_smoke.sql"
qcsql -f - < "$D/rehearsal/qc_granular_scope_smoke.sql"
```

Jika GoTrue gagal membaca `banned_until=infinity`, tinjau `qc-auth-staging-bans.sql` dan rekam akun terdampak di area privat. Perubahan staging tersebut mengganti representasi tanggal blokir. Hindari membuka blokir secara massal. Setelah bukti yang disetujui dan terenkripsi dipindahkan, lepaskan tmpfs/hapus artefak kerja sesuai kebijakan media. Pertahankan backup terenkripsi untuk pemulihan.

## 6. Aktifkan API, Edge dan frontend

Salin `import-labhar` dan `_shared` dari revisi aplikasi ke runtime. Dispatcher `volumes/functions/main` berasal dari upstream terpatok. Inventaris proyek menemukan 22 slug Edge di Cloud, sedangkan staging saat audit hanya memasang satu slug bisnis. Untuk setiap fungsi produksi lainnya ambil source/digest yang cocok dengan deployment sumber, pasang dependensi serta secret per fungsi di target dan uji pemanggilnya. Khusus `sync-powerbi`, periksa kesetaraan source, JWT dan autentikasi Cron dengan versi Cloud sebelum mengaktifkan.

```bash
cp -a "$APP/supabase/functions/import-labhar" "$RT/upstream/volumes/functions/"
cp -a "$APP/supabase/functions/_shared" "$RT/upstream/volumes/functions/"
cat > "$RT/edge-origin.yml" <<EOF
services:
  functions:
    environment:
      ALLOWED_ORIGINS: "${QC_ORIGIN:-https://$QC_HOST},http://localhost:15734,http://127.0.0.1:15734"
EOF
# Pertahankan seluruh overlay volume yang digunakan saat restore.
# Bila helper dbstack sudah memuat edge-origin.yml, gunakan dbstack langsung.
edge_stack() { dbstack -f "$RT/edge-origin.yml" "$@"; }
edge_stack config --quiet
edge_stack create --no-recreate --pull never functions
for entry in main import-labhar; do
  docker run --rm --network bridge \
    --mount "type=bind,source=$RT/upstream/volumes/functions,target=/input,readonly" \
    --mount type=volume,source=form-qc-rehearsal_deno-cache,target=/root/.cache/deno \
    -e DENO_DIR=/root/.cache/deno supabase/edge-runtime:v1.79.2 bundle \
    --entrypoint "/input/$entry/index.ts" --output /tmp/worker.eszip --checksum sha256 --timeout 65
done
edge_stack up --no-recreate -d --wait --wait-timeout 240
edge_stack ps
```

Uji cold start dan `OPTIONS` kemudian POST fixture. Jika `bundle` lulus tetapi request worker masih 503, jalankan dispatcher di container persiapan dengan versi image dan mount fungsi yang sama, cache bersama, serta jaringan bridge terpisah. Gunakan `OPTIONS` ke worker melalui listener sementara yang terikat ke loopback. Container persiapan tidak menerima `.env`, koneksi DB, atau kunci layanan. Hapus container persiapan setelah `OPTIONS` lulus dan ulangi permintaan melalui proxy rehearsal. Pertahankan DB di jaringan internal. Layanan yang perlu keluar, misalnya SMTP, Power BI atau Sheets, memerlukan jalur egress terbatas/relay sesuai tujuan serta uji hasil pengiriman.

Jalankan build dari root Form QC. `QC_PUBLIC_SUPABASE_KEY` diambil hanya dari variabel `ANON_KEY` target. Script build memerlukan direktori output baru atau kosong. Dengan Docker Node di bawah, source dan direktori build harus bisa ditulis oleh UID operator. Gunakan checkout khusus build bila direktori sebelumnya berasal dari Windows.

```bash
cd "$APP"
install -d -m 755 "$RT/frontend"
export QC_PUBLIC_SUPABASE_KEY="$(sed -n 's/^ANON_KEY=//p' "$RT/upstream/.env")"
export QC_CANONICAL_APP_URL="${QC_ORIGIN:-https://$QC_HOST}"
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e QC_PUBLIC_SUPABASE_KEY -e QC_CANONICAL_APP_URL \
  -v "$APP:/app" -v "$RT/frontend:/output" -w /app node:24-bookworm \
  sh -ec 'umask 022; npm ci; node scripts/supabase-self-hosted/build_access_frontend.mjs /output'
unset QC_PUBLIC_SUPABASE_KEY
test -s "$RT/frontend/index.html"
cat > "$RT/access.env" <<EOF
QC_GATEWAY_NETWORK=form-qc-rehearsal_client-access
QC_GATEWAY_ADDRESS=form-qc-rehearsal-gateway:8000
QC_FRONTEND_DIST=$RT/frontend
QC_LOOPBACK_PORT=15734
QC_PUBLIC_HOST=$QC_HOST
EOF
# Port kedua menghubungkan terminator TLS di host ke listener hostname Caddy.
cat > "$RT/lan.yml" <<'YAML'
services:
  qc-proxy:
    ports:
      - "127.0.0.1:15735:8081"
YAML
access() {
  docker compose -p form-qc-access --env-file "$RT/access.env" \
    -f "$APP/deploy/supabase-self-hosted/compose.access.yml" -f "$RT/lan.yml" "$@"
}
access config --quiet
access up -d --wait
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:15734/login
curl -fsS -H "Host: $QC_HOST" -o /dev/null -w '%{http_code}\n' http://127.0.0.1:15735/login
```

Kedua probe harus 200. Listener 15734 menerima Host localhost/loopback, listener 15735 meneruskan ke listener internal 8081 yang mensyaratkan hostname `QC_PUBLIC_HOST`. Dengan Docker Engine 28+ dan binding di atas, SQL, Studio dan kedua listener host tetap privat. [Konfigurasi proxy aplikasi](https://github.com/rizal0404/form_qc/blob/4fe89a2deb2756c2e49875c920ab5514c0aa2e96/deploy/supabase-self-hosted/Caddyfile.access)

## 7. Layani pengguna LAN melalui HTTPS

1. Tetapkan IP Ubuntu tetap/reservasi DHCP. Pada DNS **internal**, buat record A untuk `QC_HOST` ke IP LAN Ubuntu. Buat AAAA hanya bila rute dan aturan IPv6 juga tersedia. Dari PC operator periksa `nslookup qc.example.org`.
2. Gunakan sertifikat ber-SAN hostname tersebut dan full chain dari PKI kantor atau CA publik via DNS challenge. Pasang root CA kantor di perangkat klien bila diperlukan. Sertifikat khusus Cloudflare Origin CA memerlukan trust tersendiri di browser LAN. Tempatkan full chain dan private key di lokasi yang hanya dapat diakses layanan TLS. Catat penanggung jawab renewal.
3. Contoh Nginx **pada host Ubuntu**. Pasang `sudo apt-get install nginx`. Buat `/etc/nginx/sites-available/form-qc` dengan blok berikut. Ganti IP LAN, hostname dan path sertifikat. Pastikan port 443 tersedia.

```nginx
map $http_upgrade $formqc_connection {
    default upgrade;
    ''      close;
}
server {
    listen 192.0.2.10:443 ssl;
    server_name qc.example.org;
    ssl_certificate     /etc/form-qc/tls/fullchain.pem;
    ssl_certificate_key /etc/form-qc/tls/privkey.pem;
    client_max_body_size 25m;
    location / {
        proxy_pass http://127.0.0.1:15735;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $formqc_connection;
        proxy_read_timeout 3600s;
    }
}
```

4. Aktifkan site dengan `sudo ln -s /etc/nginx/sites-available/form-qc /etc/nginx/sites-enabled/form-qc` pada instalasi baru. Jalankan `sudo nginx -t && sudo systemctl reload nginx`. Izinkan TCP 443 dari subnet operator pada firewall host dan ACL antar-VLAN. Contoh bila UFW aktif: `sudo ufw allow from 192.0.2.0/24 to 192.0.2.10 port 443 proto tcp`. Ganti contoh subnet dan IP, audit aturan izin global, pertahankan jalur SSH admin, serta periksa daftar port via `ss -lnt` dan `docker ps --format 'table {{.Names}}\t{{.Ports}}'`. Port Docker yang dipublikasikan memiliki perilaku firewall tersendiri. [Jaringan dan firewall Docker](https://docs.docker.com/engine/install/ubuntu/#firewall-limitations)
5. Dari **perangkat lain di LAN**, akses `https://qc.example.org/login`. Verifikasi trust TLS tanpa mengabaikan sertifikat, login password, laporan, dan Realtime. Simulasikan hilangnya koneksi Tunnel pada pilot: localhost dan akses LAN internal harus tetap berjalan.

### Terminasi TLS LAN dengan Caddy di Docker

Opsi rehearsal ini memerlukan overlay LAN dan Caddyfile yang ada di checkout operator. Keduanya belum dikemas di checkpoint GitHub `4fe89a2de`. Untuk host baru melalui SSH, gunakan Nginx loopback pada bagian 15.3.

Opsi ini dipakai pada Ubuntu rehearsal saat instalasi layanan Nginx di host tidak tersedia. Gabungkan `compose.access.yml` dari checkpoint dengan `compose.lan.yml`. Di fungsi `access()` langkah 6 dan `publicstack()` langkah 8, ganti argumen `-f "$RT/lan.yml"` dengan path overlay Caddy tersebut. Isi variabel berikut di file konfigurasi akses. Ganti nilainya sesuai alamat LAN dan hostname pilot tujuan.

```dotenv
QC_PUBLIC_HOST=qc.example.org
QC_LAN_IP=192.0.2.10
QC_LAN_CIDR=192.0.2.0/24
QC_LAN_CADDYFILE=/path/absolut/ke/Caddyfile.lan
```

`Caddyfile.lan` menerbitkan sertifikat dari CA internal untuk hostname dan IP LAN, membatasi IP klien ke subnet operator, lalu meneruskan permintaan ke `qc-proxy:8081` dengan hostname kanonik. Compose memublikasikan TCP 443 pada IP LAN yang dipilih. Jalur diagnosis port 15734 dan gateway API Supabase port 15721 tetap di loopback. SQL berada di jaringan backend privat.

Setelah `access config --quiet` lulus, jalankan `access up -d --wait qc-proxy qc-lan`. Simpan sertifikat CA **publik** dari container untuk didistribusikan ke perangkat LAN yang dikelola. Kunci CA berada di volume persisten `lan-caddy-data`. [Panduan trust CA Caddy di Docker](https://caddyserver.com/docs/running#local-https-with-docker)

```bash
access exec -T qc-lan cat /data/caddy/pki/authorities/local/root.crt > "$RT/lan-root-ca.crt"
openssl x509 -in "$RT/lan-root-ca.crt" -noout -fingerprint -sha256
curl -fsS --cacert "$RT/lan-root-ca.crt" --resolve "$QC_HOST:443:$QC_LAN_IP" \
  -o /dev/null -w '%{http_code}\n' "https://$QC_HOST/login"
```

Pasang CA pada trust store perangkat LAN sebelum membuka halaman. Untuk memakai nama yang sama dari LAN dan internet, buat record DNS internal yang mengarah ke IP LAN. Akses langsung melalui IP juga tersedia. Gunakan hostname HTTPS untuk `SITE_URL`, `SUPABASE_PUBLIC_URL`, serta URL kanonik frontend, dan set `API_EXTERNAL_URL` ke hostname HTTPS dengan path `/auth/v1`. Amankan reservasi IP bila host menerima alamat dari DHCP.

## 8. Publikasikan Cloudflare Tunnel dan Access

1. Gunakan domain yang dikelola organisasi di Cloudflare. Mulai dengan **hostname pilot tersendiri**. Buat aplikasi **Access → Self-hosted** yang melindungi seluruh hostname termasuk REST, Auth, Storage dan WebSocket. Atur kebijakan Allow untuk grup penguji/IdP yang disetujui, MFA sesuai kebijakan, dan default deny. Periksa tidak ada kebijakan Bypass yang membuka API. Siapkan service identity hanya untuk integrasi yang membutuhkannya.
2. Buat **named tunnel khusus Ubuntu** dan published application route `https://FQDN` menuju origin `http://qc-proxy:8081`. Gunakan header Host yang sama dengan `QC_PUBLIC_HOST`, aktifkan **Protect with Access** / validasi JWT Access pada origin route dengan team dan AUD aplikasi yang benar. Gunakan record DNS publik yang dibuat untuk tunnel. Pastikan egress ke Cloudflare pada TCP/UDP 7844 tersedia. Router kantor tidak memerlukan port forward publik. Pengguna melewati login Access lalu login aplikasi.
3. Pada host, simpan token tunnel ke file privat dari password manager. Tentukan versi/digest image `cloudflare/cloudflared` yang sudah ditinjau, lalu pastikan UID/GID image dapat membaca file. Rehearsal memberi ACL baca hanya kepada UID cloudflared 65532. Contoh lain untuk instalasi baru pada host Docker rootful dengan GID container 65532:

```bash
install -m 600 /dev/null "$RT/tunnel.token"
read -rs -p 'Token tunnel Ubuntu: ' CF_TOKEN; printf '\n'
printf '%s' "$CF_TOKEN" > "$RT/tunnel.token"
unset CF_TOKEN
sudo chgrp 65532 "$RT/tunnel.token"
chmod 640 "$RT/tunnel.token"
read -r -p 'Image cloudflared terpatok (nama:versi atau nama@digest): ' CF_IMAGE
printf '\nQC_CLOUDFLARED_IMAGE=%s\nQC_TUNNEL_TOKEN_FILE=%s\n' \
  "$CF_IMAGE" "$RT/tunnel.token" >> "$RT/access.env"
publicstack() {
  docker compose -p form-qc-access --env-file "$RT/access.env" \
    -f "$APP/deploy/supabase-self-hosted/compose.access.yml" -f "$RT/lan.yml" \
    -f "$APP/deploy/supabase-self-hosted/compose.access.tunnel.yml" "$@"
}
publicstack config --quiet
publicstack up -d --wait
publicstack ps
```

4. Dari perangkat **di luar LAN** dengan Wi-Fi mati, cek status Healthy di dashboard Tunnel dan buka hostname pilot. Tanpa sesi Access, halaman, Auth dan REST harus diarahkan ke login Access atau ditolak. Setelah lolos Access, uji login Form QC per role. Pastikan path `/studio` dan `/auth/v1/admin/users` tetap 404 bagi penguji yang sudah lolos Access. Atur bypass cache untuk API, data pengguna dan shell login. Uji logout pada **dua lapisan** bila perangkat dipakai bergantian. Penghentian publikasi pilot dapat dilakukan dengan `publicstack stop cloudflared` kemudian menonaktifkan route pilot di dashboard. [Cloudflare Access untuk aplikasi self-hosted](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Token file cloudflared](https://developers.cloudflare.com/tunnel/reference/run-parameters/#token-file)

## 9. Penerimaan, cutover dan pemulihan

| Pemeriksaan | Bukti yang harus direkam oleh operator |
|---|---|
| Data QC/QA | Timestamp snapshot final, count dan fingerprint semua tabel sesuai sumber, state sequence cocok, nol orphan, arsip/objek Storage terverifikasi. Bandingkan laporan satu shift dan satu periode historis per plant. |
| Akun saat ini | Jumlah Auth, identities, profil, role dan scope cocok. Pemilik akun yang disetujui mencoba password lama secara privat. Uji login admin/operator/analis/manager/guest yang dipakai, logout, refresh sesudah logout, akses silang plant/unit/sub-unit/kategori ditolak. Uji provider OAuth, MFA dan recovery melalui SMTP bila digunakan. |
| Fungsi bisnis | Input QC Hourly/Daily, edit fixture, import QA dua kali pada kunci yang sama, baca dan ekspor laporan, Realtime setelah reconnect, serta penolakan guest untuk write. Catat hasil per peran. |
| Integrasi dalam cakupan | Inventaris semua slug dan job. Siapkan secret, grant dan tujuan privat untuk integrasi yang dipakai. Uji endpoint dan autentikasi LIMS Python/VBA serta satu siklus Power BI, WhatsApp, NCQR, Replicator dan `analytic_sync` dengan tujuan uji dan bukti hasil bisnis. Pastikan zona scheduler benar (UTC/GMT, waktu bisnis WITA). Aktifkan satu scheduler produksi saja. |
| Akses dan operasi | HTTPS pada perangkat LAN dan seluler, Access menolak pengguna luar daftar, localhost tetap hidup jika tunnel mati, SQL/Studio tertutup dari LAN/WAN, seluruh layanan pulih sesudah reboot. Uji pemulihan backup **dari media terpisah** di mesin bersih, termasuk secret, Storage, Edge dan konfigurasi. Catat RPO/RTO aktual. |

**Saat waktu peralihan disetujui.** Simpan pemetaan DNS internal/publik, route Tunnel, konfigurasi writer, dan snapshot rollback sumber. Ulangi freeze dan dump final, restore ke target kosong, rekonsiliasi, hardening dan uji baca. Sebelum membuka write pilih tepat satu backend untuk LAN, Cloudflare, LIMS, Cron dan integrasi. Pindahkan DNS internal dan route publik sesuai window, validasi kedua jalur, lalu buka write. Pantau error Auth/REST/Edge, 5xx, antrean, kapasitas disk, hasil job dan laporan shift pertama. Tetapkan pemilik tugas backup terjadwal, rotasi token, pembaruan sertifikat dan latihan restore berkala. Simpan waktu dan bukti persetujuan.

**Rollback sebelum write pertama.** Tutup rute baru, pulihkan DNS, writer dan scheduler asal, periksa target efektif dari LAN serta luar kantor, lalu buka sumber setelah konsistensi dipastikan.

**Rollback sesudah ada write.** Bekukan kedua sisi termasuk Auth dan integrasi. Simpan backup keduanya, inventaris insert/update/delete QC, QA, akun dan identitas sejak waktu cutover berdasarkan PK, audit dan perubahan sequence. Rekonsiliasi serta replay delta secara teruji ke sumber termasuk file Storage dan efek eksternal. Cocokkan fingerprint, login dan laporan sebelum mengembalikan route dan membuka sumber. Jika delta belum dapat direkonsiliasi, pertahankan maintenance dan eskalasi ke DBA/pemilik QC. Simpan volume Ubuntu untuk investigasi dan pemulihan.

| Gejala | Pemeriksaan pertama |
|---|---|
| LAN menerima 421 | Pastikan Host sama dengan `QC_PUBLIC_HOST` dan proxy TLS menuju `127.0.0.1:15735`. |
| Login muncul tetapi data kosong | Periksa project/network gateway, anon key build, hasil manifest, grant akun dan RLS. Periksa browser untuk request yang masih menuju Cloud. |
| Cloudflare 1033 / 502 | Cek kesehatan connector, egress 7844, token file, nama service `qc-proxy`, network tunnel dan port 8081. Pastikan route menuju backend yang dipilih. |
| Auth 500 atau recovery salah host | Periksa log privat GoTrue, representasi tanggal blokir, `SITE_URL`, `API_EXTERNAL_URL`, callback OAuth, SMTP, dan login via host kanonik. |
| Impor QA gagal atau Realtime putus | Periksa cache worker/dispatcher, allowlist origin, JWT, role, gateway dan header Upgrade. Periksa status job di tujuan, bukan hanya status enqueue. |

**Catatan pelaksanaan** — isi tanggal/jam, hostname, commit aplikasi/upstream, digest image, snapshot ID/checksum, lokasi bukti privat, hasil LAN/eksternal, uji backup-restore, keputusan Go/No-Go, penanggung jawab dan waktu akhir. Hanya catat identitas teknis dan hasil agregat pada lembar bersama. Simpan material sensitif di penyimpanan privat organisasi.

## 10. Catatan implementasi di Linux

Restore 30 November 2026 selesai pada Ubuntu 26.10 `x86_64`, Docker Engine 29.10.0, dan Compose 5.8.0. Checkout aplikasi `4fe89a2de` memakai Supabase `self-hosted/v0.8.5` dengan Envoy, PostgreSQL 17.6, dan Caddy. Acuan pemilihan server tetap Ubuntu Server 24.04 LTS. Ulangi pengujian pada host yang akan digunakan.

### Masalah yang terjadi dan perbaikannya

| Gejala | Penyebab yang dibuktikan | Perbaikan dan pemeriksaan |
|---|---|---|
| Compose gagal dengan `service "api-gw" has neither an image nor a build context specified` | Paket Supabase lab lokal mendefinisikan `kong`. Overlay `compose.rehearsal.yml` pada checkpoint mengharapkan service Envoy `api-gw`. Pemeriksaan commit di blok Bash lama juga dapat gagal tanpa menghentikan penyalinan. | Gunakan checkout aplikasi dan Supabase yang dipatok bersama. Blok bootstrap sekarang berhenti jika commit berbeda. Jalankan `dbstack config --quiet` sebelum menarik image atau menyalakan layanan. |
| `docker pull` terputus saat mengambil layer dari Docker Hub | Cache Docker Linux belum lengkap. Pada pemeriksaan awal hanya 2 dari 11 image backend lab tersedia. | Rehearsal memuat image `linux/amd64` dari cache Docker Windows, dengan SHA-256 setiap layer diperiksa. Untuk pemindahan rutin, ekspor image bertag dari engine sumber dan muat arsip pada engine tujuan seperti di bawah. Periksa image PostgreSQL, GoTrue, dan gateway sebelum bootstrap. |
| Halaman lab `localhost:18080/login` tampil, tetapi login memberi `{}` | Nginx tidak dapat menemukan gateway Supabase dan POST Auth mendapat HTTP 502. SDK meneruskan `{}` sebagai pesan error. GoTrue belum menerima permintaan. | Gunakan frontend dan gateway dari runtime yang sama. Pada deployment yang dipulihkan, Caddy melayani `localhost:15734` dan meneruskan Auth ke Envoy. Verifikasi halaman login **dan** `/auth/v1/settings` dengan anon key runtime tersebut. |
| Folder runtime di drive bersama tetap berizin `0755` | Drive checkout memakai exFAT dan tidak menerapkan mode POSIX sesuai kebutuhan file kredensial. | Simpan runtime dan paket backup di filesystem yang mendukung izin POSIX. Pada Ubuntu, runtime dipindahkan ke filesystem Linux di bawah home. Direktori induk diverifikasi mode `0700` dan file `.env` mode `0600`. |
| PostgreSQL tampak sehat, tetapi GoTrue gagal dengan `28P01` | Skrip publik `98-webhooks.sql` tidak dapat dibaca PostgreSQL ketika checkout upstream dibuat dengan `umask 077`. Bootstrap berhenti sebelum mengatur password role layanan. Restart berikutnya melihat direktori database sudah terisi dan melewati inisialisasi. | Buat aset publik upstream dengan mode baca yang sesuai dan lindungi `.env` secara terpisah. Pada rehearsal, UID PostgreSQL diberi ACL baca hanya pada file SQL bootstrap yang sudah dicocokkan dengan upstream. Percobaan berikutnya memakai volume baru. Sesudah init selesai, akses role dari jaringan internal lulus dan GoTrue yang dibuat ulang mencapai status sehat. |
| Restore DDL gagal dengan `schema "form_qc_private" does not exist` | Dump dengan `public` dan `smart_assistant` melewatkan tiga fungsi pembatasan akses QC yang dirujuk RLS staging. | Transaksi gagal di-rollback. Dump berikutnya menyertakan `form_qc_private` beserta grant. Definisi dan ACL ketiga fungsi cocok dengan sumber. Kedua pengujian scope QC lulus setelah restore. |
| Dump portabel belum ada di Ubuntu dan VHDX menuntut replay jurnal | Backup Windows lama memakai pembungkus DPAPI. Volume staging yang ditemukan ada di VHDX Docker Desktop. | Rehearsal memakai overlay copy-on-write untuk replay jurnal VHDX. Volume PostgreSQL dibaca melalui ekspor NBD lokal baca-saja. Salinan database dibuka dengan image PostgreSQL yang sama dalam container tanpa jaringan. Klien PG17 dari image itu membuat dan membaca dump logis di tmpfs privat. Gunakan paket logis terenkripsi untuk instalasi berikutnya. |
| Vite gagal menemukan `@rollup/rollup-linux-x64-gnu` | `node_modules` dari checkout Windows tidak menyediakan binary Rollup untuk Linux. | Instal ulang dependensi dari lockfile dalam container Node 24 Linux. Build checkpoint dengan skrip `build_access_frontend.mjs` menghasilkan frontend yang lulus pemeriksaan login pada Caddy. |
| Realtime restart dengan `cannot open /docker-entrypoint.sh: Permission denied` | Skrip upstream terpasang dengan mode `0700` milik UID host. Image Realtime berjalan sebagai `nobody`. | Setelah memastikan skrip publik cocok dengan upstream terpatok, beri mode `0644` pada `upstream/volumes/realtime/docker-entrypoint.sh` dan restart hanya Realtime. Pemeriksaan kembali lulus HTTP 101 dan heartbeat Phoenix melalui Caddy. |

### Memindahkan image bila registry bermasalah

Jalankan di Bash pada mesin sumber yang memiliki konfigurasi Compose terpatok, semua image backend, dan arsitektur target yang sesuai. Contoh ini untuk target `linux/amd64`. Simpan daftar digest yang dipakai dan cocokkan tag dengan hasil `dbstack config --images` di tujuan.

```bash
(
  set -euo pipefail
  image_list="$(dbstack config --images | LC_ALL=C sort -u)"
  test -n "$image_list"
  mapfile -t backend_images <<< "$image_list"
  bundle="$HOME/form-qc-supabase-linux-amd64.tar"
  test ! -e "$bundle"
  docker image save --platform linux/amd64 -o "$bundle" "${backend_images[@]}"
  (cd "$(dirname "$bundle")" && sha256sum "$(basename "$bundle")" > "$(basename "$bundle").sha256")
)
```

Setelah arsip dan checksum dipindahkan, jalankan ini di direktori penerimaan pada target.

```bash
(
  set -euo pipefail
  sha256sum -c form-qc-supabase-linux-amd64.tar.sha256
  docker image load --platform linux/amd64 -i form-qc-supabase-linux-amd64.tar
  image_list="$(dbstack config --images | LC_ALL=C sort -u)"
  test -n "$image_list"
  mapfile -t backend_images <<< "$image_list"
  for image in "${backend_images[@]}"; do
    docker image inspect --format '{{.Os}}/{{.Architecture}} {{.Id}}' "$image"
  done
  dbstack up -d --pull never --wait db auth
)
```

Arsip image membawa perangkat lunak. Pindahkan data dan akun melalui backup PostgreSQL sesuai langkah 4–5. Untuk build frontend tanpa akses registry, siapkan juga image Node dan Caddy yang dipakai serta cache dependensi, atau bawa artefak frontend yang sudah dibangun untuk konfigurasi target.

### Mengulang bootstrap setelah kegagalan izin

- Periksa log `db` sebelum menilai status GoTrue. Jika init berhenti pada file SQL, cocokkan file bind mount dengan commit upstream dan cek UID PostgreSQL lewat `dbstack exec -T db id -u postgres`. Beri UID itu akses baca hanya ke SQL publik yang dibutuhkan. Pertahankan izin privat direktori runtime dan `.env`.
- Jika inisialisasi berhenti di tengah, simpan volume percobaan. Pilih volume `postgres-data` dan `db-config` baru melalui override Compose. Simpan override dan gunakan saat setiap operasi pada database hasil restore.
- Pada volume baru, tunggu log PostgreSQL menandakan init selesai dan GoTrue sehat. Jika GoTrue lama masih memakai koneksi dari percobaan sebelumnya, buat ulang service `auth` setelah memastikan role layanan dapat tersambung. Konfirmasi tabel QC belum ada dan akun Auth masih nol, lalu hentikan Auth selama restore.

Contoh pemulihan izin pada host dengan `setfacl`. Blok ini memakai checkout upstream yang dipatok di langkah 3 dan berhenti jika isi file berbeda.

```bash
(
  set -euo pipefail
  pg_uid="$(dbstack exec -T db id -u postgres)"
  for file in webhooks.sql roles.sql jwt.sql _supabase.sql logs.sql pooler.sql realtime.sql; do
    asset="$RT/upstream/volumes/db/$file"
    git -C "$RT/supabase-src" show "HEAD:docker/volumes/db/$file" | cmp - "$asset"
    setfacl -m "u:$pg_uid:r--" -- "$asset"
  done
)
```

Override rehearsal disimpan sebagai `$RT/compose.restore.yml` dan ditambahkan dengan `-f` setelah `compose.rehearsal.yml` di fungsi `dbstack`. Untuk instalasi lain, pilih nama volume yang belum dipakai.

```yaml
volumes:
  postgres-data:
    name: form-qc-rehearsal_postgres-restored
  db-config:
    name: form-qc-rehearsal_db-config-restored
```

### Bukti penerimaan rehearsal

| Pemeriksaan | Hasil 30 November 2026 |
|---|---|
| Basis data | `form-qc-rehearsal_postgres-restored` memuat 160.094 baris di 77 tabel dalam cakupan fingerprint, termasuk 87.017 catatan QC dan 18.497 hasil QA. Lima sequence dan 83 ACL cocok. Seluruh 112 foreign key lulus tanpa orphan. |
| Akun | 39 akun Auth dengan hash kata sandi dan 38 profil cocok dengan sumber. Satu akun sudah tidak memiliki profil di staging. Pengujian endpoint memakai kredensial sintetis yang sengaja salah. Login kata sandi akun pengguna belum diuji dalam rehearsal ini. |
| RLS dan HTTP | Dua smoke test RLS lulus. Fingerprint tetap sama setelah fixture di-rollback. Pada `localhost:15734`, halaman login dan Auth memberi HTTP 200, login sintetis yang salah memberi HTTP 400, akses anonim ke data QC memberi HTTP 401, dan jalur Admin Auth memberi HTTP 404. |
| HTTPS LAN | Caddy aktif pada `192.168.1.12:443` dengan CA internal. Hostname pilot yang diarahkan ke IP LAN dan akses langsung melalui IP memberi HTTP 200 pada login serta Auth. Uji klien di luar subnet memberi HTTP 403. Trust CA dan DNS internal pada perangkat lain perlu diverifikasi oleh operator. |
| Cloudflare Access | Pilot `laphar-staging.qcst.my.id` memakai tunnel `form-qc-access-pilot`. Dashboard menunjukkan **Healthy** setelah konektor Ubuntu mendaftarkan empat koneksi. Validasi JWT Access pada tunnel aktif. Login, Auth, dan REST tanpa sesi memberi HTTP 302 ke Access. Login pengguna dari luar LAN setelah melewati Access, integrasi, jadwal produksi, dan cutover perlu pengujian tersendiri. Status cutover tetap **No-Go**. |

Pada mesin rehearsal, simpan `dbstack`, `access`, dan `compose.restore.yml` di `$RT` untuk mengoperasikan stack yang sama. Bukti agregat ada di `$RT/restore-verification.txt`. Salinan donor dan dump plaintext sementara dibersihkan setelah volume persisten serta halaman login diperiksa kembali.

Untuk HTTPS, helper `$RT/access` memuat overlay LAN. Helper `$RT/cloudflare` menambahkan overlay tunnel dengan image cloudflared 2026.11.2 yang dipatok lewat digest. Kedua jalur memakai database hasil restore yang sama. Penghentian akses pilot dapat dilakukan dengan `"$RT/cloudflare" stop cloudflared`. Listener HTTPS LAN dapat dihentikan melalui `"$RT/access" stop qc-lan`.

## 11. Runtime lengkap dan UAT Ubuntu

Pada 30 November 2026 WITA, `dbstack` menjalankan seluruh **11 layanan Supabase** pada volume `form-qc-rehearsal_postgres-restored`. Edge Runtime, Realtime, Storage, Imgproxy, Meta, dan Supavisor ditambahkan pada stack yang sudah berjalan. Semua healthcheck lulus. Di proyek Supabase hanya Envoy memublikasikan port, yaitu `127.0.0.1:15721`. Caddy menyediakan loopback dan HTTPS LAN. Uji HTTPS LAN dari server sendiri lulus dengan CA internal, termasuk login HTTP 200, Storage HTTP 200, dan jalur admin Auth HTTP 404.

Edge memuat `import-labhar` dan `security.ts` yang cocok dengan checkpoint `4fe89a2de`. `VERIFY_JWT=true`. Boot pertama worker mengembalikan 503 karena cache paket `@types/node` belum lengkap. Jalankan dispatcher dan panggil `OPTIONS` di container persiapan tanpa kredensial atau akses ke jaringan DB, dengan volume cache yang sama. Preflight kembali HTTP 200 pada origin staging. Helper `$RT/dbstack` mempertahankan `compose.restore.yml` dan sekarang memuat `edge-origin.yml`. Salinan helper sebelum perubahan ada di `$RT/dbstack-before-edge-origin-20261130`.

| Uji di Firefox dan API loopback | Hasil |
|---|---|
| Operator dan Analis | Login dan pilih shift. Simpan satu record Hourly sebagai Operator serta satu record Daily sebagai Analis. Rute pasangannya dialihkan. Kolom Manual bisa diedit, kolom XRF terkunci. Penulisan XRF dan lintas plant lewat API ditolak. |
| Manager | Buka Laporan Mutu Semen dan halaman Evaluasi Mutu dengan grant eksplisit pada plant fixture. Unggah dua XLSX QA pada kunci yang sama. Satu baris tersimpan dengan nilai impor kedua. Penulisan QC ditolak. |
| Guest | Login dan buka Laporan Mutu Semen. Tulis QC serta impor QA ditolak. |
| Sesi dan scope | Keempat role logout lewat UI. Refresh token lama ditolak HTTP 400. PostgREST serta RPC agregasi dan ekspor membaca fixture dalam scope dan mengecualikan record lintas plant. Matriks SQL lulus 151/151 plant dan 68/68 granular, masing-masing dengan nol akses di luar scope. |
| Pembersihan | Nol sisa akun, profil, sesi Auth/shift, riwayat login, plant, serta catatan QC/QA fixture. Bukti agregat disimpan di `$RT/uat-ubuntu-20261130.json`. |

UAT memakai akun sintetis berperan operasional dan dua plant fixture. Evaluasi Mutu mencakup akses halaman serta penolakan Operator dan Analis, dengan verifikasi hasil per produk aktual serta PSD combined M8 masih terbuka. UAT bersama pemilik akun salinan dan akses end-to-end dari perangkat luar LAN melalui Cloudflare Access masih terbuka. Matriks SQL mencatat warning sinkronisasi katalog karena foreign table Neon belum tersedia. Lihat hasil uji integrasi dan backup berikut untuk batas verifikasi dan pekerjaan sebelum cutover.

## 12. Uji integrasi lokal dan pemulihan dari SSD

Pada 30 November 2026 WITA, paket `FormQC-DR-20261130T152826Z` dari Ubuntu rehearsal ditulis langsung sebagai ciphertext `age` ke SSD USB Kingston. PostgreSQL sumber dibaca menggunakan snapshot yang sama untuk dump dan pembanding. Paket memuat arsip PostgreSQL, konfigurasi runtime dan manifest terenkripsi. Kunci uji tersimpan terpisah pada filesystem privat Ubuntu. Tiga SHA-256 lulus saat paket dibaca kembali dari SSD. Salinan yang dimodifikasi ditolak oleh `age`.

- Restore dari SSD ke volume PostgreSQL 17 bersih pada jaringan Docker internal lulus dalam **18,73 detik** untuk fase verifikasi dan restore DB. Cocok **160.105 baris di 81 tabel**, lima sequence, 83 objek ACL, 111 FK aplikasi, lima definisi fungsi dan hash 11 file runtime. GoTrue dan PostgREST kemudian hidup pada jaringan yang sama. Login password fixture dan trigger pembuatan profil lulus.
- Percobaan pertama menemukan FK `mfa_amr_claims` ke sesi yang dikecualikan. Paket pengganti mengizinkan hanya data `auth.users`, `auth.identities`, dan histori migrasi Auth. Bukti katalog menunjukkan nol baris pada konfigurasi Auth persisten tambahan yang diperiksa. State sementara pada baris akun dibersihkan sebelum GoTrue uji dinyalakan. Paket percobaan yang gagal dan kedua volume disposable dibersihkan.
- Storage pada snapshot berisi nol bucket dan nol objek. Uji membaca SSD fisik terpisah dan memakai volume baru pada mesin Ubuntu yang sama. Backup berkala, pemulihan pada mesin lain, penyimpanan kunci pemulihan di bawah pemilik yang ditetapkan, pemulihan objek Storage bila terisi, dan pemulihan arsip Neon aktual masih terbuka. Durasi uji tidak mewakili RTO seluruh sistem produksi.

| Jalur | Hasil rehearsal dan batas bukti |
|---|---|
| LIMS Python | Fungsi login dan upload dari checkpoint diuji terhadap GoTrue dan Edge `import-labhar` yang aktif di Ubuntu. Nilai nol tersimpan, impor ulang memperbarui satu baris, dan Guest ditolak. Excel COM, VBA dan workstation writer aktual masih terbuka. |
| Power BI | Kandidat hotfix memakai penerima lokal untuk Entra dan Power BI serta PostgREST dan PostgreSQL hasil restore. Deduplikasi, nilai nol, penolakan tanpa autentikasi, dan upsert ulang satu baris lulus. Suite unit kandidat lulus 11/11. Verifikasi versi deployment dan dataset vendor masih terbuka. |
| NCQR | Satu insiden MINOR 1, tiga detail dan satu log tercatat di DB hasil restore. Pemanggilan ulang tidak menggandakan detail atau insiden. |
| Google Sheets (di luar cakupan cutover) | OAuth, Drive, dan penempatan file lulus pada penerima lokal. Ekspor awal menulis tiga baris. Menjalankan ulang payload yang sama menambahkan ketiga baris lagi. |
| WhatsApp | Penerima WuzAPI lokal menangkap satu pesan sesuai plant. Penerima fixture di plant kedua dan pemanggil anonim tidak mendapat pengiriman. |
| Replicator | Tiga key QC, satu sampel dan satu parameter disalin dan dicocokkan dari PostgreSQL cold lokal. |
| Archiver (di luar cakupan cutover) | Archiver menahan record hot saat salin gagal dan membaca hasil yang benar pada jalur normal. Jika key yang sama sudah ada di cold dengan isi berbeda, kandidat Archiver melewati insert lalu menghapus record hot. |
| Scheduler | Pada cluster disposable, job `pg_cron` memicu `pg_net` ke penerima internal. Header fixture valid dan respons HTTP 200 tercatat. Job probe dihapus. Jadwal bisnis belum dijalankan pada Ubuntu rehearsal. |
| `analytic_sync` | Artefak kandidat yang siap diuji belum tersedia pada checkout. Sumber yang diaudit sebelumnya memerlukan rekonsiliasi versi dan konfigurasi sebelum digunakan. |

Handler selain jalur LIMS diuji dari source kandidat di harness JavaScript terisolasi, dengan database nyata untuk efek bisnis yang dicatat dan penerima vendor lokal. Simpan bukti agregat di `$RT/integration-dr-20261130.json`.

**Keputusan cakupan 30 November 2026 WITA.** Pemilik aplikasi mengeluarkan ekspor Google Sheets dan Archiver dari penerimaan produksi self-hosted. Rencana aktivasi scheduler target mengecualikan kedua job tersebut. Replicator, `analytic_sync`, dan pemulihan histori Neon tetap masuk cakupan yang sudah direncanakan.

## 13. Simulasi snapshot final, freeze, dan rollback

Pada 1 Desember 2026 WITA, simulasi lulus pada dua cluster Supabase/PostgreSQL 17 disposable. Clone sumber dipulihkan dari paket rehearsal Kingston. Target dimulai dari volume kosong. Masing-masing menjalankan GoTrue, PostgREST, dan Edge Runtime native. Caller, akun tulis, dan perubahan setelah cutover memakai fixture. Perpindahan rute memakai proxy internal.

| Tahap | Bukti |
|---|---|
| Drain dan freeze | Job fixture `pg_cron` memicu `pg_net` dan native Edge. Job dihentikan dan antrean serta eksekusi tersisa nol. Freeze menunggu lock transaksi QC yang sedang berjalan dan mempertahankan hasil commit transaksi itu. Selama freeze, 103 tabel aplikasi dan Auth dijaga dengan trigger `ENABLE ALWAYS`, lima sequence aplikasi dan RPC pengalokasi nomor dibatasi, dan baca QC dalam scope tetap HTTP 200. |
| Penolakan writer lama | Empat belas percobaan tulis ditolak. Cakupan meliputi Data API, `service_role`, RPC, native Edge, caller Python LIMS, GoTrue, `pg_net`, `TRUNCATE`, dan SQL mode replica. HTTP aplikasi bervariasi menurut jalur. Tidak ada record QA percobaan tulis yang tersimpan. |
| Snapshot dan restore | Snapshot diambil setelah freeze, sekitar 00.00.08 WITA. Checksum arsip terenkripsi lulus. Restore membuktikan **160.125 baris di 81 tabel**, lima sequence, 83 objek ACL dan 111 definisi FK aplikasi cocok. 103 entri trigger freeze dikeluarkan dari TOC restore dan target dipasang freeze secara terpisah. Data tabel Auth sementara dikecualikan. Dump **7,06 detik** dan restore beserta verifikasi **12,62 detik** pada target yang sudah bootstrap. |
| Rollback sebelum write | Proxy membaca baseline yang sama dari target. Proxy maintenance dan akses langsung ke target menolak perubahan dengan HTTP 503. Setelah rute dikembalikan dan sumber dibuka, fingerprint serta sequence kedua sisi tetap cocok. Tahap ini **8,49 detik**. |
| Rollback setelah write | Target menerima satu insert, update, dan delete QC, serta satu insert, update, dan delete QA. Satu akun beserta identitas baru dan perubahan password yang ada masuk delta rollback. Setelah kedua sisi frozen, replay berdasarkan PK dan penyelarasan sequence menghasilkan fingerprint identik. 112 pemeriksaan FK bebas orphan. Password baru berhasil login di sumber, password lama ditolak, dan nomor sequence berikutnya benar. Target yang dikembalikan tetap menolak write. Fase snapshot rollback, replay dan verifikasi **18,74 detik**. |

Bukti agregat ada di `$RT/cutover-rehearsal-20261201.json`. Semua clone dan artefak snapshot simulasi dibersihkan. **Cutover produksi masih No-Go.** Sebelum cutover, ulangi di host final dengan inventaris writer aktual dan izin freeze pada sumber resmi, verifikasi pengalihan DNS/Access, dan ukur window pada snapshot final. Objek Storage yang terisi dan efek vendor eksternal belum tercakup dalam simulasi rollback ini. Verifikasi integrasi tersisa, UAT akun operasional, dan pemulihan backup di mesin lain tetap terbuka.

## 14. Perbaikan refresh sesi pada halaman login

Pada 1 Desember 2026 WITA, halaman login HTTPS LAN sempat menampilkan `Uncaught (in promise)` untuk `lock:cemlab-auth`. Supabase dapat mencoba refresh saat lock sesi masih dipakai. `supabaseAuthLock.ts` menangani kondisi sibuk di luar callback Web Locks sehingga SDK melewati siklus tersebut. Penguncian eksklusif antartab tetap berlaku.

Build rehearsal memakai checkpoint `4fe89a2de` dengan perbaikan lokal. Dua tab login loopback merender build itu tanpa error lock. Halaman login dan Auth di alamat LAN lulus pemeriksaan HTTP dengan CA lokal.

Kandidat staging menyertakan [konfigurasi client](../services/supabaseClient.ts), [adapter Web Locks](../services/supabaseAuthLock.ts), dan [tes regresi](../tests/auth/supabaseAuthLock.test.ts). Dari clone kandidat dengan dependensi terpasang, jalankan tes pada Node.js 24. Harapkan dua tes lulus dengan nol skip.

```bash
node --import tsx --test --test-isolation=none tests/auth/supabaseAuthLock.test.ts
```

Untuk suite penuh dari clone baru, pasang dependensi root dengan `npm ci` dan dependensi kontrak REST dengan `npm ci --prefix server`. Jalankan `npm test` dari root.

## 15. Host baru, snapshot Kingston dan Hermes

Jalur staging yang disetujui pada 2 Desember 2026 WITA menggunakan Ubuntu 24.04 LTS baru, build dari GitHub, dan akses awal lewat tunnel SSH. Bagian 10–14 mencatat hasil **mesin rehearsal sebelumnya**. Pembuktian di server baru dimulai dengan tabel penerimaan di bawah. Untuk fase ini gunakan listener privat; langkah publikasi LAN, Cloudflare, dan cutover pada bagian 7–9 mempunyai cakupan tersendiri.

### 15.1 Checkout rilis dan checkout Hermes

1. Operator memeriksa **Settings → Environments → Production → Branch Tracking** di proyek Vercel. Pada checkpoint `4fe89a2de`, `vercel.json` mematikan auto-deploy untuk nama persis `codex/form-qc-self-hosted`. Push ke nama branch lain dapat membuat Preview. Clone dan fetch pada Ubuntu hanya membaca repo. [Vercel Git](https://vercel.com/docs/git)
2. Pilih SHA yang telah ditinjau pada branch self-hosted. Verifikasi perbaikan lock dengan tes di bagian 14. Pada clone baru milik operator, jalankan `git switch --detach "$RELEASE_SHA"` dengan SHA lengkap terpilih, periksa `git rev-parse HEAD` dan `git status --short`. Bangun ke direktori keluaran kosong per SHA memakai helper bagian 6, public key target, dan URL HTTPS staging. Simpan artefak rilis sebelumnya untuk pemulihan.
3. Buat clone pengembangan terpisah milik akun Linux Hermes dari revisi yang memuat skill. Operator memegang akses Docker staging, konfigurasi runtime dan kunci backup. Jalankan eksperimen Hermes dengan fixture, kredensial dan database pengembangan sendiri. Dari root clone pengembangan, setelah meninjau skill dalam repo:

```bash
git rev-parse --show-toplevel
git status --short --branch
hermes skills trust
hermes skills list
```

Mulai sesi Hermes dari direktori itu. Buka `/form-qc`, lalu minta agen menunjukkan pemilik callback simpan QC dan tes konsistensi sesi pada SHA aktif. Hasil yang diharapkan pada jalur self-hosted adalah `InputData.handleSaveRecord` dan `tests/rbac/sessionConsistency.test.ts`. Versi Hermes yang mengenali skill proyek memindai `.agents/skills/` sesudah checkout dipercaya. [Skill proyek Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#project-local-skills)

### 15.2 Dua pemulihan dengan titik pembanding berbeda

**A — buktikan paket Kingston.** Gunakan paket `FormQC-DR-20261130T152826Z`, identitas pemulihan yang dikelola operator, runtime privat dan volume DB kosong. Dari direktori paket di SSD, verifikasi tiga arsip di bawah. Siapkan direktori penerima mode 0700 di akun operator dan cocokkan fingerprint host SSH melalui saluran yang dikenal. Isi `UBUNTU_SSH` dengan alias SSH tujuan dan `REMOTE_PACKAGE_DIR` dengan direktori penerima khusus paket tersebut.

```bash
set -eu
sha256sum --check --strict SHA256SUMS
scp SHA256SUMS manifest.json.age runtime.tar.age supabase.dump.age \
  "${UBUNTU_SSH:?}:${REMOTE_PACKAGE_DIR:?}/"
```

Di tujuan ulangi checksum dan cocokkan digest manifest terhadap salinan tepercaya di sumber. Buka manifest dengan `age` di tmpfs atau media terenkripsi mode privat; gunakan format arsip, versi dan daftar objek yang tercatat sebelum restore. Paket A memiliki satu `supabase.dump.age`; blok `schema.dump.age` dan `data.dump.age` di bagian 5 berlaku bagi **format ekspor bagian 4**. Untuk A gunakan prosedur pemulihan yang sesuai dengan arsip rehearsal dan catatan bagian 12. Periksa daftar isi runtime di area privat, tinjau bind, URL, job dan tujuan layanan sebelum menjalankannya. Bila manifest, kunci, atau prosedur format A belum tersedia, simpan paket terenkripsi dan selesaikan prasyarat itu sebelum membuka layanan.

Untuk memeriksa paket dengan klien PostgreSQL 17, dari direktori penerima gunakan area kerja privat yang cukup besar. Nama file pada daftar runtime dapat mengungkap topologi; simpan keluaran di area tersebut. Perintah ini hanya membaca paket.

```bash
set -euo pipefail
umask 077
W=$(mktemp -d "${PRIVATE_RESTORE_DIR:?}/kingston.XXXXXXXX")
age -d -i "${AGE_ID:?}" -o "$W/manifest.json" manifest.json.age
age -d -i "$AGE_ID" -o "$W/supabase.dump" supabase.dump.age
age -d -i "$AGE_ID" runtime.tar.age | tar -tf - > "$W/runtime-files.txt"
pg_restore --list "$W/supabase.dump" > "$W/archive.toc"
```

Jika daftar arsip terbaca, susun daftar TOC restore dari manifest dan bootstrap PG17 pada A. Tinjau objek bawaan Auth/Storage, dependensi extension, role dan grant agar sesuai dengan target. DBA memuat entri terpilih dari arsip memakai `pg_restore --use-list` ke **DB A saja**, dengan penghentian saat error; cocokkan histori migrasi Auth dari arsip dengan histori bootstrap pada target. Petakan entri yang sudah terpasang dan yang masih hilang. Cocokkan dahulu trigger, publication, hook, dan grant yang diarsipkan dengan target sebelum menjalankan penyesuaian Auth dari bagian 5. Aktifkan GoTrue sesudah rekonsiliasi. Jika format berbeda atau dependensi belum cocok, pulihkan sesuai format yang dibuat pada rehearsal. Hapus plaintext di media sementara setelah verifikasi sesuai prosedur penyimpanan privat.

Pada A, verifikasi fingerprint manifest, lima sequence, 83 ACL, 111 FK aplikasi, lima definisi fungsi dan hash 11 file runtime. Angka pembanding rehearsal adalah 160.105 baris di 81 tabel. Catat hasil server baru, kemudian hentikan stack A dan pertahankan volume/paket serta bukti agregatnya.

**B — bawa seluruh perubahan setelah 30 November.** Identifikasi instance self-hosted yang meneruskan dataset A dari identitas proyek/volume, asal restore dan riwayat writer. Tetapkan batas waktu snapshot dalam UTC. Gunakan prosedur bagian 4 pada **donor self-hosted**. Selama jendela konsistensi donor yang disetujui, selaraskan inventaris dan dump dengan sequence, DDL, transaksi berjalan, upload Storage serta revisi runtime. Pakai snapshot DB yang sama untuk dump dan pembanding, atau pertahankan donor stabil sampai keduanya selesai. Simpan manifest B sendiri. Jika ada dua riwayat penulisan terpisah, selesaikan selisihnya bersama pemilik data sebelum menyatakan B terkini.

Pulihkan B secara penuh ke **volume baru yang kosong** dengan bagian 3–5 dan format backup yang sesuai. Gunakan direktori runtime dan data terpisah untuk kedua pemulihan, termasuk mount Storage. Overlay rehearsal mengandung nama container dan bind mount tetap. Jalankan A dan B bergantian. Catat sumber semua mount milik A sebelum menghentikan layanannya. **Sebelum `up db auth` pertama di B**, siapkan override volume `postgres-data` dan `db-config` dengan nama baru, seperti contoh bagian 10. Pada setiap panggilan, sertakan override B dan direktori bind milik B untuk Storage, konfigurasi, fungsi serta aset bootstrap. Periksa konfigurasi Compose efektif secara privat. Pastikan volume data B belum dipakai dan semua sumber mount data dapat dibedakan dari A. Sesudah container B dibuat dengan `create`, periksa label proyek/service dan `Mounts` sebelum `start`. Simpan catatan mount kedua stack di luar Git. Mulai bootstrap hanya setelah perbandingan lulus.

| Periksa di B sebelum UAT | Bukti terhadap donor pada waktu batas B |
| --- | --- |
| QC/QA, histori, akun | Fingerprint per tabel dan sequence, FK, UUID dan identitas Auth, hash sandi, blokir serta profil/role/plant. Bandingkan konfigurasi MFA/SSO bila berisi data. Mulai sesi baru, uji login pemilik akun dan penolakan akses lintas plant. Cocokkan laporan pada plant dan periode yang sama, termasuk Neon/FDW bila dipakai. |
| Fungsi dan akses DB | Cocokkan definisi RPC, view, trigger, extension, publication, RLS, owner dan grant, termasuk fungsi di `form_qc_private` jika tersedia. Uji satu RPC laporan dengan role operasional. |
| Edge, Storage dan integrasi | Inventaris slug, revisi dan dependensi Edge yang benar-benar dipakai, termasuk `import-labhar`. Pasang secret untuk target melalui kanal privat. Bandingkan jumlah, ukuran, dan hash objek Storage beserta bucket/policy. Uji impor QA dua kali dengan kunci yang sama. Arahkan SMTP, webhook, Power BI, serta writer atau Cron yang diuji ke penerima uji. |

Catat ID A, ID B, UTC, SHA rilis, versi layanan dan hasil uji per item. File dump, daftar pengguna, hash sandi serta konfigurasi privat tetap di luar Git. Simpan konfigurasi aplikasi dan histori yang ditahan sebagaimana bagian 5. Bila B gagal, hentikan stack B, simpan bukti dan ulangi di volume baru. Jika perlu mengakses A kembali, gunakan runtime/mount A beserta artefak frontend yang cocok; pertahankan data uji B terpisah. Produksi Vercel tetap memakai sumber operasionalnya.

### 15.3 HTTPS melalui tunnel SSH

Sebelum bagian 3 dan 6, tetapkan `QC_HOST` dan `export QC_ORIGIN="https://${QC_HOST:?}:8443"` di shell operator. Gunakan nilai ini juga untuk origin publik Auth. Pilih hostname uji milik organisasi yang berbeda dari hostname Vercel. Pada Ubuntu, gunakan reverse proxy bagian 7 dengan `listen 127.0.0.1:443 ssl;`, SAN sertifikat untuk hostname uji, dan upstream `http://127.0.0.1:15735` dari bagian 6. Pada blok nginx untuk tunnel ini gunakan `proxy_set_header Host $http_host;` agar port dari browser diteruskan. Periksa listener aktif dengan `ss -lnt`, termasuk IPv6. Hanya jalur SSH admin yang perlu dapat dijangkau dari PC. Pertahankan binding privat juga untuk gateway, Studio, dan database.

Contoh memakai TCP **8443** di loopback PC dan **443** di loopback Ubuntu. Set hostname uji di hosts PC ke `127.0.0.1`. Untuk contoh ini origin browser adalah `https://NAMA-STAGING:8443`; gunakan origin lengkap itu untuk `SITE_URL`, `SUPABASE_PUBLIC_URL`, `QC_CANONICAL_APP_URL`, allowlist redirect, dan callback OAuth yang digunakan. `API_EXTERNAL_URL` mengikuti origin yang sama dengan path `/auth/v1`. Router backend menggunakan hostname uji sebagai `QC_PUBLIC_HOST`. Saat menyusun redirect di proxy, pertahankan origin eksternal beserta port. Percayai CA pada PC operator.

```bash
# Terminal PC pertama. Pakai alias SSH yang sudah diverifikasi.
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8443:127.0.0.1:443 "${UBUNTU_SSH:?}"
```

```bash
# Terminal PC kedua. QC_HOST berisi hostname sertifikat tanpa port.
curl --fail --silent --show-error --output /dev/null --write-out '%{http_code}\n' \
  --cacert "${STAGING_CA:?}" --resolve "${QC_HOST:?}:8443:127.0.0.1" \
  "https://${QC_HOST}:8443/login"
```

Harapkan HTTP 200 dan sertifikat valid. Pada PC yang sama, periksa respons preflight Edge sebelum mengunggah fixture. Isi `Access-Control-Allow-Origin` harus sama persis dengan origin HTTPS, termasuk port.

```bash
QC_ORIGIN="https://${QC_HOST:?}:8443"
curl --fail --silent --show-error --dump-header - --output /dev/null \
  --cacert "${STAGING_CA:?}" --resolve "${QC_HOST}:8443:127.0.0.1" \
  -X OPTIONS -H "Origin: $QC_ORIGIN" -H 'Access-Control-Request-Method: POST' \
  "$QC_ORIGIN/functions/v1/import-labhar"
```

Dari browser PC, uji login/logout, pembacaan laporan, impor QA fixture dan panggilan API pada origin yang sama. Periksa tujuan redirect dan endpoint di jaringan browser. Catat hasil sebagai bukti server baru. Menutup sesi SSH mengakhiri jalur uji dari PC.
