import type { Pool, PoolClient } from 'pg';

/**
 * Fixed, read-only QC queries for the SA-102 reader role.
 *
 * This service deliberately does not import the application's general pool.
 * A future caller must inject a separately configured login pool that can only
 * assume `smart_assistant_reader`; no route or tool is wired to it yet.
 */
const READER_ROLE = 'smart_assistant_reader';
const QUERY_TIMEOUT_MS = 5_000;
const MAX_IDENTIFIER_COUNT = 20;
const MAX_DATE_RANGE_DAYS = 90;
const MAX_ANALYTIC_ROWS = 10_000;
const MAX_CATALOG_ROWS = 10_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const ROLE_NAME_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/iu;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const UTC_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

export type QcReaderCompleteness = 'COMPLETE' | 'PARTIAL' | 'EMPTY';
export type QcReaderErrorCode = 'INVALID_QUERY' | 'SCOPE_DENIED' | 'DATA_INTEGRITY_ERROR' | 'QUERY_TIMEOUT' | 'DATABASE_ERROR';

export class SmartAssistantQcReaderError extends Error {
  constructor(readonly code: QcReaderErrorCode) {
    super(code);
    this.name = 'SmartAssistantQcReaderError';
  }
}

export interface SmartAssistantQcFilters {
  sampleIds: readonly string[];
  dateFrom: string;
  dateTo: string;
  parameterCodes: readonly string[];
  sourceField: 'values' | 'production_values';
  validationMode: 'confirmed_only' | 'include_provisional';
}

/** Resolved by trusted server code using the plant's configured timezone/changeover. */
export interface SmartAssistantUtcInterval {
  fromInclusive: string;
  toExclusive: string;
}

export interface SmartAssistantQcParameter {
  code: string;
  name: string;
  unit: string | null;
  parameterType: string | null;
  category: string | null;
}

export interface SmartAssistantQcSample {
  id: string;
  name: string;
  category: string | null;
  productType: string | null;
  sampleType: string | null;
  /** SA-102 does not grant is_active; callers must treat this as unknown. */
  isActive: null;
  parameters: SmartAssistantQcParameter[];
}

export interface SmartAssistantQcCatalogResult {
  rows: readonly SmartAssistantQcSample[];
  totalRows: number;
  completeness: 'COMPLETE' | 'PARTIAL';
}

export interface SmartAssistantQcObservation {
  recordId: string;
  sampleId: string;
  sourceField: 'values' | 'production_values';
  parameterCode: string;
  unit: string | null;
  scheduledTime: string;
  status: string | null;
  validationStatus: string | null;
  /** False means the JSON key was absent; a present JSON null remains distinguishable. */
  valuePresent: boolean;
  value: unknown;
}

export interface SmartAssistantQcObservationResult {
  /** Empty when the exact population exceeds the processing cap. */
  rows: readonly SmartAssistantQcObservation[];
  totalRows: number;
  completeness: QcReaderCompleteness;
  analyticsAllowed: boolean;
}

interface AccessibleSampleRow {
  id: string;
}

interface CatalogDbRow {
  sample_id: string;
  sample_name: string;
  sample_category: string | null;
  product_type: string | null;
  sample_type: string | null;
  parameter_id: string | null;
  parameter_code: string | null;
  parameter_name: string | null;
  parameter_unit: string | null;
  parameter_type: string | null;
  parameter_category: string | null;
  total_rows: string;
}

interface ParameterCoverageRow {
  sample_id: string;
  parameter_code: string;
  match_count: string;
}

interface ObservationDbRow {
  record_id: string;
  sample_id: string;
  parameter_code: string;
  unit: string | null;
  scheduled_time: Date | string;
  status: string | null;
  validation_status: string | null;
  value_present: boolean;
  observed_value: unknown;
  total_rows: string;
}

const ACCESSIBLE_SAMPLES_SQL = `
SELECT sd.id
  FROM public.sample_definitions AS sd
 WHERE sd.id = ANY($1::uuid[])
 ORDER BY sd.id
`;

