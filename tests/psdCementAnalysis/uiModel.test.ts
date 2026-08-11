import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  PsdCementAnalysisRow,
  PsdParameterCode,
  PsdResultSizes,
} from '../../types/psdCementAnalysis';
import {
  buildPsdCumulativeDistribution,
  buildPsdExportRows,
  classifyPsdReportError,
  getPsdFreshness,
  getPsdParameterValue,
  getPsdReportParameterDisplayName,
  groupPsdParameters,
  PSD_DISTRIBUTION_SIZES,
  PSD_PARAMETER_CATALOG,
  PSD_SUMMARY_PARAMETER_CODES,
  resolvePsdPresetParameterCodes,
} from '../../services/domain/psdCementAnalysis';

const makeRow = (): PsdCementAnalysisRow => {
  const resultSizes = Object.fromEntries(
    PSD_DISTRIBUTION_SIZES.map(size => [size, 100 / PSD_DISTRIBUTION_SIZES.length]),
  ) as PsdResultSizes;
  const row: Record<string, unknown> = {
    id: '00000000-0000-4000-8000-000000000001',
    cementSampleId: '00000000-0000-4000-8000-000000000553',
    cementSampleName: 'CM 553 PCC',
    plantId: '00000000-0000-4000-8000-000000000005',
    plantName: 'TONASA 5',
    sampleDate: '2026-06-11',
    sourceDay: 11,
    sourceSampleName: 'PCC FM 5.53/90 11/06',
    normalizedSampleName: null,
    sourceSheetName: 'FM553(PCC)',
    sourceExcelRow: 4,
    sourceWorkbookName: 'fixture.xlsx',
    sourceFileSha256: 'a'.repeat(64),
    recordHash: 'b'.repeat(64),
    resultSizes,
    validationIssues: [],
    recordStatus: 'ACTIVE',
    supersedesId: null,
    supersededById: null,
    createdAt: '2026-08-03T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
    createdBy: null,
    updatedBy: null,
  };
  PSD_PARAMETER_CATALOG.forEach((parameter, index) => {
    if (parameter.storage.kind === 'TYPED_COLUMN') {
      row[parameter.storage.field] = index + 1;
    }
  });
  return row as unknown as PsdCementAnalysisRow;
};

test('PSD UI presets implement Ringkas, Quality Link, Full Distribution, and Custom contracts', () => {
  const summary = resolvePsdPresetParameterCodes('SUMMARY', PSD_PARAMETER_CATALOG);
  assert.deepEqual(summary, PSD_SUMMARY_PARAMETER_CODES);
  assert.equal(summary.length, 10);
  assert.ok(summary.includes('PSD_BELOW_30'));

  const qualityLink = resolvePsdPresetParameterCodes('QUALITY_LINK', PSD_PARAMETER_CATALOG);
  assert.equal(qualityLink.length, 17);
  assert.equal(
    qualityLink.filter(code => code.startsWith('PSD_FILE_')).length,
    7,
  );

  const full = resolvePsdPresetParameterCodes('FULL_DISTRIBUTION', PSD_PARAMETER_CATALOG);
  assert.equal(full.length, 60);
  assert.equal(full.filter(code => code.startsWith('PSD_SIZE_')).length, 42);
  assert.equal(full.some(code => code.startsWith('PSD_FILE_')), false);

  const custom = resolvePsdPresetParameterCodes(
    'CUSTOM',
    PSD_PARAMETER_CATALOG,
    ['PSD_DX10', 'PSD_DX10', 'PSD_NOT_REGISTERED'] as PsdParameterCode[],
  );
  assert.deepEqual(custom, ['PSD_DX10']);
});

