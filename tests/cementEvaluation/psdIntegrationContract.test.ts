import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('PSD Cement Evaluation migration is effective-dated, optional, scoped, and unit-safe', async () => {
  const [migration, init] = await Promise.all([
    read('../../supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql'),
    read('../../server/src/db/init.sql'),
  ]);

  for (const sql of [migration, init]) {
    assert.match(sql, /'PSD'/);
    assert.match(sql, /'psd_metrics'/);
    assert.match(sql, /'result_sizes'/);
    assert.match(sql, /'MEAN'/);
    assert.match(sql, /GREATEST\(profile\.effective_from, DATE '2026-06-01'\)/);
    assert.match(sql, /\('PSD_SPAN', 'Span', NULL/);
    assert.match(sql, /\('PSD_SSA', 'Specific surface area', NULL/);
    assert.match(sql, /\('PSD_UNIFORMITY', 'Uniformity', NULL/);
  }

  assert.match(migration, /can_access_cement_evaluation_sample\(cement_sample_id\)/);
  assert.match(migration, /record_status = 'ACTIVE'/);
  assert.doesNotMatch(migration, /INSERT INTO public\.cement_evaluation_targets/);
});

test('providers and combined UI expose PSD catalog, picker, provenance, and export', async () => {
  const [direct, restService, page, exportRows] = await Promise.all([
    read('../../services/api/cementEvaluation.ts'),
    read('../../server/src/services/cementEvaluation.ts'),
    read('../../pages/CementEvaluationPage.tsx'),
    read('../../services/domain/cementEvaluation/exportRows.ts'),
  ]);

  for (const provider of [direct, restService]) {
    assert.match(provider, /psd_cements_analysis/);
    assert.match(provider, /record_status/);
    assert.match(provider, /psdParameters/);
    assert.match(provider, /psdRecords/);
  }
  assert.match(page, /Parameter PSD/);
  assert.match(page, /selectedPsdCodes/);
  assert.match(page, /PSD provenance/);
  assert.match(page, /outcome tidak mengubah PASS\/FAIL|tidak mengubah PASS\/FAIL outcome/);
  assert.match(exportRows, /\['PSD', row\.psd\]/);
  assert.match(exportRows, /psdSourceWorkbookNames/);
});
