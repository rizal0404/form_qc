-- Migration: Schedule NCQR Auto-Detect Hourly Cron
-- Timestamp: 20260529120000
-- Purpose: Trigger ncqr-auto-detect Edge Function every hour at minute 5 using pg_cron and pg_net.

-- 1. Enable pg_cron and pg_net extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Schedule the NCQR auto-detect cron job
-- Runs every hour at minute 5 (e.g., 01:05, 02:05, etc.) to scan newly entered hourly records
SELECT cron.schedule(
    'ncqr-auto-detect-hourly',     -- Job name
    '5 * * * *',                   -- Schedule: minute 5 every hour
    $$
    SELECT
      net.http_post(
          url:='https://hbdpqdqtmgvcefrlrgki.supabase.co/functions/v1/ncqr-auto-detect',
          headers:='{
              "Content-Type": "application/json",
              "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhiZHBxZHF0bWd2Y2VmcmxyZ2tpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyNTUyMDUsImV4cCI6MjA4MDYxNTIwNX0.rSvGbSZz77H4tNU9NZZ5IUe1ecHhYpGgProRj6w6R9E"
          }'::jsonb,
          body:='{}'::jsonb
      ) as request_id;
    $$
);
