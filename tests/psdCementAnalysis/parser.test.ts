import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPsdImportDryRun,
  parsePsdWorkbook,
} from '../../services/domain/psdCementAnalysis';
import type {
  PsdImportExistingRecord,
  PsdWorkbookParseOptions,
} from '../../types/psdCementAnalysis';
import {
  createPsdWorkbookFixture,
  makeResolvedMapping,
} from './fixtures';

const parseOptions = (sheetName = 'FM553(PCC)'): PsdWorkbookParseOptions => ({
  sourceWorkbookName: 'psd-juni-2026.xlsx',
  period: { year: 2026, month: 6, timezone: 'Asia/Makassar' },
  allowedSheetNames: [sheetName],
  mappings: [makeResolvedMapping(sheetName)],
});

test('parser reads only A:BQ, normalizes double slash, and gates empty formula rows by Sample Name', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 11, sampleName: 'PCC FM 5.53//90 11/06' }],
  });
  const parsed = await parsePsdWorkbook(bytes, parseOptions());

  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.emptyRowCount, 30);
  assert.deepEqual(parsed.excludedSheetNames, ['Sheet1']);
  assert.equal(parsed.workbookIssues.length, 0);
  assert.match(parsed.sourceFileSha256, /^[a-f0-9]{64}$/);

  const row = parsed.rows[0];
  assert.equal(row.sourceSampleName, 'PCC FM 5.53//90 11/06');
  assert.equal(row.normalizedSampleName, 'PCC FM 5.53/90 11/06');
  assert.equal(row.sampleDate, '2026-06-11');
  assert.equal(row.metrics.dx50Um, 10);
  assert.equal(Object.keys(row.resultSizes).length, 42);
  assert.ok(Math.abs(Object.values(row.resultSizes).reduce((sum, value) => sum + value, 0) - 100) < 1e-9);
  assert.match(row.recordHash ?? '', /^[a-f0-9]{64}$/);
  assert.deepEqual(
    row.issues.map(issue => [issue.code, issue.severity]),
    [['SOURCE_NAME_NORMALIZED', 'WARNING']],
  );
});

test('out-of-period dates remain blocking unless an explicit approved correction is supplied', async () => {
  const bytes = await createPsdWorkbookFixture({
    sheetName: 'FM419(OPC)',
    rows: [{ day: 28, sampleName: 'OPC FM 4.19/08 28/08' }],
  });
  const options = parseOptions('FM419(OPC)');

  const uncorrected = await parsePsdWorkbook(bytes, options);
  assert.ok(uncorrected.rows[0].issues.some(issue => issue.code === 'DATE_OUTSIDE_IMPORT_PERIOD'));
  assert.equal(uncorrected.rows[0].recordHash, null);

  const corrected = await parsePsdWorkbook(bytes, {
    ...options,
    corrections: [{
      sourceSheetName: 'FM419(OPC)',
      sourceExcelRow: 4,
      correctedDateSuffix: '28/06',
      reason: 'Confirmed source typo for June workbook',
      approvalReference: 'PSD-Q-003',
    }],
  });
  assert.equal(corrected.rows[0].sampleDate, '2026-06-28');
  assert.ok(corrected.rows[0].issues.some(issue =>
    issue.code === 'SOURCE_DATE_CORRECTED' && issue.severity === 'WARNING',
  ));
  assert.ok(!corrected.rows[0].issues.some(issue => issue.code === 'DATE_OUTSIDE_IMPORT_PERIOD'));
  assert.match(corrected.rows[0].recordHash ?? '', /^[a-f0-9]{64}$/);
});

test('manual dry-run correction can reconcile source day without mutating the raw sample name', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 3, sampleName: 'PCC FM 5.53/91 02/06' }],
  });
  const uncorrected = await parsePsdWorkbook(bytes, parseOptions());
  assert.ok(uncorrected.rows[0].issues.some(issue => issue.code === 'SOURCE_DAY_MISMATCH'));

  const corrected = await parsePsdWorkbook(bytes, {
    ...parseOptions(),
    corrections: [{
      sourceSheetName: 'FM553(PCC)',
      sourceExcelRow: 4,
      sourceSampleName: 'PCC FM 5.53/91 02/06',
      correctedSourceDay: 2,
      reason: 'Dikonfirmasi saat review dry-run',
      approvalReference: 'MANUAL-DRY-RUN-EDIT',
    }],
  });
  const row = corrected.rows[0];

  assert.equal(row.sourceDay, 2);
  assert.equal(row.sourceSampleName, 'PCC FM 5.53/91 02/06');
  assert.ok(!row.issues.some(issue => issue.code === 'SOURCE_DAY_MISMATCH'));
  assert.ok(row.issues.some(issue =>
    issue.code === 'SOURCE_VALUE_CORRECTED'
    && issue.sourceColumnLetter === 'A'
    && issue.severity === 'WARNING',
  ));
  assert.match(row.recordHash ?? '', /^[a-f0-9]{64}$/);
});

test('manual dry-run correction replaces a rejected numeric parameter and records its provenance', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{
      day: 11,
      sampleName: 'PCC FM 5.53/91 11/06',
      overrides: { PSD_DX10: null },
    }],
  });
  const uncorrected = await parsePsdWorkbook(bytes, parseOptions());
  assert.ok(uncorrected.rows[0].issues.some(issue =>
    issue.code === 'VALUE_NOT_NUMERIC' && issue.parameterCode === 'PSD_DX10',
  ));

  const corrected = await parsePsdWorkbook(bytes, {
    ...parseOptions(),
    corrections: [{
      sourceSheetName: 'FM553(PCC)',
      sourceExcelRow: 4,
      correctedValues: { PSD_DX10: 1 },
      reason: 'Nilai dikonfirmasi dari lembar kerja laboratorium',
      approvalReference: 'MANUAL-DRY-RUN-EDIT',
    }],
  });
  const row = corrected.rows[0];

  assert.equal(row.metrics.dx10Um, 1);
  assert.ok(!row.issues.some(issue => issue.code === 'VALUE_NOT_NUMERIC'));
  assert.ok(row.issues.some(issue =>
    issue.code === 'SOURCE_VALUE_CORRECTED'
    && issue.parameterCode === 'PSD_DX10'
    && issue.severity === 'WARNING',
  ));
  assert.match(row.recordHash ?? '', /^[a-f0-9]{64}$/);
});

