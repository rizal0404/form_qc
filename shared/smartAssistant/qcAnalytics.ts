import { classifyQcRecord } from './catalog.ts';
import type { Grain, PopulationCounts, QcValidationMode, SourceField } from './contracts.ts';

export const SMART_ASSISTANT_QC_ANALYTICS_VERSION = 'SA_QC_ANALYTICS_V1';
export const SMART_ASSISTANT_QC_MAD_MINIMUM = 30;
export const SMART_ASSISTANT_QC_MAD_THRESHOLD = 3.5;
export const SMART_ASSISTANT_QC_MAX_INPUT_ROWS = 10_000;
const MAD_NORMAL_SCALE = 1.4826;

/** A row is supplied only after the trusted reader has applied scope and filters. */
export interface QcAnalyticalObservation {
  recordId: string;
  sampleId: string;
  sourceField: SourceField;
  parameterCode: string;
  unit: string | null;
  scheduledTime: string;
  status: unknown;
  validationStatus?: unknown;
  /** undefined/null/blank, finite number, or an invalid source value; never coerced. */
  value: unknown;
}

export type QcValueClassification =
  | { classification: 'VALID'; value: number }
  | { classification: 'MISSING'; value: null }
  | { classification: 'INVALID'; value: null };

export interface QcMetric {
  sampleId: string;
  sourceField: SourceField;
  parameterCode: string;
  unit: string | null;
  bucketKey: string | null;
  counts: PopulationCounts;
  mean: number | null;
  minimum: number | null;
  maximum: number | null;
}

export interface QcComparison {
  sourceField: SourceField;
  parameterCode: string;
  unit: string;
  leftSampleId: string;
  rightSampleId: string;
  leftMean: number | null;
  rightMean: number | null;
  absoluteDelta: number | null;
  percentDelta: number | null;
}

export interface QcAnomalyCandidate {
  recordId: string;
  sampleId: string;
  sourceField: SourceField;
  parameterCode: string;
  unit: string | null;
  scheduledTime: string;
  observedValue: number;
  baselineMedian: number;
  lowerBound: number;
  upperBound: number;
  robustScore: number;
  methodVersion: typeof SMART_ASSISTANT_QC_ANALYTICS_VERSION;
}

export interface QcAnomalyGroup {
  sampleId: string;
  sourceField: SourceField;
  parameterCode: string;
  unit: string | null;
  counts: PopulationCounts;
  evaluation: 'INSUFFICIENT_DATA' | 'INSUFFICIENT_VARIATION' | 'EVALUATED';
  minimumObservations: number;
  candidates: readonly QcAnomalyCandidate[];
}

export interface RecordedAbnormalityLink {
  analysisRecordId: string;
  abnormalityRecordId: string;
  category: string;
  description: string;
}

export interface RecordedAbnormalitySummary {
  abnormalityRecordId: string;
  category: string;
  description: string;
  linkCount: number;
  affectedRecordCount: number;
}

export function classifyQcValue(value: unknown): QcValueClassification {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    return { classification: 'MISSING', value: null };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { classification: 'VALID', value };
  }
  return { classification: 'INVALID', value: null };
}

function emptyCounts(): PopulationCounts {
  return { total: 0, valid: 0, missing: 0, invalid: 0, excluded: 0, provisional: 0 };
}

function assertObservation(row: QcAnalyticalObservation): void {
  if (!row || typeof row !== 'object') throw new TypeError('QC observation must be an object');
  for (const [name, value] of [
    ['recordId', row.recordId], ['sampleId', row.sampleId], ['parameterCode', row.parameterCode],
  ] as const) {
    if (typeof value !== 'string' || value.trim() === '' || /[\u0000-\u001f\u007f]/u.test(value)) {
      throw new TypeError(`QC observation ${name} is invalid`);
    }
  }
  if (row.sourceField !== 'values' && row.sourceField !== 'production_values') {
    throw new TypeError('QC observation source field is invalid');
  }
  if (row.unit !== null && (typeof row.unit !== 'string' || row.unit.trim() === '' || row.unit.trim() !== row.unit)) {
    throw new TypeError('QC observation unit is invalid');
  }
  if (typeof row.scheduledTime !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(row.scheduledTime) ||
      !Number.isFinite(Date.parse(row.scheduledTime))) {
    throw new TypeError('QC observation timestamp is invalid');
  }
}

