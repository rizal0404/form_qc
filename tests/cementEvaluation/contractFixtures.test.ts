import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalizeParameter,
  SYNTHETIC_CEMENT_EVALUATION_FIXTURES,
} from '../../services/domain/cementEvaluation';

test('synthetic CM552/CM553 fixtures cover the provider-neutral row contract', () => {
  assert.deepEqual(
    SYNTHETIC_CEMENT_EVALUATION_FIXTURES.map(fixture => fixture.name),
    ['CM552', 'CM553'],
  );

  const cm552 = SYNTHETIC_CEMENT_EVALUATION_FIXTURES[0].expectedRow;
  const cm553 = SYNTHETIC_CEMENT_EVALUATION_FIXTURES[1].expectedRow;

  assert.equal(cm552.outcomes.KT3D.state, 'AVAILABLE');
  assert.equal(cm552.outcomes.KT7D.state, 'PENDING_NOT_MATURE');
  assert.equal(cm552.cementQc.H2O_CEMENT.validCount, 2);
  assert.equal(cm552.xrd.method, 'CANDIDATE_WINDOW');
  assert.equal(cm552.xrd.candidateDates.length, 3);
  assert.ok(cm552.insight.evidence.length > 0);
  assert.match(cm552.dataAsOf, /^\d{4}-\d{2}-\d{2}T/);

  assert.equal(cm553.outcomes.KT28D.state, 'NO_TARGET');
  assert.equal(cm553.cementQa.NC.state, 'SOURCE_STALE');
  assert.equal(cm553.dataQuality.sourceStates.FEEDER, 'PARTIAL');
});
test('fixture QA observations exercise both NC aliases', () => {
  const aliases = SYNTHETIC_CEMENT_EVALUATION_FIXTURES.map(
    fixture => fixture.qaObservations[0].sourceParameter,
  );

  assert.deepEqual(aliases, ['NC ( % )', 'NC']);
  assert.deepEqual(
    aliases.map(sourceParameter =>
      canonicalizeParameter({ sourceType: 'CEMENT_QA', sourceParameter }),
    ),
    ['NC', 'NC'],
  );
});
