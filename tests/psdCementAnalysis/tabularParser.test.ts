import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPsdImportDryRun,
  buildPsdImportDryRunInput,
  buildPsdTabularCsv,
  parsePsdImportSource,
  PSD_TABULAR_COLUMNS,
} from '../../services/domain/psdCementAnalysis';
import { createPsdTabularFixture, makeResolvedMapping } from './fixtures';

const parseFlatSource = async (matrix = createPsdTabularFixture()) => {
  const csv = buildPsdTabularCsv([matrix[1]]);
  return parsePsdImportSource(new TextEncoder().encode(csv), {
    sourceWorkbookName: 'Hasil data analisa PSD Agustus 2026.csv',
    period: { year: 2026, month: 8, timezone: 'Asia/Makassar' },
    mappings: [makeResolvedMapping('FM553(PCC)')],
  });
};

test('flat instrument CSV maps 62 columns into the canonical PSD import contract', async () => {
  assert.equal(PSD_TABULAR_COLUMNS.length, 62);
  const parsed = await parseFlatSource();

  assert.equal(parsed.workbookIssues.length, 0);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.mappings.length, 1);
  assert.equal(parsed.mappings[0].sourceSheetName, 'CSV → FM553(PCC)');

  const row = parsed.rows[0];
  assert.equal(row.sourceExcelRow, 2);
  assert.equal(row.sourceSheetName, 'CSV → FM553(PCC)');
  assert.equal(row.sourceSampleName, 'PCC FM 5.53/133 01/08');
  assert.equal(row.sampleDate, '2026-08-01');
  assert.equal(row.sourceDay, 1);
  assert.equal(row.metrics.sourceKt3d, null);
  assert.equal(row.metrics.sourceLoi, null);
  assert.equal(row.metrics.range3To30FormulaPct, 50);
  assert.equal(row.metrics.resultInRange3To30Pct, 50);
  assert.equal(Object.keys(row.resultSizes).length, 42);
  assert.equal(row.issues.filter(issue => issue.code === 'CONTEXT_VALUE_MISSING').length, 7);
  assert.match(row.recordHash ?? '', /^[a-f0-9]{64}$/);

  const review = await buildPsdImportDryRun(parsed);
  assert.equal(review.status, 'READY_FOR_REVIEW');
  assert.equal(review.totals.insertCount, 1);
  const payload = buildPsdImportDryRunInput(parsed);
  assert.equal(payload.rows[0].sourceExcelRow, 2);
});

test('flat entry is fail-closed when the natural sample identity cannot be routed', async () => {
  const matrix = createPsdTabularFixture({ sampleName: 'UNKNOWN PRODUCT 01/08' });
  const parsed = await parseFlatSource(matrix);

  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].sourceSheetName, 'CSV → UNMAPPED');
  assert.ok(parsed.rows[0].issues.some(issue => issue.code === 'SAMPLE_MAPPING_MISSING'));
  assert.equal(parsed.rows[0].recordHash, null);
  const review = await buildPsdImportDryRun(parsed);
  assert.equal(review.status, 'BLOCKED');
  assert.equal(review.totals.rejectedCount, 1);
});

test('tabular parser accepts decimal-comma numeric values without locale-wide coercion', async () => {
  const matrix = createPsdTabularFixture({ overrides: { dx10: '1,25' } });
  const parsed = await parseFlatSource(matrix);

  assert.equal(parsed.rows[0].metrics.dx10Um, 1.25);
  assert.ok(parsed.rows[0].issues.some(issue => issue.code === 'SPAN_MISMATCH'));
});
