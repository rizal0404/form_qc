import {
  SMART_ASSISTANT_CONTRACT_VERSION, SMART_ASSISTANT_ERROR_CODES, SMART_ASSISTANT_LIMITS,
} from './contracts.ts';
import type {
  AnswerResponse, ChartSpec, ChatRequest, Dataset, DatasetColumn, DatasetValueReference,
  Evidence, EvidencePageRequest, ProviderId, ReadToolCall, ResolvedFilters, Scalar,
  SmartAssistantConfig,
} from './contracts.ts';
import { getMvpSourceDefinition, getMvpToolDefinition } from './catalog.ts';
import { isSupportedModelIdentifier, SUPPORTED_LLM_PROVIDERS } from './providers.ts';

type JsonObject = Record<string, unknown>;
export class ContractValidationError extends Error {
  readonly code = 'INVALID_QUERY';
  constructor(readonly path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'ContractValidationError';
  }
}

const fail = (path: string, reason: string): never => {
  throw new ContractValidationError(path, reason);
};

function object(value: unknown, keys: readonly string[], path: string): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return fail(path, 'expected a plain object');
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return fail(path, 'invalid object prototype');
  const actualKeys = Reflect.ownKeys(value);
  if (actualKeys.some(key => typeof key !== 'string' || !keys.includes(key))) {
    return fail(path, 'unknown fields are not permitted');
  }
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor)) return fail(`${path}.${key}`, 'required data field');
  }
  return value as JsonObject;
}

const WEB_OR_EXECUTABLE_TEXT = /(?:\b(?:https?|ftp|file|data|javascript|vbscript):|<\s*\/?\s*[a-z!][^>]*>)/iu;
const CONTROL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;

function string(value: unknown, path: string, maximum: number = SMART_ASSISTANT_LIMITS.maxLabelCharacters): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > maximum) {
    return fail(path, 'expected bounded nonblank text');
  }
  if (WEB_OR_EXECUTABLE_TEXT.test(value) || CONTROL_TEXT.test(value)) {
    return fail(path, 'HTML, external URLs, and executable URI text are not permitted');
  }
  return value;
}

function identifier(value: unknown, path: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/u.test(value)) {
    return fail(path, 'expected a bounded local identifier');
  }
  return value;
}

function uuid(value: unknown, path: string): string {
  if (typeof value !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)) {
    return fail(path, 'expected a UUID');
  }
  return value;
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') return fail(path, 'expected boolean');
  return value;
}

function integer(value: unknown, minimum: number, maximum: number, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    return fail(path, 'integer outside server limits');
  }
  return value;
}

function choice<T extends string>(value: unknown, options: readonly T[], path: string): T {
  if (typeof value !== 'string' || !options.includes(value as T)) return fail(path, 'unsupported value');
  return value as T;
}

function array(value: unknown, minimum: number, maximum: number, path: string): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
    return fail(path, 'array outside server limits');
  }
  // JSON arrays cannot have custom properties, holes, accessors, or symbols.
  if (Object.keys(value).length !== value.length
      || Reflect.ownKeys(value).length !== value.length + 1) return fail(path, 'invalid array shape');
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !('value' in descriptor)) return fail(path, 'required array data');
  }
  return value;
}

function uniqueStrings(
  value: unknown, minimum: number, maximum: number, path: string,
  validator: (item: unknown, itemPath: string) => string = identifier,
): string[] {
  const result = array(value, minimum, maximum, path).map((item, index) => validator(item, `${path}[${index}]`));
  if (new Set(result).size !== result.length) return fail(path, 'duplicate values are not permitted');
  return result;
}

function date(value: unknown, path: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return fail(path, 'expected calendar date');
  const instant = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 10) !== value) {
    return fail(path, 'invalid calendar date');
  }
  return value;
}

function timestamp(value: unknown, path: string): string {
  if (typeof value !== 'string'
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) {
    return fail(path, 'expected normalized UTC timestamp');
  }
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== value) return fail(path, 'invalid UTC timestamp');
  return value;
}