function observationKey(row: QcAnalyticalObservation): string {
  return JSON.stringify([row.sampleId, row.sourceField, row.parameterCode, row.recordId]);
}

function groupKey(row: QcAnalyticalObservation, bucketKey: string | null): string {
  return JSON.stringify([row.sampleId, row.sourceField, row.parameterCode, bucketKey]);
}

function lexical(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function safeMean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let mean = values[0];
  for (let index = 1; index < values.length; index += 1) {
    const count = index + 1;
    mean = mean * (index / count) + values[index] / count;
    if (!Number.isFinite(mean)) throw new RangeError('QC mean exceeded the finite numeric range');
  }
  return mean;
}

interface MutableMetric {
  sampleId: string;
  sourceField: SourceField;
  parameterCode: string;
  unit: string | null;
  bucketKey: string | null;
  counts: PopulationCounts;
  values: number[];
}

function createMetrics(
  observations: readonly QcAnalyticalObservation[],
  mode: QcValidationMode,
  bucketFor?: (timestamp: string, grain: Grain) => string,
  grain: Grain = 'summary',
): MutableMetric[] {
  if (!Array.isArray(observations)) throw new TypeError('QC observations must be an array');
  if (observations.length > SMART_ASSISTANT_QC_MAX_INPUT_ROWS) {
    throw new RangeError('QC analytic input exceeds the server row cap');
  }
  if (mode !== 'confirmed_only' && mode !== 'include_provisional') {
    throw new TypeError('QC validation mode is invalid');
  }
  const seen = new Set<string>();
  const groups = new Map<string, MutableMetric>();
  for (const row of observations) {
    assertObservation(row);
    const sourceKey = observationKey(row);
    if (seen.has(sourceKey)) throw new TypeError('duplicate QC record/parameter observation');
    seen.add(sourceKey);

    const bucketKey = bucketFor ? bucketFor(row.scheduledTime, grain) : null;
    if (bucketFor && (typeof bucketKey !== 'string' || bucketKey.trim() === '')) {
      throw new TypeError('QC bucket key is invalid');
    }
    const key = groupKey(row, bucketKey);
    let group = groups.get(key);
    if (!group) {
      group = {
        sampleId: row.sampleId, sourceField: row.sourceField,
        parameterCode: row.parameterCode, unit: row.unit, bucketKey,
        counts: emptyCounts(), values: [],
      };
      groups.set(key, group);
    } else if (group.unit !== row.unit) {
      throw new TypeError('QC group contains inconsistent units');
    }

    group.counts.total += 1;
    const status = classifyQcRecord({ status: row.status, validation_status: row.validationStatus }, mode);
    if (!status.included) {
      group.counts.excluded += 1;
      continue;
    }
    if (status.classification === 'PROVISIONAL') group.counts.provisional += 1;
    const numeric = classifyQcValue(row.value);
    if (numeric.classification === 'VALID') {
      group.counts.valid += 1;
      group.values.push(numeric.value);
    } else if (numeric.classification === 'MISSING') {
      group.counts.missing += 1;
    } else {
      group.counts.invalid += 1;
    }
  }
  return [...groups.values()];
}

function freezeMetric(group: MutableMetric): QcMetric {
  const mean = safeMean(group.values);
  let minimum: number | null = null;
  let maximum: number | null = null;
  for (const value of group.values) {
    minimum = minimum === null ? value : Math.min(minimum, value);
    maximum = maximum === null ? value : Math.max(maximum, value);
  }
  return Object.freeze({
    sampleId: group.sampleId,
    sourceField: group.sourceField,
    parameterCode: group.parameterCode,
    unit: group.unit,
    bucketKey: group.bucketKey,
    counts: Object.freeze({ ...group.counts }),
    mean,
    minimum,
    maximum,
  });
}

function sortMetrics(metrics: QcMetric[]): QcMetric[] {
  return metrics.sort((left, right) =>
    lexical(left.sampleId, right.sampleId) ||
    lexical(left.sourceField, right.sourceField) ||
    lexical(left.parameterCode, right.parameterCode) ||
    lexical(left.bucketKey ?? '', right.bucketKey ?? ''),
  );
}

