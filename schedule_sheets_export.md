# Jadwal Ekspor Otomatis ke Google Sheets

File ini berisi panduan dan script SQL untuk menjadwalkan Edge Function `export-to-sheets` agar berjalan otomatis setiap hari menggunakan ekstensi `pg_cron` dan `pg_net` di Supabase.

## Prasyarat
1.  Fitur `pg_cron` tersedia di project Supabase Anda.
2.  Anda telah membuat Edge Function `export-to-sheets`.
3.  Anda telah menyimpan rahasia (secrets) berikut di Supabase Vault:
    *   `GOOGLE_CLIENT_ID`
    *   `GOOGLE_CLIENT_SECRET`
    *   `SUPABASE_SERVICE_ROLE_KEY`
4.  Pengguna telah menghubungkan akun Google mereka melalui UI, sehingga `google_refresh_token` tersimpan di database.

## Cara Penggunaan

1. Buka Dashboard Supabase Anda.
2. Masuk ke menu **SQL Editor**.
3. Copy script di bawah ini ke editor.
4. **PENTING**: Lakukan penggantian variabel berikut di dalam script:
    *   Ganti `YOUR_PROJECT_REF` dengan Reference ID project Anda (kode acak di URL dashboard, misal: `abcdefghijklm`).
    *   Ganti `YOUR_SERVICE_ROLE_KEY` dengan Service Role Key project Anda.
5. Klik **Run**.

---

## Script SQL

Copy kode berikut:

```sql
-- 1. Aktifkan ekstensi yang dibutuhkan jika belum ada
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- 2. Hapus jadwal lama jika sudah pernah dibuat (untuk menghindari duplikat saat update)
select cron.unschedule('daily-google-sheets-export-job');

-- 3. Buat jadwal baru
-- Format Cron: '0 3 * * *' artinya berjalan setiap hari pukul 03:00 pagi (UTC)
select
  cron.schedule(
    'daily-google-sheets-export-job',
    '0 3 * * *', 
    $$
    select
      net.http_post(
        -- URL Function: Ganti YOUR_PROJECT_REF
        url:='https://YOUR_PROJECT_REF.supabase.co/functions/v1/export-to-sheets',
        
        -- Headers: Ganti YOUR_SERVICE_ROLE_KEY
        headers:='{"Content-Type": "application/json", "Authorization": "Bearer YOUR_SERVICE_ROLE_KEY"}'::jsonb,
        
        -- Body bisa kosong karena function tidak memerlukan input dari cron
        body:='{}'::jsonb
      ) as request_id;
    $$
  );
```

---

## Cara Memantau (Monitoring)

Untuk memastikan job berjalan atau melihat log error:

```sql
select * from cron.job_run_details order by start_time desc limit 10;
```

Untuk melihat daftar job yang aktif:

```sql
select * from cron.job;
```