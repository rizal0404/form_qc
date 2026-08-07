import type {
  BuildCementEvaluationRowsInput,
  CementEvaluationParameterMapping,
  CementEvaluationPsdRecord,
  CementEvaluationRow,
  DailyAggregate,
  EvaluatedValue,
  EvaluationValueState,
} from '../../../types';
import { shiftDateKey } from '../../timeUtils';
import { aggregateDaily } from './aggregateDaily';
import { evaluateMaturity } from './maturity';
import { evaluateTarget, findEffectiveTarget } from './evaluateTargets';
import { buildCementInsight } from './insightRules';
import { isValidXrdWeightVector, validateXrdLagConfig } from './xrdLag';

const OUTCOME_CODES = new Set(['KT3D', 'KT7D', 'KT28D', 'SET_AWAL', 'SET_AKHIR']);
const QA_STALE_AFTER_HOURS = 48;

const isEffective = (
  mapping: Pick<
    CementEvaluationParameterMapping,
    'isActive' | 'effectiveFrom' | 'effectiveTo'
  >,
  productionDate: string,
): boolean =>
  mapping.isActive &&
  mapping.effectiveFrom <= productionDate &&
  (mapping.effectiveTo === null || mapping.effectiveTo >= productionDate);

const emptyValue = (
  unit: string | null,
  state: EvaluationValueState = 'SOURCE_STALE',
): EvaluatedValue => ({
  value: null,
  unit,
  targetMin: null,
  targetMax: null,
  state,
  severity: state === 'PENDING_NOT_MATURE' ? 'INFO' : 'UNKNOWN',
  validCount: 0,
  totalCount: 0,
  excludedCount: 0,
  sourceUpdatedAt: null,
});

const availableValue = (
  value: number,
  mapping: CementEvaluationParameterMapping,
  aggregate?: {
    validCount: number;
    totalCount: number;
    excludedCount: number;
  },
  sourceUpdatedAt?: string | null,
): EvaluatedValue => ({
  value: value * mapping.conversionFactor,
  unit: mapping.unit,
  targetMin: null,
  targetMax: null,
  state: 'AVAILABLE',
  severity: 'UNKNOWN',
  validCount: aggregate?.validCount ?? 1,
  totalCount: aggregate?.totalCount ?? 1,
  excludedCount: aggregate?.excludedCount ?? 0,
  sourceUpdatedAt: sourceUpdatedAt ?? null,
});

const enumerateDateKeys = (startDate: string, endDate: string): string[] => {
  const result: string[] = [];
  for (
    let date = startDate;
    date <= endDate;
    date = shiftDateKey(date, 1)
  ) {
    result.push(date);
  }
  return result;
};

const toIso = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const maxIso = (values: Array<string | null | undefined>): string | null =>
  values
    .map(toIso)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null;

const sourceIsStale = (
  sourceUpdatedAt: string | null,
  dataAsOf: string,
): boolean => {
  if (!sourceUpdatedAt) return true;
  const sourceMs = new Date(sourceUpdatedAt).getTime();
  const asOfMs = new Date(dataAsOf).getTime();
  if (!Number.isFinite(sourceMs) || !Number.isFinite(asOfMs)) return true;
  return asOfMs - sourceMs > QA_STALE_AFTER_HOURS * 3_600_000;
};

