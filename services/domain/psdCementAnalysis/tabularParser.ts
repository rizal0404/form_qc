import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type {
  PsdCementAnalysisMetrics,
  PsdDistributionSize,
  PsdParameterCode,
  PsdParsedWorkbookRow,
  PsdResolvedSampleMapping,
  PsdResultSizes,
  PsdTypedMetricField,
  PsdValidationIssue,
  PsdWorkbookParseOptions,
  PsdWorkbookParseResult,
} from '../../../types/psdCementAnalysis';
import { hashCanonicalRecord, sha256Hex } from './hash';
import {
  addCrossRowIssues,
  addValidationIssues,
  correctionFor,
  formatIsoDate,
  hasErrors,
  isCompleteMetrics,
  isCompleteResultSizes,
  issue,
  parseDateSuffix,
  parsePsdWorkbook,
  resolveMapping,
  type NumericMetrics,
} from './parser';
import { PSD_DISTRIBUTION_SIZES, PSD_PARAMETER_CATALOG } from './parameterCatalog';
import { inferPsdWorkbookSheetName } from './workbookSchema';

export type PsdTabularColumnGroup = 'SOURCE' | 'CORE' | 'DERIVED' | 'DISTRIBUTION';
export type PsdTabularCellKind = 'TEXT' | 'NUMBER' | 'DATETIME';

export interface PsdTabularColumnDefinition {
  key: string;
  header: string;
  group: PsdTabularColumnGroup;
  kind: PsdTabularCellKind;
  width: number;
  aliases?: readonly string[];
  parameterCode?: PsdParameterCode;
  metricField?: PsdTypedMetricField;
  sizeUm?: PsdDistributionSize;
}

export type PsdTabularCellValue = string | number | null;

export interface PsdTabularMatrix {
  sourceSheetName: string;
  values: PsdTabularCellValue[][];
}

const sourceColumn = (
  key: string,
  header: string,
  kind: PsdTabularCellKind,
  width: number,
  aliases: readonly string[] = [],
): PsdTabularColumnDefinition => ({
  key,
  header,
  group: 'SOURCE',
  kind,
  width,
  aliases,
});

const metricColumn = (
  key: string,
  header: string,
  group: 'CORE' | 'DERIVED',
  metricField: PsdTypedMetricField,
  parameterCode: PsdParameterCode,
  aliases: readonly string[] = [],
): PsdTabularColumnDefinition => ({
  key,
  header,
  group,
  kind: 'NUMBER',
  width: 118,
  aliases,
  metricField,
  parameterCode,
});

const distributionColumns: PsdTabularColumnDefinition[] = PSD_DISTRIBUTION_SIZES.map(sizeUm => ({
  key: `size-${sizeUm}`,
  header: sizeUm,
  group: 'DISTRIBUTION',
  kind: 'NUMBER',
  width: 72,
  parameterCode: `PSD_SIZE_${sizeUm.replace('.', '_')}` as PsdParameterCode,
  sizeUm,
}));

