import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('cement evaluation UI exposes guarded navigation, grouped columns, filters, evidence drawer, and plant-aware target input', async () => {
  const [page, targetEditor, router, navigation, modal] = await Promise.all([
    read('../../pages/CementEvaluationPage.tsx'),
    read('../../components/cementEvaluation/CementTargetConfigDialog.tsx'),
    read('../../router.tsx'),
    read('../../config/navigationConfig.ts'),
    read('../../components/configuration/PermissionConfigModal.tsx'),
  ]);

  assert.match(router, /path: '\/analysis\/cement-evaluation'/);
  assert.match(router, /canAccessAnalysis\('cement_evaluation'\)/);
  assert.match(navigation, /label: 'Evaluasi Mutu Semen'/);
  assert.match(navigation, /permission: \{ analysis: 'cement_evaluation' \}/);
  assert.match(modal, /cement_evaluation: existing\.cement_evaluation \?\? false/);

  for (const fragment of [
    'Production date mulai',
    'Outcome state',
    'Minimum completeness',
    'Goal / Outcome',
    'XRD candidate window',
    'sticky left-0',
    'sticky right-0',
    'Evidence detail',
    'PENDING_NOT_MATURE',
    'Export Excel',
    'Input target',
    'Plant evaluasi semen',
    'Produk evaluasi semen',
    'buildCementEvaluationProductOptions',
  ]) {
    assert.ok(page.includes(fragment), `missing UI contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'getTargets',
    'saveTargets',
    'Target tersimpan per plant dan produk',
    'Muat draft intake Tonasa 5',
    'Tonasa 2/3',
    'Tonasa 4',
    'Plant target mutu semen',
    'Produk target mutu semen',
    'Tidak ada draft intake otomatis',
    'Specification reference/revision',
    'effectiveFrom',
    'APPROVED',
    'RETIRED',
  ]) {
    assert.ok(
      targetEditor.includes(fragment),
      `missing target editor contract fragment: ${fragment}`,
    );
  }
});