const CATALOG_SQL = `
SELECT sd.id AS sample_id,
       sd.name AS sample_name,
       sd.category AS sample_category,
       sd.product_type,
       sd.sample_type,
       p.id AS parameter_id,
       p.code AS parameter_code,
       p.name AS parameter_name,
       p.unit AS parameter_unit,
       p.parameter_type,
       p.category AS parameter_category,
       count(*) OVER ()::text AS total_rows
  FROM public.sample_definitions AS sd
  LEFT JOIN public.parameters AS p
    ON p.sample_definition_id = sd.id
 WHERE sd.id = ANY($1::uuid[])
 ORDER BY sd.id, p.code NULLS FIRST, p.id NULLS FIRST
 LIMIT $2
`;

const PARAMETER_COVERAGE_SQL = `
SELECT requested.sample_id,
       requested_code.parameter_code,
       count(p.id)::text AS match_count
  FROM unnest($1::uuid[]) AS requested(sample_id)
 CROSS JOIN unnest($2::text[]) AS requested_code(parameter_code)
  LEFT JOIN public.parameters AS p
    ON p.sample_definition_id = requested.sample_id
   AND p.code = requested_code.parameter_code
 GROUP BY requested.sample_id, requested_code.parameter_code
 ORDER BY requested.sample_id, requested_code.parameter_code
`;

const OBSERVATIONS_SQL = `
WITH selected_values AS (
    SELECT ar.id AS record_id,
           ar.sample_definition_id AS sample_id,
           p.code AS parameter_code,
           p.unit,
           ar.scheduled_time,
           ar.status,
           ar.validation_status,
           CASE $4::text
             WHEN 'values' THEN ar."values"
             WHEN 'production_values' THEN ar.production_values
             ELSE NULL::jsonb
           END AS value_document
      FROM public.analysis_records AS ar
      JOIN public.parameters AS p
        ON p.sample_definition_id = ar.sample_definition_id
     WHERE ar.sample_definition_id = ANY($1::uuid[])
       AND ar.scheduled_time >= $2::timestamptz
       AND ar.scheduled_time < $3::timestamptz
       AND p.code = ANY($5::text[])
)
SELECT record_id,
       sample_id,
       parameter_code,
       unit,
       scheduled_time,
       status,
       validation_status,
       COALESCE(value_document ? parameter_code, false) AS value_present,
       value_document -> parameter_code AS observed_value,
       count(*) OVER ()::text AS total_rows
  FROM selected_values
 ORDER BY scheduled_time, record_id, parameter_code
 LIMIT $6
`;

function fail(code: QcReaderErrorCode): never {
  throw new SmartAssistantQcReaderError(code);
}

function validateUuidList(value: readonly string[]): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_IDENTIFIER_COUNT) fail('INVALID_QUERY');
  const result = [...value];
  if (result.some(item => typeof item !== 'string' || !UUID_PATTERN.test(item))
      || new Set(result).size !== result.length) {
    throw new SmartAssistantQcReaderError('INVALID_QUERY');
  }
  return result;
}

function validateParameterCodes(value: readonly string[]): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_IDENTIFIER_COUNT) fail('INVALID_QUERY');
  const result = [...value];
  if (result.some(item => typeof item !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/u.test(item))
      || new Set(result).size !== result.length) fail('INVALID_QUERY');
  return result;
}

function validateDateKey(value: string): number {
  const match = DATE_PATTERN.exec(value);
  if (!match) fail('INVALID_QUERY');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    fail('INVALID_QUERY');
  }
  return date.getTime();
}

function validateFilters(value: SmartAssistantQcFilters): SmartAssistantQcFilters {
  if (value === null || typeof value !== 'object') fail('INVALID_QUERY');
  const sampleIds = validateUuidList(value.sampleIds);
  const parameterCodes = validateParameterCodes(value.parameterCodes);
  const startDay = validateDateKey(value.dateFrom);
  const endDay = validateDateKey(value.dateTo);
  const days = (endDay - startDay) / 86_400_000 + 1;
  if (days < 1 || days > MAX_DATE_RANGE_DAYS
      || (value.sourceField !== 'values' && value.sourceField !== 'production_values')
      || (value.validationMode !== 'confirmed_only' && value.validationMode !== 'include_provisional')) {
    fail('INVALID_QUERY');
  }
  return { ...value, sampleIds, parameterCodes };
}

