import type {
  PsdAnalysisQuery,
  PsdImportCommitInput,
  PsdImportDryRunInput,
  PsdImportDryRunResult,
  PsdImportExistingRecord,
  PsdNormalizedImportRow,
  PsdParameterCode,
  PsdParameterDefinition,
  PsdParsedWorkbookRow,
  PsdTypedMetricField,
  PsdValidationIssue,
  PsdWorkbookParseResult,
} from '../../../types/psdCementAnalysis';
import { buildPsdImportDryRun } from './dryRunManifest';
import { PSD_DISTRIBUTION_SIZES, PSD_PARAMETER_CATALOG } from './parameterCatalog';

export const PSD_REPORT_MAX_RANGE_DAYS = 366;
export const PSD_REPORT_DEFAULT_PAGE_SIZE = 50;
export const PSD_REPORT_MAX_PAGE_SIZE = 200;
export const PSD_IMPORT_MAX_ROWS = 5_000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const PSD_TYPED_METRIC_FIELDS: readonly PsdTypedMetricField[] = Object.freeze([
  'sourceKt3d',
  'sourceKt7d',
  'sourceKt28d',
  'sourceResidue45UmPct',
  'sourceBlaine',
  'sourceBtl',
  'sourceLoi',
  'dx10Um',
  'dx50Um',
  'dx90Um',
  'below3UmPct',
  'below30UmPct',
  'range3To30FormulaPct',
  'above45UmPct',
  'span',
  'weightedResidualPct',
  'd43Um',
  'laserObscurationPct',
  'asd3Um',
  'gsd3',
  'resultInRange3To30Pct',
  'span30To3',
  'specificSurfaceArea',
  'uniformity',
  'd32Um',
]);

export const PSD_NULLABLE_TYPED_METRIC_FIELDS: readonly PsdTypedMetricField[] = Object.freeze([
  'sourceKt3d',
  'sourceKt7d',
  'sourceKt28d',
  'sourceResidue45UmPct',
  'sourceBlaine',
  'sourceBtl',
  'sourceLoi',
]);

const NULLABLE_TYPED_METRIC_FIELDS = new Set<PsdTypedMetricField>(
  PSD_NULLABLE_TYPED_METRIC_FIELDS,
);

export interface NormalizedPsdAnalysisQuery extends PsdAnalysisQuery {
  plantIds: string[];
  cementSampleIds: string[];
  page: number;
  pageSize: number;
  sort: 'SAMPLE_DATE_ASC' | 'SAMPLE_DATE_DESC';
  parameterCodes: PsdParameterCode[];
}

const isCalendarDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
};

const uniqueStrings = (values: unknown, fieldName: string): string[] => {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.some(value => typeof value !== 'string')) {
    throw new Error(`${fieldName} harus berupa array string.`);
  }
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
};

const assertUuidList = (values: string[], fieldName: string): void => {
  if (values.length > 100) {
    throw new Error(`${fieldName} maksimum 100 item.`);
  }
  if (values.some(value => !UUID_PATTERN.test(value))) {
    throw new Error(`${fieldName} memuat UUID yang tidak valid.`);
  }
};

export const selectPsdParameters = (
  parameterCodes?: readonly PsdParameterCode[],
): PsdParameterDefinition[] => {
  if (!parameterCodes || parameterCodes.length === 0) {
    return [...PSD_PARAMETER_CATALOG];
  }
  const requested = new Set(parameterCodes);
  const selected = PSD_PARAMETER_CATALOG.filter(parameter => requested.has(parameter.code));
  if (selected.length !== requested.size) {
    const known = new Set(PSD_PARAMETER_CATALOG.map(parameter => parameter.code));
    const unknown = [...requested].filter(code => !known.has(code));
    throw new Error(`Kode parameter PSD tidak dikenal: ${unknown.join(', ')}.`);
  }
  return selected;
};

