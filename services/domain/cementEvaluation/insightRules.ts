import type {
  CementEvaluationRow,
  EvaluatedValue,
  EvaluationConfidence,
  EvaluationSeverity,
  InsightEvidence,
} from '../../../types';

export const INSIGHT_RULE_IDS = {
  targetFail: 'CEMENT_OUTCOME_TARGET_FAIL_V1',
  targetWarn: 'CEMENT_OUTCOME_TARGET_WARN_V1',
  outcomeOverdue: 'CEMENT_OUTCOME_OVERDUE_V1',
  noTarget: 'CEMENT_OUTCOME_NO_TARGET_V1',
  lowCoverage: 'CEMENT_DATA_COVERAGE_LOW_V1',
  staleSource: 'CEMENT_SOURCE_FRESHNESS_LOW_V1',
  xrdLowConfidence: 'CEMENT_XRD_LAG_LOW_CONFIDENCE_V1',
} as const;

export interface BuildCementInsightInput {
  productionDate: string;
  outcomes: Record<string, EvaluatedValue>;
  dataQuality: CementEvaluationRow['dataQuality'];
  xrd: Pick<CementEvaluationRow['xrd'], 'confidence' | 'method' | 'candidateDates'>;
}

const severityRank: Record<EvaluationSeverity, number> = {
  UNKNOWN: 0,
  INFO: 1,
  OK: 2,
  WARN: 3,
  FAIL: 4,
};

const strongestSeverity = (
  severities: EvaluationSeverity[],
): EvaluationSeverity =>
  severities.reduce<EvaluationSeverity>(
    (strongest, current) =>
      severityRank[current] > severityRank[strongest] ? current : strongest,
    'UNKNOWN',
  );

const relationFor = (value: EvaluatedValue): InsightEvidence['relation'] => {
  if (value.value === null) return 'MISSING';
  if (value.targetMin !== null && value.value < value.targetMin) return 'BELOW';
  if (value.targetMax !== null && value.value > value.targetMax) return 'ABOVE';
  return 'WITHIN';
};

const evidenceFor = (
  ruleId: string,
  canonicalCode: string,
  value: EvaluatedValue,
  productionDate: string,
): InsightEvidence => ({
  ruleId,
  canonicalCode,
  observedValue: value.value,
  referenceMin: value.targetMin,
  referenceMax: value.targetMax,
  sourceDate: productionDate,
  relation: relationFor(value),
});

const formatValue = (value: number | null, unit: string | null): string =>
  value === null
    ? 'tidak tersedia'
    : `${new Intl.NumberFormat('id-ID', {
        maximumFractionDigits: 2,
      }).format(value)}${unit ? ` ${unit}` : ''}`;

const confidenceRank: Record<EvaluationConfidence, number> = {
  NONE: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
};

const lowerConfidence = (
  current: EvaluationConfidence,
  ceiling: EvaluationConfidence,
): EvaluationConfidence =>
  confidenceRank[current] > confidenceRank[ceiling] ? ceiling : current;

/**
 * Conservative, deterministic insight rules. Outcome status is reported from
 * approved targets. Candidate drivers are deliberately not asserted until the
 * process owner approves numeric direction/threshold rules.
 */
