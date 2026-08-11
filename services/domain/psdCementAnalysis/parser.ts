import ExcelJS from 'exceljs';
import type {
  PsdApprovedSourceCorrection,
  PsdCementAnalysisMetrics,
  PsdDistributionSize,
  PsdParsedWorkbookRow,
  PsdResolvedSampleMapping,
  PsdResultSizes,
  PsdValidationIssue,
  PsdWorkbookParseOptions,
  PsdWorkbookParseResult,
} from '../../../types/psdCementAnalysis';
import { hashCanonicalRecord, sha256Hex } from './hash';
import {
  PSD_DISTRIBUTION_SIZES,
  PSD_PARAMETER_CATALOG,
} from './parameterCatalog';
import { PSD_WORKBOOK_SHEET_NAMES } from './workbookSchema';

const FIRST_DATA_ROW = 4;
const LAST_DATA_ROW = 34;
const LAST_SOURCE_COLUMN = 69;
const RANGE_TOLERANCE = 0.02;
const SPAN_TOLERANCE = 0.001;
const DISTRIBUTION_MIN_SUM = 99.5;
const DISTRIBUTION_MAX_SUM = 100.5;

export type NumericMetrics = Partial<PsdCementAnalysisMetrics>;

interface NumericCellCorrection {
  value: number | null;
  reason: string;
  approvalReference: string;
}

const normalizeHeader = (value: string): string =>
  value.trim().toUpperCase().replace(/\s+/g, ' ');

const cellText = (cell: ExcelJS.Cell): string => {
  const value = cell.value;
  if (value && typeof value === 'object' && 'result' in value) {
    return value.result === null || value.result === undefined
      ? ''
      : String(value.result).trim();
  }
  return cell.text.trim();
};

const semanticHeader = (
  worksheet: ExcelJS.Worksheet,
  columnNumber: number,
): string => [...new Set([
  cellText(worksheet.getCell(1, columnNumber)),
  cellText(worksheet.getCell(2, columnNumber)),
].filter(Boolean))].join(' ');

const expectedTechnicalHeader = (columnNumber: number): string => {
  if (columnNumber === 15) return 'COLUMN142';
  return `COLUMN${columnNumber <= 14 ? columnNumber : columnNumber - 1}`;
};

export const issue = (
  input: Omit<PsdValidationIssue, 'severity'> & {
    severity?: PsdValidationIssue['severity'];
  },
): PsdValidationIssue => ({ severity: input.severity ?? 'ERROR', ...input });

const validateHeader = (worksheet: ExcelJS.Worksheet): PsdValidationIssue[] => {
  const issues: PsdValidationIssue[] = [];
  const dayHeader = normalizeHeader(semanticHeader(worksheet, 1));
  const sampleNameHeader = normalizeHeader(semanticHeader(worksheet, 2));

  if (!/^(NO|TANGGAL)$/.test(dayHeader)) {
    issues.push(issue({
      code: 'HEADER_MISMATCH',
      message: `Kolom A harus berlabel NO atau Tanggal; ditemukan "${dayHeader || '(kosong)'}".`,
      sourceSheetName: worksheet.name,
      sourceExcelRow: 1,
      sourceColumnLetter: 'A',
    }));
  }

  if (!sampleNameHeader.includes('SAMPLE NAME')) {
    issues.push(issue({
      code: 'HEADER_MISMATCH',
      message: `Kolom B harus mempunyai header Sample Name; ditemukan "${sampleNameHeader || '(kosong)'}".`,
      sourceSheetName: worksheet.name,
      sourceExcelRow: 1,
      sourceColumnLetter: 'B',
    }));
  }

  for (let columnNumber = 2; columnNumber <= LAST_SOURCE_COLUMN; columnNumber += 1) {
    const expected = expectedTechnicalHeader(columnNumber);
    const actual = normalizeHeader(cellText(worksheet.getCell(3, columnNumber))).replace(/\s+/g, '');
    if (actual !== expected) {
      issues.push(issue({
        code: 'HEADER_MISMATCH',
        message: `Technical header ${worksheet.getColumn(columnNumber).letter}3 harus ${expected}; ditemukan "${actual || '(kosong)'}".`,
        sourceSheetName: worksheet.name,
        sourceExcelRow: 3,
        sourceColumnLetter: worksheet.getColumn(columnNumber).letter,
      }));
    }
  }

  PSD_DISTRIBUTION_SIZES.forEach((sizeUm, index) => {
    const columnNumber = 19 + index;
    const header = semanticHeader(worksheet, columnNumber).replace(',', '.');
    const numericTokens = header.match(/\d+(?:\.\d+)?/g) ?? [];
    if (!numericTokens.some(token => Number(token) === Number(sizeUm))) {
      issues.push(issue({
        code: 'HEADER_MISMATCH',
        message: `Header distribusi ${worksheet.getColumn(columnNumber).letter} harus memuat ukuran ${sizeUm} µm.`,
        sourceSheetName: worksheet.name,
        sourceExcelRow: 2,
        sourceColumnLetter: worksheet.getColumn(columnNumber).letter,
      }));
    }
  });

  return issues;
};

