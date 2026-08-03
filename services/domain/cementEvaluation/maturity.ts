import type { MaturityEvaluation, TimeSettings } from '../../../types';
import { getProductionDateKey, shiftDateKey } from '../../timeUtils';

export const OUTCOME_MATURITY_DAYS: Record<string, number> = {
  KT3D: 3,
  KT7D: 7,
  KT28D: 28,
  SET_AWAL: 0,
  SET_AKHIR: 0,
};
export interface EvaluateMaturityInput {
  canonicalCode: string;
  productionDate: string;
  value: unknown;
  asOf: string | Date;
  timeSettings: TimeSettings;
  sourceIsStale?: boolean;
  sourceUpdatedAt?: string | Date | null;
  staleAfterHours?: number;
}

const isStaleByAge = (
  sourceUpdatedAt: string | Date | null | undefined,
  asOf: string | Date,
  staleAfterHours: number | undefined,
): boolean => {
  if (!sourceUpdatedAt || staleAfterHours === undefined) return false;
  const sourceDate = new Date(sourceUpdatedAt);
  const asOfDate = new Date(asOf);
  if (
    !Number.isFinite(sourceDate.getTime()) ||
    !Number.isFinite(asOfDate.getTime())
  ) {
    return false;
  }
  return asOfDate.getTime() - sourceDate.getTime() > staleAfterHours * 3_600_000;
};

export const evaluateMaturity = (
  input: EvaluateMaturityInput,
): MaturityEvaluation => {
  const maturityDays = OUTCOME_MATURITY_DAYS[input.canonicalCode] ?? 0;
  const dueDate = shiftDateKey(input.productionDate, maturityDays);
  const sourceIsStale =
    input.sourceIsStale ??
    isStaleByAge(input.sourceUpdatedAt, input.asOf, input.staleAfterHours);

  if (input.value !== null && input.value !== undefined) {
    return {
      canonicalCode: input.canonicalCode,
      maturityDays,
      dueDate,
      state:
        typeof input.value === 'number' && Number.isFinite(input.value)
          ? 'AVAILABLE'
          : 'INVALID',
      sourceIsStale,
    };
  }

  const asOfProductionDate = getProductionDateKey(
    input.asOf,
    input.timeSettings.day_changeover_time,
    input.timeSettings.timezone,
  );

  if (asOfProductionDate < dueDate) {
    return {
      canonicalCode: input.canonicalCode,
      maturityDays,
      dueDate,
      state: 'PENDING_NOT_MATURE',
      sourceIsStale,
    };
  }

  return {
    canonicalCode: input.canonicalCode,
    maturityDays,
    dueDate,
    state: sourceIsStale ? 'SOURCE_STALE' : 'OVERDUE_MISSING',
    sourceIsStale,
  };
};