const aggregatePsdValue = (
  records: CementEvaluationPsdRecord[],
  mapping: CementEvaluationParameterMapping,
): EvaluatedValue => {
  const ordered = [...records].sort((left, right) =>
    left.updatedAt.localeCompare(right.updatedAt),
  );
  const exclusionReasons: NonNullable<EvaluatedValue['exclusionReasons']> = {};
  const values: number[] = [];

  for (const record of ordered) {
    const raw = mapping.sourceField === 'result_sizes'
      ? record.resultSizes[mapping.sourceParameter as keyof typeof record.resultSizes]
      : record.metrics[mapping.sourceParameter];
    let reason: keyof typeof exclusionReasons | null = null;
    if (raw === null || raw === undefined) reason = 'NULLISH';
    else if (typeof raw !== 'number') reason = 'NOT_NUMERIC';
    else if (!Number.isFinite(raw)) reason = 'NON_FINITE';
    else if (raw === 0 && !mapping.includeZero) reason = 'ZERO_EXCLUDED';
    else if (mapping.validMin !== null && raw < mapping.validMin) reason = 'BELOW_MIN';
    else if (mapping.validMax !== null && raw > mapping.validMax) reason = 'ABOVE_MAX';

    if (reason) {
      exclusionReasons[reason] = (exclusionReasons[reason] ?? 0) + 1;
    } else {
      values.push(raw as number);
    }
  }

  const sourceUpdatedAt = maxIso(ordered.map(record => record.updatedAt));
  if (values.length === 0) {
    return {
      ...emptyValue(mapping.unit, records.length > 0 ? 'INVALID' : 'SOURCE_STALE'),
      totalCount: records.length,
      excludedCount: records.length,
      exclusionReasons,
      sourceUpdatedAt,
    };
  }

  let value: number;
  switch (mapping.aggregationMethod) {
    case 'LAST': value = values.at(-1)!; break;
    case 'SUM': value = values.reduce((sum, current) => sum + current, 0); break;
    case 'MIN': value = Math.min(...values); break;
    case 'MAX': value = Math.max(...values); break;
    default: value = values.reduce((sum, current) => sum + current, 0) / values.length;
  }

  return {
    ...availableValue(value, mapping, {
      validCount: values.length,
      totalCount: records.length,
      excludedCount: records.length - values.length,
    }, sourceUpdatedAt),
    exclusionReasons,
  };
};