const numericCell = (
  worksheet: ExcelJS.Worksheet,
  rowNumber: number,
  columnNumber: number,
  issues: PsdValidationIssue[],
  nullable = false,
  correction?: NumericCellCorrection,
): number | null | undefined => {
  const cell = worksheet.getCell(rowNumber, columnNumber);
  const rawValue = cell.value;
  const workbookValue = rawValue && typeof rawValue === 'object' && 'result' in rawValue
    ? rawValue.result
    : rawValue;
  const value = correction ? correction.value : workbookValue;
  const location = {
    sourceSheetName: worksheet.name,
    sourceExcelRow: rowNumber,
    sourceColumnLetter: worksheet.getColumn(columnNumber).letter,
    parameterCode: PSD_PARAMETER_CATALOG.find(
      parameter => parameter.sourceColumnNumber === columnNumber,
    )?.code,
  };

  if (correction) {
    const originalValue = workbookValue === null || workbookValue === undefined || workbookValue === ''
      ? 'kosong'
      : String(workbookValue);
    const correctedValue = correction.value === null ? 'kosong' : String(correction.value);
    issues.push(issue({
      code: 'SOURCE_VALUE_CORRECTED',
      severity: 'WARNING',
      message: `Nilai ${location.sourceColumnLetter}${rowNumber} dikoreksi dari ${originalValue} menjadi ${correctedValue} (${correction.approvalReference}: ${correction.reason}).`,
      ...location,
    }));
  }

  if (
    value === null
    || value === undefined
    || (typeof value === 'string' && value.trim() === '')
  ) {
    if (nullable) {
      issues.push(issue({
        code: 'CONTEXT_VALUE_MISSING',
        severity: 'WARNING',
        message: `Nilai konteks ${location.sourceColumnLetter}${rowNumber} belum tersedia dan disimpan sebagai kosong.`,
        ...location,
      }));
      return null;
    }
  }

  if (typeof value !== 'number') {
    issues.push(issue({
      code: 'VALUE_NOT_NUMERIC',
      message: `Nilai ${location.sourceColumnLetter}${rowNumber} harus bertipe numerik.`,
      ...location,
    }));
    return undefined;
  }
  if (!Number.isFinite(value)) {
    issues.push(issue({
      code: 'VALUE_NOT_FINITE',
      message: `Nilai ${location.sourceColumnLetter}${rowNumber} harus finite.`,
      ...location,
    }));
    return undefined;
  }
  return value;
};

export const parseDateSuffix = (sourceSampleName: string): { day: number; month: number } | null => {
  const match = sourceSampleName.match(/(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})\s*$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(day) || !Number.isInteger(month) || day < 1 || day > 31 || month < 1 || month > 12) {
    return null;
  }
  return { day, month };
};

export const formatIsoDate = (year: number, month: number, day: number): string | null => {
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
};

export const correctionFor = (
  corrections: PsdApprovedSourceCorrection[],
  sheetName: string,
  rowNumber: number,
  sourceSampleName: string,
): PsdApprovedSourceCorrection | null => {
  const matches = corrections.filter(correction =>
    correction.sourceSheetName === sheetName &&
    (correction.sourceExcelRow === undefined || correction.sourceExcelRow === rowNumber) &&
    (correction.sourceSampleName === undefined || correction.sourceSampleName === sourceSampleName),
  );
  if (matches.length === 0) return null;

  return matches.slice(1).reduce<PsdApprovedSourceCorrection>((merged, correction) => ({
    ...merged,
    ...correction,
    correctedValues: {
      ...merged.correctedValues,
      ...correction.correctedValues,
    },
  }), matches[0]);
};

