import type {
  CementEvaluationRow,
  EvaluatedValue,
} from '../../../types';

export interface CementEvaluationExportValueRow {
  productionDate: string;
  cementSampleId: string;
  cementSampleName: string;
  group: string;
  canonicalCode: string;
  value: number | null;
  unit: string | null;
  state: string;
  severity: string;
  targetMin: number | null;
  targetMax: number | null;
  dueDate: string | null;
  validCount: number | null;
  totalCount: number | null;
  excludedCount: number | null;
  exclusionReasons: string;
  sourceUpdatedAt: string | null;
  candidateDate: string | null;
  candidateIndex: number | null;
  candidateWeight: number | null;
}

export interface CementEvaluationExportMetadataRow {
  productionDate: string;
  cementSampleId: string;
  cementSampleName: string;
  completenessPct: number;
  sourceStates: string;
  dataQualityWarnings: string;
  xrdMethod: string;
  xrdCandidateDates: string;
  xrdWeights: string;
  xrdConfidence: string;
  insightSeverity: string;
  insightConfidence: string;
  insightRuleIds: string;
  insightSummary: string;
  dataAsOf: string;
  psdRecordCount: number;
  psdRecordIds: string;
  psdSourceSampleNames: string;
  psdSourceWorkbookNames: string;
  psdSourceUpdatedAt: string;
}

const fromEvaluatedValue = (
  row: CementEvaluationRow,
  group: string,
  canonicalCode: string,
  value: EvaluatedValue,
  candidate?: {
    date: string;
    index: number;
    weight: number | null;
  },
): CementEvaluationExportValueRow => ({
  productionDate: row.productionDate,
  cementSampleId: row.cementSampleId,
  cementSampleName: row.cementSampleName,
  group,
  canonicalCode,
  value: value.value,
  unit: value.unit,
  state: value.state,
  severity: value.severity,
  targetMin: value.targetMin,
  targetMax: value.targetMax,
  dueDate: value.dueDate ?? null,
  validCount: value.validCount ?? null,
  totalCount: value.totalCount ?? null,
  excludedCount: value.excludedCount ?? null,
  exclusionReasons: Object.entries(value.exclusionReasons ?? {})
    .map(([reason, count]) => `${reason}:${count}`)
    .join('; '),
  sourceUpdatedAt: value.sourceUpdatedAt ?? null,
  candidateDate: candidate?.date ?? null,
  candidateIndex: candidate?.index ?? null,
  candidateWeight: candidate?.weight ?? null,
});

export const buildCementEvaluationExportValueRows = (
  rows: CementEvaluationRow[],
): CementEvaluationExportValueRow[] =>
  rows.flatMap(row => {
    const values: CementEvaluationExportValueRow[] = [];
    for (const [group, entries] of [
      ['OUTCOME', row.outcomes],
      ['CEMENT_QC', row.cementQc],
      ['CEMENT_QA', row.cementQa],
      ['FEEDER', row.feeders],
      ['PSD', row.psd],
      ['XRD_EFFECTIVE', row.xrd.values],
    ] as const) {
      for (const [code, value] of Object.entries(entries)) {
        values.push(fromEvaluatedValue(row, group, code, value));
      }
    }
    for (const [code, value] of Object.entries(row.qaQcDelta)) {
      values.push({
        productionDate: row.productionDate,
        cementSampleId: row.cementSampleId,
        cementSampleName: row.cementSampleName,
        group: 'QA_QC_DELTA',
        canonicalCode: code,
        value,
        unit: null,
        state: value === null ? 'SOURCE_STALE' : 'AVAILABLE',
        severity: 'UNKNOWN',
        targetMin: null,
        targetMax: null,
        dueDate: null,
        validCount: null,
        totalCount: null,
        excludedCount: null,
        exclusionReasons: '',
        sourceUpdatedAt: null,
        candidateDate: null,
        candidateIndex: null,
        candidateWeight: null,
      });
    }
    for (const [index, candidate] of (row.xrd.candidates ?? []).entries()) {
      for (const [code, value] of Object.entries(candidate.values)) {
        values.push(
          fromEvaluatedValue(row, 'XRD_CANDIDATE', code, value, {
            date: candidate.date,
            index,
            weight: row.xrd.weights?.[index] ?? null,
          }),
        );
      }
    }
    return values;
  });

export const buildCementEvaluationExportMetadataRows = (
  rows: CementEvaluationRow[],
): CementEvaluationExportMetadataRow[] =>
  rows.map(row => ({
    productionDate: row.productionDate,
    cementSampleId: row.cementSampleId,
    cementSampleName: row.cementSampleName,
    completenessPct: row.dataQuality.completenessPct,
    sourceStates: JSON.stringify(row.dataQuality.sourceStates),
    dataQualityWarnings: row.dataQuality.warnings.join('; '),
    xrdMethod: row.xrd.method,
    xrdCandidateDates: row.xrd.candidateDates.join(', '),
    xrdWeights: row.xrd.weights?.join(', ') ?? '',
    xrdConfidence: row.xrd.confidence,
    insightSeverity: row.insight.severity,
    insightConfidence: row.insight.confidence ?? 'UNKNOWN',
    insightRuleIds: row.insight.ruleIds.join(', '),
    insightSummary: row.insight.summary,
    dataAsOf: row.dataAsOf,
    psdRecordCount: row.psdProvenance.recordCount,
    psdRecordIds: row.psdProvenance.recordIds.join(', '),
    psdSourceSampleNames: row.psdProvenance.sourceSampleNames.join(', '),
    psdSourceWorkbookNames: row.psdProvenance.sourceWorkbookNames.join(', '),
    psdSourceUpdatedAt: row.psdProvenance.sourceUpdatedAt ?? '',
  }));