export const buildEvaluationRows = (
  input: BuildCementEvaluationRowsInput,
): CementEvaluationRow[] => {
  const timeSettings = {
    ...input.timeSettings,
    timezone: input.profile.timezoneOverride ?? input.timeSettings.timezone,
  };
  const mappings = input.parameterMap.filter(mapping => mapping.isActive);
  const psdRecords = input.psdRecords ?? [];
  const psdRecordsByDate = new Map<string, CementEvaluationPsdRecord[]>();
  for (const record of psdRecords) {
    if (record.cementSampleId !== input.profile.cementSampleId) continue;
    const records = psdRecordsByDate.get(record.sampleDate) ?? [];
    records.push(record);
    psdRecordsByDate.set(record.sampleDate, records);
  }
  const recordsBySample = new Map<
    string,
    BuildCementEvaluationRowsInput['analysisRecords']
  >();

  for (const record of input.analysisRecords) {
    const records = recordsBySample.get(record.sample_definition_id) ?? [];
    records.push(record);
    recordsBySample.set(record.sample_definition_id, records);
  }

  const aggregatesBySample = new Map<string, Map<string, DailyAggregate>>();
  for (const [sampleId, records] of recordsBySample) {
    const sampleMappings = mappings.filter(
      mapping => mapping.sourceSampleId === sampleId,
    );
    const rules = {
      values: Object.fromEntries(
        sampleMappings
          .filter(mapping => mapping.sourceField === 'values')
          .map(mapping => [
            mapping.sourceParameter,
            {
              includeZero: mapping.includeZero,
              validMin: mapping.validMin ?? undefined,
              validMax: mapping.validMax ?? undefined,
              aggregationMethod: mapping.aggregationMethod,
            },
          ]),
      ),
      production_values: Object.fromEntries(
        sampleMappings
          .filter(mapping => mapping.sourceField === 'production_values')
          .map(mapping => [
            mapping.sourceParameter,
            {
              includeZero: mapping.includeZero,
              validMin: mapping.validMin ?? undefined,
              validMax: mapping.validMax ?? undefined,
              aggregationMethod: mapping.aggregationMethod,
            },
          ]),
      ),
    };
    const aggregated = aggregateDaily(records, { timeSettings, rules });
    aggregatesBySample.set(
      sampleId,
      new Map(aggregated.days.map(day => [day.productionDate, day])),
    );
  }

  const qaSourceUpdatedAt =
    maxIso(input.labResults.map(result => result.imported_at)) ?? null;
  const qaStale = sourceIsStale(qaSourceUpdatedAt, input.dataAsOf);
  const qaByDateCode = new Map<
    string,
    Map<
      string,
      {
        value: number | null;
        mapping: CementEvaluationParameterMapping;
        importedAt: string | null;
      }
    >
  >();

  for (const result of [...input.labResults].sort((left, right) =>
    (left.imported_at ?? '').localeCompare(right.imported_at ?? ''),
  )) {
    const mapping = mappings.find(
      candidate =>
        candidate.sourceType === 'CEMENT_QA' &&
        candidate.sourceParameter.trim().toLowerCase() ===
          result.parameter_uji.trim().toLowerCase() &&
        isEffective(candidate, result.date),
    );
    if (!mapping) continue;

    const dateValues = qaByDateCode.get(result.date) ?? new Map();
    dateValues.set(mapping.canonicalCode, {
      value:
        typeof result.value === 'number' && Number.isFinite(result.value)
          ? result.value * mapping.conversionFactor
          : result.value,
      mapping,
      importedAt: toIso(result.imported_at),
    });
    qaByDateCode.set(result.date, dateValues);
  }

  const getMappedAnalysisValue = (
    mapping: CementEvaluationParameterMapping,
    productionDate: string,
  ): EvaluatedValue => {
    if (!mapping.sourceSampleId) return emptyValue(mapping.unit, 'INVALID');
    const day = aggregatesBySample
      .get(mapping.sourceSampleId)
      ?.get(productionDate);
    if (!day) return emptyValue(mapping.unit);

    const source =
      mapping.sourceField === 'production_values'
        ? day.productionValues
        : day.values;
    const parameter = source[mapping.sourceParameter];
    if (!parameter || parameter.value === null) {
      return {
        ...emptyValue(mapping.unit, parameter ? 'INVALID' : 'SOURCE_STALE'),
        validCount: parameter?.validCount ?? 0,
        totalCount: parameter?.totalCount ?? 0,
        excludedCount: parameter?.excludedCount ?? 0,
        exclusionReasons: parameter?.exclusionReasons,
        sourceUpdatedAt: day.sourceMaxUpdatedAt,
      };
    }

    return {
      ...availableValue(
        parameter.value,
        mapping,
        parameter,
        day.sourceMaxUpdatedAt,
      ),
      exclusionReasons: parameter.exclusionReasons,
    };
  };

  return enumerateDateKeys(input.startDate, input.endDate).map(productionDate => {
    const outcomes: Record<string, EvaluatedValue> = {};
    const cementQa: Record<string, EvaluatedValue> = {};
    const cementQc: Record<string, EvaluatedValue> = {};
    const feeders: Record<string, EvaluatedValue> = {};
    const psd: Record<string, EvaluatedValue> = {};
    const qaValues = qaByDateCode.get(productionDate) ?? new Map();

    for (const mapping of mappings.filter(candidate =>
      isEffective(candidate, productionDate),
    )) {
      if (mapping.sourceType === 'CEMENT_QA') {
        const qaValue = qaValues.get(mapping.canonicalCode);
        if (OUTCOME_CODES.has(mapping.canonicalCode)) {
          const maturity = evaluateMaturity({
            canonicalCode: mapping.canonicalCode,
            productionDate,
            value: qaValue?.value ?? null,
            asOf: input.dataAsOf,
            timeSettings,
            sourceIsStale: qaStale,
          });
          const target = findEffectiveTarget(
            input.targets,
            productionDate,
            mapping.canonicalCode,
          );
          outcomes[mapping.canonicalCode] = evaluateTarget({
            value: qaValue?.value ?? null,
            unit: mapping.unit,
            state: maturity.state,
            target,
            validCount: qaValue?.value === null || qaValue === undefined ? 0 : 1,
            totalCount: qaValue ? 1 : 0,
            excludedCount: qaValue && qaValue.value === null ? 1 : 0,
            sourceUpdatedAt: qaValue?.importedAt ?? qaSourceUpdatedAt,
            dueDate: maturity.dueDate,
          });
        } else {
          cementQa[mapping.canonicalCode] =
            qaValue && qaValue.value !== null
              ? {
                  ...availableValue(
                    qaValue.value,
                    { ...mapping, conversionFactor: 1 },
                    undefined,
                    qaValue.importedAt,
                  ),
                }
              : emptyValue(mapping.unit, qaStale ? 'SOURCE_STALE' : 'INVALID');
        }
        continue;
      }

      if (mapping.sourceType === 'CEMENT_QC') {
        cementQc[mapping.canonicalCode] = getMappedAnalysisValue(
          mapping,
          productionDate,
        );
      } else if (mapping.sourceType === 'FEEDER') {
        feeders[mapping.canonicalCode] = getMappedAnalysisValue(
          mapping,
          productionDate,
        );
      } else if (mapping.sourceType === 'PSD') {
        psd[mapping.canonicalCode] = aggregatePsdValue(
          psdRecordsByDate.get(productionDate) ?? [],
          mapping,
        );
      }
    }

    const candidateOffsets =
      input.profile.xrdLagMethod === 'NONE'
        ? []
        : input.profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
    const candidateDates = candidateOffsets.map(offset =>
      shiftDateKey(productionDate, offset),
    );
    const xrdMappings = mappings.filter(
      mapping =>
        mapping.sourceType === 'XRD' &&
        isEffective(mapping, productionDate),
    );
    const candidates = candidateDates.map(date => ({
      date,
      values: Object.fromEntries(
        xrdMappings.map(mapping => [
          mapping.canonicalCode,
          getMappedAnalysisValue(mapping, date),
        ]),
      ),
    }));
    const xrdValues: Record<string, EvaluatedValue> = {};
    const configuredWeights = input.profile.xrdLagConfig.weights ?? null;
    const lagValidation = validateXrdLagConfig(input.profile);

    if (
      input.profile.xrdLagMethod === 'WEIGHTED_WINDOW' &&
      isValidXrdWeightVector(configuredWeights, candidates.length)
    ) {
      for (const mapping of xrdMappings) {
        const candidateValues = candidates.map(
          candidate => candidate.values[mapping.canonicalCode]?.value ?? null,
        );
        if (candidateValues.every((value): value is number => value !== null)) {
          const weightedValue = candidateValues.reduce(
            (sum, value, index) => sum + value * configuredWeights[index],
            0,
          );
          xrdValues[mapping.canonicalCode] = availableValue(
            weightedValue / mapping.conversionFactor,
            mapping,
          );
        }
      }
    }

    const qaQcDelta: Record<string, number | null> = {};
    for (const canonicalCode of new Set([
      ...Object.keys(cementQc),
      ...Object.keys(cementQa),
    ])) {
      const qcValue = cementQc[canonicalCode]?.value ?? null;
      const qaValue = cementQa[canonicalCode]?.value ?? null;
      qaQcDelta[canonicalCode] =
        qcValue !== null && qaValue !== null ? qcValue - qaValue : null;
    }

    const hasCementQc = Object.values(cementQc).some(
      value => value.value !== null,
    );
    const hasCementQa = [
      ...Object.values(outcomes),
      ...Object.values(cementQa),
    ].some(value => value.value !== null);
    const hasFeeder = Object.values(feeders).some(
      value => value.value !== null,
    );
    const hasXrd = candidates.some(candidate =>
      Object.values(candidate.values).some(value => value.value !== null),
    );
    const effectivePsdMappings = mappings.filter(mapping =>
      mapping.sourceType === 'PSD' && isEffective(mapping, productionDate),
    );
    const psdApplicable = effectivePsdMappings.length > 0;
    const hasPsd = Object.values(psd).some(value => value.value !== null);
    const dayPsdRecords = psdRecordsByDate.get(productionDate) ?? [];
    const sourceAvailability = [
      hasCementQc,
      hasCementQa,
      hasFeeder,
      ...(input.profile.xrdLagMethod === 'NONE' ? [] : [hasXrd]),
    ];
    const completenessPct = Math.round(
      (sourceAvailability.filter(Boolean).length / sourceAvailability.length) *
        100,
    );
    const warnings: string[] = [];
    if (!hasCementQc) warnings.push('Data Cement QC tidak tersedia.');
    if (!hasCementQa) warnings.push('Data Cement QA tidak tersedia.');
    if (!hasFeeder) warnings.push('Data feeder tidak lengkap.');
    if (input.profile.xrdLagMethod !== 'NONE' && !hasXrd) {
      warnings.push('Kandidat XRD tidak tersedia.');
    }
    if (psdApplicable && !hasPsd) {
      warnings.push('Data PSD opsional tidak tersedia; outcome tidak berubah.');
    }
    const psdIssueCount = dayPsdRecords.reduce(
      (count, record) => count + record.validationIssues.length,
      0,
    );
    if (psdIssueCount > 0) {
      warnings.push(`PSD memiliki ${psdIssueCount} validation warning dari source workbook.`);
    }
    warnings.push(...lagValidation.issues);

    const dataQuality: CementEvaluationRow['dataQuality'] = {
      completenessPct,
      sourceStates: {
        CEMENT_QC: hasCementQc ? 'COMPLETE' : 'SOURCE_STALE',
        CEMENT_QA: hasCementQa
          ? 'COMPLETE'
          : qaStale
            ? 'SOURCE_STALE'
            : 'PARTIAL',
        FEEDER: hasFeeder ? 'COMPLETE' : 'PARTIAL',
        XRD:
          input.profile.xrdLagMethod === 'NONE'
            ? 'NOT_APPLICABLE'
            : hasXrd
              ? 'AVAILABLE'
              : 'SOURCE_STALE',
        PSD: !psdApplicable
          ? 'NOT_APPLICABLE'
          : hasPsd
            ? 'COMPLETE'
            : dayPsdRecords.length > 0
              ? 'PARTIAL'
              : 'SOURCE_STALE',
      },
      warnings,
    };
    const xrd = {
      values: xrdValues,
      method: input.profile.xrdLagMethod,
      candidateDates,
      weights: configuredWeights,
      confidence: lagValidation.confidence,
      candidates,
    };

    return {
      key: `${productionDate}:${input.profile.cementSampleId}`,
      productionDate,
      cementSampleId: input.profile.cementSampleId,
      cementSampleName: input.profile.cementSampleName,
      outcomes,
      cementQc,
      cementQa,
      qaQcDelta,
      feeders,
      psd,
      psdProvenance: {
        recordCount: dayPsdRecords.length,
        recordIds: dayPsdRecords.map(record => record.id),
        sourceSampleNames: [...new Set(dayPsdRecords.map(record => record.sourceSampleName))],
        sourceWorkbookNames: [...new Set(dayPsdRecords.map(record => record.sourceWorkbookName))],
        sourceUpdatedAt: maxIso(dayPsdRecords.map(record => record.updatedAt)),
      },
      xrd,
      dataQuality,
      insight: buildCementInsight({
        productionDate,
        outcomes,
        dataQuality,
        xrd,
      }),
      dataAsOf: input.dataAsOf,
    };
  });
};
