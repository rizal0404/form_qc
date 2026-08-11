import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type {
  PsdImportCommitInput,
  PsdImportDryRunInput,
  PsdImportExistingRecord,
  PsdNormalizedImportRow,
  PsdResultSizes,
} from '../../types/psdCementAnalysis';
import {
  assertPsdCommitMatchesDryRun,
  buildPsdImportDryRunFromNormalized,
  hydratePsdRowsWithQaContext,
  normalizePsdAnalysisQuery,
  parsePsdWorkbook,
  PSD_PARAMETER_CATALOG,
} from '../../services/domain/psdCementAnalysis';
import { psdAnalysisRowFromDatabase } from '../../services/api/psdCementAnalysis';
import {
  buildServerPsdImportDryRun,
  hasPsdFeaturePermission,
  hydrateServerPsdRowsWithQaContext,
  normalizeServerPsdAnalysisQuery,
  psdAnalysisRowFromRestDatabase,
  resolvePsdAllowedPlantIds,
} from '../../server/src/services/psdCementAnalysis';
import { SERVER_PSD_PARAMETER_CATALOG } from '../../server/src/services/psdParameterCatalog';
import { createPsdWorkbookFixture, makeResolvedMapping } from './fixtures';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

const buildImportInput = async (): Promise<PsdImportDryRunInput> => {
  const mapping = makeResolvedMapping('FM553(PCC)');
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 11, sampleName: 'PCC FM 5.53/90 11/06' }],
  });
  const parsed = await parsePsdWorkbook(bytes, {
    sourceWorkbookName: 'psd-provider-fixture.xlsx',
    period: { year: 2026, month: 6, timezone: 'Asia/Makassar' },
    mappings: [mapping],
  });
  const parsedRow = parsed.rows[0];
  assert.ok(parsedRow.cementSampleId);
  assert.ok(parsedRow.sampleDate);
  assert.ok(parsedRow.recordHash);
  assert.equal(Object.keys(parsedRow.metrics).length, 25);
  assert.equal(Object.keys(parsedRow.resultSizes).length, 42);
  const row: PsdNormalizedImportRow = {
    ...(parsedRow.metrics as PsdNormalizedImportRow),
    cementSampleId: parsedRow.cementSampleId,
    sampleDate: parsedRow.sampleDate,
    sourceDay: parsedRow.sourceDay!,
    sourceSampleName: parsedRow.sourceSampleName,
    normalizedSampleName: parsedRow.normalizedSampleName,
    sourceSheetName: parsedRow.sourceSheetName,
    sourceExcelRow: parsedRow.sourceExcelRow,
    recordHash: parsedRow.recordHash,
    resultSizes: parsedRow.resultSizes as PsdResultSizes,
    validationIssues: parsedRow.issues,
  };
  return {
    sourceWorkbookName: parsed.sourceWorkbookName,
    sourceFileSha256: parsed.sourceFileSha256,
    period: parsed.period,
    mappings: parsed.mappings,
    rows: [row],
  };
};

const comparableDryRun = (value: any) => {
  const { generatedAt: _generatedAt, ...comparable } = value;
  return comparable;
};

test('REST and Supabase expose the same 67-entry PSD parameter catalog', () => {
  assert.equal(PSD_PARAMETER_CATALOG.length, 67);
  assert.deepEqual(SERVER_PSD_PARAMETER_CATALOG, PSD_PARAMETER_CATALOG);
});

test('REST and Supabase query guards normalize the same supported filters', () => {
  const query = {
    plantIds: ['00000000-0000-4000-8000-000000000005'],
    cementSampleIds: ['00000000-0000-4000-8000-000000000553'],
    startDate: '2026-06-01',
    endDate: '2026-06-30',
    sourceSampleName: '  FM 5.53  ',
    issueSeverity: 'WARNING' as const,
    parameterCodes: ['PSD_DX10', 'PSD_DX50'] as const,
    page: 2,
    pageSize: 25,
    sort: 'SAMPLE_DATE_ASC' as const,
  };
  assert.deepEqual(
    normalizeServerPsdAnalysisQuery({ ...query, parameterCodes: [...query.parameterCodes] }),
    normalizePsdAnalysisQuery({ ...query, parameterCodes: [...query.parameterCodes] }),
  );

  for (const invalid of [
    { ...query, startDate: '2026-06-31' },
    { ...query, startDate: '2026-07-01', endDate: '2026-06-01' },
    { ...query, startDate: '2025-01-01', endDate: '2026-06-01' },
    { ...query, pageSize: 201 },
    { ...query, cementSampleIds: ['not-a-uuid'] },
    { ...query, parameterCodes: ['PSD_UNKNOWN'] },
  ]) {
    assert.throws(() => normalizePsdAnalysisQuery(invalid as any));
    assert.throws(() => normalizeServerPsdAnalysisQuery(invalid as any));
  }
});

