-- Migration: Schedule Daily Backup Sync
-- This migration:
-- 1. Enables pg_cron and pg_net extensions
-- 2. Creates a cron job to invoke the 'replicator' edge function
-- 3. Schedule: 03:00 WITA (Asia/Makassar) = 19:00 UTC (Previous Day)

-- 1. Enable extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Create the cron job
-- Note: Replace with your actual project URL if different
-- We use pg_net to make an HTTP request to the Edge Function
SELECT cron.schedule(
    'backup-sync-daily',          -- Job name
    '0 19 * * *',                 -- Schedule: 19:00 UTC (03:00 WITA)
    $$
    SELECT
      net.http_post(
          url:='https://hbdpqdqtmgvcefrlrgki.supabase.co/functions/v1/replicator',
          headers:='{"Content-Type": "application/json"}'::jsonb,
          body:='{}'::jsonb
      ) as request_id;
    $$
);

-- 3. Verify the job was created
-- SELECT * FROM cron.job WHERE jobname = 'backup-sync-daily';
