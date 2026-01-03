-- Schedule the hourly report
-- NOTE: Requires pg_cron and pg_net extensions enabled.

-- UPDATED: Using placeholders instead of Vault to avoid dependency issues.
-- PLEASE REPLACE THE PLACEHOLDERS BELOW WITH YOUR ACTUAL VALUES BEFORE RUNNING.

SELECT cron.schedule(
    'lims_hourly_report',
    '0 * * * *', -- At minute 0 past every hour
    $$
    SELECT net.http_post(
        -- Replace with your Supabase Project URL + Function path
        url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-hourly-report', 
        
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            -- Replace with your Service Role Key or Anon Key
            'Authorization', 'Bearer <YOUR_ANON_KEY>',
            -- Replace with the CRON_SECRET you defined in Edge Function env vars
            'x-cron-secret', '<YOUR_CRON_SECRET>'
        ),
        body := jsonb_build_object('run_at', now())
    )
    $$
);