export const normalizePsdAnalysisQuery = (
  query: PsdAnalysisQuery,
): NormalizedPsdAnalysisQuery => {
  if (!isCalendarDate(query?.startDate) || !isCalendarDate(query?.endDate)) {
    throw new Error('Tanggal PSD harus memakai format kalender YYYY-MM-DD.');
  }
  if (query.startDate > query.endDate) {
    throw new Error('Tanggal mulai PSD tidak boleh setelah tanggal akhir.');
  }
  const startMs = Date.parse(`${query.startDate}T00:00:00Z`);
  const endMs = Date.parse(`${query.endDate}T00:00:00Z`);
  if ((endMs - startMs) / 86_400_000 > PSD_REPORT_MAX_RANGE_DAYS) {
    throw new Error(`Rentang report PSD maksimum ${PSD_REPORT_MAX_RANGE_DAYS} hari.`);
  }

  const plantIds = uniqueStrings(query.plantIds, 'plantIds');
  const cementSampleIds = uniqueStrings(query.cementSampleIds, 'cementSampleIds');
  assertUuidList(plantIds, 'plantIds');
  assertUuidList(cementSampleIds, 'cementSampleIds');

  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? PSD_REPORT_DEFAULT_PAGE_SIZE;
  if (!Number.isInteger(page) || page < 1) {
    throw new Error('page PSD harus berupa integer minimal 1.');
  }
  if (
    !Number.isInteger(pageSize)
    || pageSize < 1
    || pageSize > PSD_REPORT_MAX_PAGE_SIZE
  ) {
    throw new Error(`pageSize PSD harus 1-${PSD_REPORT_MAX_PAGE_SIZE}.`);
  }
  if (
    query.issueSeverity !== undefined
    && !['ANY', 'WARNING', 'ERROR'].includes(query.issueSeverity)
  ) {
    throw new Error('issueSeverity PSD tidak valid.');
  }
  if (
    query.sort !== undefined
    && !['SAMPLE_DATE_ASC', 'SAMPLE_DATE_DESC'].includes(query.sort)
  ) {
    throw new Error('Urutan report PSD tidak valid.');
  }
  if (
    query.sourceSampleName !== undefined
    && (
      typeof query.sourceSampleName !== 'string'
      || query.sourceSampleName.trim().length > 200
    )
  ) {
    throw new Error('Filter nama sampel PSD tidak valid.');
  }

  const rawParameterCodes = uniqueStrings(query.parameterCodes, 'parameterCodes');
  const parameterCodes = rawParameterCodes as PsdParameterCode[];
  selectPsdParameters(parameterCodes);

  return {
    ...query,
    plantIds,
    cementSampleIds,
    sourceSampleName: query.sourceSampleName?.trim() || undefined,
    parameterCodes,
    page,
    pageSize,
    sort: query.sort ?? 'SAMPLE_DATE_DESC',
  };
};

const assertImportRowShape = (row: PsdNormalizedImportRow, index: number): void => {
  if (!row || typeof row !== 'object') {
    throw new Error(`Row PSD ke-${index + 1} harus berupa object.`);
  }
  if (!UUID_PATTERN.test(row.cementSampleId)) {
    throw new Error(`cementSampleId row PSD ke-${index + 1} tidak valid.`);
  }
  if (!isCalendarDate(row.sampleDate)) {
    throw new Error(`sampleDate row PSD ke-${index + 1} tidak valid.`);
  }
  if (
    !Number.isInteger(row.sourceDay)
    || row.sourceDay < 1
    || row.sourceDay > 31
    || Number(row.sampleDate.slice(8, 10)) !== row.sourceDay
  ) {
    throw new Error(`sourceDay row PSD ke-${index + 1} tidak sesuai sampleDate.`);
  }
  if (
    !row.sourceSampleName?.trim()
    || !row.sourceSheetName?.trim()
    || !SHA256_PATTERN.test(row.recordHash)
    || !Number.isInteger(row.sourceExcelRow)
    || row.sourceExcelRow < 2
    || row.sourceExcelRow > 32_767
  ) {
    throw new Error(`Identity/provenance row PSD ke-${index + 1} tidak valid.`);
  }
  for (const field of PSD_TYPED_METRIC_FIELDS) {
    const value = row[field];
    if (value === null && NULLABLE_TYPED_METRIC_FIELDS.has(field)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`${field} row PSD ke-${index + 1} harus finite number.`);
    }
  }
  if (!Array.isArray(row.validationIssues)) {
    throw new Error(`validationIssues row PSD ke-${index + 1} harus berupa array.`);
  }
  if (!row.resultSizes || typeof row.resultSizes !== 'object' || Array.isArray(row.resultSizes)) {
    throw new Error(`resultSizes row PSD ke-${index + 1} harus berupa object.`);
  }
  const sizeEntries = Object.entries(row.resultSizes);
  const expectedSizes = new Set<string>(PSD_DISTRIBUTION_SIZES);
  const distributionSum = sizeEntries.reduce((sum, [size, value]) => {
    if (
      !expectedSizes.has(size)
      || typeof value !== 'number'
      || !Number.isFinite(value)
      || value < 0
      || value > 100
    ) {
      throw new Error(`resultSizes row PSD ke-${index + 1} tidak valid.`);
    }
    return sum + value;
  }, 0);
  if (
    sizeEntries.length !== PSD_DISTRIBUTION_SIZES.length
    || distributionSum < 99.5
    || distributionSum > 100.5
  ) {
    throw new Error(`resultSizes row PSD ke-${index + 1} tidak lengkap atau totalnya invalid.`);
  }
};