const nullable = <T>(value: unknown, path: string, validator: (value: unknown, path: string) => T): T | null =>
  value === null ? null : validator(value, path);

/** No coercion: empty text, numeric strings, NaN, and Infinity cannot become zero. */
export function validateNullableFiniteNumber(value: unknown, path = 'value'): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fail(path, 'expected finite number or null');
  return value;
}

function scalar(value: unknown, path: string): Scalar {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return validateNullableFiniteNumber(value, path);
  if (typeof value === 'string') return string(value, path, SMART_ASSISTANT_LIMITS.maxTextCharacters);
  return fail(path, 'expected a plain scalar');
}

export function validateResolvedFilters(input: unknown, path = 'filters'): ResolvedFilters {
  const value = object(input, ['sampleIds', 'dateFrom', 'dateTo', 'parameterCodes', 'sourceField', 'validationMode'], path);
  const from = date(value.dateFrom, `${path}.dateFrom`);
  const to = date(value.dateTo, `${path}.dateTo`);
  const inclusiveDays = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  if (inclusiveDays < 1 || inclusiveDays > SMART_ASSISTANT_LIMITS.maxDateRangeDays) {
    return fail(path, 'invalid or excessive date range');
  }
  return {
    sampleIds: uniqueStrings(value.sampleIds, 1, SMART_ASSISTANT_LIMITS.maxIdentifiers, `${path}.sampleIds`, uuid),
    dateFrom: from, dateTo: to,
    parameterCodes: uniqueStrings(value.parameterCodes, 1, SMART_ASSISTANT_LIMITS.maxIdentifiers, `${path}.parameterCodes`),
    sourceField: choice(value.sourceField, ['values', 'production_values'], `${path}.sourceField`),
    validationMode: choice(value.validationMode, ['confirmed_only', 'include_provisional'], `${path}.validationMode`),
  };
}

export function validateChatRequest(input: unknown): ChatRequest {
  const value = object(input, ['clientRequestId', 'conversationId', 'question', 'presentation', 'filters'], 'request');
  return {
    clientRequestId: uuid(value.clientRequestId, 'request.clientRequestId'),
    conversationId: nullable(value.conversationId, 'request.conversationId', uuid),
    question: string(value.question, 'request.question', SMART_ASSISTANT_LIMITS.maxQuestionCharacters),
    presentation: choice(value.presentation, ['auto', 'text', 'table', 'chart', 'image'], 'request.presentation'),
    filters: value.filters === null ? null : validateResolvedFilters(value.filters),
  };
}

export function validateEvidencePageRequest(input: unknown): EvidencePageRequest {
  const value = object(input, ['runId', 'cursor', 'pageSize'], 'evidenceRequest');
  return {
    runId: uuid(value.runId, 'evidenceRequest.runId'),
    cursor: nullable(value.cursor, 'evidenceRequest.cursor', identifier),
    pageSize: integer(value.pageSize, 1, SMART_ASSISTANT_LIMITS.maxResultRows, 'evidenceRequest.pageSize'),
  };
}

