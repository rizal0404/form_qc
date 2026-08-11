import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PSD_BASELINE_APPROVED_CORRECTIONS,
  PSD_WORKBOOK_SHEETS,
  inferPsdWorkbookSheetName,
} from '../../services/domain/psdCementAnalysis';

test('baseline schema allowlists 12 product sheets and reconciles 103 rows', () => {
  assert.equal(PSD_WORKBOOK_SHEETS.length, 12);
  assert.equal(
    PSD_WORKBOOK_SHEETS.reduce((sum, sheet) => sum + sheet.baselineRowCount, 0),
    103,
  );
  assert.deepEqual(
    PSD_WORKBOOK_SHEETS
      .filter(sheet => sheet.baselineRowCount === 0)
      .map(sheet => sheet.sourceSheetName),
    ['FM2(OPC)', 'FM3(OPC)', 'FM420(PCC)'],
  );
});

test('flat source sample names route only to explicit workbook product identities', () => {
  assert.equal(inferPsdWorkbookSheetName('PCC FM 3/150 01/08'), 'FM3(PCC)');
  assert.equal(inferPsdWorkbookSheetName('PCC FM 3/151 SM 02/08'), 'FM3(PCC) SM');
  assert.equal(inferPsdWorkbookSheetName('OPC FM 4.19/34 01/08'), 'FM419(OPC)');
  assert.equal(inferPsdWorkbookSheetName('PCC FM 5.53//134 02/08'), 'FM553(PCC)');
  assert.equal(inferPsdWorkbookSheetName('UNKNOWN PRODUCT 01/08'), null);
});

test('OPC sheets without registered samples stay unresolved and SPK aliases are explicit', () => {
  assert.equal(PSD_WORKBOOK_SHEETS.find(sheet => sheet.sourceSheetName === 'FM2(OPC)')?.mapping, null);
  assert.equal(PSD_WORKBOOK_SHEETS.find(sheet => sheet.sourceSheetName === 'FM3(OPC)')?.mapping, null);
  assert.equal(
    PSD_WORKBOOK_SHEETS.find(sheet => sheet.sourceSheetName === 'FM2(PCC) SM')?.mapping?.cementSampleName,
    'CM 2 SPK',
  );
  assert.equal(
    PSD_WORKBOOK_SHEETS.find(sheet => sheet.sourceSheetName === 'FM3(PCC) SM')?.mapping?.cementSampleName,
    'CM 3 SPK',
  );
});

test('baseline date corrections require exact source-name matches and retain approval references', () => {
  assert.deepEqual(
    PSD_BASELINE_APPROVED_CORRECTIONS.map(correction => ({
      sourceSheetName: correction.sourceSheetName,
      sourceSampleName: correction.sourceSampleName,
      correctedDateSuffix: correction.correctedDateSuffix,
      approvalReference: correction.approvalReference,
    })),
    [
      {
        sourceSheetName: 'FM419(OPC)',
        sourceSampleName: 'OPC FM 4.19/08 28/08',
        correctedDateSuffix: '28/06',
        approvalReference: 'PSD-Q-003',
      },
      {
        sourceSheetName: 'FM2(PCC) SM',
        sourceSampleName: 'PCC FM 2/108 SM 19/02',
        correctedDateSuffix: '19/06',
        approvalReference: 'PSD-Q-004',
      },
    ],
  );
});