export const validatePsdImportDryRunInput = (
  input: PsdImportDryRunInput,
): PsdImportDryRunInput => {
  if (!input || typeof input !== 'object') {
    throw new Error('Payload dry-run PSD harus berupa object.');
  }
  if (!input.sourceWorkbookName?.trim()) {
    throw new Error('Nama workbook PSD wajib diisi.');
  }
  if (!SHA256_PATTERN.test(input.sourceFileSha256)) {
    throw new Error('Hash file PSD harus berupa SHA-256 lowercase.');
  }
  if (
    !input.period
    || !Number.isInteger(input.period.year)
    || input.period.year < 2000
    || input.period.year > 2100
    || !Number.isInteger(input.period.month)
    || input.period.month < 1
    || input.period.month > 12
    || !input.period.timezone?.trim()
  ) {
    throw new Error('Periode import PSD tidak valid.');
  }
  if (
    !Array.isArray(input.rows)
    || input.rows.length === 0
    || input.rows.length > PSD_IMPORT_MAX_ROWS
  ) {
    throw new Error(`Payload PSD harus berisi 1-${PSD_IMPORT_MAX_ROWS} row.`);
  }
  if (!Array.isArray(input.mappings)) {
    throw new Error('Evidence mapping PSD harus berupa array.');
  }
  input.rows.forEach(assertImportRowShape);
  return input;
};

const duplicateIssue = (
  row: PsdNormalizedImportRow,
  code: 'BUSINESS_KEY_DUPLICATE' | 'SOURCE_ROW_DUPLICATE',
): PsdValidationIssue => ({
  code,
  severity: 'ERROR',
  message: code === 'BUSINESS_KEY_DUPLICATE'
    ? 'Payload dry-run memuat business key PSD yang berulang.'
    : 'Payload dry-run memuat posisi source row PSD yang berulang.',
  sourceSheetName: row.sourceSheetName,
  sourceExcelRow: row.sourceExcelRow,
});

const normalizedRowsToParsed = (
  input: PsdImportDryRunInput,
): PsdParsedWorkbookRow[] => {
  const businessCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  input.rows.forEach(row => {
    const businessKey = [row.cementSampleId, row.sampleDate, row.sourceSampleName].join('\u0000');
    const sourceKey = [row.sourceSheetName, row.sourceExcelRow].join('\u0000');
    businessCounts.set(businessKey, (businessCounts.get(businessKey) ?? 0) + 1);
    sourceCounts.set(sourceKey, (sourceCounts.get(sourceKey) ?? 0) + 1);
  });

  return input.rows.map(row => {
    const businessKey = [row.cementSampleId, row.sampleDate, row.sourceSampleName].join('\u0000');
    const sourceKey = [row.sourceSheetName, row.sourceExcelRow].join('\u0000');
    const issues = [...row.validationIssues];
    if ((businessCounts.get(businessKey) ?? 0) > 1) {
      issues.push(duplicateIssue(row, 'BUSINESS_KEY_DUPLICATE'));
    }
    if ((sourceCounts.get(sourceKey) ?? 0) > 1) {
      issues.push(duplicateIssue(row, 'SOURCE_ROW_DUPLICATE'));
    }

    return {
      cementSampleId: row.cementSampleId,
      sampleDate: row.sampleDate,
      sourceDay: row.sourceDay,
      sourceSampleName: row.sourceSampleName,
      normalizedSampleName: row.normalizedSampleName,
      sourceSheetName: row.sourceSheetName,
      sourceExcelRow: row.sourceExcelRow,
      recordHash: row.recordHash,
      metrics: Object.fromEntries(
        PSD_TYPED_METRIC_FIELDS.map(field => [field, row[field]]),
      ),
      resultSizes: row.resultSizes,
      issues,
    };
  });
};