/** Shape validation only: this never executes a tool or grants its source scope. */
export function validateToolCall(input: unknown): ReadToolCall {
  const call = object(input, ['id', 'name', 'arguments'], 'toolCall');
  identifier(call.id, 'toolCall.id');
  const definition = getMvpToolDefinition(call.name);
  if (!definition) return fail('toolCall.name', 'unregistered or disabled extension tool');
  const grain = (value: unknown) => choice(value, ['observation', 'hourly', 'daily', 'monthly', 'summary'], 'toolCall.arguments.grain');
  switch (definition.name) {
    case 'get_data_catalog': {
      const args = object(call.arguments, ['sampleIds'], 'toolCall.arguments');
      uniqueStrings(args.sampleIds, 1, SMART_ASSISTANT_LIMITS.maxIdentifiers, 'toolCall.arguments.sampleIds', uuid);
      break;
    }
    case 'get_qc_summary':
    case 'get_qc_timeseries': {
      const args = object(call.arguments, ['filters', 'grain'], 'toolCall.arguments');
      validateResolvedFilters(args.filters); grain(args.grain);
      break;
    }
    case 'compare_qc_data': {
      const args = object(call.arguments, ['left', 'right', 'grain'], 'toolCall.arguments');
      validateResolvedFilters(args.left); validateResolvedFilters(args.right); grain(args.grain);
      break;
    }
    case 'get_recorded_abnormalities': {
      const args = object(call.arguments, ['filters', 'limit'], 'toolCall.arguments');
      validateResolvedFilters(args.filters);
      integer(args.limit, 1, SMART_ASSISTANT_LIMITS.maxResultRows, 'toolCall.arguments.limit');
      break;
    }
    case 'detect_anomaly_candidates': {
      const args = object(call.arguments, ['filters'], 'toolCall.arguments');
      validateResolvedFilters(args.filters);
      break;
    }
    case 'get_evidence_rows': validateEvidencePageRequest(call.arguments); break;
    default: return fail('toolCall.name', 'no MVP argument contract');
  }
  return input as ReadToolCall;
}

function validateColumn(input: unknown, path: string): DatasetColumn {
  const column = object(input, ['id', 'label', 'valueType', 'role', 'unit'], path);
  return {
    id: identifier(column.id, `${path}.id`), label: string(column.label, `${path}.label`),
    valueType: choice(column.valueType, ['number', 'string', 'boolean', 'date', 'datetime'], `${path}.valueType`),
    role: choice(column.role, ['dimension', 'measure'], `${path}.role`),
    unit: nullable(column.unit, `${path}.unit`, string),
  };
}

function validateEvidence(input: unknown, path: string): Evidence {
  const entry = object(input, [
    'id', 'sourceId', 'sourceRecordId', 'sampleId', 'productionDate', 'sourceField',
    'parameterCode', 'observedValue', 'observedAt', 'sourceUpdatedAt', 'sourceImportedAt',
  ], path);
  if (!getMvpSourceDefinition(entry.sourceId)) return fail(`${path}.sourceId`, 'unregistered or disabled source');
  identifier(entry.id, `${path}.id`); identifier(entry.sourceRecordId, `${path}.sourceRecordId`);
  uuid(entry.sampleId, `${path}.sampleId`); date(entry.productionDate, `${path}.productionDate`);
  nullable(entry.sourceField, `${path}.sourceField`, (value, p) => choice(value, ['values', 'production_values'], p));
  nullable(entry.parameterCode, `${path}.parameterCode`, identifier);
  scalar(entry.observedValue, `${path}.observedValue`);
  nullable(entry.observedAt, `${path}.observedAt`, timestamp);
  nullable(entry.sourceUpdatedAt, `${path}.sourceUpdatedAt`, timestamp);
  nullable(entry.sourceImportedAt, `${path}.sourceImportedAt`, timestamp);
  if (entry.sourceId === 'analysis_records' && (entry.sourceField === null || entry.parameterCode === null)) {
    return fail(path, 'QC evidence requires field and parameter namespace');
  }
  return input as Evidence;
}

