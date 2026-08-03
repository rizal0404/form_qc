import type {
  CementEvaluationProfile,
  EvaluationConfidence,
} from '../../../types';

export interface XrdLagValidation {
  valid: boolean;
  confidence: EvaluationConfidence;
  issues: string[];
}

export const isValidXrdWeightVector = (
  weights: number[] | null | undefined,
  candidateCount: number,
): weights is number[] =>
  Boolean(
    weights &&
      weights.length === candidateCount &&
      weights.every(weight => Number.isFinite(weight) && weight >= 0) &&
      Math.abs(weights.reduce((sum, weight) => sum + weight, 0) - 1) < 1e-9,
  );

export const validateXrdLagConfig = (
  profile: Pick<CementEvaluationProfile, 'xrdLagMethod' | 'xrdLagConfig'>,
): XrdLagValidation => {
  if (profile.xrdLagMethod === 'NONE') {
    return {
      valid: true,
      confidence: 'NONE',
      issues: [],
    };
  }

  const offsets = profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
  const issues: string[] = [];
  if (
    offsets.length === 0 ||
    offsets.some(offset => !Number.isInteger(offset)) ||
    new Set(offsets).size !== offsets.length
  ) {
    issues.push(
      'XRD candidate offsets must be a non-empty list of unique integers.',
    );
  }
  if (
    profile.xrdLagMethod === 'WEIGHTED_WINDOW' &&
    !isValidXrdWeightVector(profile.xrdLagConfig.weights, offsets.length)
  ) {
    issues.push(
      'Weighted XRD strategy requires one non-negative weight per candidate and a total weight of 1.',
    );
  }
  return {
    valid: issues.length === 0,
    confidence:
      issues.length > 0
        ? 'NONE'
        : profile.xrdLagConfig.confidence ??
          (profile.xrdLagMethod === 'CANDIDATE_WINDOW' ? 'LOW' : 'MEDIUM'),
    issues,
  };
};
