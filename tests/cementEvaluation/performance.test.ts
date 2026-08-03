import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  BuildCementEvaluationRowsInput,
  CementEvaluationParameterMapping,
  CementEvaluationProfile,
} from '../../types';
import {
  buildEvaluationRows,
} from '../../services/domain/cementEvaluation';
import { shiftDateKey } from '../../services/timeUtils';

const profile: CementEvaluationProfile = {
  id: 'performance-profile',
  cementSampleId: 'performance-cement',
  cementSampleName: 'Performance CM',
  qaUnit: 'Performance CM',
  xrdSampleId: 'performance-xrd',
  timezoneOverride: null,
  xrdLagMethod: 'CANDIDATE_WINDOW',
  xrdLagConfig: { candidateDayOffsets: [0, -1, -2], confidence: 'LOW' },
  isActive: true,
  effectiveFrom: '2025-01-01',
  effectiveTo: null,
};

const mapping = (
  id: string,
  sourceType: CementEvaluationParameterMapping['sourceType'],
  sourceSampleId: string | null,
  sourceField: CementEvaluationParameterMapping['sourceField'],
  sourceParameter: string,
  canonicalCode: string,
): CementEvaluationParameterMapping => ({
  id,
  profileId: profile.id,
  sourceType,
  sourceRole: sourceType === 'CEMENT_QA' || sourceType === 'CEMENT_QC'
    ? 'CEMENT'
    : 'CLINKER',
  sourceSampleId,
  sourceField,
  sourceParameter,
  canonicalCode,
  displayName: canonicalCode,
  unit: '%',
  conversionFactor: 1,
  aggregationMethod: 'MEAN',
  validMin: null,
  validMax: null,
  includeZero: true,
  isActive: true,
  effectiveFrom: '2025-01-01',
  effectiveTo: null,
});

const parameterMap = [
  mapping('qc', 'CEMENT_QC', 'performance-cement', 'values', 'SO3', 'SO3'),
  mapping('feeder', 'FEEDER', 'performance-feeder', 'production_values', 'persCL', 'CLINKER_PCT'),
  mapping('xrd', 'XRD', 'performance-xrd', 'values', 'C3S', 'XRD_C3S'),
  mapping('qa', 'CEMENT_QA', null, 'lab_results', 'KT3D', 'KT3D'),
];

const buildInput = (dayCount: number): BuildCementEvaluationRowsInput => {
  const startDate = '2025-01-01';
  const endDate = shiftDateKey(startDate, dayCount - 1);
  const analysisRecords: BuildCementEvaluationRowsInput['analysisRecords'] = [];
  const labResults: BuildCementEvaluationRowsInput['labResults'] = [];
  for (let index = -2; index < dayCount; index += 1) {
    const date = shiftDateKey(startDate, index);
    const timestamp = `${date}T01:00:00+08:00`;
    analysisRecords.push(
      {
        sample_definition_id: 'performance-cement',
        scheduled_time: timestamp,
        values: { SO3: 2.1 + index % 3 * 0.01 },
        updated_at: timestamp,
      },
      {
        sample_definition_id: 'performance-feeder',
        scheduled_time: timestamp,
        production_values: { persCL: 72 + index % 2 },
        updated_at: timestamp,
      },
      {
        sample_definition_id: 'performance-xrd',
        scheduled_time: timestamp,
        values: { C3S: 56 + index % 4 },
        updated_at: timestamp,
      },
    );
    if (index >= 0) {
      labResults.push({
        date,
        unit: profile.qaUnit,
        parameter_uji: 'KT3D',
        value: 155 + index % 5,
        imported_at: `${endDate}T23:00:00+08:00`,
      });
    }
  }
  return {
    profile,
    parameterMap,
    targets: [],
    analysisRecords,
    labResults,
    timeSettings: {
      timezone: 'Asia/Makassar',
      day_changeover_time: '00:00',
    },
    startDate,
    endDate,
    dataAsOf: `${endDate}T23:30:00+08:00`,
  };
};

test('pure evaluation remains bounded for 31, 90, and 365 production days', t => {
  for (const dayCount of [31, 90, 365]) {
    const startedAt = performance.now();
    const rows = buildEvaluationRows(buildInput(dayCount));
    const elapsedMs = performance.now() - startedAt;
    assert.equal(rows.length, dayCount);
    assert.ok(
      elapsedMs < 5_000,
      `${dayCount}-day evaluation took ${elapsedMs.toFixed(1)} ms`,
    );
    t.diagnostic(`${dayCount} days: ${elapsedMs.toFixed(1)} ms`);
  }
});