export const buildCementInsight = (
  input: BuildCementInsightInput,
): CementEvaluationRow['insight'] => {
  const evidence: InsightEvidence[] = [];
  const ruleIds: string[] = [];
  const messages: string[] = [];
  const severities: EvaluationSeverity[] = [];
  let confidence: EvaluationConfidence = 'HIGH';

  for (const [canonicalCode, value] of Object.entries(input.outcomes)) {
    if (value.severity === 'FAIL') {
      ruleIds.push(INSIGHT_RULE_IDS.targetFail);
      evidence.push(
        evidenceFor(
          INSIGHT_RULE_IDS.targetFail,
          canonicalCode,
          value,
          input.productionDate,
        ),
      );
      messages.push(
        `${canonicalCode} di luar target (${formatValue(value.value, value.unit)}).`,
      );
      severities.push('FAIL');
    } else if (value.severity === 'WARN') {
      ruleIds.push(INSIGHT_RULE_IDS.targetWarn);
      evidence.push(
        evidenceFor(
          INSIGHT_RULE_IDS.targetWarn,
          canonicalCode,
          value,
          input.productionDate,
        ),
      );
      messages.push(
        `${canonicalCode} mendekati batas target (${formatValue(value.value, value.unit)}).`,
      );
      severities.push('WARN');
    } else if (value.state === 'OVERDUE_MISSING') {
      ruleIds.push(INSIGHT_RULE_IDS.outcomeOverdue);
      evidence.push(
        evidenceFor(
          INSIGHT_RULE_IDS.outcomeOverdue,
          canonicalCode,
          value,
          input.productionDate,
        ),
      );
      messages.push(`${canonicalCode} sudah jatuh tempo tetapi hasil belum tersedia.`);
      severities.push('WARN');
    } else if (value.state === 'NO_TARGET') {
      ruleIds.push(INSIGHT_RULE_IDS.noTarget);
      evidence.push(
        evidenceFor(
          INSIGHT_RULE_IDS.noTarget,
          canonicalCode,
          value,
          input.productionDate,
        ),
      );
      messages.push(`${canonicalCode} tersedia tetapi target approved belum ada.`);
      severities.push('UNKNOWN');
      confidence = lowerConfidence(confidence, 'LOW');
    } else if (value.state === 'PENDING_NOT_MATURE') {
      messages.push(`${canonicalCode} belum jatuh tempo sampai ${value.dueDate ?? 'tanggal due'}.`);
      severities.push('INFO');
    } else if (value.severity === 'OK') {
      severities.push('OK');
    }
  }

  if (input.dataQuality.completenessPct < 75) {
    ruleIds.push(INSIGHT_RULE_IDS.lowCoverage);
    evidence.push({
      ruleId: INSIGHT_RULE_IDS.lowCoverage,
      canonicalCode: 'DATA_COMPLETENESS',
      observedValue: input.dataQuality.completenessPct,
      referenceMin: 75,
      referenceMax: 100,
      sourceDate: input.productionDate,
      relation: 'BELOW',
    });
    messages.push(
      `Coverage sumber ${input.dataQuality.completenessPct}%; kandidat driver tidak diranking.`,
    );
    confidence = lowerConfidence(confidence, 'LOW');
  }

  const hasStaleSource = Object.values(input.dataQuality.sourceStates).some(
    state => state === 'SOURCE_STALE',
  );
  if (hasStaleSource) {
    ruleIds.push(INSIGHT_RULE_IDS.staleSource);
    messages.push('Sedikitnya satu sumber data stale.');
    confidence = lowerConfidence(confidence, 'LOW');
  }

  if (
    input.xrd.method !== 'NONE' &&
    (
      input.xrd.method === 'CANDIDATE_WINDOW' ||
      input.xrd.confidence === 'LOW' ||
      input.xrd.confidence === 'NONE'
    )
  ) {
    ruleIds.push(INSIGHT_RULE_IDS.xrdLowConfidence);
    messages.push(
      `XRD masih berupa kandidat ${input.xrd.candidateDates.join(', ')}; tidak diperlakukan sebagai clinker efektif tunggal.`,
    );
    confidence = lowerConfidence(confidence, input.xrd.confidence);
  }

  let severity = strongestSeverity(severities);
  const outcomeValues = Object.values(input.outcomes);
  if (
    severity !== 'FAIL' &&
    severity !== 'WARN' &&
    outcomeValues.some(value =>
      ['NO_TARGET', 'INVALID', 'SOURCE_STALE'].includes(value.state),
    )
  ) {
    severity = 'UNKNOWN';
  } else if (
    severity === 'OK' &&
    outcomeValues.some(value => value.state === 'PENDING_NOT_MATURE')
  ) {
    severity = 'INFO';
  }
  if (messages.length === 0) {
    messages.push(
      severity === 'OK'
        ? 'Outcome dengan target approved berada dalam batas.'
        : 'Belum ada outcome matang yang dapat dievaluasi.',
    );
  }
  if (severity === 'FAIL' || severity === 'WARN') {
    messages.push(
      'Arah dan threshold kandidat driver belum disetujui process owner; tidak ada klaim sebab-akibat.',
    );
  }

  return {
    severity,
    confidence,
    summary: messages.join(' '),
    ruleIds: [...new Set(ruleIds)],
    evidence,
  };
};
