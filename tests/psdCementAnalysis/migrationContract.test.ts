import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationPath = new URL(
  '../../supabase/migrations/20260803160000_create_psd_cements_analysis.sql',
  import.meta.url,
);
const nullableContextMigrationPath = new URL(
  '../../supabase/migrations/20260803170000_allow_nullable_psd_context.sql',
  import.meta.url,
);
const tabularEntryMigrationPath = new URL(
  '../../supabase/migrations/20260810100000_allow_tabular_psd_entry.sql',
  import.meta.url,
);
const initPath = new URL('../../server/src/db/init.sql', import.meta.url);

test('PSD migration defines versioned rows, strict constraints, RLS, audit, and indexes', async () => {
  const sql = await readFile(migrationPath, 'utf8');

  for (const fragment of [
    'CREATE TABLE IF NOT EXISTS public.psd_cement_import_batches',
    'CREATE TABLE IF NOT EXISTS public.psd_cements_analysis',
    'psd_cements_analysis_source_day_check',
    'psd_cements_analysis_dx_order_check',
    'psd_cements_analysis_result_sizes_check',
    'uq_psd_cements_analysis_active_business_key',
    'uq_psd_cements_analysis_active_file_row',
    'record_status = \'SUPERSEDED\'',
    'audit_psd_cement_change',
    'ENABLE ROW LEVEL SECURITY',
  ]) {
    assert.ok(sql.includes(fragment), `missing PSD schema fragment: ${fragment}`);
  }
});

test('PSD mutation is an authenticated transactional RPC with exactly-one mapping and direct DML revoked', async () => {
  const sql = await readFile(migrationPath, 'utf8');

  for (const fragment of [
    'CREATE OR REPLACE FUNCTION public.commit_psd_cement_import',
    'SECURITY DEFINER',
    "'{permissions,analysis,psd_analysis}'",
    'public.can_manage_psd_cement_sample',
    'public.can_view_psd_import_batch',
    'mapping_count_value <> 1',
    'exactly one live natural-key mapping',
    'requested_supersedes_id IS DISTINCT FROM existing_id',
    'REVOKE INSERT, UPDATE, DELETE, TRUNCATE',
    'GRANT EXECUTE ON FUNCTION public.commit_psd_cement_import(JSONB)',
  ]) {
    assert.ok(sql.includes(fragment), `missing PSD RPC fragment: ${fragment}`);
  }

  assert.doesNotMatch(sql, /service_role/i);
  assert.doesNotMatch(
    sql,
    /INSERT\s+INTO\s+public\.sample_definitions/i,
  );
});

test('REST bootstrap mirrors PSD tables, typed metrics, versioning, and validation helpers', async () => {
  const sql = await readFile(initPath, 'utf8');

  for (const fragment of [
    'CREATE TABLE IF NOT EXISTS psd_cement_import_batches',
    'CREATE TABLE IF NOT EXISTS psd_cements_analysis',
    'source_kt_3d NUMERIC',
    'ALTER COLUMN source_kt_3d DROP NOT NULL',
    'result_sizes JSONB NOT NULL',
    'supersedes_id UUID REFERENCES psd_cements_analysis',
    'is_valid_psd_result_sizes',
    'uq_psd_cements_analysis_active_business_key',
    'audit_psd_cement_change',
  ]) {
    assert.ok(sql.includes(fragment), `missing REST PSD bootstrap fragment: ${fragment}`);
  }
});

test('follow-up migration permits null context C:I without weakening PSD J:BQ validation', async () => {
  const sql = await readFile(nullableContextMigrationPath, 'utf8');

  for (const column of [
    'source_kt_3d',
    'source_kt_7d',
    'source_kt_28d',
    'source_residue_45_um_pct',
    'source_blaine',
    'source_btl',
    'source_loi',
  ]) {
    assert.match(sql, new RegExp(`ALTER COLUMN ${column} DROP NOT NULL`));
  }
  assert.match(sql, /PSD row context fields must be JSON numbers or null/);
  assert.match(sql, /\('dx10Um'\), \('dx50Um'\), \('dx90Um'\)/);
  assert.doesNotMatch(
    sql,
    /\('sourceLoi'\), \('dx10Um'\)/,
    'nullable context fields must not remain in the required numeric list',
  );
});

test('tabular entry migration permits source rows from flat CSV/XLSX while preserving legacy rows', async () => {
  const [migrationSql, initSql] = await Promise.all([
    readFile(tabularEntryMigrationPath, 'utf8'),
    readFile(initPath, 'utf8'),
  ]);

  assert.match(migrationSql, /DROP CONSTRAINT IF EXISTS psd_cements_analysis_source_excel_row_check/);
  assert.match(migrationSql, /CHECK \(source_excel_row BETWEEN 2 AND 32767\)/);
  assert.match(initSql, /CHECK \(source_excel_row BETWEEN 2 AND 32767\)/);
  assert.doesNotMatch(migrationSql, /UPDATE\s+public\.psd_cements_analysis/i);
  assert.doesNotMatch(migrationSql, /DELETE\s+FROM\s+public\.psd_cements_analysis/i);
});