export const buildPsdImportDryRunFromNormalized = async (
  rawInput: PsdImportDryRunInput,
  existingRecords: PsdImportExistingRecord[] = [],
): Promise<PsdImportDryRunResult> => {
  const input = validatePsdImportDryRunInput(rawInput);
  const parsed: PsdWorkbookParseResult = {
    sourceWorkbookName: input.sourceWorkbookName,
    sourceFileSha256: input.sourceFileSha256,
    period: input.period,
    mappings: input.mappings,
    rows: normalizedRowsToParsed(input),
    workbookIssues: [],
    excludedSheetNames: [],
    emptyRowCount: 0,
  };
  return buildPsdImportDryRun(parsed, existingRecords);
};

export const assertPsdCommitMatchesDryRun = (
  input: PsdImportCommitInput,
  dryRun: PsdImportDryRunResult,
): void => {
  if (!input || typeof input !== 'object') {
    throw new Error('Payload commit PSD harus berupa object.');
  }
  if (
    input.manifestId !== dryRun.manifestId
    || input.manifestHash !== dryRun.manifestHash
  ) {
    throw new Error('Manifest commit PSD tidak cocok dengan hasil dry-run terbaru.');
  }
  if (
    input.sourceFileSha256 !== input.payload.sourceFileSha256
    || input.sourceFileSha256 !== dryRun.sourceFileSha256
  ) {
    throw new Error('Hash file commit PSD tidak cocok dengan payload dry-run.');
  }
  if (!input.reviewedAt || !Number.isFinite(Date.parse(input.reviewedAt))) {
    throw new Error('Waktu review manifest PSD tidak valid.');
  }
  if (dryRun.rows.some(row => row.action === 'REJECT')) {
    throw new Error('Manifest PSD masih mempunyai row yang ditolak.');
  }

  const payloadBySourceRow = new Map(input.payload.rows.map(row => [
    `${row.sourceSheetName}\u0000${row.sourceExcelRow}`,
    row,
  ]));
  for (const reviewRow of dryRun.rows) {
    if (reviewRow.action !== 'CONFLICT') continue;
    const payloadRow = payloadBySourceRow.get(
      `${reviewRow.sourceSheetName}\u0000${reviewRow.sourceExcelRow}`,
    );
    if (
      !reviewRow.existingRecordId
      || payloadRow?.supersedesId !== reviewRow.existingRecordId
    ) {
      throw new Error(
        'Conflict PSD harus disetujui eksplisit dengan supersedesId hasil dry-run terbaru.',
      );
    }
  }
};

export const validatePsdImportCommitEnvelope = (
  input: PsdImportCommitInput,
): PsdImportCommitInput => {
  if (!input || typeof input !== 'object') {
    throw new Error('Payload commit PSD harus berupa object.');
  }
  validatePsdImportDryRunInput(input.payload);
  if (!input.manifestId?.trim()) {
    throw new Error('Manifest id PSD wajib diisi.');
  }
  if (!SHA256_PATTERN.test(input.manifestHash)) {
    throw new Error('Manifest hash PSD harus berupa SHA-256 lowercase.');
  }
  if (
    !SHA256_PATTERN.test(input.sourceFileSha256)
    || input.sourceFileSha256 !== input.payload.sourceFileSha256
  ) {
    throw new Error('Hash file commit PSD tidak cocok dengan payload dry-run.');
  }
  if (!input.reviewedAt || !Number.isFinite(Date.parse(input.reviewedAt))) {
    throw new Error('Waktu review manifest PSD tidak valid.');
  }
  return input;
};