export const resolveMapping = (
  mappings: PsdResolvedSampleMapping[],
  sheetName: string,
  rowNumber: number,
): { mapping: PsdResolvedSampleMapping | null; issues: PsdValidationIssue[] } => {
  const candidates = mappings.filter(mapping => mapping.sourceSheetName === sheetName);
  if (candidates.length === 0) {
    return {
      mapping: null,
      issues: [issue({
        code: 'SAMPLE_MAPPING_MISSING',
        message: `Mapping sample untuk sheet ${sheetName} belum tersedia.`,
        sourceSheetName: sheetName,
        sourceExcelRow: rowNumber,
      })],
    };
  }
  if (candidates.length > 1) {
    return {
      mapping: null,
      issues: [issue({
        code: 'SAMPLE_MAPPING_AMBIGUOUS',
        message: `Mapping sample untuk sheet ${sheetName} menghasilkan ${candidates.length} kandidat.`,
        sourceSheetName: sheetName,
        sourceExcelRow: rowNumber,
      })],
    };
  }

  const mapping = candidates[0];
  const category = mapping.category.trim().toLowerCase();
  if (!mapping.isActive || (category !== 'cement' && category !== 'semen')) {
    return {
      mapping: null,
      issues: [issue({
        code: 'SAMPLE_MAPPING_INVALID',
        message: `Mapping ${sheetName} harus aktif dan berkategori cement/semen.`,
        sourceSheetName: sheetName,
        sourceExcelRow: rowNumber,
      })],
    };
  }
  return { mapping, issues: [] };
};

export const addValidationIssues = (
  metrics: NumericMetrics,
  resultSizes: Partial<Record<PsdDistributionSize, number>>,
  location: { sourceSheetName: string; sourceExcelRow: number },
  issues: PsdValidationIssue[],
): void => {
  const percentFields: Array<keyof PsdCementAnalysisMetrics> = [
    'below3UmPct',
    'below30UmPct',
    'range3To30FormulaPct',
    'above45UmPct',
    'weightedResidualPct',
    'laserObscurationPct',
    'resultInRange3To30Pct',
  ];
  percentFields.forEach(field => {
    const value = metrics[field];
    if (value !== undefined && value !== null && (value < 0 || value > 100)) {
      issues.push(issue({
        code: 'VALUE_OUT_OF_RANGE',
        message: `${field} harus berada pada rentang 0–100.`,
        ...location,
      }));
    }
  });

  if (
    metrics.dx10Um !== undefined &&
    metrics.dx50Um !== undefined &&
    metrics.dx90Um !== undefined &&
    !(metrics.dx10Um < metrics.dx50Um && metrics.dx50Um < metrics.dx90Um)
  ) {
    issues.push(issue({ code: 'DX_ORDER_INVALID', message: 'Dx10 harus lebih kecil dari Dx50 dan Dx90.', ...location }));
  }

  if (
    metrics.below3UmPct !== undefined &&
    metrics.below30UmPct !== undefined &&
    !(metrics.below3UmPct < metrics.below30UmPct)
  ) {
    issues.push(issue({ code: 'BELOW_ORDER_INVALID', message: 'Below 3 µm harus lebih kecil dari below 30 µm.', ...location }));
  }

  if (
    metrics.range3To30FormulaPct !== undefined &&
    metrics.below3UmPct !== undefined &&
    metrics.below30UmPct !== undefined &&
    Math.abs(metrics.range3To30FormulaPct - (metrics.below30UmPct - metrics.below3UmPct)) > RANGE_TOLERANCE
  ) {
    issues.push(issue({ code: 'RANGE_FORMULA_MISMATCH', message: 'Rentang 3–30 µm tidak cocok dengan below30 - below3.', ...location }));
  }

  if (
    metrics.resultInRange3To30Pct !== undefined &&
    metrics.range3To30FormulaPct !== undefined &&
    Math.abs(metrics.resultInRange3To30Pct - metrics.range3To30FormulaPct) > RANGE_TOLERANCE
  ) {
    issues.push(issue({ code: 'IN_RANGE_MISMATCH', message: 'Result in range 3–30 µm tidak cocok dengan nilai formula.', ...location }));
  }

  if (
    metrics.span !== undefined &&
    metrics.dx10Um !== undefined &&
    metrics.dx50Um !== undefined &&
    metrics.dx90Um !== undefined &&
    metrics.dx50Um !== 0 &&
    Math.abs(metrics.span - ((metrics.dx90Um - metrics.dx10Um) / metrics.dx50Um)) > SPAN_TOLERANCE
  ) {
    issues.push(issue({ code: 'SPAN_MISMATCH', message: 'Span tidak cocok dengan (Dx90 - Dx10) / Dx50.', ...location }));
  }

  const resultSizeEntries = Object.entries(resultSizes);
  if (resultSizeEntries.length !== PSD_DISTRIBUTION_SIZES.length) {
    issues.push(issue({ code: 'DISTRIBUTION_KEYS_INVALID', message: 'Distribusi harus mempunyai tepat 42 ukuran canonical.', ...location }));
    return;
  }

  const invalidResultSize = resultSizeEntries.some(([, value]) =>
    value === undefined || !Number.isFinite(value) || value < 0 || value > 100,
  );
  if (invalidResultSize) {
    issues.push(issue({ code: 'VALUE_OUT_OF_RANGE', message: 'Setiap nilai distribusi harus finite dan berada pada rentang 0–100.', ...location }));
    return;
  }

  const distributionSum = resultSizeEntries.reduce((sum, [, value]) => sum + (value ?? 0), 0);
  if (distributionSum < DISTRIBUTION_MIN_SUM || distributionSum > DISTRIBUTION_MAX_SUM) {
    issues.push(issue({
      code: 'DISTRIBUTION_SUM_OUT_OF_RANGE',
      message: `Jumlah distribusi ${distributionSum.toFixed(3)} berada di luar 99,5–100,5.`,
      ...location,
    }));
  }
};