/** Counts every source attempt; completeness must still be established by the reader query. */
export function summarizeQcObservations(
  observations: readonly QcAnalyticalObservation[],
  validationMode: QcValidationMode = 'confirmed_only',
): QcMetric[] {
  return sortMetrics(createMetrics(observations, validationMode).map(freezeMetric));
}

/** Bucket calculation is injected by trusted time settings; this module never assumes UTC or plant timezone. */
export function aggregateQcTimeseries(
  observations: readonly QcAnalyticalObservation[],
  grain: Exclude<Grain, 'observation' | 'summary'>,
  bucketFor: (timestamp: string, grain: Exclude<Grain, 'observation' | 'summary'>) => string,
  validationMode: QcValidationMode = 'confirmed_only',
): QcMetric[] {
  return sortMetrics(createMetrics(
    observations, validationMode, (timestamp) => bucketFor(timestamp, grain), grain,
  ).map(freezeMetric));
}

export function compareQcMetrics(left: QcMetric, right: QcMetric): QcComparison {
  if (left.parameterCode !== right.parameterCode || left.sourceField !== right.sourceField) {
    throw new TypeError('QC comparison requires the same parameter and source field');
  }
  if (left.unit === null || right.unit === null) throw new TypeError('QC comparison requires a known unit');
  if (left.unit !== right.unit) throw new TypeError('QC comparison requires matching units');
  const absoluteDelta = left.mean === null || right.mean === null ? null : right.mean - left.mean;
  if (absoluteDelta !== null && !Number.isFinite(absoluteDelta)) {
    throw new RangeError('QC comparison delta exceeded the finite numeric range');
  }
  const percentDelta = absoluteDelta === null || left.mean === null || left.mean === 0
    ? null
    : (absoluteDelta / Math.abs(left.mean)) * 100;
  if (percentDelta !== null && !Number.isFinite(percentDelta)) {
    throw new RangeError('QC comparison percent delta exceeded the finite numeric range');
  }
  return Object.freeze({
    sourceField: left.sourceField,
    parameterCode: left.parameterCode,
    unit: left.unit,
    leftSampleId: left.sampleId,
    rightSampleId: right.sampleId,
    leftMean: left.mean,
    rightMean: right.mean,
    absoluteDelta,
    percentDelta,
  });
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : sorted[middle - 1] / 2 + sorted[middle] / 2;
}

/** Candidate-only robust outliers. This function does not create QC abnormality records. */
export function detectQcAnomalyCandidates(
  observations: readonly QcAnalyticalObservation[],
  validationMode: QcValidationMode = 'confirmed_only',
): QcAnomalyGroup[] {
  const groups = createMetrics(observations, validationMode);
  const validByGroup = new Map<string, QcAnalyticalObservation[]>();
  for (const row of observations) {
    if (!classifyQcRecord({ status: row.status, validation_status: row.validationStatus }, validationMode).included) continue;
    if (classifyQcValue(row.value).classification !== 'VALID') continue;
    const key = groupKey(row, null);
    const rows = validByGroup.get(key) ?? [];
    rows.push(row);
    validByGroup.set(key, rows);
  }

  return groups.map(group => {
    const rows = validByGroup.get(JSON.stringify([group.sampleId, group.sourceField, group.parameterCode, null])) ?? [];
    const metric = freezeMetric(group);
    if (rows.length < SMART_ASSISTANT_QC_MAD_MINIMUM) {
      return Object.freeze({
        sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
        unit: group.unit, counts: metric.counts, evaluation: 'INSUFFICIENT_DATA' as const,
        minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze([]),
      });
    }
    const medianValue = median(rows.map(row => (row.value as number)));
    const deviations = rows.map(row => Math.abs((row.value as number) - medianValue));
    if (deviations.some(value => !Number.isFinite(value))) {
      return Object.freeze({
        sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
        unit: group.unit, counts: metric.counts, evaluation: 'INSUFFICIENT_VARIATION' as const,
        minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze([]),
      });
    }
    const mad = median(deviations);
    const scaledMad = mad * MAD_NORMAL_SCALE;
    const threshold = scaledMad * SMART_ASSISTANT_QC_MAD_THRESHOLD;
    if (mad === 0 || !Number.isFinite(threshold) || threshold <= 0) {
      return Object.freeze({
        sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
        unit: group.unit, counts: metric.counts, evaluation: 'INSUFFICIENT_VARIATION' as const,
        minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze([]),
      });
    }
    const lowerBound = medianValue - threshold;
    const upperBound = medianValue + threshold;
    if (!Number.isFinite(lowerBound) || !Number.isFinite(upperBound)) {
      return Object.freeze({
        sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
        unit: group.unit, counts: metric.counts, evaluation: 'INSUFFICIENT_VARIATION' as const,
        minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze([]),
      });
    }
    const candidateRows = rows
      .filter(row => (row.value as number) < lowerBound || (row.value as number) > upperBound)
      .sort((left, right) => Date.parse(left.scheduledTime) - Date.parse(right.scheduledTime) || lexical(left.recordId, right.recordId));
    const robustScores = candidateRows.map(row => Math.abs((row.value as number) - medianValue) / scaledMad);
    if (robustScores.some(score => !Number.isFinite(score))) {
      return Object.freeze({
        sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
        unit: group.unit, counts: metric.counts, evaluation: 'INSUFFICIENT_VARIATION' as const,
        minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze([]),
      });
    }
    const candidates = candidateRows.map((row, index) => Object.freeze({
        recordId: row.recordId, sampleId: row.sampleId, sourceField: row.sourceField,
        parameterCode: row.parameterCode, unit: row.unit, scheduledTime: row.scheduledTime,
        observedValue: row.value as number, baselineMedian: medianValue, lowerBound, upperBound,
        robustScore: robustScores[index],
        methodVersion: SMART_ASSISTANT_QC_ANALYTICS_VERSION,
      }));
    return Object.freeze({
      sampleId: group.sampleId, sourceField: group.sourceField, parameterCode: group.parameterCode,
      unit: group.unit, counts: metric.counts, evaluation: 'EVALUATED' as const,
      minimumObservations: SMART_ASSISTANT_QC_MAD_MINIMUM, candidates: Object.freeze(candidates),
    });
  });
}

