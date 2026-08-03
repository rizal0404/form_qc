import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCementQualityDailyRows,
  buildLabComparisonDailyAverages,
} from '../../services/domain/cementEvaluation';

const timeSettings = {
  timezone: 'Asia/Makassar',
  day_changeover_time: '00:00',
};

const records = [
  {
    scheduled_time: '2026-07-20T00:00:00+08:00',
    values: { ZERO_ONLY: 0, MIXED: 0, UNCHANGED: 4, INVALID: Number.NaN },
    production_values: { FEEDER_ZERO: 0 },
  },
  {
    scheduled_time: '2026-07-20T02:00:00+08:00',
    values: { ZERO_ONLY: 0, MIXED: 2, UNCHANGED: 6, INVALID: 8 },
    production_values: { FEEDER_ZERO: 0 },
  },
];

test('Cement Quality daily adapter retains zero without changing other averages', () => {
  const rows = buildCementQualityDailyRows(records, 2026, 7, timeSettings);
  const day20 = rows[19];

  assert.ok(day20);
  assert.equal(day20.values.ZERO_ONLY, 0);
  assert.equal(day20.values.MIXED, 1);
  assert.equal(day20.values.UNCHANGED, 5);
  assert.equal(day20.values.INVALID, 8);
  assert.equal(day20.production_values.FEEDER_ZERO, 0);
  assert.equal(day20.aggregation_metadata.values.INVALID.excludedCount, 1);
});
test('Lab Comparison daily adapter retains zero and excludes non-finite values', () => {
  const rows = buildLabComparisonDailyAverages(records, timeSettings);
  const byCode = Object.fromEntries(rows.map(row => [row.paramCode, row.avgValue]));

  assert.equal(byCode.ZERO_ONLY, 0);
  assert.equal(byCode.MIXED, 1);
  assert.equal(byCode.UNCHANGED, 5);
  assert.equal(byCode.INVALID, 8);
});