/** Column order emitted by the attached August 2026 Malvern-style export. */
export const PSD_TABULAR_COLUMNS: readonly PsdTabularColumnDefinition[] = Object.freeze([
  sourceColumn('record-number', 'Record Number', 'NUMBER', 105, ['Record No', 'No']),
  sourceColumn('sample-name', 'Sample Name', 'TEXT', 220),
  sourceColumn('measurement-date-time', 'Measurement Date Time', 'DATETIME', 165, ['Measurement Date/Time']),
  metricColumn('dx10', 'Dx (10)', 'CORE', 'dx10Um', 'PSD_DX10', ['D(x10)', 'Dx10']),
  metricColumn('dx50', 'Dx (50)', 'CORE', 'dx50Um', 'PSD_DX50', ['D(x50)', 'Dx50']),
  metricColumn('dx90', 'Dx (90)', 'CORE', 'dx90Um', 'PSD_DX90', ['D(x90)', 'Dx90']),
  metricColumn('below-3', 'Result Below (3) μm', 'CORE', 'below3UmPct', 'PSD_BELOW_3', ['Result Below 3 um']),
  metricColumn('below-30', 'Result Below (30) μm', 'CORE', 'below30UmPct', 'PSD_BELOW_30', ['Result Below 30 um']),
  metricColumn('above-45', 'Result Above (45) μm', 'CORE', 'above45UmPct', 'PSD_ABOVE_45', ['Result Above 45 um']),
  metricColumn('span', 'Span', 'CORE', 'span', 'PSD_SPAN'),
  metricColumn('weighted-residual', 'Weighted Residual', 'CORE', 'weightedResidualPct', 'PSD_WEIGHTED_RESIDUAL'),
  metricColumn('d43', 'D [4,3]', 'DERIVED', 'd43Um', 'PSD_D43', ['D[4,3]']),
  metricColumn('obscuration', 'Laser Obscuration', 'DERIVED', 'laserObscurationPct', 'PSD_OBSCURATION'),
  metricColumn('asd3', 'ASD [3]', 'DERIVED', 'asd3Um', 'PSD_ASD_3', ['ASD[3]']),
  metricColumn('gsd3', 'GSD [3]', 'DERIVED', 'gsd3', 'PSD_GSD_3', ['GSD[3]']),
  metricColumn('in-range', 'Result In Range (3,30) μm', 'DERIVED', 'resultInRange3To30Pct', 'PSD_RESULT_IN_RANGE_3_30', ['Result In Range  (3,30) μm']),
  metricColumn('span-30-3', 'Span (30,3)', 'DERIVED', 'span30To3', 'PSD_SPAN_30_3'),
  metricColumn('ssa', 'Specific Surface Area', 'DERIVED', 'specificSurfaceArea', 'PSD_SSA'),
  metricColumn('uniformity', 'Uniformity', 'DERIVED', 'uniformity', 'PSD_UNIFORMITY'),
  metricColumn('d32', 'D [3,2]', 'DERIVED', 'd32Um', 'PSD_D32', ['D[3,2]']),
  ...distributionColumns,
]);

const normalizeHeader = (value: unknown): string => String(value ?? '')
  .trim()
  .toUpperCase()
  .replace(/^\uFEFF/, '')
  .replace(/[µμ]/g, 'U')
  .replace(/,(?=\d)/g, '.')
  .replace(/\s+/g, '')
  .replace(/[^A-Z0-9.]/g, '');

const headerCandidates = (column: PsdTabularColumnDefinition): string[] => [
  column.header,
  ...(column.aliases ?? []),
].map(normalizeHeader);

const isBlankRow = (row: readonly PsdTabularCellValue[]): boolean =>
  row.every(value => value === null || String(value).trim() === '');

const excelCellValue = (value: ExcelJS.CellValue): PsdTabularCellValue => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'object' && 'result' in value) {
    return excelCellValue(value.result as ExcelJS.CellValue);
  }
  if (typeof value === 'object' && 'text' in value) return String(value.text ?? '');
  return String(value);
};

const workbookMatrices = async (bytes: Uint8Array): Promise<PsdTabularMatrix[]> => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Buffer);
  return workbook.worksheets.map(worksheet => {
    const rowCount = Math.max(worksheet.actualRowCount, worksheet.rowCount);
    const columnCount = Math.max(worksheet.actualColumnCount, worksheet.columnCount);
    const values = Array.from({ length: rowCount }, (_, rowIndex) =>
      Array.from({ length: columnCount }, (_, columnIndex) =>
        excelCellValue(worksheet.getCell(rowIndex + 1, columnIndex + 1).value),
      ),
    );
    return { sourceSheetName: worksheet.name, values };
  });
};

const delimitedMatrix = (bytes: Uint8Array, fileName: string): PsdTabularMatrix[] => {
  const text = new TextDecoder('utf-8').decode(bytes);
  const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : undefined;
  const parsed = Papa.parse<string[]>(text, {
    delimiter,
    skipEmptyLines: 'greedy',
  });
  if (parsed.errors.length > 0) {
    const first = parsed.errors[0];
    throw new Error(`File tabular tidak dapat dibaca pada row ${(first.row ?? 0) + 1}: ${first.message}`);
  }
  return [{ sourceSheetName: fileName.toLowerCase().endsWith('.tsv') ? 'TSV' : 'CSV', values: parsed.data }];
};