export const hasErrors = (issues: PsdValidationIssue[]): boolean =>
  issues.some(candidate => candidate.severity === 'ERROR');

export const isCompleteMetrics = (
  metrics: NumericMetrics,
): metrics is PsdCementAnalysisMetrics => PSD_PARAMETER_CATALOG
  .filter(parameter => parameter.storage.kind === 'TYPED_COLUMN')
  .every(parameter =>
    parameter.storage.kind === 'TYPED_COLUMN' &&
    (
      typeof metrics[parameter.storage.field] === 'number'
      || (parameter.nullable && metrics[parameter.storage.field] === null)
    ),
  );

export const isCompleteResultSizes = (
  resultSizes: Partial<Record<PsdDistributionSize, number>>,
): resultSizes is PsdResultSizes => PSD_DISTRIBUTION_SIZES.every(
  size => typeof resultSizes[size] === 'number',
);

const parseWorksheetRow = async (
  worksheet: ExcelJS.Worksheet,
  rowNumber: number,
  options: PsdWorkbookParseOptions,
): Promise<PsdParsedWorkbookRow | null> => {
  const sourceSampleName = cellText(worksheet.getCell(rowNumber, 2));
  if (!sourceSampleName) return null;

  const issues: PsdValidationIssue[] = [];
  const correction = correctionFor(
    options.corrections ?? [],
    worksheet.name,
    rowNumber,
    sourceSampleName,
  );
  const rawSourceDay = numericCell(
    worksheet,
    rowNumber,
    1,
    issues,
    false,
    correction?.correctedSourceDay === undefined
      ? undefined
      : {
          value: correction.correctedSourceDay,
          reason: correction.reason,
          approvalReference: correction.approvalReference,
        },
  );
  const sourceDay = typeof rawSourceDay === 'number' && Number.isInteger(rawSourceDay) ? rawSourceDay : null;
  if (typeof rawSourceDay === 'number' && (sourceDay === null || sourceDay < 1 || sourceDay > 31)) {
    issues.push(issue({
      code: 'VALUE_OUT_OF_RANGE',
      message: 'Source day harus berupa bilangan bulat 1–31.',
      sourceSheetName: worksheet.name,
      sourceExcelRow: rowNumber,
      sourceColumnLetter: 'A',
    }));
  }

  let normalizedSampleName = sourceSampleName.trim().replace(/\/{2,}/g, '/');
  if (correction?.normalizedSampleName) {
    normalizedSampleName = correction.normalizedSampleName.trim();
  }
  if (normalizedSampleName !== sourceSampleName) {
    issues.push(issue({
      code: 'SOURCE_NAME_NORMALIZED',
      severity: 'WARNING',
      message: correction?.normalizedSampleName
        ? `Nama sumber dikoreksi menjadi "${normalizedSampleName}" (${correction.approvalReference}: ${correction.reason}); nilai mentah tetap disimpan.`
        : `Nama sumber dinormalisasi menjadi "${normalizedSampleName}"; nilai mentah tetap disimpan.`,
      sourceSheetName: worksheet.name,
      sourceExcelRow: rowNumber,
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
      sourceSheetName: worksheet.name,
      sourceExcelRow: rowNumber,
    }));
  }

  const dateSuffix = parseDateSuffix(normalizedSampleName);
  let sampleDate: string | null = null;
  if (!dateSuffix) {
    issues.push(issue({
      code: 'DATE_SUFFIX_INVALID',
      message: 'Sample Name harus diakhiri tanggal dd/mm yang valid.',
      sourceSheetName: worksheet.name,
      sourceExcelRow: rowNumber,
      sourceColumnLetter: 'B',
    }));
  } else {
    sampleDate = formatIsoDate(options.period.year, dateSuffix.month, dateSuffix.day);
    if (!sampleDate) {
      issues.push(issue({
        code: 'DATE_SUFFIX_INVALID',
        message: 'Tanggal pada Sample Name tidak valid untuk tahun import.',
        sourceSheetName: worksheet.name,
        sourceExcelRow: rowNumber,
        sourceColumnLetter: 'B',
      }));
    }
    if (sourceDay !== null && sourceDay !== dateSuffix.day) {
      issues.push(issue({
        code: 'SOURCE_DAY_MISMATCH',
        message: `Hari pada kolom A (${sourceDay}) berbeda dari suffix Sample Name (${dateSuffix.day}).`,
        sourceSheetName: worksheet.name,
        sourceExcelRow: rowNumber,
      }));
    }
    if (dateSuffix.month !== options.period.month) {
      issues.push(issue({
        code: 'DATE_OUTSIDE_IMPORT_PERIOD',
        message: `Bulan ${dateSuffix.month} berbeda dari periode import ${options.period.month}.`,
        sourceSheetName: worksheet.name,
        sourceExcelRow: rowNumber,
      }));
    }
  }

  const mappingResult = resolveMapping(options.mappings ?? [], worksheet.name, rowNumber);
  issues.push(...mappingResult.issues);

  const metrics: NumericMetrics = {};
  const resultSizes: Partial<Record<PsdDistributionSize, number>> = {};
  PSD_PARAMETER_CATALOG.forEach(parameter => {
    const hasCorrectedValue = Object.prototype.hasOwnProperty.call(
      correction?.correctedValues ?? {},
      parameter.code,
    );
    const value = numericCell(
      worksheet,
      rowNumber,
      parameter.sourceColumnNumber,
      issues,
      parameter.nullable,
      hasCorrectedValue
        ? {
            value: correction!.correctedValues![parameter.code]!,
            reason: correction!.reason,
            approvalReference: correction!.approvalReference,
          }
        : undefined,
    );
    if (value === undefined) return;
    if (parameter.storage.kind === 'TYPED_COLUMN') {
      Object.assign(metrics, { [parameter.storage.field]: value });
    } else if (value !== null) {
      resultSizes[parameter.storage.sizeUm] = value;
    }
  });

  addValidationIssues(metrics, resultSizes, {
    sourceSheetName: worksheet.name,
    sourceExcelRow: rowNumber,
  }, issues);

  let recordHash: string | null = null;
  if (
    !hasErrors(issues) &&
    sampleDate &&
    isCompleteMetrics(metrics) &&
    isCompleteResultSizes(resultSizes)
  ) {
    recordHash = await hashCanonicalRecord({
      sampleDate,
      sourceDay,
      sourceSampleName,
      normalizedSampleName,
      metrics,
      resultSizes,
    });
  }

  return {
    cementSampleId: mappingResult.mapping?.cementSampleId ?? null,
    sampleDate,
    sourceDay,
    sourceSampleName,
    normalizedSampleName: normalizedSampleName === sourceSampleName ? null : normalizedSampleName,
    sourceSheetName: worksheet.name,
    sourceExcelRow: rowNumber,
    recordHash,
    metrics,
    resultSizes,
    issues,
  };
};

