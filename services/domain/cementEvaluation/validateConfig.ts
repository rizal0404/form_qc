import type {
  CementEvaluationTargetInput,
  CementEvaluationValidationIssue,
} from '../../../types';

export interface ValidateCementEvaluationTargetOptions {
  parameterUnit?: string | null;
  existingTargets?: CementEvaluationTargetInput[];
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isValidDateKey = (value: string): boolean => {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const dateRangesOverlap = (
  leftFrom: string,
  leftTo: string | null,
  rightFrom: string,
  rightTo: string | null,
): boolean =>
  leftFrom <= (rightTo ?? '9999-12-31') &&
  rightFrom <= (leftTo ?? '9999-12-31');

const normalizeUnit = (unit: string): string => unit.trim().toLowerCase();

export const validateCementEvaluationTarget = (
  target: CementEvaluationTargetInput,
  options: ValidateCementEvaluationTargetOptions = {},
): CementEvaluationValidationIssue[] => {
  const issues: CementEvaluationValidationIssue[] = [];

  if (
    target.minValue === null &&
    target.maxValue === null &&
    target.nominalValue === null
  ) {
    issues.push({
      code: 'MISSING_REFERENCE_VALUE',
      field: 'target',
      message: 'Target requires a minimum, maximum, or nominal value.',
    });
  }

  if (
    target.minValue !== null &&
    target.maxValue !== null &&
    target.minValue > target.maxValue
  ) {
    issues.push({
      code: 'INVALID_RANGE',
      field: 'maxValue',
      message: 'Target maximum must be greater than or equal to minimum.',
    });
  }

  if (
    target.warnMin !== null &&
    target.warnMax !== null &&
    target.warnMin > target.warnMax
  ) {
    issues.push({
      code: 'INVALID_WARN_RANGE',
      field: 'warnMax',
      message: 'Warning maximum must be greater than or equal to warning minimum.',
    });
  }

  if (
    !isValidDateKey(target.effectiveFrom) ||
    (target.effectiveTo !== null && !isValidDateKey(target.effectiveTo)) ||
    (target.effectiveTo !== null &&
      target.effectiveTo < target.effectiveFrom)
  ) {
    issues.push({
      code: 'INVALID_EFFECTIVE_DATES',
      field: 'effectiveTo',
      message: 'Effective dates must be valid and ordered calendar dates.',
    });
  }

  if (target.unit.trim() === '') {
    issues.push({
      code: 'MISSING_UNIT',
      field: 'unit',
      message: 'Target unit is required.',
    });
  } else if (
    options.parameterUnit &&
    normalizeUnit(options.parameterUnit) !== normalizeUnit(target.unit)
  ) {
    issues.push({
      code: 'UNIT_MISMATCH',
      field: 'unit',
      message: `Target unit ${target.unit} does not match parameter unit ${options.parameterUnit}.`,
    });
  }

  if (target.specificationRef.trim() === '') {
    issues.push({
      code: 'MISSING_SPECIFICATION_REF',
      field: 'specificationRef',
      message: 'An approved specification reference is required.',
    });
  }

  if (
    target.approvalStatus === 'APPROVED' &&
    isValidDateKey(target.effectiveFrom) &&
    (target.effectiveTo === null || isValidDateKey(target.effectiveTo))
  ) {
    const overlaps = (options.existingTargets ?? []).some(
      existing =>
        existing !== target &&
        (target.id ? existing.id !== target.id : true) &&
        existing.approvalStatus === 'APPROVED' &&
        existing.cementSampleId === target.cementSampleId &&
        existing.canonicalCode === target.canonicalCode &&
        dateRangesOverlap(
          target.effectiveFrom,
          target.effectiveTo,
          existing.effectiveFrom,
          existing.effectiveTo,
        ),
    );

    if (overlaps) {
      issues.push({
        code: 'OVERLAPPING_APPROVED_TARGET',
        field: 'effectiveFrom',
        message:
          'Approved targets for the same sample and canonical code cannot overlap.',
      });
    }
  }

  return issues;
};