export const readPsdTabularSource = async (
  input: ArrayBuffer | Uint8Array,
  fileName: string,
): Promise<PsdTabularMatrix[]> => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const normalizedName = fileName.toLowerCase();
  if (normalizedName.endsWith('.csv') || normalizedName.endsWith('.tsv') || normalizedName.endsWith('.txt')) {
    return delimitedMatrix(bytes, fileName);
  }
  if (normalizedName.endsWith('.xlsx')) return workbookMatrices(bytes);
  throw new Error('Format file tidak didukung. Gunakan .xlsx, .csv, atau .tsv.');
};

export const isPsdTabularMatrix = (matrix: PsdTabularMatrix): boolean => {
  const header = matrix.values.find(row => !isBlankRow(row));
  if (!header) return false;
  const normalized = new Set(header.map(normalizeHeader));
  return normalized.has(normalizeHeader('Sample Name'))
    && normalized.has(normalizeHeader('Measurement Date Time'))
    && normalized.has(normalizeHeader('Dx (10)'))
    && normalized.has(normalizeHeader('250'));
};

interface HeaderResolution {
  indexes: Map<string, number>;
  issues: PsdValidationIssue[];
  headerRowIndex: number;
}

const resolveHeaders = (matrix: PsdTabularMatrix): HeaderResolution => {
  const headerRowIndex = matrix.values.findIndex(row => !isBlankRow(row));
  const header = headerRowIndex >= 0 ? matrix.values[headerRowIndex] : [];
  const normalized = header.map(normalizeHeader);
  const indexes = new Map<string, number>();
  const issues: PsdValidationIssue[] = [];

  PSD_TABULAR_COLUMNS.forEach(column => {
    const matches = normalized
      .map((value, index) => headerCandidates(column).includes(value) ? index : -1)
      .filter(index => index >= 0);
    if (matches.length !== 1) {
      issues.push(issue({
        code: 'HEADER_MISMATCH',
        message: matches.length === 0
          ? `Header tabular wajib "${column.header}" tidak ditemukan.`
          : `Header tabular "${column.header}" muncul lebih dari satu kali.`,
        sourceSheetName: matrix.sourceSheetName,
        sourceExcelRow: headerRowIndex + 1,
      }));
      return;
    }
    indexes.set(column.key, matches[0]);
  });

  return { indexes, issues, headerRowIndex };
};

const parseNumericValue = (value: PsdTabularCellValue): number | undefined => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (value === null) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return undefined;
  const normalized = /^-?\d+(?:,\d+)?$/.test(trimmed)
    ? trimmed.replace(',', '.')
    : trimmed;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const sourceColumnLetter = (columnIndex: number): string => {
  let value = columnIndex + 1;
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
};

const tabularSourceSheetName = (actual: string, inferred: string | null): string =>
  `${actual} → ${inferred ?? 'UNMAPPED'}`;

const addCorrectionWarning = (
  issues: PsdValidationIssue[],
  sourceSheetName: string,
  sourceExcelRow: number,
  sourceColumnLetterValue: string | undefined,
  parameterCode: PsdParameterCode | undefined,
  originalValue: PsdTabularCellValue | undefined,
  correctedValue: number | null,
  reason: string,
  approvalReference: string,
): void => {
  issues.push(issue({
    code: 'SOURCE_VALUE_CORRECTED',
    severity: 'WARNING',
    message: `Nilai ${sourceColumnLetterValue ?? 'tabular'}${sourceExcelRow} dikoreksi dari ${originalValue ?? 'kosong'} menjadi ${correctedValue ?? 'kosong'} (${approvalReference}: ${reason}).`,
    sourceSheetName,
    sourceExcelRow,
    sourceColumnLetter: sourceColumnLetterValue,
    parameterCode,
  }));
};