const normalizedSequence = (row: PsdParsedWorkbookRow): string =>
  (row.normalizedSampleName ?? row.sourceSampleName)
    .replace(/\s+\d{1,2}\s*\/\s*\d{1,2}\s*$/, '')
    .trim()
    .toUpperCase();

export const addCrossRowIssues = (rows: PsdParsedWorkbookRow[]): void => {
  const businessKeys = new Map<string, PsdParsedWorkbookRow[]>();
  const sequences = new Map<string, PsdParsedWorkbookRow[]>();

  rows.forEach(row => {
    if (row.cementSampleId && row.sampleDate) {
      const businessKey = `${row.cementSampleId}\u0000${row.sampleDate}\u0000${row.sourceSampleName}`;
      const matches = businessKeys.get(businessKey) ?? [];
      matches.push(row);
      businessKeys.set(businessKey, matches);
    }
    const sequenceKey = normalizedSequence(row);
    const sequenceMatches = sequences.get(sequenceKey) ?? [];
    sequenceMatches.push(row);
    sequences.set(sequenceKey, sequenceMatches);
  });

  businessKeys.forEach(matches => {
    if (matches.length < 2) return;
    matches.forEach(row => row.issues.push(issue({
      code: 'BUSINESS_KEY_DUPLICATE',
      message: 'Business key cement sample + tanggal + nama sumber muncul lebih dari satu kali.',
      sourceSheetName: row.sourceSheetName,
      sourceExcelRow: row.sourceExcelRow,
    })));
  });

  sequences.forEach(matches => {
    const dates = new Set(matches.map(row => row.sampleDate).filter(Boolean));
    if (dates.size < 2) return;
    matches.forEach(row => row.issues.push(issue({
      code: 'SEQUENCE_REUSED_ON_DIFFERENT_DATE',
      severity: 'WARNING',
      message: 'Nomor/nama sampel yang sama digunakan pada tanggal berbeda; tanggal tetap bagian business key.',
      sourceSheetName: row.sourceSheetName,
      sourceExcelRow: row.sourceExcelRow,
    })));
  });
};

