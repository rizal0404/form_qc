import assert from 'node:assert/strict';
import test from 'node:test';
import type { CementEvaluationTargetInput } from '../../types';
import { validateCementEvaluationTarget } from '../../services/domain/cementEvaluation';

const validTarget: CementEvaluationTargetInput = {
  id: 'target-1',
  cementSampleId: 'cm552-synthetic',
  canonicalCode: 'KT3D',
  minValue: 150,
  maxValue: null,
  nominalValue: null,
  warnMin: null,
  warnMax: null,
  unit: 'kg/cm2',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  specificationRef: 'SPEC-QA-001',
  approvalStatus: 'APPROVED',
};

test('valid target passes range, unit, and overlap validation', () => {
  assert.deepEqual(
    validateCementEvaluationTarget(validTarget, {
      parameterUnit: 'kg/cm2',
      existingTargets: [],
    }),
    [],
  );
});

test('illogical target and warning ranges are rejected', () => {
  const issues = validateCementEvaluationTarget({
    ...validTarget,
    minValue: 200,
    maxValue: 100,
    warnMin: 190,
    warnMax: 110,
  });

  assert.deepEqual(
    issues.map(issue => issue.code),
    ['INVALID_RANGE', 'INVALID_WARN_RANGE'],
  );
});

test('unit mismatch is rejected', () => {
  const issues = validateCementEvaluationTarget(validTarget, {
    parameterUnit: 'MPa',
  });

  assert.ok(issues.some(issue => issue.code === 'UNIT_MISMATCH'));
});

test('overlapping approved targets are rejected but draft overlap is allowed', () => {
  const existing = {
    ...validTarget,
    id: 'existing',
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
  };
  const overlapping = {
    ...validTarget,
    id: 'candidate',
    effectiveFrom: '2026-12-31',
  };

  assert.ok(
    validateCementEvaluationTarget(overlapping, {
      existingTargets: [existing],
    }).some(issue => issue.code === 'OVERLAPPING_APPROVED_TARGET'),
  );
  assert.ok(
    !validateCementEvaluationTarget(
      { ...overlapping, approvalStatus: 'DRAFT' },
      { existingTargets: [existing] },
    ).some(issue => issue.code === 'OVERLAPPING_APPROVED_TARGET'),
  );
});

test('two new approved targets with no generated IDs are still checked for overlap', () => {
  const first = {
    ...validTarget,
    id: undefined,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
  };
  const second = {
    ...validTarget,
    id: undefined,
    effectiveFrom: '2026-06-01',
    effectiveTo: null,
  };

  assert.ok(
    validateCementEvaluationTarget(second, {
      existingTargets: [first, second],
    }).some(issue => issue.code === 'OVERLAPPING_APPROVED_TARGET'),
  );
});

test('target requires a reference value, unit, specification, and valid dates', () => {
  const issues = validateCementEvaluationTarget({
    ...validTarget,
    minValue: null,
    maxValue: null,
    nominalValue: null,
    unit: ' ',
    specificationRef: '',
    effectiveFrom: '2026-02-30',
    effectiveTo: '2026-01-01',
  });

  assert.deepEqual(
    issues.map(issue => issue.code),
    [
      'MISSING_REFERENCE_VALUE',
      'INVALID_EFFECTIVE_DATES',
      'MISSING_UNIT',
      'MISSING_SPECIFICATION_REF',
    ],
  );
});