function validateInterval(value: SmartAssistantUtcInterval): SmartAssistantUtcInterval {
  if (!value || typeof value !== 'object'
      || !UTC_TIMESTAMP_PATTERN.test(value.fromInclusive)
      || !UTC_TIMESTAMP_PATTERN.test(value.toExclusive)) fail('INVALID_QUERY');
  const start = Date.parse(value.fromInclusive);
  const end = Date.parse(value.toExclusive);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start
      || new Date(start).toISOString() !== value.fromInclusive
      || new Date(end).toISOString() !== value.toExclusive
      || end - start > (MAX_DATE_RANGE_DAYS + 1) * 86_400_000) fail('INVALID_QUERY');
  return value;
}

function exactCount(value: string): number {
  if (!/^\d+$/u.test(value)) fail('DATA_INTEGRITY_ERROR');
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) fail('DATA_INTEGRITY_ERROR');
  return count;
}

function isoTimestamp(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) fail('DATA_INTEGRITY_ERROR');
  return date.toISOString();
}

function isQueryTimeout(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === '57014';
}

/** Does not include raw SQL errors or input values in the public error. */
function toReaderError(error: unknown): SmartAssistantQcReaderError {
  if (error instanceof SmartAssistantQcReaderError) return error;
  return new SmartAssistantQcReaderError(isQueryTimeout(error) ? 'QUERY_TIMEOUT' : 'DATABASE_ERROR');
}

export class SmartAssistantQcReader {
  constructor(
    private readonly readerPool: Pick<Pool, 'connect'>,
    private readonly expectedSessionUser: string,
    private readonly queryTimeoutMs: number = QUERY_TIMEOUT_MS,
  ) {
    if (!ROLE_NAME_PATTERN.test(expectedSessionUser)
        || !Number.isSafeInteger(queryTimeoutMs)
        || queryTimeoutMs < 1
        || queryTimeoutMs > QUERY_TIMEOUT_MS) fail('INVALID_QUERY');
  }

  async getDataCatalog(actorUserId: string, requestedSampleIds: readonly string[]): Promise<SmartAssistantQcCatalogResult> {
    const actor = this.validateActor(actorUserId);
    const sampleIds = validateUuidList(requestedSampleIds);
    return this.inReadOnlyActorTransaction(actor, async client => {
      await this.assertSamplesVisible(client, sampleIds);
      const result = await client.query<CatalogDbRow>(CATALOG_SQL, [sampleIds, MAX_CATALOG_ROWS + 1]);
      const totalRows = result.rows.length === 0 ? 0 : exactCount(result.rows[0].total_rows);
      if (totalRows > MAX_CATALOG_ROWS) {
        if (result.rows.length !== MAX_CATALOG_ROWS + 1) fail('DATA_INTEGRITY_ERROR');
        return { rows: [], totalRows, completeness: 'PARTIAL' };
      }
      if (totalRows !== result.rows.length) fail('DATA_INTEGRITY_ERROR');

      const samples = new Map<string, SmartAssistantQcSample>();
      const codesBySample = new Map<string, Set<string>>();
      for (const row of result.rows) {
        let sample = samples.get(row.sample_id);
        if (!sample) {
          sample = {
            id: row.sample_id,
            name: row.sample_name,
            category: row.sample_category,
            productType: row.product_type,
            sampleType: row.sample_type,
            isActive: null,
            parameters: [],
          };
          samples.set(row.sample_id, sample);
          codesBySample.set(row.sample_id, new Set());
        }
        if (row.parameter_id === null) continue;
        if (row.parameter_code === null || row.parameter_name === null) fail('DATA_INTEGRITY_ERROR');
        const sampleCodes = codesBySample.get(row.sample_id);
        if (!sampleCodes || sampleCodes.has(row.parameter_code)) fail('DATA_INTEGRITY_ERROR');
        sampleCodes.add(row.parameter_code);
        sample.parameters.push({
          code: row.parameter_code,
          name: row.parameter_name,
          unit: row.parameter_unit,
          parameterType: row.parameter_type,
          category: row.parameter_category,
        });
      }
      const rows = [...samples.values()];
      if (rows.length !== sampleIds.length) fail('DATA_INTEGRITY_ERROR');
      return { rows, totalRows, completeness: 'COMPLETE' };
    });
  }

