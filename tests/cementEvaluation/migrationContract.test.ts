import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationPath = new URL(
  '../../supabase/migrations/20260729120000_create_cement_evaluation_config.sql',
  import.meta.url,
);
const targetRpcMigrationPath = new URL(
  '../../supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql',
  import.meta.url,
);
const readAccessRepairMigrationPath = new URL(
  '../../supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql',
  import.meta.url,
);
const crossPlantProfileMigrationPath = new URL(
  '../../supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql',
  import.meta.url,
);
const initPath = new URL('../../server/src/db/init.sql', import.meta.url);

test('migration defines additive tables, constraints, scoped RLS, and audit triggers', async () => {
  const sql = await readFile(migrationPath, 'utf8');

  for (const requiredFragment of [
    'CREATE TABLE IF NOT EXISTS public.cement_evaluation_profiles',
    'CREATE TABLE IF NOT EXISTS public.cement_evaluation_parameter_map',
    'CREATE TABLE IF NOT EXISTS public.cement_evaluation_targets',
    'cement_evaluation_profiles_no_active_overlap',
    'cement_evaluation_parameter_map_no_active_overlap',
    'cement_evaluation_targets_no_approved_overlap',
    'validate_cement_evaluation_target_unit',
    'can_access_cement_evaluation_sample',
    "'{permissions,analysis,cement_evaluation}'",
    'audit_cement_evaluation_change',
    'ENABLE ROW LEVEL SECURITY',
  ]) {
    assert.ok(sql.includes(requiredFragment), `missing ${requiredFragment}`);
  }
});

test('seed uses sample names as natural keys and does not insert provisional targets', async () => {
  const sql = await readFile(migrationPath, 'utf8');

  assert.ok(sql.includes("'CM 552 PCC'"));
  assert.ok(sql.includes("'CM 553 PCC'"));
  assert.ok(sql.includes("'CL 5 XRD (D)'"));
  assert.doesNotMatch(
    sql,
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i,
  );
  assert.doesNotMatch(
    sql,
    /INSERT\s+INTO\s+public\.cement_evaluation_targets/i,
  );
});

test('direct Supabase target mutation uses an authenticated transactional RPC', async () => {
  const sql = await readFile(targetRpcMigrationPath, 'utf8');

  for (const requiredFragment of [
    'CREATE OR REPLACE FUNCTION public.save_cement_evaluation_targets',
    'SECURITY DEFINER',
    "role IN ('admin', 'manager')",
    "jsonb_typeof(p_targets) <> 'array'",
    'ON CONFLICT (id) DO UPDATE',
    'GRANT EXECUTE',
    'TO authenticated',
    'REVOKE INSERT, UPDATE, DELETE',
  ]) {
    assert.ok(sql.includes(requiredFragment), `missing target RPC fragment: ${requiredFragment}`);
  }

  assert.doesNotMatch(sql, /service_role/i);
});

test('cement evaluation read helper preserves admin access and explicit grants', async () => {
  const sql = await readFile(readAccessRepairMigrationPath, 'utf8');

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.can_access_cement_evaluation_sample/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /lower\(btrim\(profile\.role::TEXT\)\)/);
  assert.match(sql, /profile_role TEXT/);
  assert.match(sql, /IF profile_role = 'admin' THEN\s+RETURN true;/);
  assert.doesNotMatch(sql, /\bcurrent_role\b/);
  assert.match(sql, /permissions,analysis,cement_evaluation/);
  assert.match(sql, /jsonb_typeof\(allowed_plants\) <> 'array'/);
  assert.match(sql, /REVOKE ALL ON FUNCTION[\s\S]+FROM PUBLIC/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION[\s\S]+TO authenticated/);
  assert.match(sql, /NOTIFY pgrst, 'reload schema'/);
});

test('cross-plant profile seed derives report mappings and handles unavailable XRD explicitly', async () => {
  const sql = await readFile(crossPlantProfileMigrationPath, 'utf8');

  for (const requiredFragment of [
    'cement_evaluation_profiles_xrd_source_check',
    "xrd_lag_method = 'NONE' AND xrd_sample_id IS NULL",
    'public.cement_report_conf',
    'config.feeder_config',
    'jsonb_array_elements',
    "('TONASA 4',  'CM 419 OPC'",
    "('TONASA 23', 'CM 2 PCC'",
    "'CL 4 XRD (D)'",
    "'CLINKER_H2O'",
    "'FA_PCT'",
    'Configured feeder source is missing or cross-plant',
    'LEFT JOIN public.parameters parameter_row',
    'configured_feeder_count',
    'feeder_count <> configured_feeder_count',
  ]) {
    assert.ok(sql.includes(requiredFragment), `missing cross-plant fragment: ${requiredFragment}`);
  }

  assert.doesNotMatch(
    sql,
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i,
  );
  assert.doesNotMatch(
    sql,
    /INSERT\s+INTO\s+public\.cement_evaluation_targets/i,
  );
  assert.doesNotMatch(sql, /populated_config_count/);
});

test('REST bootstrap contains the same three cement evaluation tables', async () => {
  const sql = await readFile(initPath, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS cement_evaluation_profiles'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS cement_evaluation_parameter_map'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS cement_evaluation_targets'));
  assert.ok(sql.includes('CREATE EXTENSION IF NOT EXISTS "btree_gist"'));
  assert.ok(sql.includes('cement_evaluation_profiles_xrd_source_check'));
});
