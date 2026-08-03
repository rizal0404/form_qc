import type {
  CementEvaluationTarget,
  EvaluatedValue,
  EvaluationSeverity,
  EvaluationValueState,
} from '../../../types';

export interface EvaluateTargetInput {
  value: number | null;
  unit: string | null;
  state: EvaluationValueState;
  target: CementEvaluationTarget | null;
  validCount?: number;
  totalCount?: number;
  excludedCount?: number;
  sourceUpdatedAt?: string | null;
  dueDate?: string | null;
}

const severityForUnavailableState = (
  state: EvaluationValueState,
): EvaluationSeverity => {
  switch (state) {
    case 'PENDING_NOT_MATURE':
      return 'INFO';
    case 'OVERDUE_MISSING':
      return 'WARN';
    default:
      return 'UNKNOWN';
  }
};
export const findEffectiveTarget = (
  targets: CementEvaluationTarget[],
  productionDate: string,
  canonicalCode: string,
): CementEvaluationTarget | null =>
  targets.find(
    target =>
      target.canonicalCode === canonicalCode &&
      target.approvalStatus === 'APPROVED' &&
      target.effectiveFrom <= productionDate &&
      (target.effectiveTo === null || target.effectiveTo >= productionDate),
  ) ?? null;

export const evaluateTarget = (input: EvaluateTargetInput): EvaluatedValue => {
  if (input.state !== 'AVAILABLE' || input.value === null) {
    return {
      value: input.value,
      unit: input.unit,
      targetMin: input.target?.minValue ?? null,
      targetMax: input.target?.maxValue ?? null,
      state: input.state,
      severity: severityForUnavailableState(input.state),
      validCount: input.validCount,
      totalCount: input.totalCount,
      excludedCount: input.excludedCount,
      sourceUpdatedAt: input.sourceUpdatedAt,
      dueDate: input.dueDate,
    };
  }

  if (!input.target) {
    return {
      value: input.value,
      unit: input.unit,
      targetMin: null,
      targetMax: null,
      state: 'NO_TARGET',
      severity: 'UNKNOWN',
      validCount: input.validCount,
      totalCount: input.totalCount,
      excludedCount: input.excludedCount,
      sourceUpdatedAt: input.sourceUpdatedAt,
      dueDate: input.dueDate,
    };
  }

  if (
    input.unit &&
    input.target.unit &&
    input.unit.trim().toLowerCase() !== input.target.unit.trim().toLowerCase()
  ) {
    return {
      value: input.value,
      unit: input.unit,
      targetMin: input.target.minValue,
      targetMax: input.target.maxValue,
      state: 'INVALID',
      severity: 'UNKNOWN',
      validCount: input.validCount,
      totalCount: input.totalCount,
      excludedCount: input.excludedCount,
      sourceUpdatedAt: input.sourceUpdatedAt,
      dueDate: input.dueDate,
    };
  }

  const fails =
    (input.target.minValue !== null && input.value < input.target.minValue) ||
    (input.target.maxValue !== null && input.value > input.target.maxValue);
  const warns =
    !fails &&
    ((input.target.warnMin !== null && input.value < input.target.warnMin) ||
      (input.target.warnMax !== null && input.value > input.target.warnMax));

  return {
    value: input.value,
    unit: input.target.unit,
    targetMin: input.target.minValue,
    targetMax: input.target.maxValue,
    state: 'AVAILABLE',
    severity: fails ? 'FAIL' : warns ? 'WARN' : 'OK',
    validCount: input.validCount,
    totalCount: input.totalCount,
    excludedCount: input.excludedCount,
    sourceUpdatedAt: input.sourceUpdatedAt,
    dueDate: input.dueDate,
  };
};
