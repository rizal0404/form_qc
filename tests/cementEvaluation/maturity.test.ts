import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateMaturity } from '../../services/domain/cementEvaluation';

const timeSettings = {
  timezone: 'Asia/Makassar',
  day_changeover_time: '00:00',
};

const baseInput = {
  canonicalCode: 'KT7D',
  productionDate: '2026-07-20',
  timeSettings,
};

test('finite available values, including zero, are available regardless of maturity', () => {
  const result = evaluateMaturity({
    ...baseInput,
    value: 0,
    asOf: '2026-07-21T00:00:00+08:00',
  });

  assert.equal(result.state, 'AVAILABLE');
  assert.equal(result.dueDate, '2026-07-27');
  assert.equal(result.maturityDays, 7);
});
test('missing value before due date is pending, not failed', () => {
  const result = evaluateMaturity({
    ...baseInput,
    value: null,
    asOf: '2026-07-26T23:59:59+08:00',
  });

  assert.equal(result.state, 'PENDING_NOT_MATURE');
});

test('missing value on due date is overdue when the source is fresh', () => {
  const result = evaluateMaturity({
    ...baseInput,
    value: null,
    asOf: '2026-07-27T00:00:00+08:00',
    sourceIsStale: false,
  });

  assert.equal(result.state, 'OVERDUE_MISSING');
});

test('missing mature value reports source stale when freshness is weak', () => {
  const explicit = evaluateMaturity({
    ...baseInput,
    value: null,
    asOf: '2026-07-28T00:00:00+08:00',
    sourceIsStale: true,
  });
  const derived = evaluateMaturity({
    ...baseInput,
    value: null,
    asOf: '2026-07-28T00:00:00+08:00',
    sourceUpdatedAt: '2026-07-26T00:00:00+08:00',
    staleAfterHours: 24,
  });

  assert.equal(explicit.state, 'SOURCE_STALE');
  assert.equal(derived.state, 'SOURCE_STALE');
});

test('non-finite or non-numeric values are invalid', () => {
  assert.equal(
    evaluateMaturity({
      ...baseInput,
      value: Number.NaN,
      asOf: '2026-07-28T00:00:00+08:00',
    }).state,
    'INVALID',
  );
  assert.equal(
    evaluateMaturity({
      ...baseInput,
      value: '250',
      asOf: '2026-07-28T00:00:00+08:00',
    }).state,
    'INVALID',
  );
});
