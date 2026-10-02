import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { summarizeQcObservations, type QcAnalyticalObservation } from '../../../shared/smartAssistant/qcAnalytics.ts';
import {
  SmartAssistantQcReader,
  SmartAssistantQcReaderError,
  type SmartAssistantQcFilters,
  type SmartAssistantUtcInterval,
} from '../../src/services/smartAssistant/qcReader.ts';

const DATABASE_NAME = 'smart_assistant_sa102_disposable';
const LOGIN_ROLE = 'smart_assistant_reader_test';
const MANAGER_ONE = '00000000-0000-0000-0000-000000000001';
const MANAGER_TWO = '00000000-0000-0000-0000-000000000002';
const SAMPLE_ONE = '00000000-0000-0000-0000-000000000401';
const SAMPLE_TWO = '00000000-0000-0000-0000-000000000402';
const RECORD_AT_START = '00000000-0000-0000-0000-000000000610';
const RECORD_AT_END = '00000000-0000-0000-0000-000000000617';

function disposablePort(): number {
  const configuredDatabase = process.env.SA201_DISPOSABLE_DATABASE;
  const configuredPort = process.env.SA201_DISPOSABLE_PORT;
  if (configuredDatabase !== DATABASE_NAME || !configuredPort || !/^\d{1,5}$/u.test(configuredPort)) {
    throw new Error('SA-201 runner requires the exact loopback disposable harness database and port.');
  }
  const port = Number(configuredPort);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('SA-201 runner received an invalid disposable port.');
  }
  return port;
}

const filters: SmartAssistantQcFilters = {
  sampleIds: [SAMPLE_ONE],
  dateFrom: '2026-01-01',
  dateTo: '2026-01-01',
  parameterCodes: ['SiO2'],
  sourceField: 'values',
  validationMode: 'include_provisional',
};
const interval: SmartAssistantUtcInterval = {
  fromInclusive: '2026-01-01T00:00:00.000Z',
  toExclusive: '2026-01-02T00:00:00.000Z',
};

async function expectReaderError(
  operation: () => Promise<unknown>,
  expectedCode: SmartAssistantQcReaderError['code'],
): Promise<void> {
  try {
    await operation();
  } catch (error) {
    assert.ok(error instanceof SmartAssistantQcReaderError, 'reader errors must be sanitized');
    assert.equal(error.code, expectedCode);
    return;
  }
  assert.fail(`Expected reader error ${expectedCode}.`);
}

async function assertPoolContextCleared(pool: Pool): Promise<void> {
  const result = await pool.query<{ role_name: string; actor_context: string | null }>(
    "SELECT current_user::text AS role_name, current_setting('smart_assistant.actor_id', true) AS actor_context",
  );
  assert.equal(result.rows[0]?.role_name, LOGIN_ROLE, 'SET LOCAL ROLE must not leak out of the transaction');
  assert.ok(result.rows[0]?.actor_context === null || result.rows[0]?.actor_context === '', 'actor GUC must be transaction-local');
}

async function assertLoginHasNoDirectQcPrivileges(pool: Pool): Promise<void> {
  for (const sql of [
    'SELECT id FROM public.analysis_records LIMIT 1',
    `INSERT INTO public.analysis_records (id, sample_definition_id, status)
     VALUES ('00000000-0000-0000-0000-000000000699', '${SAMPLE_ONE}', 'scheduled')`,
  ]) {
    let denied = false;
    try {
      await pool.query(sql);
    } catch (error) {
      denied = error !== null && typeof error === 'object' && 'code' in error && error.code === '42501';
    }
    assert.ok(denied, 'disposable login must not inherit reader SELECT or QC write privileges');
  }
}

