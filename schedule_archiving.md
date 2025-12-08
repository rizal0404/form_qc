# Jadwal Archiving Otomatis (Supabase Cron)

File ini berisi panduan dan script SQL untuk menjadwalkan Edge Function `archiver` agar berjalan otomatis setiap hari menggunakan ekstensi `pg_cron` dan `pg_net` di Supabase.

## Prasyarat
Fitur `pg_cron` tersedia di project Supabase (Pro Plan mungkin diperlukan untuk custom schedule, tetapi fitur dasar biasanya tersedia).

## Cara Penggunaan

1. Buka Dashboard Supabase Anda.
2. Masuk ke menu **SQL Editor**.
3. Copy script di bawah ini ke editor.
4. **PENTING**: Lakukan penggantian variabel berikut di dalam script:
    *   Ganti `YOUR_PROJECT_REF` dengan Reference ID project Anda (kode acak di URL dashboard, misal: `abcdefghijklm`).
    *   Ganti `YOUR_SERVICE_ROLE_KEY` dengan Service Role Key project Anda (dapat ditemukan di **Project Settings > API > service_role key**). Jangan gunakan Anon Key.
5. Klik **Run**.

---

## Script SQL

Copy kode berikut:

```sql
-- 1. Aktifkan ekstensi yang dibutuhkan
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- 2. Hapus jadwal lama jika sudah pernah dibuat (untuk menghindari duplikat saat update)
select cron.unschedule('archive-old-records-job');

-- 3. Buat jadwal baru
-- Format Cron: '0 2 * * *' artinya berjalan setiap hari pukul 02:00 pagi (UTC)
select
  cron.schedule(
    'archive-old-records-job',
    '0 2 * * *', 
    $$
    select
      net.http_post(
        -- URL Function: Ganti YOUR_PROJECT_REF
        url:='https://YOUR_PROJECT_REF.supabase.co/functions/v1/archiver',
        
        -- Headers: Ganti YOUR_SERVICE_ROLE_KEY
        headers:='{"Content-Type": "application/json", "Authorization": "Bearer YOUR_SERVICE_ROLE_KEY"}'::jsonb,
        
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