const parseTabularRow = async (input: {
  row: PsdTabularCellValue[];
  sourceExcelRow: number;
  actualSheetName: string;
  indexes: Map<string, number>;
  options: PsdWorkbookParseOptions;
  mappedEvidence: Map<string, PsdResolvedSampleMapping>;
}): Promise<PsdParsedWorkbookRow | null> => {
  const sampleColumnIndex = input.indexes.get('sample-name');
  const rawSampleName = sampleColumnIndex === undefined ? '' : String(input.row[sampleColumnIndex] ?? '').trim();
  if (!rawSampleName) return null;

  const rawInferredSheet = inferPsdWorkbookSheetName(rawSampleName);
  const rawSourceSheetName = tabularSourceSheetName(input.actualSheetName, rawInferredSheet);
  const correction = correctionFor(
    input.options.corrections ?? [],
    rawSourceSheetName,
    input.sourceExcelRow,
    rawSampleName,
  ) ?? (rawInferredSheet
    ? correctionFor(
        input.options.corrections ?? [],
        rawInferredSheet,
        input.sourceExcelRow,
        rawSampleName,
      )
    : null);

  const issues: PsdValidationIssue[] = [];
  let normalizedSampleName = rawSampleName.replace(/\/{2,}/g, '/');
  if (correction?.normalizedSampleName) normalizedSampleName = correction.normalizedSampleName.trim();
  if (normalizedSampleName !== rawSampleName) {
    issues.push(issue({
      code: 'SOURCE_NAME_NORMALIZED',
      severity: 'WARNING',
      message: correction?.normalizedSampleName
        ? `Nama sumber dikoreksi menjadi "${normalizedSampleName}" (${correction.approvalReference}: ${correction.reason}); nilai mentah tetap disimpan.`
        : `Nama sumber dinormalisasi menjadi "${normalizedSampleName}"; nilai mentah tetap disimpan.`,
      sourceSheetName: rawSourceSheetName,
      sourceExcelRow: input.sourceExcelRow,
    }));
  }
  if (correction?.correctedDateSuffix) {
    const originalSuffix = normalizedSampleName.match(/\d{1,2}\s*\/\s*\d{1,2}\s*$/);
    normalizedSampleName = originalSuffix
      ? `${normalizedSampleName.slice(0, originalSuffix.index)}${correction.correctedDateSuffix}`.trim()
      : `${normalizedSampleName} ${correction.correctedDateSuffix}`;
    issues.push(issue({
      code: 'SOURCE_DATE_CORRECTED',
      severity: 'WARNING',
      message: `Tanggal sumber dikoreksi secara eksplisit menjadi ${correction.correctedDateSuffix} (${correction.approvalReference}).`,
      sourceSheetName: rawSourceSheetName,
      sourceExcelRow: input.sourceExcelRow,
    }));
  }

  const inferredSheet = inferPsdWorkbookSheetName(normalizedSampleName);
  const sourceSheetName = tabularSourceSheetName(input.actualSheetName, inferredSheet);
  const baseMapping = input.options.mappings?.find(mapping => mapping.sourceSheetName === inferredSheet);
  if (baseMapping && !input.mappedEvidence.has(sourceSheetName)) {
    input.mappedEvidence.set(sourceSheetName, { ...baseMapping, sourceSheetName });
  }

  const dateSuffix = parseDateSuffix(normalizedSampleName);
  let sourceDay = dateSuffix?.day ?? null;
  if (correction?.correctedSourceDay !== undefined) {
    addCorrectionWarning(
      issues,
      sourceSheetName,
      input.sourceExcelRow,
      sampleColumnIndex === undefined ? undefined : sourceColumnLetter(sampleColumnIndex),
      undefined,
      sourceDay,
      correction.correctedSourceDay,
      correction.reason,
      correction.approvalReference,
    );
    sourceDay = correction.correctedSourceDay;
  }

  let sampleDate: string | null = null;
  if (!dateSuffix) {
    issues.push(issue({
      code: 'DATE_SUFFIX_INVALID',
      message: 'Sample Name harus diakhiri tanggal dd/mm yang valid.',
      sourceSheetName,
      sourceExcelRow: input.sourceExcelRow,
      sourceColumnLetter: sampleColumnIndex === undefined ? undefined : sourceColumnLetter(sampleColumnIndex),
    }));
  } else {
    sampleDate = formatIsoDate(input.options.period.year, dateSuffix.month, dateSuffix.day);
    if (!sampleDate) {
      issues.push(issue({
        code: 'DATE_SUFFIX_INVALID',
        message: 'Tanggal pada Sample Name tidak valid untuk tahun import.',
        sourceSheetName,
        sourceExcelRow: input.sourceExcelRow,
      }));
    }
    if (sourceDay !== null && sourceDay !== dateSuffix.day) {
      issues.push(issue({
        code: 'SOURCE_DAY_MISMATCH',
        message: `Hari sumber (${sourceDay}) berbeda dari suffix Sample Name (${dateSuffix.day}).`,
        sourceSheetName,
        sourceExcelRow: input.sourceExcelRow,
      }));
    }
    if (dateSuffix.month !== input.options.period.month) {
      issues.push(issue({
        code: 'DATE_OUTSIDE_IMPORT_PERIOD',
        message: `Bulan ${dateSuffix.month} berbeda dari periode import ${input.options.period.month}.`,
        sourceSheetName,
        sourceExcelRow: input.sourceExcelRow,
      }));
    }
  }

  const mappingResult = resolveMapping([...input.mappedEvidence.values()], sourceSheetName, input.sourceExcelRow);
  issues.push(...mappingResult.issues);

  const metrics: NumericMetrics = {};
  const resultSizes: Partial<Record<PsdDistributionSize, number>> = {};
  const columnsByParameter = new Map(
    PSD_TABULAR_COLUMNS
      .filter(column => column.parameterCode)
      .map(column => [column.parameterCode!, column]),
  );

  PSD_PARAMETER_CATALOG.forEach(parameter => {
    const corrected = Object.prototype.hasOwnProperty.call(
      correction?.correctedValues ?? {},
      parameter.code,
    );
    const tabularColumn = columnsByParameter.get(parameter.code);
    const tabularIndex = tabularColumn ? input.indexes.get(tabularColumn.key) : undefined;
    const originalValue = tabularIndex === undefined ? undefined : input.row[tabularIndex];
    let value: number | null | undefined;

    if (corrected) {
      value = correction!.correctedValues![parameter.code]!;
      addCorrectionWarning(
        issues,
        sourceSheetName,
        input.sourceExcelRow,
        tabularIndex === undefined ? undefined : sourceColumnLetter(tabularIndex),
        parameter.code,
        originalValue,
        value,
        correction!.reason,
        correction!.approvalReference,
      );
    } else if (tabularColumn) {
      value = parseNumericValue(originalValue ?? null);
      if (value === undefined) {
        issues.push(issue({
          code: 'VALUE_NOT_NUMERIC',
          message: `Nilai ${tabularColumn.header} row ${input.sourceExcelRow} harus bertipe numerik.`,
          sourceSheetName,
          sourceExcelRow: input.sourceExcelRow,
          sourceColumnLetter: tabularIndex === undefined ? undefined : sourceColumnLetter(tabularIndex),
          parameterCode: parameter.code,
        }));
      }
    } else if (parameter.storage.kind === 'TYPED_COLUMN' && parameter.storage.field === 'range3To30FormulaPct') {
      const below3 = metrics.below3UmPct;
      const below30 = metrics.below30UmPct;
      value = typeof below3 === 'number' && typeof below30 === 'number'
        ? below30 - below3
        : undefined;
    } else if (parameter.nullable) {
      value = null;
      issues.push(issue({
        code: 'CONTEXT_VALUE_MISSING',
        severity: 'WARNING',
        message: `${parameter.displayName} tidak tersedia pada export tabular dan disimpan sebagai kosong.`,
        sourceSheetName,
        sourceExcelRow: input.sourceExcelRow,
        parameterCode: parameter.code,
      }));
    }

    if (value === undefined) return;
    if (parameter.storage.kind === 'TYPED_COLUMN') {
      Object.assign(metrics, { [parameter.storage.field]: value });
    } else if (value !== null) {
      resultSizes[parameter.storage.sizeUm] = value;
    }
  });

  addValidationIssues(metrics, resultSizes, { sourceSheetName, sourceExcelRow: input.sourceExcelRow }, issues);

  let recordHash: string | null = null;
  if (!hasErrors(issues) && sampleDate && isCompleteMetrics(metrics) && isCompleteResultSizes(resultSizes)) {
    recordHash = await hashCanonicalRecord({
      sampleDate,
      sourceDay,
      sourceSampleName: rawSampleName,
      normalizedSampleName,
      metrics,
      resultSizes,
    });
  }

  return {
    cementSampleId: mappingResult.mapping?.cementSampleId ?? null,
    sampleDate,
    sourceDay,
    sourceSampleName: rawSampleName,
    normalizedSampleName: normalizedSampleName === rawSampleName ? null : normalizedSampleName,
    sourceSheetName,
    sourceExcelRow: input.sourceExcelRow,
    recordHash,
    metrics,
    resultSizes,
    issues,
  };
};

