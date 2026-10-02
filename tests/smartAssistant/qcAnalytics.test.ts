import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateQcTimeseries, classifyQcValue, compareQcMetrics, detectQcAnomalyCandidates,
  SMART_ASSISTANT_QC_MAD_MINIMUM, SMART_ASSISTANT_QC_MAX_INPUT_ROWS,
  summarizeQcObservations, summarizeRecordedAbnormalities,
} from '../../shared/smartAssistant/qcAnalytics.ts';
import type { QcAnalyticalObservation } from '../../shared/smartAssistant/qcAnalytics.ts';

const BASE: QcAnalyticalObservation = {
  recordId: 'r1', sampleId: 's1', sourceField: 'values', parameterCode: 'SO3', unit: '%',
  scheduledTime: '2026-09-01T02:00:00.000Z', status: 'completed', validationStatus: 'validated', value: 1,
};
const row = (overrides: Partial<QcAnalyticalObservation> = {}): QcAnalyticalObservation => ({ ...BASE, ...overrides });

test('numeric classification preserves zero and separates missing from invalid source values', () => {
  assert.deepEqual(classifyQcValue(0), { classification: 'VALID', value: 0 });
  assert.deepEqual(classifyQcValue(-0.25), { classification: 'VALID', value: -0.25 });
  for (const value of [undefined, null, '', '  ']) {
    assert.deepEqual(classifyQcValue(value), { classification: 'MISSING', value: null });
  }
  for (const value of ['0', 'NaN', true, {}, NaN, Infinity, -Infinity]) {
    assert.deepEqual(classifyQcValue(value), { classification: 'INVALID', value: null });
  }
});

test('summary reconciles valid, missing, invalid, excluded, and provisional counts', () => {
  const observations = [
    row({ recordId: 'zero', value: 0 }),
    row({ recordId: 'pending', validationStatus: 'pending', value: null }),
    row({ recordId: 'null', value: null }),
    row({ recordId: 'absent', value: undefined }),
    row({ recordId: 'blank', value: '  ' }),
    row({ recordId: 'string', value: '0' }),
    row({ recordId: 'bool', value: true }),
    row({ recordId: 'scheduled', status: 'scheduled', value: 9 }),
    row({ recordId: 'unknown', status: 'approved', value: 9 }),
  ];
  const confirmed = summarizeQcObservations(observations)[0];
  assert.equal(confirmed.mean, 0);
  assert.deepEqual(confirmed.counts, {
    total: 9, valid: 1, missing: 3, invalid: 2, excluded: 3, provisional: 0,
  });
  const provisional = summarizeQcObservations(observations, 'include_provisional')[0];
  assert.deepEqual(provisional.counts, {
    total: 9, valid: 1, missing: 4, invalid: 2, excluded: 2, provisional: 1,
  });
});

test('QC time series delegates production-time bucketing and keeps source field namespaces separate', () => {
  const observations = [
    row({ recordId: 'a', scheduledTime: '2026-09-01T01:59:00.000Z', value: 0 }),
    row({ recordId: 'b', scheduledTime: '2026-09-01T02:00:00.000Z', value: 4 }),
    row({ recordId: 'c', sourceField: 'production_values', scheduledTime: '2026-09-01T02:00:00.000Z', value: 6 }),
  ];
  const points = aggregateQcTimeseries(
    observations,
    'daily',
    timestamp => Date.parse(timestamp) < Date.parse('2026-09-01T02:00:00.000Z') ? '2026-08-31' : '2026-09-01',
  );
  assert.deepEqual(points.map(point => [point.sourceField, point.bucketKey, point.mean]), [
    ['production_values', '2026-09-01', 6],
    ['values', '2026-08-31', 0],
    ['values', '2026-09-01', 4],
  ]);
});

test('comparison requires exact source, parameter and known matching units; zero baseline has null percent delta', () => {
  const left = summarizeQcObservations([row({ recordId: 'left', sampleId: 's-left', value: 0 })])[0];
  const right = summarizeQcObservations([row({ recordId: 'right', sampleId: 's-right', value: 2 })])[0];
  assert.deepEqual(compareQcMetrics(left, right), {
    sourceField: 'values', parameterCode: 'SO3', unit: '%', leftSampleId: 's-left',
    rightSampleId: 's-right', leftMean: 0, rightMean: 2, absoluteDelta: 2, percentDelta: null,
  });
  assert.throws(() => compareQcMetrics(left, { ...right, unit: 'ppm' }), /matching units/u);
  assert.throws(() => compareQcMetrics(left, { ...right, unit: null }), /known unit/u);
  assert.throws(() => compareQcMetrics(left, { ...right, sourceField: 'production_values' }), /same parameter and source field/u);
});

test('MAD returns candidates only after 30 comparable observations and does not persist or label them as confirmed events', () => {
  const observations = Array.from({ length: SMART_ASSISTANT_QC_MAD_MINIMUM }, (_, index) =>
    row({ recordId: `r-${index}`, value: index }),
  );
  observations.push(row({ recordId: 'outlier', value: 100 }));
  const [group] = detectQcAnomalyCandidates(observations);
  assert.equal(group.evaluation, 'EVALUATED');
  assert.equal(group.candidates.length, 1);
  assert.equal(group.candidates[0].recordId, 'outlier');
  assert.equal(group.candidates[0].methodVersion, 'SA_QC_ANALYTICS_V1');
  assert.ok(group.candidates[0].observedValue > group.candidates[0].upperBound);

  assert.equal(detectQcAnomalyCandidates(observations.slice(0, 29))[0].evaluation, 'INSUFFICIENT_DATA');
  assert.equal(detectQcAnomalyCandidates(Array.from({ length: 31 }, (_, index) => row({ recordId: `same-${index}`, value: 5 })))[0].evaluation, 'INSUFFICIENT_VARIATION');
});

test('recorded abnormality links count distinct events and affected records without double counting duplicate junction rows', () => {
  const links = [
    { analysisRecordId: 'a1', abnormalityRecordId: 'n1', category: 'Out of Spec', description: 'SO3 tinggi' },
    { analysisRecordId: 'a1', abnormalityRecordId: 'n1', category: 'Out of Spec', description: 'SO3 tinggi' },
    { analysisRecordId: 'a2', abnormalityRecordId: 'n1', category: 'Out of Spec', description: 'SO3 tinggi' },
  ];
  assert.deepEqual(summarizeRecordedAbnormalities(links), [{
    abnormalityRecordId: 'n1', category: 'Out of Spec', description: 'SO3 tinggi',
    linkCount: 2, affectedRecordCount: 2,
  }]);
  assert.throws(() => summarizeRecordedAbnormalities([
    ...links,
    { ...links[0], description: 'deskripsi konflik' },
  ]), /conflicting master data/u);
});

test('duplicate record-parameter rows and contradictory units fail closed', () => {
  assert.throws(() => summarizeQcObservations([row(), row()]), /duplicate QC/u);
  assert.throws(() => summarizeQcObservations([
    row({ recordId: 'u1', unit: '%' }), row({ recordId: 'u2', unit: 'ppm' }),
  ]), /inconsistent units/u);
  assert.throws(() => summarizeQcObservations([row({ scheduledTime: 'not a date' })]), /timestamp/u);
  assert.throws(() => summarizeQcObservations([row({ scheduledTime: '2026-09-01T02:00:00' })]), /timestamp/u);
  const oversized = Array.from({ length: SMART_ASSISTANT_QC_MAX_INPUT_ROWS + 1 }, (_, index) =>
    row({ recordId: `cap-${index}` }),
  );
  assert.throws(() => summarizeQcObservations(oversized), /row cap/u);
});
