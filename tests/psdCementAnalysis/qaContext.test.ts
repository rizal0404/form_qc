import assert from 'node:assert/strict';
import test from 'node:test';
import type { PsdCementAnalysisRow } from '../../types/psdCementAnalysis';
import { hydratePsdRowsWithQaContext } from '../../services/domain/psdCementAnalysis';

const row = (cementSampleName: string): PsdCementAnalysisRow => ({
  sampleDate: '2026-08-03',
  cementSampleName,
} as PsdCementAnalysisRow);

test('PSD QA context joins lab_results by exact sample date and cement product', () => {
  const [matched, missing] = hydratePsdRowsWithQaContext(
    [row('CM 553 PCC'), row('CM 3 SPK')],
    [
      {
        date: '2026-08-03',
        unit: 'CM 553 PCC',
        parameter_uji: 'Res45',
        value: '10.99',
        imported_at: '2026-08-04T01:00:00.000Z',
      },
      {
        date: '2026-08-03',
        unit: 'CM 3 MERDEKA',
        parameter_uji: 'Res45',
        value: 99,
        imported_at: '2026-08-04T01:00:00.000Z',
      },
    ],
  );

  assert.equal(matched.qaContext?.PSD_FILE_RESIDUE_45?.value, 10.99);
  assert.equal(matched.qaContext?.PSD_FILE_RESIDUE_45?.sourceParameter, 'Res45');
  assert.equal(missing.qaContext?.PSD_FILE_RESIDUE_45?.value, null);
});

test('PSD QA context keeps the latest import and never converts blank or invalid values to zero', () => {
  const [hydrated] = hydratePsdRowsWithQaContext([row('CM 553 PCC')], [
    {
      date: '2026-08-03', unit: 'CM 553 PCC', parameter_uji: 'Blaine', value: 450,
      imported_at: '2026-08-03T01:00:00.000Z',
    },
    {
      date: '2026-08-03', unit: ' cm 553 pcc ', parameter_uji: 'blaine', value: 468,
      imported_at: '2026-08-04T01:00:00.000Z',
    },
    {
      date: '2026-08-03', unit: 'CM 553 PCC', parameter_uji: 'BTL', value: '',
      imported_at: '2026-08-04T01:00:00.000Z',
    },
    {
      date: '2026-08-03', unit: 'CM 553 PCC', parameter_uji: 'LOI', value: 'not-a-number',
      imported_at: '2026-08-04T01:00:00.000Z',
    },
  ]);

  assert.equal(hydrated.qaContext?.PSD_FILE_BLAINE?.value, 468);
  assert.equal(hydrated.qaContext?.PSD_FILE_BLAINE?.importedAt, '2026-08-04T01:00:00.000Z');
  assert.equal(hydrated.qaContext?.PSD_FILE_BTL?.value, null);
  assert.equal(hydrated.qaContext?.PSD_FILE_LOI?.value, null);
});