test('REST authorization mirrors default-off PSD permission and plant scope semantics', () => {
  const admin = { userId: 'admin', role: 'admin', accessRules: {} };
  const managerOff = { userId: 'manager', role: 'manager', accessRules: {} };
  const managerScoped = {
    userId: 'manager',
    role: 'manager',
    accessRules: {
      permissions: {
        analysis: { psd_analysis: true },
        scope: { plants: ['00000000-0000-4000-8000-000000000005'] },
      },
    },
  };
  assert.equal(hasPsdFeaturePermission(admin), true);
  assert.equal(hasPsdFeaturePermission(managerOff), false);
  assert.equal(hasPsdFeaturePermission(managerScoped), true);
  assert.equal(resolvePsdAllowedPlantIds(admin), null);
  assert.deepEqual(
    resolvePsdAllowedPlantIds(managerScoped),
    ['00000000-0000-4000-8000-000000000005'],
  );
  assert.equal(resolvePsdAllowedPlantIds({
    ...managerScoped,
    accessRules: { permissions: { analysis: { psd_analysis: true }, scope: { plants: ['*'] } } },
  }), null);
});

test('REST and Supabase map database PSD rows to an identical response row', () => {
  const databaseRow = {
    id: '00000000-0000-4000-8000-000000000001',
    cement_sample_id: '00000000-0000-4000-8000-000000000553',
    sample_date: '2026-06-11',
    source_day: 11,
    source_sample_name: 'PCC FM 5.53/90 11/06',
    normalized_sample_name: null,
    source_sheet_name: 'FM553(PCC)',
    source_excel_row: 4,
    source_workbook_name: 'fixture.xlsx',
    source_file_sha256: 'a'.repeat(64),
    record_hash: 'b'.repeat(64),
    validation_issues: [],
    source_kt_3d: null,
    source_kt_7d: null,
    source_kt_28d: null,
    source_residue_45_um_pct: '5',
    source_blaine: '410',
    source_btl: '1.2',
    source_loi: '3',
    dx_10_um: '1',
    dx_50_um: '10',
    dx_90_um: '20',
    below_3_um_pct: '10',
    below_30_um_pct: '60',
    range_3_30_formula_pct: '50',
    above_45_um_pct: '5',
    span: '1.9',
    weighted_residual_pct: '0.5',
    d_4_3_um: '12',
    laser_obscuration_pct: '9',
    asd_3_um: '3',
    gsd_3: '1.5',
    result_in_range_3_30_pct: '50',
    span_30_3: '2',
    specific_surface_area: '1100',
    uniformity: '0.45',
    d_3_2_um: '8',
    result_sizes: { '0.1': 1 },
    record_status: 'ACTIVE',
    supersedes_id: null,
    superseded_by_id: null,
    created_at: '2026-08-03T00:00:00.000Z',
    updated_at: '2026-08-03T00:00:00.000Z',
    created_by: '00000000-0000-4000-8000-000000000010',
    updated_by: '00000000-0000-4000-8000-000000000010',
  };
  const direct = psdAnalysisRowFromDatabase({
    ...databaseRow,
    cement_sample: {
      name: 'CM 553 PCC',
      sub_unit: { unit: { plant: { id: '00000000-0000-4000-8000-000000000005', name: 'TONASA 5' } } },
    },
  });
  const rest = psdAnalysisRowFromRestDatabase({
    ...databaseRow,
    cement_sample_name: 'CM 553 PCC',
    plant_id: '00000000-0000-4000-8000-000000000005',
    plant_name: 'TONASA 5',
  });
  assert.deepEqual(rest, direct);
  assert.equal(direct.sourceKt3d, null);
  assert.equal(direct.sourceKt28d, null);
  assert.deepEqual(direct.qaContext, {});
});

test('REST and Supabase hydrate identical official QA context without cross-product fallback', () => {
  const base = {
    sampleDate: '2026-08-03',
    cementSampleName: 'CM 553 PCC',
  } as any;
  const labResults = [{
    date: '2026-08-03',
    unit: 'CM 553 PCC',
    parameter_uji: 'Res45',
    value: '10.99',
    imported_at: '2026-08-04T01:00:00.000Z',
  }];
  const direct = hydratePsdRowsWithQaContext([base], labResults)[0];
  const rest = hydrateServerPsdRowsWithQaContext([base], labResults)[0];
  assert.deepEqual(rest.qaContext, direct.qaContext);
});