function validateDataset(input: unknown, evidenceById: Map<string, Evidence>, path: string, allowEvidenceFreeRows = false): Dataset {
  const dataset = object(input, [
    'id', 'label', 'grain', 'filters', 'timezone', 'dayChangeoverTime', 'columns', 'rows',
    'counts', 'completeness', 'display', 'evidenceIds', 'evidencePage', 'provenance',
  ], path);
  identifier(dataset.id, `${path}.id`); string(dataset.label, `${path}.label`);
  choice(dataset.grain, ['observation', 'hourly', 'daily', 'monthly', 'summary'], `${path}.grain`);
  const filters = validateResolvedFilters(dataset.filters, `${path}.filters`);
  const timeZone = string(dataset.timezone, `${path}.timezone`);
  try { new Intl.DateTimeFormat('en-US', { timeZone }).format(0); }
  catch { return fail(`${path}.timezone`, 'invalid IANA timezone'); }
  if (typeof dataset.dayChangeoverTime !== 'string'
      || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u.test(dataset.dayChangeoverTime)) {
    return fail(`${path}.dayChangeoverTime`, 'invalid changeover time');
  }
  const columns = array(dataset.columns, 1, SMART_ASSISTANT_LIMITS.maxColumns, `${path}.columns`)
    .map((column, index) => validateColumn(column, `${path}.columns[${index}]`));
  if (new Set(columns.map(column => column.id)).size !== columns.length) return fail(path, 'duplicate column IDs');
  const evidenceIds = uniqueStrings(dataset.evidenceIds, 0, SMART_ASSISTANT_LIMITS.maxEvidenceRows, `${path}.evidenceIds`);
  const provenance = object(dataset.provenance, [
    'sourceIds', 'methodVersion', 'validationPolicyVersion', 'targetVersion', 'mappingVersion',
    'queriedAt', 'sourceUpdatedAt', 'sourceImportedAt',
  ], `${path}.provenance`);
  const sourceIds = uniqueStrings(provenance.sourceIds, 1, SMART_ASSISTANT_LIMITS.maxIdentifiers, `${path}.provenance.sourceIds`);
  for (const id of sourceIds) if (!getMvpSourceDefinition(id)) return fail(path, 'unregistered or disabled dataset source');
  identifier(provenance.methodVersion, `${path}.provenance.methodVersion`);
  identifier(provenance.validationPolicyVersion, `${path}.provenance.validationPolicyVersion`);
  nullable(provenance.targetVersion, `${path}.provenance.targetVersion`, identifier);
  nullable(provenance.mappingVersion, `${path}.provenance.mappingVersion`, identifier);
  const queriedAt = timestamp(provenance.queriedAt, `${path}.provenance.queriedAt`);
  for (const field of ['sourceUpdatedAt', 'sourceImportedAt'] as const) {
    const sourceAt = nullable(provenance[field], `${path}.provenance.${field}`, timestamp);
    if (sourceAt && sourceAt > queriedAt) return fail(path, 'source freshness cannot be substituted by a future query timestamp');
  }
  for (const id of evidenceIds) {
    const entry = evidenceById.get(id);
    if (!entry || !sourceIds.includes(entry.sourceId) || !filters.sampleIds.includes(entry.sampleId)) {
      return fail(path, 'evidence must belong to dataset sources and selected samples');
    }
    if (entry.productionDate < filters.dateFrom || entry.productionDate > filters.dateTo) {
      return fail(path, 'evidence production date is outside dataset filter');
    }
    if (entry.sourceId === 'analysis_records'
        && (entry.sourceField !== filters.sourceField || !filters.parameterCodes.includes(entry.parameterCode!))) {
      return fail(path, 'QC evidence namespace does not match dataset filter');
    }
  }
  const rows = array(dataset.rows, 0, SMART_ASSISTANT_LIMITS.maxResultRows, `${path}.rows`);
  const rowIds = new Set<string>();
  rows.forEach((inputRow, index) => {
    const rowPath = `${path}.rows[${index}]`;
    const row = object(inputRow, ['id', 'values', 'evidenceIds'], rowPath);
    const id = identifier(row.id, `${rowPath}.id`);
    if (rowIds.has(id)) return fail(rowPath, 'duplicate row ID');
    rowIds.add(id);
    const values = object(row.values, columns.map(column => column.id), `${rowPath}.values`);
    for (const column of columns) {
      const value = values[column.id];
      if (value === null) continue;
      const cellPath = `${rowPath}.values.${column.id}`;
      if (column.valueType === 'number') validateNullableFiniteNumber(value, cellPath);
      else if (column.valueType === 'boolean') bool(value, cellPath);
      else if (column.valueType === 'date') date(value, cellPath);
      else if (column.valueType === 'datetime') timestamp(value, cellPath);
      else string(value, cellPath, SMART_ASSISTANT_LIMITS.maxTextCharacters);
    }
    const rowEvidence = uniqueStrings(row.evidenceIds, allowEvidenceFreeRows ? 0 : 1, SMART_ASSISTANT_LIMITS.maxEvidenceRows, `${rowPath}.evidenceIds`);
    if (rowEvidence.some(evidenceId => !evidenceIds.includes(evidenceId))) return fail(rowPath, 'row evidence missing from dataset');
  });
  const completeness = choice(dataset.completeness, ['COMPLETE', 'PARTIAL', 'EMPTY', 'ERROR'], `${path}.completeness`);
  let total: number | null = null;
  if (dataset.counts !== null) {
    const counts = object(dataset.counts, ['total', 'valid', 'missing', 'invalid', 'excluded', 'provisional'], `${path}.counts`);
    const parsed = ['total', 'valid', 'missing', 'invalid', 'excluded', 'provisional'].map(key => integer(counts[key], 0, Number.MAX_SAFE_INTEGER, `${path}.counts.${key}`));
    if (parsed[0] !== parsed[1] + parsed[2] + parsed[3] + parsed[4]) return fail(path, 'population counts do not reconcile');
    if (parsed[5] > parsed[1] + parsed[2] + parsed[3]) return fail(path, 'provisional count exceeds included population');
    total = parsed[0];
  }
  if (completeness === 'COMPLETE' && (total === null || total === 0 || rows.length === 0)) return fail(path, 'complete dataset requires known nonempty population');
  if (completeness === 'EMPTY' && (total !== 0 || rows.length !== 0 || evidenceIds.length !== 0)) return fail(path, 'empty dataset requires proven zero population');
  if (completeness === 'ERROR' && (dataset.counts !== null || rows.length !== 0 || evidenceIds.length !== 0)) return fail(path, 'failed query cannot claim zero counts or values');
  const display = object(dataset.display, ['truncated', 'reason'], `${path}.display`);
  const truncated = bool(display.truncated, `${path}.display.truncated`);
  nullable(display.reason, `${path}.display.reason`, (value, p) => choice(value, ['ROW_LIMIT', 'DOWNSAMPLED'], p));
  if (truncated !== (display.reason !== null)) return fail(path, 'display truncation reason is required exactly when truncated');
  const page = object(dataset.evidencePage, ['totalCount', 'nextCursor'], `${path}.evidencePage`);
  const evidenceCount = integer(page.totalCount, evidenceIds.length, Number.MAX_SAFE_INTEGER, `${path}.evidencePage.totalCount`);
  nullable(page.nextCursor, `${path}.evidencePage.nextCursor`, identifier);
  if ((evidenceCount > evidenceIds.length) !== (page.nextCursor !== null)) return fail(path, 'evidence pagination does not reconcile');
  return input as Dataset;
}