export const parsePsdTabularMatrices = async (
  matrices: readonly PsdTabularMatrix[],
  sourceBytes: Uint8Array,
  options: PsdWorkbookParseOptions,
): Promise<PsdWorkbookParseResult> => {
  const rows: PsdParsedWorkbookRow[] = [];
  const workbookIssues: PsdValidationIssue[] = [];
  const excludedSheetNames: string[] = [];
  const mappedEvidence = new Map<string, PsdResolvedSampleMapping>();
  let emptyRowCount = 0;

  for (const matrix of matrices) {
    const resolved = resolveHeaders(matrix);
    workbookIssues.push(...resolved.issues);
    if (hasErrors(resolved.issues)) continue;

    for (let rowIndex = resolved.headerRowIndex + 1; rowIndex < matrix.values.length; rowIndex += 1) {
      const row = matrix.values[rowIndex];
      if (isBlankRow(row)) {
        emptyRowCount += 1;
        continue;
      }
      const parsed = await parseTabularRow({
        row,
        sourceExcelRow: rowIndex + 1,
        actualSheetName: matrix.sourceSheetName,
        indexes: resolved.indexes,
        options,
        mappedEvidence,
      });
      if (parsed) rows.push(parsed);
      else emptyRowCount += 1;
    }
  }

  addCrossRowIssues(rows);
  return {
    sourceWorkbookName: options.sourceWorkbookName,
    sourceFileSha256: await sha256Hex(sourceBytes),
    period: options.period,
    mappings: [...mappedEvidence.values()],
    rows,
    workbookIssues,
    excludedSheetNames,
    emptyRowCount,
  };
};

