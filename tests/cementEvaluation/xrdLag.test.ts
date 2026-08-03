import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidXrdWeightVector,
  validateXrdLagConfig,
} from '../../services/domain/cementEvaluation';

test('candidate window defaults to D, D-1, D-2 with low confidence', () => {
  const result = validateXrdLagConfig({
    xrdLagMethod: 'CANDIDATE_WINDOW',
    xrdLagConfig: { candidateDayOffsets: [0, -1, -2] },
  });
  assert.equal(result.valid, true);
  assert.equal(result.confidence, 'LOW');
});

test('NONE accepts an empty XRD configuration with no candidate confidence', () => {
  const result = validateXrdLagConfig({
    xrdLagMethod: 'NONE',
    xrdLagConfig: { candidateDayOffsets: [] },
  });

  assert.equal(result.valid, true);
  assert.equal(result.confidence, 'NONE');
  assert.deepEqual(result.issues, []);
});

test('weighted lag requires non-negative weights matching candidates and summing to one', () => {
  assert.equal(isValidXrdWeightVector([0.5, 0.3, 0.2], 3), true);
  assert.equal(isValidXrdWeightVector([0.5, 0.3], 3), false);
  assert.equal(isValidXrdWeightVector([0.5, 0.3, 0.3], 3), false);
  assert.equal(isValidXrdWeightVector([0.5, -0.1, 0.6], 3), false);

  const result = validateXrdLagConfig({
    xrdLagMethod: 'WEIGHTED_WINDOW',
    xrdLagConfig: {
      candidateDayOffsets: [0, -1, -2],
      weights: [1, 1, 1],
    },
  });
  assert.equal(result.valid, false);
  assert.equal(result.confidence, 'NONE');
  assert.match(result.issues[0], /total weight of 1/);
});