function reference(input: unknown, datasets: Map<string, Dataset>, path: string): DatasetValueReference {
  const ref = object(input, ['datasetId', 'rowId', 'columnId'], path);
  const dataset = datasets.get(identifier(ref.datasetId, `${path}.datasetId`));
  if (!dataset || !dataset.rows.some(row => row.id === ref.rowId)
      || !dataset.columns.some(column => column.id === ref.columnId)) return fail(path, 'value reference is outside trusted dataset');
  identifier(ref.rowId, `${path}.rowId`); identifier(ref.columnId, `${path}.columnId`);
  return input as DatasetValueReference;
}

function literal(input: unknown, path: string, maximum: number = SMART_ASSISTANT_LIMITS.maxTextCharacters): string {
  const value = string(input, path, maximum);
  if (/\p{N}/u.test(value)) return fail(path, 'numeric and date claims require dataset references');
  return value;
}

function chart(input: unknown, datasets: Map<string, Dataset>, path: string): ChartSpec {
  const spec = object(input, ['kind', 'datasetId', 'xColumnId', 'yColumnIds', 'zColumnId', 'title'], path);
  const kind = choice(spec.kind, ['line', 'bar', 'scatter', 'heatmap'], `${path}.kind`);
  const dataset = datasets.get(identifier(spec.datasetId, `${path}.datasetId`));
  if (!dataset || dataset.completeness === 'EMPTY' || dataset.completeness === 'ERROR') return fail(path, 'chart requires an available dataset');
  const columnById = new Map(dataset.columns.map(column => [column.id, column]));
  const x = columnById.get(identifier(spec.xColumnId, `${path}.xColumnId`));
  const ys = uniqueStrings(spec.yColumnIds, 1, 6, `${path}.yColumnIds`).map(id => columnById.get(id));
  if (!x || ys.some(column => !column)) return fail(path, 'chart columns are outside dataset');
  if (kind !== 'heatmap' && ys.some(column => column!.valueType !== 'number')) return fail(path, 'chart measures must be numeric');
  if (kind === 'scatter' && (x.valueType !== 'number' || ys.length !== 1)) return fail(path, 'scatter requires one numeric X and Y');
  if (kind === 'heatmap') {
    const z = columnById.get(identifier(spec.zColumnId, `${path}.zColumnId`));
    if (!z || z.valueType !== 'number' || ys.length !== 1) return fail(path, 'heatmap requires a numeric value column and one Y');
  } else if (spec.zColumnId !== null) return fail(path, 'Z column is only available for heatmap');
  if (dataset.rows.length * ys.length > SMART_ASSISTANT_LIMITS.maxChartPoints) return fail(path, 'chart exceeds point cap');
  literal(spec.title, `${path}.title`, SMART_ASSISTANT_LIMITS.maxLabelCharacters);
  return input as ChartSpec;
}