async function runBaseline(reader: SmartAssistantQcReader, pool: Pool): Promise<void> {
  await assertLoginHasNoDirectQcPrivileges(pool);

  const catalogOne = await reader.getDataCatalog(MANAGER_ONE, [SAMPLE_ONE]);
  assert.equal(catalogOne.completeness, 'COMPLETE');
  assert.equal(catalogOne.totalRows, 1);
  assert.equal(catalogOne.rows.length, 1);
  assert.equal(catalogOne.rows[0]?.id, SAMPLE_ONE);
  assert.equal(catalogOne.rows[0]?.isActive, null, 'the reader must not invent an is_active value without a grant');
  assert.equal(catalogOne.rows[0]?.parameters[0]?.code, 'SiO2');
  await assertPoolContextCleared(pool);

  await expectReaderError(() => reader.getDataCatalog(MANAGER_ONE, [SAMPLE_TWO]), 'SCOPE_DENIED');
  await expectReaderError(() => reader.getDataCatalog(MANAGER_ONE, [SAMPLE_ONE, SAMPLE_TWO]), 'SCOPE_DENIED');

  const catalogTwo = await reader.getDataCatalog(MANAGER_TWO, [SAMPLE_TWO]);
  assert.equal(catalogTwo.rows.length, 1);
  assert.equal(catalogTwo.rows[0]?.id, SAMPLE_TWO, 'the second actor must receive only its own RLS scope');
  await assertPoolContextCleared(pool);

  const result = await reader.getObservations(MANAGER_ONE, filters, interval);
  assert.equal(result.completeness, 'COMPLETE');
  assert.equal(result.analyticsAllowed, true);
  assert.equal(result.totalRows, 7, 'the interval must include its start, exclude its end, and respect RLS');
  assert.equal(result.rows.length, 7);
  const byId = new Map(result.rows.map(row => [row.recordId, row]));
  assert.ok(byId.has(RECORD_AT_START), 'the inclusive UTC start must be returned');
  assert.ok(!byId.has(RECORD_AT_END), 'the exclusive UTC end must not be returned');
  assert.equal(byId.get(RECORD_AT_START)?.value, 21.4);
  assert.equal(byId.get('00000000-0000-0000-0000-000000000611')?.value, 0, 'numeric zero must be retained');
  assert.deepEqual(
    [byId.get('00000000-0000-0000-0000-000000000612')?.valuePresent, byId.get('00000000-0000-0000-0000-000000000612')?.value],
    [false, null],
    'an absent JSON key must remain distinct from a present JSON null',
  );
  assert.deepEqual(
    [byId.get('00000000-0000-0000-0000-000000000613')?.valuePresent, byId.get('00000000-0000-0000-0000-000000000613')?.value],
    [true, null],
  );
  assert.equal(byId.get('00000000-0000-0000-0000-000000000614')?.value, 'invalid');
  assert.equal(byId.get('00000000-0000-0000-0000-000000000615')?.validationStatus, 'pending');
  assert.equal(byId.get('00000000-0000-0000-0000-000000000616')?.status, 'scheduled');
  assert.ok(result.rows.every(row => row.sampleId === SAMPLE_ONE), 'out-of-scope sample rows must not leak');

  const analyticsInput: QcAnalyticalObservation[] = result.rows.map(row => ({
    recordId: row.recordId,
    sampleId: row.sampleId,
    sourceField: row.sourceField,
    parameterCode: row.parameterCode,
    unit: row.unit,
    scheduledTime: row.scheduledTime,
    status: row.status,
    validationStatus: row.validationStatus,
    value: row.valuePresent ? row.value : undefined,
  }));
  const metric = summarizeQcObservations(analyticsInput, filters.validationMode)[0];
  assert.ok(metric);
  assert.deepEqual(metric.counts, { total: 7, valid: 3, missing: 2, invalid: 1, excluded: 1, provisional: 1 });

  const productionResult = await reader.getObservations(MANAGER_ONE, { ...filters, sourceField: 'production_values' }, interval);
  assert.equal(productionResult.rows.find(row => row.recordId === RECORD_AT_START)?.value, 31.4);
  await assertPoolContextCleared(pool);

  await expectReaderError(
    () => reader.getObservations(MANAGER_ONE, { ...filters, parameterCodes: ['NOT_REGISTERED'] }, interval),
    'INVALID_QUERY',
  );
  await assertPoolContextCleared(pool);
  console.log('SA-201 disposable baseline PASS: catalog, scope isolation, half-open UTC range, JSON null/zero, completeness counts, and pool context.');
}

async function runRowCap(reader: SmartAssistantQcReader, pool: Pool): Promise<void> {
  const startedAt = performance.now();
  const result = await reader.getObservations(MANAGER_ONE, filters, interval);
  const elapsedMs = Math.round(performance.now() - startedAt);
  assert.equal(result.completeness, 'PARTIAL');
  assert.equal(result.analyticsAllowed, false);
  assert.equal(result.totalRows, 10_007);
  assert.deepEqual(result.rows, [], 'oversized populations must not yield a truncated aggregate input');
  await assertPoolContextCleared(pool);

  const timeoutReader = new SmartAssistantQcReader(pool, LOGIN_ROLE, 1);
  await expectReaderError(() => timeoutReader.getObservations(MANAGER_ONE, filters, interval), 'QUERY_TIMEOUT');
  await assertPoolContextCleared(pool);
  console.log(`SA-201 disposable row cap/timeout PASS: ${result.totalRows} rows, bounded request ${elapsedMs} ms, over-limit analytics refused.`);
}

async function main(): Promise<void> {
  const port = disposablePort();
  const pool = new Pool({
    host: '127.0.0.1',
    port,
    database: DATABASE_NAME,
    user: LOGIN_ROLE,
    max: 1,
    connectionTimeoutMillis: 2_000,
    idleTimeoutMillis: 1_000,
    ssl: false,
  });
  try {
    const reader = new SmartAssistantQcReader(pool, LOGIN_ROLE);
    if (process.argv.includes('--row-cap')) {
      await runRowCap(reader, pool);
    } else {
      await runBaseline(reader, pool);
    }
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  if (error instanceof SmartAssistantQcReaderError) {
    console.error(`SA-201 disposable runner failed: reader returned ${error.code}.`);
  } else {
    console.error('SA-201 disposable runner failed.');
    if (error instanceof Error) console.error(error.message);
  }
  process.exitCode = 1;
});
