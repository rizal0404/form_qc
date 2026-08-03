import assert from 'node:assert/strict';
import test from 'node:test';
import type { CementEvaluationRow } from '../../types';
import {
  buildCementEvaluationExportMetadataRows,
  buildCementEvaluationExportValueRows,
} from '../../services/domain/cementEvaluation';
import { SYNTHETIC_CEMENT_EVALUATION_FIXTURES } from '../../services/domain/cementEvaluation/fixtures';

test('export rows preserve target, lag candidates, and data-quality metadata', () => {
  const row = SYNTHETIC_CEMENT_EVALUATION_FIXTURES[0]
    .expectedRow as CementEvaluationRow;
  const values = buildCementEvaluationExportValueRows([row]);
  const metadata = buildCementEvaluationExportMetadataRows([row]);

  const kt3 = values.find(value =>
    value.group === 'OUTCOME' && value.canonicalCode === 'KT3D',
  );
  assert.equal(kt3?.targetMin, 150);
  assert.equal(kt3?.dueDate, '2026-07-23');
  assert.ok(values.some(value => value.group === 'XRD_EFFECTIVE'));
  assert.equal(metadata[0].xrdCandidateDates, row.xrd.candidateDates.join(', '));
  assert.equal(metadata[0].completenessPct, row.dataQuality.completenessPct);
  assert.equal(metadata[0].dataAsOf, row.dataAsOf);
});