/** Semantic references must resolve to server-produced datasets. This is not DB authenticity proof. */
export function validateAnswerResponse(input: unknown, options: { allowEvidenceFreeRows?: boolean } = {}): AnswerResponse {
  const value = object(input, ['contractVersion', 'runId', 'conversationId', 'status', 'blocks', 'datasets', 'evidence', 'warnings'], 'answer');
  choice(value.contractVersion, [SMART_ASSISTANT_CONTRACT_VERSION], 'answer.contractVersion');
  uuid(value.runId, 'answer.runId'); uuid(value.conversationId, 'answer.conversationId');
  const status = choice(value.status, ['COMPLETE', 'PARTIAL', 'EMPTY', 'ERROR', 'NEEDS_CLARIFICATION', 'REFUSED'], 'answer.status');
  const evidence = array(value.evidence, 0, SMART_ASSISTANT_LIMITS.maxEvidenceRows, 'answer.evidence')
    .map((entry, index) => validateEvidence(entry, `answer.evidence[${index}]`));
  const evidenceById = new Map(evidence.map(entry => [entry.id, entry]));
  if (evidenceById.size !== evidence.length) return fail('answer.evidence', 'duplicate evidence ID');
  const datasets = array(value.datasets, 0, SMART_ASSISTANT_LIMITS.maxDatasets, 'answer.datasets')
    .map((dataset, index) => validateDataset(dataset, evidenceById, `answer.datasets[${index}]`, options.allowEvidenceFreeRows === true));
  const datasetById = new Map(datasets.map(dataset => [dataset.id, dataset]));
  if (datasetById.size !== datasets.length) return fail('answer.datasets', 'duplicate dataset ID');
  const usedEvidence = new Set(datasets.flatMap(dataset => dataset.evidenceIds));
  if (evidence.some(entry => !usedEvidence.has(entry.id))) return fail('answer.evidence', 'unreferenced evidence is not permitted');
  const blocks = array(value.blocks, 0, SMART_ASSISTANT_LIMITS.maxBlocks, 'answer.blocks');
  blocks.forEach((inputBlock, index) => {
    const path = `answer.blocks[${index}]`;
    if (!inputBlock || typeof inputBlock !== 'object') return fail(path, 'expected answer block');
    const typeDescriptor = Object.getOwnPropertyDescriptor(inputBlock, 'type');
    const type = typeDescriptor && 'value' in typeDescriptor ? typeDescriptor.value : undefined;
    if (type === 'text') {
      const block = object(inputBlock, ['type', 'segments'], path);
      const segments = array(block.segments, 1, 100, `${path}.segments`);
      let characters = 0;
      segments.forEach((inputSegment, segmentIndex) => {
        const segmentPath = `${path}.segments[${segmentIndex}]`;
        const descriptor = inputSegment && typeof inputSegment === 'object'
          ? Object.getOwnPropertyDescriptor(inputSegment, 'type') : undefined;
        const segmentType = descriptor && 'value' in descriptor ? descriptor.value : undefined;
        if (segmentType === 'literal') {
          const segment = object(inputSegment, ['type', 'text'], segmentPath);
          characters += literal(segment.text, `${segmentPath}.text`).length;
        } else if (segmentType === 'value') {
          const segment = object(inputSegment, ['type', 'reference'], segmentPath);
          reference(segment.reference, datasetById, `${segmentPath}.reference`);
        } else return fail(segmentPath, 'unsupported text segment');
      });
      if (characters > SMART_ASSISTANT_LIMITS.maxTextCharacters) return fail(path, 'text exceeds total character cap');
    } else if (type === 'table') {
      const block = object(inputBlock, ['type', 'datasetId', 'columnIds'], path);
      const dataset = datasetById.get(identifier(block.datasetId, `${path}.datasetId`));
      const columns = uniqueStrings(block.columnIds, 1, SMART_ASSISTANT_LIMITS.maxColumns, `${path}.columnIds`);
      if (!dataset || columns.some(id => !dataset.columns.some(column => column.id === id))) return fail(path, 'table columns are outside dataset');
    } else if (type === 'chart') {
      const block = object(inputBlock, ['type', 'spec'], path);
      chart(block.spec, datasetById, `${path}.spec`);
    } else if (type === 'image') {
      const block = object(inputBlock, ['type', 'mimeType', 'spec', 'artifactId', 'alt', 'caption'], path);
      choice(block.mimeType, ['image/png'], `${path}.mimeType`);
      chart(block.spec, datasetById, `${path}.spec`);
      nullable(block.artifactId, `${path}.artifactId`, identifier);
      literal(block.alt, `${path}.alt`); literal(block.caption, `${path}.caption`);
    } else return fail(path, 'unsupported answer block');
  });
  const warnings = array(value.warnings, 0, 12, 'answer.warnings');
  warnings.forEach((warning, index) => {
    const path = `answer.warnings[${index}]`;
    const parsed = object(warning, ['code', 'message', 'retryable'], path);
    choice(parsed.code, SMART_ASSISTANT_ERROR_CODES, `${path}.code`);
    string(parsed.message, `${path}.message`, SMART_ASSISTANT_LIMITS.maxTextCharacters);
    bool(parsed.retryable, `${path}.retryable`);
  });
  if (status === 'COMPLETE' && (datasets.length === 0 || datasets.some(dataset => dataset.completeness !== 'COMPLETE'))) return fail('answer.status', 'complete answer requires complete datasets');
  if (status === 'EMPTY' && (datasets.length === 0 || datasets.some(dataset => dataset.completeness !== 'EMPTY'))) return fail('answer.status', 'empty answer requires proven empty datasets');
  if (status === 'PARTIAL' && !warnings.some(warning => (warning as JsonObject).code === 'PARTIAL_DATA')) return fail('answer.warnings', 'partial answer requires explicit warning');
  if (status === 'ERROR' && (warnings.length === 0 || blocks.length !== 0 || datasets.some(dataset => dataset.completeness !== 'ERROR'))) return fail('answer.status', 'query error cannot include successful answer values');
  if ((status === 'NEEDS_CLARIFICATION' || status === 'REFUSED') && (datasets.length !== 0 || evidence.length !== 0)) return fail('answer.status', 'clarification/refusal cannot expose datasets');
  return input as AnswerResponse;
}