test('PSD UI grouping and value access preserve canonical catalog semantics', () => {
  const groups = groupPsdParameters(PSD_PARAMETER_CATALOG);
  assert.deepEqual(groups.map(group => group.group), [
    'CONTEXT', 'CORE', 'DERIVED', 'DISTRIBUTION',
  ]);
  assert.equal(groups.flatMap(group => group.parameters).length, 67);

  const row = makeRow();
  const dx10 = PSD_PARAMETER_CATALOG.find(parameter => parameter.code === 'PSD_DX10')!;
  const size01 = PSD_PARAMETER_CATALOG.find(parameter => parameter.code === 'PSD_SIZE_0_1')!;
  const qaBlaine = PSD_PARAMETER_CATALOG.find(parameter => parameter.code === 'PSD_FILE_BLAINE')!;
  row.qaContext = {
    PSD_FILE_BLAINE: {
      value: 468,
      sourceParameter: 'Blaine',
      importedAt: '2026-08-04T01:00:00.000Z',
    },
  };
  assert.equal(getPsdParameterValue(row, dx10), row.dx10Um);
  assert.equal(getPsdParameterValue(row, size01), row.resultSizes['0.1']);
  assert.equal(getPsdParameterValue(row, qaBlaine), 468);
  assert.notEqual(getPsdParameterValue(row, qaBlaine), row.sourceBlaine);
  assert.equal(qaBlaine.displayName, 'Blaine (File PSD)');
  assert.equal(getPsdReportParameterDisplayName(qaBlaine), 'Blaine (QA)');
  const [qaExport] = buildPsdExportRows([row], [qaBlaine]);
  assert.equal(qaExport['Blaine (QA)'], 468);
  assert.equal('Blaine (File PSD)' in qaExport, false);
});

test('PSD cumulative curve sorts sizes and normalizes the final Q3 value to 100 percent', () => {
  const cumulative = buildPsdCumulativeDistribution({
    '100': 1,
    '1': 1,
    '10': 2,
  } as unknown as PsdResultSizes);

  assert.deepEqual(cumulative.map(point => point.sizeUm), [1, 10, 100]);
  assert.deepEqual(cumulative.map(point => point.distributionPercent), [1, 2, 1]);
  assert.deepEqual(cumulative.map(point => point.cumulativePercent), [25, 75, 100]);
});

test('PSD export includes fixed identity plus visible columns only', () => {
  const row = makeRow();
  const visible = PSD_PARAMETER_CATALOG.filter(parameter =>
    ['PSD_DX10', 'PSD_SIZE_0_1'].includes(parameter.code),
  );
  const [exported] = buildPsdExportRows([row], visible);
  assert.equal(exported.Tanggal, '2026-06-11');
  assert.equal(exported.Plant, 'TONASA 5');
  assert.equal(exported[visible[0].displayName + ` (${visible[0].unit})`], row.dx10Um);
  assert.equal(Object.keys(exported).length, 8);
  assert.equal(Object.keys(exported).some(key => key.includes('Dx50')), false);
});

test('PSD UI classifies access/config/session errors and reports neutral freshness lag', () => {
  assert.equal(classifyPsdReportError(new Error('Akses PSD Analysis ditolak.')), 'PERMISSION_DENIED');
  assert.equal(classifyPsdReportError(new Error('Sesi Supabase sudah kedaluwarsa.')), 'SESSION_EXPIRED');
  assert.equal(classifyPsdReportError(new Error('relation psd_cements_analysis does not exist')), 'CONFIG_MISSING');
  assert.equal(classifyPsdReportError(new Error('network unavailable')), 'ERROR');

  assert.deepEqual(getPsdFreshness([{ sampleDate: '2026-06-30' }], '2026-06-30'), {
    latestSampleDate: '2026-06-30', lagDays: 0, state: 'CURRENT',
  });
  assert.deepEqual(getPsdFreshness([
    { sampleDate: '2026-06-12' },
    { sampleDate: '2026-06-28' },
  ], '2026-06-30'), {
    latestSampleDate: '2026-06-28', lagDays: 2, state: 'LAGGING',
  });
  assert.deepEqual(getPsdFreshness([], '2026-06-30'), {
    latestSampleDate: null, lagDays: null, state: 'EMPTY',
  });
});