  async getObservations(
    actorUserId: string,
    rawFilters: SmartAssistantQcFilters,
    rawInterval: SmartAssistantUtcInterval,
  ): Promise<SmartAssistantQcObservationResult> {
    const actor = this.validateActor(actorUserId);
    const filters = validateFilters(rawFilters);
    const interval = validateInterval(rawInterval);
    return this.inReadOnlyActorTransaction(actor, async client => {
      await this.assertSamplesVisible(client, filters.sampleIds);
      const coverage = await client.query<ParameterCoverageRow>(PARAMETER_COVERAGE_SQL, [
        filters.sampleIds,
        filters.parameterCodes,
      ]);
      if (coverage.rows.length !== filters.sampleIds.length * filters.parameterCodes.length) {
        fail('DATA_INTEGRITY_ERROR');
      }
      for (const row of coverage.rows) {
        const matches = exactCount(row.match_count);
        if (matches === 0) fail('INVALID_QUERY');
        if (matches !== 1) fail('DATA_INTEGRITY_ERROR');
      }

      const result = await client.query<ObservationDbRow>(OBSERVATIONS_SQL, [
        filters.sampleIds,
        interval.fromInclusive,
        interval.toExclusive,
        filters.sourceField,
        filters.parameterCodes,
        MAX_ANALYTIC_ROWS + 1,
      ]);
      const totalRows = result.rows.length === 0 ? 0 : exactCount(result.rows[0].total_rows);
      if (totalRows > MAX_ANALYTIC_ROWS) {
        if (result.rows.length !== MAX_ANALYTIC_ROWS + 1) fail('DATA_INTEGRITY_ERROR');
        return { rows: [], totalRows, completeness: 'PARTIAL', analyticsAllowed: false };
      }
      if (totalRows !== result.rows.length) fail('DATA_INTEGRITY_ERROR');
      const rows: SmartAssistantQcObservation[] = result.rows.map(row => ({
        recordId: row.record_id,
        sampleId: row.sample_id,
        sourceField: filters.sourceField,
        parameterCode: row.parameter_code,
        unit: row.unit,
        scheduledTime: isoTimestamp(row.scheduled_time),
        status: row.status,
        validationStatus: row.validation_status,
        valuePresent: row.value_present,
        value: row.observed_value,
      }));
      return {
        rows,
        totalRows,
        completeness: totalRows === 0 ? 'EMPTY' : 'COMPLETE',
        analyticsAllowed: true,
      };
    });
  }

  private validateActor(actorUserId: string): string {
    if (typeof actorUserId !== 'string' || !UUID_PATTERN.test(actorUserId)) fail('INVALID_QUERY');
    return actorUserId;
  }

  private async assertSamplesVisible(client: PoolClient, sampleIds: readonly string[]): Promise<void> {
    const result = await client.query<AccessibleSampleRow>(ACCESSIBLE_SAMPLES_SQL, [sampleIds]);
    if (result.rows.length !== sampleIds.length) fail('SCOPE_DENIED');
  }

  private async inReadOnlyActorTransaction<T>(actorUserId: string, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.readerPool.connect();
    } catch (error) {
      throw toReaderError(error);
    }
    let transactionOpen = false;
    let destroyClient = false;
    try {
      await client.query('BEGIN READ ONLY');
      transactionOpen = true;
      await client.query('SET LOCAL ROLE smart_assistant_reader');
      await client.query('SET LOCAL row_security = on');
      await client.query(`SET LOCAL statement_timeout = '${this.queryTimeoutMs}ms'`);
      await client.query("SELECT set_config('smart_assistant.actor_id', $1, true)", [actorUserId]);

      const context = await client.query<{ role_name: string; login_name: string; read_only: string }>(
        "SELECT current_user AS role_name, session_user::text AS login_name, current_setting('transaction_read_only') AS read_only",
      );
      if (context.rows[0]?.role_name !== READER_ROLE
          || context.rows[0]?.login_name !== this.expectedSessionUser
          || context.rows[0]?.read_only !== 'on') {
        fail('DATABASE_ERROR');
      }

      const value = await operation(client);
      await client.query('COMMIT');
      transactionOpen = false;
      return value;
    } catch (error) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the original, sanitized error.
          destroyClient = true;
        }
      }
      throw toReaderError(error);
    } finally {
      client.release(destroyClient);
    }
  }
}