test('numeric, formula, and distribution validation make the dry-run all-or-nothing', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [
      { day: 10, sampleName: 'PCC FM 5.53/90 10/06' },
      {
        day: 11,
        sampleName: 'PCC FM 5.53/91 11/06',
        overrides: {
          PSD_DX10: 30,
          PSD_DX50: 10,
          PSD_SIZE_0_1: 50,
        },
      },
    ],
  });
  const parsed = await parsePsdWorkbook(bytes, parseOptions());
  const manifest = await buildPsdImportDryRun(parsed);

  assert.equal(parsed.rows.length, 2);
  assert.ok(parsed.rows[1].issues.some(issue => issue.code === 'DX_ORDER_INVALID'));
  assert.ok(parsed.rows[1].issues.some(issue => issue.code === 'DISTRIBUTION_SUM_OUT_OF_RANGE'));
  assert.equal(manifest.status, 'BLOCKED');
  assert.deepEqual(manifest.totals, {
    sourceCount: 2,
    insertCount: 1,
    skipCount: 0,
    warningCount: 0,
    rejectedCount: 1,
    conflictCount: 0,
  });
});

test('blank non-authoritative context C:I is stored as null with warnings', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{
      day: 11,
      sampleName: 'PCC FM 5.53/91 11/06',
      overrides: {
        PSD_FILE_KT3D: null,
        PSD_FILE_KT7D: null,
        PSD_FILE_KT28D: null,
        PSD_FILE_RESIDUE_45: null,
        PSD_FILE_BLAINE: null,
        PSD_FILE_BTL: null,
        PSD_FILE_LOI: null,
      },
    }],
  });
  const parsed = await parsePsdWorkbook(bytes, parseOptions());
  const manifest = await buildPsdImportDryRun(parsed);
  const row = parsed.rows[0];

  assert.equal(manifest.status, 'READY_FOR_REVIEW');
  assert.equal(manifest.totals.warningCount, 1);
  assert.equal(row.metrics.sourceKt3d, null);
  assert.equal(row.metrics.sourceLoi, null);
  assert.equal(
    row.issues.filter(candidate => candidate.code === 'CONTEXT_VALUE_MISSING').length,
    7,
  );
  assert.ok(!row.issues.some(candidate => candidate.code === 'VALUE_NOT_NUMERIC'));
  assert.match(row.recordHash ?? '', /^[a-f0-9]{64}$/);
});

test('dry-run distinguishes insert, identical no-op, and audited correction conflict', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 12, sampleName: 'PCC FM 5.53/92 12/06' }],
  });
  const parsed = await parsePsdWorkbook(bytes, parseOptions());
  const row = parsed.rows[0];

  const insertManifest = await buildPsdImportDryRun(parsed);
  assert.equal(insertManifest.status, 'READY_FOR_REVIEW');
  assert.equal(insertManifest.rows[0].action, 'INSERT');
  assert.match(insertManifest.manifestHash, /^[a-f0-9]{64}$/);

  const existing: PsdImportExistingRecord = {
    id: 'existing-row',
    cementSampleId: row.cementSampleId!,
    sampleDate: row.sampleDate!,
    sourceSampleName: row.sourceSampleName,
    sourceFileSha256: parsed.sourceFileSha256,
    sourceSheetName: row.sourceSheetName,
    sourceExcelRow: row.sourceExcelRow,
    recordHash: row.recordHash!,
    recordStatus: 'ACTIVE',
  };
  const skipManifest = await buildPsdImportDryRun(parsed, [existing]);
  assert.equal(skipManifest.status, 'READY_FOR_REVIEW');
  assert.equal(skipManifest.rows[0].action, 'SKIP_IDENTICAL');

  const conflictManifest = await buildPsdImportDryRun(parsed, [{
    ...existing,
    recordHash: 'f'.repeat(64),
  }]);
  assert.equal(conflictManifest.status, 'BLOCKED');
  assert.equal(conflictManifest.rows[0].action, 'CONFLICT');
  assert.ok(conflictManifest.rows[0].issues.some(issue => issue.code === 'EXISTING_RECORD_CONFLICT'));

  const remappedSourceManifest = await buildPsdImportDryRun(parsed, [{
    ...existing,
    cementSampleId: '00000000-0000-4000-8000-000000000999',
  }]);
  assert.equal(remappedSourceManifest.status, 'BLOCKED');
  assert.equal(remappedSourceManifest.rows[0].action, 'CONFLICT');
});

test('technical header drift blocks the sheet before any data row is parsed', async () => {
  const bytes = await createPsdWorkbookFixture({
    rows: [{ day: 12, sampleName: 'PCC FM 5.53/92 12/06' }],
    breakTechnicalHeaderAtColumn: 15,
  });
  const parsed = await parsePsdWorkbook(bytes, parseOptions());

  assert.equal(parsed.rows.length, 0);
  assert.ok(parsed.workbookIssues.some(issue =>
    issue.code === 'HEADER_MISMATCH' && issue.sourceColumnLetter === 'O',
  ));
});
