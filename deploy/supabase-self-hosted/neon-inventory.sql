-- Run on the approved Neon archive endpoint using a read-only connection.
-- Only catalog metadata is read. No archive rows or connection settings are returned.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '8s';
SET LOCAL lock_timeout = '2s';

WITH expected(name) AS (
  VALUES
    ('analysis_records_archive'),
    ('analysis_records_backup'),
    ('parameters_backup'),
    ('sample_definitions_backup'),
    ('analysis_measurements'),
    ('dim_parameters'),
    ('mv_hourly_stats')
), archive_relations AS (
  SELECT n.nspname AS schema_name, c.relname AS name, c.relkind, c.oid, c.reltuples
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  JOIN expected AS e ON e.name = c.relname
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
    AND n.nspname NOT LIKE 'pg_temp%'
)
SELECT
  e.name AS expected_relation,
  a.schema_name,
  a.relkind,
  CASE WHEN a.reltuples >= 0 THEN a.reltuples::bigint END AS estimated_rows,
  CASE WHEN a.relkind IN ('r', 'm') THEN pg_total_relation_size(a.oid) END AS bytes,
  (SELECT count(*) FROM pg_index i WHERE i.indrelid = a.oid) AS indexes
FROM expected AS e
LEFT JOIN archive_relations AS a ON a.name = e.name
ORDER BY e.name, a.schema_name;

COMMIT;
