import type {
  PsdApprovedSourceCorrection,
  PsdSampleMappingInput,
} from '../../../types/psdCementAnalysis';

export type PsdSheetMappingStatus =
  | 'LIVE_PREFLIGHT_REQUIRED'
  | 'SAMPLE_NOT_REGISTERED';

export interface PsdWorkbookSheetDefinition {
  sourceSheetName: string;
  baselineRowCount: number;
  mapping: PsdSampleMappingInput | null;
  mappingStatus: PsdSheetMappingStatus;
}

export const PSD_WORKBOOK_SHEETS: readonly PsdWorkbookSheetDefinition[] = Object.freeze([
  { sourceSheetName: 'FM2(OPC)', baselineRowCount: 0, mapping: null, mappingStatus: 'SAMPLE_NOT_REGISTERED' },
  { sourceSheetName: 'FM3(OPC)', baselineRowCount: 0, mapping: null, mappingStatus: 'SAMPLE_NOT_REGISTERED' },
  { sourceSheetName: 'FM419(OPC)', baselineRowCount: 10, mapping: { sourceSheetName: 'FM419(OPC)', plantName: 'TONASA 4', cementSampleName: 'CM 419 OPC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM420(OPC)', baselineRowCount: 20, mapping: { sourceSheetName: 'FM420(OPC)', plantName: 'TONASA 4', cementSampleName: 'CM 420 OPC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM2(PCC)', baselineRowCount: 13, mapping: { sourceSheetName: 'FM2(PCC)', plantName: 'TONASA 23', cementSampleName: 'CM 2 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM3(PCC)', baselineRowCount: 3, mapping: { sourceSheetName: 'FM3(PCC)', plantName: 'TONASA 23', cementSampleName: 'CM 3 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM2(PCC) SM', baselineRowCount: 7, mapping: { sourceSheetName: 'FM2(PCC) SM', plantName: 'TONASA 23', cementSampleName: 'CM 2 SPK' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM3(PCC) SM', baselineRowCount: 10, mapping: { sourceSheetName: 'FM3(PCC) SM', plantName: 'TONASA 23', cementSampleName: 'CM 3 SPK' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM419(PCC)', baselineRowCount: 2, mapping: { sourceSheetName: 'FM419(PCC)', plantName: 'TONASA 4', cementSampleName: 'CM 419 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM420(PCC)', baselineRowCount: 0, mapping: { sourceSheetName: 'FM420(PCC)', plantName: 'TONASA 4', cementSampleName: 'CM 420 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM552(PCC)', baselineRowCount: 16, mapping: { sourceSheetName: 'FM552(PCC)', plantName: 'TONASA 5', cementSampleName: 'CM 552 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
  { sourceSheetName: 'FM553(PCC)', baselineRowCount: 22, mapping: { sourceSheetName: 'FM553(PCC)', plantName: 'TONASA 5', cementSampleName: 'CM 553 PCC' }, mappingStatus: 'LIVE_PREFLIGHT_REQUIRED' },
]);

export const PSD_WORKBOOK_SHEET_NAMES: readonly string[] = Object.freeze(
  PSD_WORKBOOK_SHEETS.map(sheet => sheet.sourceSheetName),
);

/**
 * Explicit corrections approved in PSD-Q-003/004. They are matched by raw
 * source name, logged as warnings, and never replace the preserved raw value.
 */
export const PSD_BASELINE_APPROVED_CORRECTIONS: readonly PsdApprovedSourceCorrection[] = Object.freeze([
  {
    sourceSheetName: 'FM419(OPC)',
    sourceSampleName: 'OPC FM 4.19/08 28/08',
    correctedDateSuffix: '28/06',
    reason: 'Confirmed month typo in the June 2026 source workbook.',
    approvalReference: 'PSD-Q-003',
  },
  {
    sourceSheetName: 'FM2(PCC) SM',
    sourceSampleName: 'PCC FM 2/108 SM 19/02',
    correctedDateSuffix: '19/06',
    reason: 'Confirmed month typo in the June 2026 source workbook.',
    approvalReference: 'PSD-Q-004',
  },
]);