test('REST and Supabase dry-run manifests stay identical for insert, no-op, and conflict', async () => {
  const input = await buildImportInput();
  const insertDirect = await buildPsdImportDryRunFromNormalized(input);
  const insertRest = buildServerPsdImportDryRun(input as any);
  assert.deepEqual(comparableDryRun(insertRest), comparableDryRun(insertDirect));

  const row = input.rows[0];
  const existing: PsdImportExistingRecord = {
    id: '00000000-0000-4000-8000-000000000099',
    cementSampleId: row.cementSampleId,
    sampleDate: row.sampleDate,
    sourceSampleName: row.sourceSampleName,
    sourceFileSha256: input.sourceFileSha256,
    sourceSheetName: row.sourceSheetName,
    sourceExcelRow: row.sourceExcelRow,
    recordHash: row.recordHash,
    recordStatus: 'ACTIVE',
  };
  const skipDirect = await buildPsdImportDryRunFromNormalized(input, [existing]);
  const skipRest = buildServerPsdImportDryRun(input as any, [existing] as any);
  assert.deepEqual(comparableDryRun(skipRest), comparableDryRun(skipDirect));
  assert.equal(skipDirect.rows[0].action, 'SKIP_IDENTICAL');

  const conflictExisting = { ...existing, recordHash: 'c'.repeat(64) };
  const conflictDirect = await buildPsdImportDryRunFromNormalized(input, [conflictExisting]);
  const conflictRest = buildServerPsdImportDryRun(input as any, [conflictExisting] as any);
  assert.deepEqual(comparableDryRun(conflictRest), comparableDryRun(conflictDirect));
  assert.equal(conflictDirect.status, 'BLOCKED');
  assert.equal(conflictDirect.rows[0].action, 'CONFLICT');

  const commit: PsdImportCommitInput = {
    manifestId: conflictDirect.manifestId,
    manifestHash: conflictDirect.manifestHash,
    sourceFileSha256: input.sourceFileSha256,
    reviewedAt: '2026-08-03T08:00:00.000Z',
    payload: input,
  };
  assert.throws(() => assertPsdCommitMatchesDryRun(commit, conflictDirect), /supersedesId/);
  commit.payload.rows[0].supersedesId = conflictExisting.id;
  assert.doesNotThrow(() => assertPsdCommitMatchesDryRun(commit, conflictDirect));

  await assert.rejects(
    buildPsdImportDryRunFromNormalized({ ...input, rows: [] }),
    /1-5000 row/,
  );
  assert.throws(
    () => buildServerPsdImportDryRun({ ...input, rows: [] } as any),
    /1-5000 row/,
  );

  const incompleteDistribution = {
    ...input,
    rows: [{
      ...input.rows[0],
      resultSizes: Object.fromEntries(
        Object.entries(input.rows[0].resultSizes).slice(1),
      ) as PsdResultSizes,
    }],
  };
  await assert.rejects(
    buildPsdImportDryRunFromNormalized(incompleteDistribution),
    /resultSizes/,
  );
  assert.throws(
    () => buildServerPsdImportDryRun(incompleteDistribution as any),
    /resultSizes/,
  );
});

test('M3 provider, permission, route, RPC, and REST transaction are wired', async () => {
  const [types, rest, directProvider, directService, serverIndex, route, serverService] =
    await Promise.all([
      read('../../services/providers/types.ts'),
      read('../../services/providers/rest/index.ts'),
      read('../../services/providers/supabase/index.ts'),
      read('../../services/api/psdCementAnalysis.ts'),
      read('../../server/src/index.ts'),
      read('../../server/src/routes/psdCementAnalysis.ts'),
      read('../../server/src/services/psdCementAnalysis.ts'),
    ]);

  assert.match(types, /interface PsdCementAnalysisProvider/);
  assert.match(types, /psdCementAnalysis: PsdCementAnalysisProvider/);
  assert.match(rest, /psdCementAnalysis: restPsdCementAnalysis/);
  assert.match(rest, /psd-cements-analysis\/import\/dry-run/);
  assert.match(rest, /psd-cements-analysis\/import\/commit/);
  assert.match(directProvider, /psdCementAnalysis: psdCementAnalysisService/);
  assert.match(directService, /can_access_psd_cement_sample/);
  assert.match(directService, /can_manage_psd_cement_sample/);
  assert.match(directService, /commit_psd_cement_import/);
  assert.match(directService, /\.eq\('record_status', 'ACTIVE'\)/);
  assert.match(directService, /\.from\('lab_results'\)/);
  assert.match(directService, /hydratePsdRowsWithQaContext/);
  assert.match(route, /requirePermission\('analysis\.psd_analysis', \['admin'\]\)/);
  assert.match(route, /requireRole\('admin', 'manager'\)/);
  assert.match(route, /auditSecurityEvent/);
  assert.match(serverIndex, /app\.use\('\/api', psdCementAnalysisRoutes\)/);
  assert.match(serverService, /await client\.query\('BEGIN'\)/);
  assert.match(serverService, /await client\.query\('COMMIT'\)/);
  assert.match(serverService, /await client\.query\('ROLLBACK'\)/);
  assert.match(serverService, /set_config\('app\.user_id'/);
  assert.match(serverService, /supersedesId/);
  assert.match(serverService, /FROM lab_results/);
  assert.match(serverService, /hydrateServerPsdRowsWithQaContext/);
});
