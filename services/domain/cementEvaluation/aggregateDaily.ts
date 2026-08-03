import type {
  AggregationExclusionReason,
  DailyAggregate,
  DailyAggregationRecord,
  DailyAggregationResult,
  DailyAggregationSourceField,
  DailyParameterAggregate,
  DailyParameterRule,
  DailySourceAggregate,
  TimeSettings,
} from '../../../types';
import { getProductionDateKey } from '../../timeUtils';

export interface AggregateDailyOptions {
  timeSettings: TimeSettings;
  rules?: Partial<
    Record<DailyAggregationSourceField, Record<string, DailyParameterRule>>
  >;
}

interface MutableDailyParameterAggregate extends DailyParameterAggregate {}

interface MutableDailyAggregate extends DailyAggregate {
  values: Record<string, MutableDailyParameterAggregate>;
  productionValues: Record<string, MutableDailyParameterAggregate>;
}

const createParameterAggregate = (): MutableDailyParameterAggregate => ({
  value: null,
  sum: 0,
  min: null,
  max: null,
  validCount: 0,
  totalCount: 0,
  excludedCount: 0,
  exclusionReasons: {},
});

const incrementExclusion = (
  aggregate: MutableDailyParameterAggregate,
  reason: AggregationExclusionReason,
) => {
  aggregate.excludedCount += 1;
  aggregate.exclusionReasons[reason] =
    (aggregate.exclusionReasons[reason] ?? 0) + 1;
};

const getExclusionReason = (
  value: unknown,
  rule: DailyParameterRule,
): AggregationExclusionReason | null => {
  if (value === null || value === undefined) return 'NULLISH';
  if (typeof value !== 'number') return 'NOT_NUMERIC';
  if (!Number.isFinite(value)) return 'NON_FINITE';
  if (value === 0 && rule.includeZero === false) return 'ZERO_EXCLUDED';
  if (rule.validMin !== undefined && value < rule.validMin) return 'BELOW_MIN';
  if (rule.validMax !== undefined && value > rule.validMax) return 'ABOVE_MAX';
  return null;
};

const addValue = (
  aggregates: Record<string, MutableDailyParameterAggregate>,
  parameterCode: string,
  value: unknown,
  rule: DailyParameterRule,
) => {
  const aggregate = aggregates[parameterCode] ?? createParameterAggregate();
  aggregates[parameterCode] = aggregate;
  aggregate.totalCount += 1;

  const exclusionReason = getExclusionReason(value, rule);
  if (exclusionReason) {
    incrementExclusion(aggregate, exclusionReason);
    return;
  }

  const numericValue = value as number;
  aggregate.sum += numericValue;
  aggregate.validCount += 1;
  aggregate.min =
    aggregate.min === null ? numericValue : Math.min(aggregate.min, numericValue);
  aggregate.max =
    aggregate.max === null ? numericValue : Math.max(aggregate.max, numericValue);
  switch (rule.aggregationMethod ?? 'MEAN') {
    case 'LAST':
      aggregate.value = numericValue;
      break;
    case 'SUM':
      aggregate.value = aggregate.sum;
      break;
    case 'MIN':
      aggregate.value = aggregate.min;
      break;
    case 'MAX':
      aggregate.value = aggregate.max;
      break;
    default:
      aggregate.value = aggregate.sum / aggregate.validCount;
  }
};

const addSourceValues = (
  target: Record<string, MutableDailyParameterAggregate>,
  source: Record<string, unknown> | null | undefined,
  rules: Record<string, DailyParameterRule> | undefined,
) => {
  if (!source) return;

  for (const [parameterCode, value] of Object.entries(source)) {
    addValue(target, parameterCode, value, rules?.[parameterCode] ?? {});
  }
};

const toValidDate = (value: string | Date | null | undefined): Date | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

const maxIso = (current: string | null, candidate: Date | null): string | null => {
  if (!candidate) return current;
  const candidateIso = candidate.toISOString();
  if (!current || candidateIso > current) return candidateIso;
  return current;
};

/**
 * Aggregates analysis records at production-date grain without silently
 * discarding zero. `values` and `production_values` remain separate until the
 * canonical mapping layer decides whether they represent the same concept.
 */
export const aggregateDaily = (
  records: DailyAggregationRecord[],
  options: AggregateDailyOptions,
): DailyAggregationResult => {
  const dayMap = new Map<string, MutableDailyAggregate>();
  let invalidTimestamp = 0;
  let dataAsOf: string | null = null;

  const orderedRecords = [...records].sort(
    (left, right) =>
      new Date(left.scheduled_time).getTime() -
      new Date(right.scheduled_time).getTime(),
  );

  for (const record of orderedRecords) {
    const scheduledAt = toValidDate(record.scheduled_time);
    const updatedAt = toValidDate(record.updated_at) ?? scheduledAt;
    dataAsOf = maxIso(dataAsOf, updatedAt);

    if (!scheduledAt) {
      invalidTimestamp += 1;
      continue;
    }

    const productionDate = getProductionDateKey(
      scheduledAt,
      options.timeSettings.day_changeover_time,
      options.timeSettings.timezone,
    );
    const day =
      dayMap.get(productionDate) ??
      ({
        productionDate,
        recordCount: 0,
        values: {},
        productionValues: {},
        sourceMaxUpdatedAt: null,
      } satisfies MutableDailyAggregate);

    dayMap.set(productionDate, day);
    day.recordCount += 1;
    day.sourceMaxUpdatedAt = maxIso(day.sourceMaxUpdatedAt, updatedAt);

    addSourceValues(day.values, record.values, options.rules?.values);
    addSourceValues(
      day.productionValues,
      record.production_values,
      options.rules?.production_values,
    );
  }

  return {
    days: [...dayMap.values()].sort((left, right) =>
      left.productionDate.localeCompare(right.productionDate),
    ),
    totalRecordCount: records.length,
    excludedRecordCount: invalidTimestamp,
    recordExclusions: { invalidTimestamp },
    dataAsOf,
  };
};

export const aggregateValuesToNumbers = (
  source: DailySourceAggregate,
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(source)
      .filter(([, aggregate]) => aggregate.value !== null)
      .map(([parameterCode, aggregate]) => [parameterCode, aggregate.value as number]),
  );