export const parsePsdImportSource = async (
  input: ArrayBuffer | Uint8Array,
  options: PsdWorkbookParseOptions,
): Promise<PsdWorkbookParseResult> => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const normalizedName = options.sourceWorkbookName.toLowerCase();
  if (normalizedName.endsWith('.csv') || normalizedName.endsWith('.tsv') || normalizedName.endsWith('.txt')) {
    return parsePsdTabularMatrices(
      await readPsdTabularSource(bytes, options.sourceWorkbookName),
      bytes,
      options,
    );
  }

  if (normalizedName.endsWith('.xlsx')) {
    const matrices = await readPsdTabularSource(bytes, options.sourceWorkbookName);
    if (matrices.some(isPsdTabularMatrix)) {
      return parsePsdTabularMatrices(matrices.filter(isPsdTabularMatrix), bytes, options);
    }
    return parsePsdWorkbook(bytes, options);
  }

  throw new Error('Format sumber PSD tidak didukung. Gunakan .xlsx, .csv, atau .tsv.');
};

export const buildPsdTabularCsv = (rows: readonly (readonly PsdTabularCellValue[])[]): string =>
  Papa.unparse({
    fields: PSD_TABULAR_COLUMNS.map(column => column.header),
    data: rows.map(row => PSD_TABULAR_COLUMNS.map((_, index) => row[index] ?? '')),
  });

export const psdTabularRowsFromMatrix = (matrix: PsdTabularMatrix): PsdTabularCellValue[][] => {
  const resolved = resolveHeaders(matrix);
  if (hasErrors(resolved.issues)) {
    throw new Error(resolved.issues.map(candidate => candidate.message).join(' '));
  }
  return matrix.values
    .slice(resolved.headerRowIndex + 1)
    .filter(row => !isBlankRow(row))
    .map(row => PSD_TABULAR_COLUMNS.map(column => {
      const index = resolved.indexes.get(column.key);
      return index === undefined ? null : row[index] ?? null;
    }));
};

export const emptyPsdTabularRow = (): PsdTabularCellValue[] =>
  PSD_TABULAR_COLUMNS.map(() => null);

export const asCompletePsdMetrics = (metrics: NumericMetrics): PsdCementAnalysisMetrics | null =>
  isCompleteMetrics(metrics) ? metrics : null;

export const asCompletePsdResultSizes = (
  sizes: Partial<Record<PsdDistributionSize, number>>,
): PsdResultSizes | null => isCompleteResultSizes(sizes) ? sizes : null;
