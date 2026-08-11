import ExcelJS from 'exceljs';
import type { PsdResolvedSampleMapping } from '../../types/psdCementAnalysis';
import {
  PSD_DISTRIBUTION_SIZES,
  PSD_PARAMETER_CATALOG,
  PSD_TABULAR_COLUMNS,
} from '../../services/domain/psdCementAnalysis';

export interface PsdFixtureRow {
  day: number;
  sampleName: string;
  overrides?: Partial<Record<string, number | null>>;
}

export const defaultPsdFixtureValue = (code: string): number => {
  const values: Record<string, number> = {
    PSD_FILE_KT3D: 120,
    PSD_FILE_KT7D: 180,
    PSD_FILE_KT28D: 240,
    PSD_FILE_RESIDUE_45: 5,
    PSD_FILE_BLAINE: 410,
    PSD_FILE_BTL: 1.2,
    PSD_FILE_LOI: 3,
    PSD_DX10: 1,
    PSD_DX50: 10,
    PSD_DX90: 20,
    PSD_BELOW_3: 10,
    PSD_BELOW_30: 60,
    PSD_RANGE_3_30: 50,
    PSD_ABOVE_45: 5,
    PSD_SPAN: 1.9,
    PSD_WEIGHTED_RESIDUAL: 0.5,
    PSD_D43: 12,
    PSD_OBSCURATION: 9,
    PSD_ASD_3: 3,
    PSD_GSD_3: 1.5,
    PSD_RESULT_IN_RANGE_3_30: 50,
    PSD_SPAN_30_3: 2,
    PSD_SSA: 1_100,
    PSD_UNIFORMITY: 0.45,
    PSD_D32: 8,
  };
  if (code.startsWith('PSD_SIZE_')) return 100 / PSD_DISTRIBUTION_SIZES.length;
  const value = values[code];
  if (value === undefined) throw new Error(`No fixture value for ${code}`);
  return value;
};

export const makeResolvedMapping = (
  sourceSheetName: string,
): PsdResolvedSampleMapping => ({
  sourceSheetName,
  plantName: 'TONASA 5',
  cementSampleName: 'CM 553 PCC',
  cementSampleId: '00000000-0000-4000-8000-000000000553',
  category: 'cement',
  isActive: true,
  hierarchyPath: ['TONASA 5', 'Cement Mill', 'CM 553 PCC'],
  resolvedAt: '2026-08-03T04:00:00.000Z',
  environment: 'test',
});

export const createPsdWorkbookFixture = async (input: {
  sheetName?: string;
  rows: PsdFixtureRow[];
  breakTechnicalHeaderAtColumn?: number;
}): Promise<Uint8Array> => {
  const workbook = new ExcelJS.Workbook();
  const sheetName = input.sheetName ?? 'FM553(PCC)';
  const worksheet = workbook.addWorksheet(sheetName);

  worksheet.getCell('A1').value = sheetName === 'FM553(PCC)' ? 'Tanggal' : 'NO';
  worksheet.getCell('B1').value = 'Sample Name';
  PSD_PARAMETER_CATALOG.forEach(parameter => {
    worksheet.getCell(1, parameter.sourceColumnNumber).value = parameter.displayName;
  });
  PSD_DISTRIBUTION_SIZES.forEach((size, index) => {
    worksheet.getCell(2, 19 + index).value = Number(size);
  });
  for (let columnNumber = 2; columnNumber <= 69; columnNumber += 1) {
    worksheet.getCell(3, columnNumber).value = columnNumber === 15
      ? 'Column142'
      : `Column${columnNumber <= 14 ? columnNumber : columnNumber - 1}`;
  }
  if (input.breakTechnicalHeaderAtColumn) {
    worksheet.getCell(3, input.breakTechnicalHeaderAtColumn).value = 'Broken';
  }

  input.rows.forEach((fixtureRow, index) => {
    const rowNumber = 4 + index;
    worksheet.getCell(rowNumber, 1).value = fixtureRow.day;
    worksheet.getCell(rowNumber, 2).value = fixtureRow.sampleName;
    PSD_PARAMETER_CATALOG.forEach(parameter => {
      const hasOverride = Object.prototype.hasOwnProperty.call(
        fixtureRow.overrides ?? {},
        parameter.code,
      );
      worksheet.getCell(rowNumber, parameter.sourceColumnNumber).value =
        hasOverride ? fixtureRow.overrides![parameter.code]! : defaultPsdFixtureValue(parameter.code);
    });
    worksheet.getCell(rowNumber, 70).value = 999_999;
  });

  const firstEmptyRow = 4 + input.rows.length;
  worksheet.getCell(firstEmptyRow, 15).value = {
    formula: `N${firstEmptyRow}-M${firstEmptyRow}`,
    result: 0,
  };

  const summary = workbook.addWorksheet('Sheet1');
  summary.getCell('K5').value = { formula: '1/0', error: '#DIV/0!' };

  return new Uint8Array(await workbook.xlsx.writeBuffer());
};

export const createPsdTabularFixture = (input: {
  sampleName?: string;
  overrides?: Partial<Record<string, string | number | null>>;
} = {}): string[][] => {
  const sampleName = input.sampleName ?? 'PCC FM 5.53/133 01/08';
  const row = PSD_TABULAR_COLUMNS.map(column => {
    if (Object.prototype.hasOwnProperty.call(input.overrides ?? {}, column.key)) {
      return input.overrides![column.key] ?? '';
    }
    if (column.key === 'record-number') return 1;
    if (column.key === 'sample-name') return sampleName;
    if (column.key === 'measurement-date-time') return '2026-08-05 15:22:00';
    if (column.parameterCode) return defaultPsdFixtureValue(column.parameterCode);
    return '';
  });
  return [
    PSD_TABULAR_COLUMNS.map(column => column.header),
    row.map(value => String(value)),
  ];
};
