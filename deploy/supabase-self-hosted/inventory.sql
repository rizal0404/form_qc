-- Read-only source metadata for the Form QC self-hosted migration.
-- This query deliberately avoids account rows, job command text, and secrets.
SELECT
  current_setting('transaction_read_only') AS read_only,
  current_setting('server_version') AS postgres_version,
  current_setting('TimeZone') AS time_zone,
  current_setting('cron.timezone', true) AS cron_time_zone,
  pg_database_size(current_database()) AS database_bytes,
  (
    SELECT jsonb_object_agg(schema_name, metrics)
    FROM (
      SELECT
        ns.nspname AS schema_name,
        jsonb_build_object(
          'tables', count(*) FILTER (WHERE rel.relkind IN ('r','p')),
          'views', count(*) FILTER (WHERE rel.relkind IN ('v','m')),
          'sequences', count(*) FILTER (WHERE rel.relkind = 'S'),
          'rls_tables', count(*) FILTER (WHERE rel.relkind IN ('r','p') AND rel.relrowsecurity),
          'foreign_tables', count(*) FILTER (WHERE rel.relkind = 'f')
        ) AS metrics
      FROM pg_class AS rel
      JOIN pg_namespace AS ns ON ns.oid = rel.relnamespace
      WHERE ns.nspname IN ('public', 'smart_assistant')
      GROUP BY ns.nspname
    ) AS schemas
  ) AS schema_summary,
  (
    SELECT jsonb_agg(jsonb_build_object('name', extname, 'version', extversion) ORDER BY extname)
    FROM pg_extension
  ) AS extensions,
  (
    SELECT jsonb_agg(
      jsonb_build_object('job', jobname, 'schedule', schedule, 'active', active)
      ORDER BY jobname
    )
    FROM cron.job
  ) AS cron_jobs,
  (SELECT count(*) FROM storage.buckets) AS storage_buckets;