export const parsePsdWorkbook = async (
  input: ArrayBuffer | Uint8Array,
  options: PsdWorkbookParseOptions,
): Promise<PsdWorkbookParseResult> => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const sourceFileSha256 = await sha256Hex(bytes);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Buffer);

  const workbookIssues: PsdValidationIssue[] = [];
  const rows: PsdParsedWorkbookRow[] = [];
  const excludedSheetNames: string[] = [];
  let emptyRowCount = 0;
  const allowedSheetNames = options.allowedSheetNames ?? [...PSD_WORKBOOK_SHEET_NAMES];
  const allowed = new Set(allowedSheetNames);

  for (const worksheet of workbook.worksheets) {
    if (worksheet.name === 'Sheet1') {
      excludedSheetNames.push(worksheet.name);
      continue;
    }
    if (!allowed.has(worksheet.name)) {
      excludedSheetNames.push(worksheet.name);
      workbookIssues.push(issue({
        code: 'SHEET_NOT_ALLOWED',
        severity: 'WARNING',
        message: `Sheet ${worksheet.name} tidak berada pada allowlist dan tidak diparse.`,
        sourceSheetName: worksheet.name,
      }));
      continue;
    }

    const headerIssues = validateHeader(worksheet);
    workbookIssues.push(...headerIssues);
    if (hasErrors(headerIssues)) continue;

    for (let rowNumber = FIRST_DATA_ROW; rowNumber <= LAST_DATA_ROW; rowNumber += 1) {
      const parsedRow = await parseWorksheetRow(worksheet, rowNumber, options);
      if (parsedRow) rows.push(parsedRow);
      else emptyRowCount += 1;
    }
  }

  const missingAllowedSheets = allowedSheetNames.filter(
    sheetName => !workbook.getWorksheet(sheetName),
  );
  missingAllowedSheets.forEach(sheetName => workbookIssues.push(issue({
    code: 'WORKBOOK_SIGNATURE_INVALID',
    message: `Sheet wajib ${sheetName} tidak ditemukan.`,
    sourceSheetName: sheetName,
  })));

  addCrossRowIssues(rows);

  return {
    sourceWorkbookName: options.sourceWorkbookName,
    sourceFileSha256,
    period: options.period,
    mappings: options.mappings ?? [],
    rows,
    workbookIssues,
    excludedSheetNames,
    emptyRowCount,
  };
};