/** Junction links are deduplicated; a note/master row is never counted as an event. */
export function summarizeRecordedAbnormalities(
  links: readonly RecordedAbnormalityLink[],
): RecordedAbnormalitySummary[] {
  if (!Array.isArray(links)) throw new TypeError('recorded abnormality links must be an array');
  if (links.length > SMART_ASSISTANT_QC_MAX_INPUT_ROWS) {
    throw new RangeError('recorded abnormality input exceeds the server row cap');
  }
  const records = new Map<string, { key: string; analysisIds: Set<string> }>();
  for (const link of links) {
    if (!link || typeof link !== 'object' ||
        [link.analysisRecordId, link.abnormalityRecordId, link.category, link.description]
          .some(value => typeof value !== 'string' || value.trim() === '')) {
      throw new TypeError('recorded abnormality link is invalid');
    }
    const key = JSON.stringify([link.abnormalityRecordId, link.category, link.description]);
    const eventKey = JSON.stringify([link.analysisRecordId, link.abnormalityRecordId]);
    const previous = records.get(eventKey);
    if (previous && previous.key !== key) throw new TypeError('duplicate abnormality link has conflicting master data');
    if (!previous) records.set(eventKey, { key, analysisIds: new Set([link.analysisRecordId]) });
  }
  const summaries = new Map<string, { abnormalityRecordId: string; category: string; description: string; linkCount: number; records: Set<string> }>();
  for (const [eventKey, event] of records) {
    const [abnormalityRecordId, category, description] = JSON.parse(event.key) as [string, string, string];
    const summaryKey = JSON.stringify([abnormalityRecordId, category, description]);
    const summary = summaries.get(summaryKey) ?? {
      abnormalityRecordId, category, description, linkCount: 0, records: new Set<string>(),
    };
    const [analysisRecordId] = JSON.parse(eventKey) as [string, string];
    summary.linkCount += 1;
    summary.records.add(analysisRecordId);
    summaries.set(summaryKey, summary);
  }
  return [...summaries.values()]
    .map(summary => Object.freeze({
      abnormalityRecordId: summary.abnormalityRecordId, category: summary.category,
      description: summary.description, linkCount: summary.linkCount,
      affectedRecordCount: summary.records.size,
    }))
    .sort((left, right) => lexical(left.category, right.category) || lexical(left.description, right.description) || lexical(left.abnormalityRecordId, right.abnormalityRecordId));
}
