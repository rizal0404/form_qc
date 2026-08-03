import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateDaily } from '../../services/domain/cementEvaluation';

const timeSettings = {
  timezone: 'Asia/Makassar',
  day_changeover_time: '00:00',
};

test('daily aggregation accepts zero and keeps values separate from production_values', () => {
  const result = aggregateDaily(
    [
      {
        scheduled_time: '2026-07-20T00:00:00+08:00',
        updated_at: '2026-07-20T00:10:00+08:00',
        values: {
          ZERO: 0,
          NEGATIVE: -2,
          NULLISH: null,
          NOT_FINITE: Number.NaN,
          INFINITE: Number.POSITIVE_INFINITY,
          STRING: '5',
          RANGED: -1,
          NO_ZERO: 0,
        },
        production_values: { RATE: 0 },
      },
      {
        scheduled_time: '2026-07-20T02:00:00+08:00',
        updated_at: '2026-07-20T02:10:00+08:00',
        values: {
          ZERO: 2,
          NEGATIVE: 2,
          NULLISH: 4,
          NOT_FINITE: 6,
          INFINITE: 8,
          STRING: 10,
          RANGED: 3,
          NO_ZERO: 4,
        },
        production_values: { RATE: 2 },
      },
    ],
    {
      timeSettings,
      rules: {
        values: {
          RANGED: { validMin: 0 },
          NO_ZERO: { includeZero: false },
        },
      },
    },
  );

  assert.equal(result.days.length, 1);
  const day = result.days[0];
  assert.equal(day.values.ZERO.value, 1);
  assert.equal(day.values.ZERO.validCount, 2);
  assert.equal(day.values.NEGATIVE.value, 0);
  assert.equal(day.values.NEGATIVE.validCount, 2);
  assert.equal(day.values.NULLISH.value, 4);
  assert.deepEqual(day.values.NULLISH.exclusionReasons, { NULLISH: 1 });
  assert.equal(day.values.NOT_FINITE.value, 6);
  assert.deepEqual(day.values.NOT_FINITE.exclusionReasons, { NON_FINITE: 1 });
  assert.equal(day.values.INFINITE.value, 8);
  assert.deepEqual(day.values.INFINITE.exclusionReasons, { NON_FINITE: 1 });
  assert.equal(day.values.STRING.value, 10);
  assert.deepEqual(day.values.STRING.exclusionReasons, { NOT_NUMERIC: 1 });
  assert.equal(day.values.RANGED.value, 3);
  assert.deepEqual(day.values.RANGED.exclusionReasons, { BELOW_MIN: 1 });
  assert.equal(day.values.NO_ZERO.value, 4);
  assert.deepEqual(day.values.NO_ZERO.exclusionReasons, { ZERO_EXCLUDED: 1 });
  assert.equal(day.productionValues.RATE.value, 1);
  assert.equal(day.productionValues.RATE.validCount, 2);
  assert.equal(result.dataAsOf, '2026-07-19T18:10:00.000Z');
});
test('daily aggregation reports invalid record timestamps without throwing', () => {
  const result = aggregateDaily(
    [
      {
        id: 'invalid-time',
        scheduled_time: 'not-a-date',
        values: { SO3: 2.1 },
      },
    ],
    { timeSettings },
  );

  assert.equal(result.days.length, 0);
  assert.equal(result.totalRecordCount, 1);
  assert.equal(result.excludedRecordCount, 1);
  assert.deepEqual(result.recordExclusions, { invalidTimestamp: 1 });
});
