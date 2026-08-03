import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAggregationKey,
  getProductionDateKey,
  getProductionDateRangeUtc,
} from '../../services/timeUtils';

test('production date respects before, exact, and after changeover boundaries', () => {
  const timeZone = 'Asia/Makassar';

  assert.equal(
    getProductionDateKey('2026-07-29T06:59:59+08:00', '07:00', timeZone),
    '2026-07-28',
  );
  assert.equal(
    getProductionDateKey('2026-07-29T07:00:00+08:00', '07:00', timeZone),
    '2026-07-29',
  );
  assert.equal(
    getProductionDateKey('2026-07-29T07:00:01+08:00', '07:00', timeZone),
    '2026-07-29',
  );
});
test('aggregation keys use the configured timezone instead of host timezone', () => {
  const settings = {
    timezone: 'Asia/Makassar',
    day_changeover_time: '07:00',
  };

  assert.equal(
    getAggregationKey('2026-07-28T23:30:00.000Z', 'daily', settings),
    '2026-07-29',
  );
  assert.equal(
    getAggregationKey('2026-07-28T22:30:00.000Z', 'daily', settings),
    '2026-07-28',
  );
});

test('UTC query range follows production changeover', () => {
  const range = getProductionDateRangeUtc('2026-07-29', '2026-07-29', {
    timezone: 'Asia/Makassar',
    day_changeover_time: '07:00',
  });

  assert.equal(range.start.toISOString(), '2026-07-28T23:00:00.000Z');
  assert.equal(range.endExclusive.toISOString(), '2026-07-29T23:00:00.000Z');
});

test('production range uses calendar arithmetic across a DST transition', () => {
  const range = getProductionDateRangeUtc('2026-03-08', '2026-03-08', {
    timezone: 'America/New_York',
    day_changeover_time: '00:00',
  });

  assert.equal(range.start.toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal(range.endExclusive.toISOString(), '2026-03-09T04:00:00.000Z');
  assert.equal(
    range.endExclusive.getTime() - range.start.getTime(),
    23 * 60 * 60 * 1000,
  );
});

test('both repeated DST wall-clock instants resolve to the same production date', () => {
  const timeZone = 'America/New_York';

  assert.equal(
    getProductionDateKey('2026-11-01T05:30:00.000Z', '01:00', timeZone),
    '2026-11-01',
  );
  assert.equal(
    getProductionDateKey('2026-11-01T06:30:00.000Z', '01:00', timeZone),
    '2026-11-01',
  );
});