/** Model records are supplied by the verified server registry, not by a client config. */
export function validateConfig(
  input: unknown,
  approvedModels: readonly { provider: ProviderId; modelId: string }[] = [],
): SmartAssistantConfig {
  const config = object(input, ['version', 'enabled', 'provider', 'modelId', 'language', 'memory', 'limits', 'history', 'allowAnalyticalImages'], 'config');
  integer(config.version, 1, Number.MAX_SAFE_INTEGER, 'config.version');
  const enabled = bool(config.enabled, 'config.enabled');
  const provider = choice(config.provider, SUPPORTED_LLM_PROVIDERS, 'config.provider');
  const modelId = nullable(config.modelId, 'config.modelId', (value, path) => {
    if (!isSupportedModelIdentifier(value)) return fail(path, 'invalid model identifier');
    return value;
  });
  if (modelId !== null && !approvedModels.some(model => model.provider === provider && model.modelId === modelId)) return fail('config.modelId', 'model has not passed server registry capability verification');
  if (enabled && modelId === null) return fail('config.enabled', 'enabled module requires a verified model');
  choice(config.language, ['id'], 'config.language');
  const memory = object(config.memory, ['enabled', 'maxTurns', 'maxTokens'], 'config.memory');
  bool(memory.enabled, 'config.memory.enabled');
  integer(memory.maxTurns, 1, SMART_ASSISTANT_LIMITS.maxMemoryTurns, 'config.memory.maxTurns');
  integer(memory.maxTokens, 1, SMART_ASSISTANT_LIMITS.maxMemoryTokens, 'config.memory.maxTokens');
  const limits = object(config.limits, [
    'maxToolCalls', 'maxDateRangeDays', 'maxResultRows', 'requestTimeoutMs', 'queryTimeoutMs',
    'maxOutputTokens', 'requestsPerMinute', 'dailyTokenBudget',
  ], 'config.limits');
  const ceilings: Record<keyof SmartAssistantConfig['limits'], number> = {
    maxToolCalls: SMART_ASSISTANT_LIMITS.maxToolCalls,
    maxDateRangeDays: SMART_ASSISTANT_LIMITS.maxDateRangeDays,
    maxResultRows: SMART_ASSISTANT_LIMITS.maxResultRows,
    requestTimeoutMs: SMART_ASSISTANT_LIMITS.requestTimeoutMs,
    queryTimeoutMs: SMART_ASSISTANT_LIMITS.queryTimeoutMs,
    maxOutputTokens: SMART_ASSISTANT_LIMITS.maxOutputTokens,
    requestsPerMinute: SMART_ASSISTANT_LIMITS.maxRequestsPerMinute,
    dailyTokenBudget: SMART_ASSISTANT_LIMITS.maxDailyTokenBudget,
  };
  for (const key of Object.keys(ceilings) as (keyof typeof ceilings)[]) {
    integer(limits[key], 1, ceilings[key], `config.limits.${key}`);
  }
  if ((limits.queryTimeoutMs as number) > (limits.requestTimeoutMs as number)) return fail('config.limits', 'query timeout exceeds total request deadline');
  const history = object(config.history, ['retentionDays'], 'config.history');
  integer(history.retentionDays, 1, SMART_ASSISTANT_LIMITS.maxRetentionDays, 'config.history.retentionDays');
  bool(config.allowAnalyticalImages, 'config.allowAnalyticalImages');
  return input as SmartAssistantConfig;
}
