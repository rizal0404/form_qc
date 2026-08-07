import type {
  PsdParameterDefinition,
  PsdResultSizes,
  PsdValidationIssue,
} from './psdCementAnalysis';

export type EvaluationValueState =
  | 'AVAILABLE'
  | 'PENDING_NOT_MATURE'
  | 'OVERDUE_MISSING'
  | 'SOURCE_STALE'
  | 'INVALID'
  | 'NO_TARGET';

export type EvaluationSeverity = 'OK' | 'INFO' | 'WARN' | 'FAIL' | 'UNKNOWN';

export type EvidenceRelation =
  | 'ABOVE'
  | 'BELOW'
  | 'WITHIN'
  | 'MISSING'
  | 'ASSOCIATED';

export type XrdLagMethod =
  | 'NONE'
  | 'CANDIDATE_WINDOW'
  | 'WEIGHTED_WINDOW'
  | 'MASS_BALANCE';

export type EvaluationConfidence = 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';

export type CementEvaluationSourceType =
  | 'CEMENT_QC'
  | 'CEMENT_QA'
  | 'FEEDER'
  | 'XRD'
  | 'PSD';

export type CementEvaluationSourceRole =
  | 'CEMENT'
  | 'CLINKER'
  | 'GYPSUM'
  | 'LIMESTONE'
  | 'TRASS'
  | 'CKD'
  | 'FLY_ASH'
  | 'UNKNOWN';

export type DailyAggregationSourceField = 'values' | 'production_values';
export type CementEvaluationSourceField =
  | DailyAggregationSourceField
  | 'lab_results'
  | 'psd_metrics'
  | 'result_sizes';

export type AggregationExclusionReason =
  | 'NULLISH'
  | 'NOT_NUMERIC'
  | 'NON_FINITE'
  | 'ZERO_EXCLUDED'
  | 'BELOW_MIN'
  | 'ABOVE_MAX';

export interface EvaluatedValue {
  value: number | null;
  unit: string | null;
  targetMin: number | null;
  targetMax: number | null;
  state: EvaluationValueState;
  severity: EvaluationSeverity;
  validCount?: number;
  totalCount?: number;
  excludedCount?: number;
  exclusionReasons?: Partial<Record<AggregationExclusionReason, number>>;
  dueDate?: string | null;
  sourceUpdatedAt?: string | null;
}

export interface InsightEvidence {
  ruleId: string;
  canonicalCode: string;
  observedValue: number | null;
  referenceMin: number | null;
  referenceMax: number | null;
  sourceDate: string | null;
  relation: EvidenceRelation;
}

export interface CementEvaluationRow {
  key: string;
  productionDate: string;
  cementSampleId: string;
  cementSampleName: string;
  outcomes: Record<string, EvaluatedValue>;
  cementQc: Record<string, EvaluatedValue>;
  cementQa: Record<string, EvaluatedValue>;
  qaQcDelta: Record<string, number | null>;
  feeders: Record<string, EvaluatedValue>;
  psd: Record<string, EvaluatedValue>;
  psdProvenance: {
    recordCount: number;
    recordIds: string[];
    sourceSampleNames: string[];
    sourceWorkbookNames: string[];
    sourceUpdatedAt: string | null;
  };
  xrd: {
    values: Record<string, EvaluatedValue>;
    method: XrdLagMethod;
    candidateDates: string[];
    weights: number[] | null;
    confidence: EvaluationConfidence;
    candidates?: Array<{
      date: string;
      values: Record<string, EvaluatedValue>;
    }>;
  };
  dataQuality: {
    completenessPct: number;
    sourceStates: Record<
      string,
      EvaluationValueState | 'COMPLETE' | 'PARTIAL' | 'NOT_APPLICABLE'
    >;
    warnings: string[];
  };
  insight: {
    severity: EvaluationSeverity;
    confidence?: EvaluationConfidence;
    summary: string;
    ruleIds: string[];
    evidence: InsightEvidence[];
  };
  dataAsOf: string;
}

export interface CementEvaluationResponse {
  rows: CementEvaluationRow[];
  psdParameters: PsdParameterDefinition[];
  dataAsOf: string;
  calculationVersion: string;
}

export interface CementEvaluationQuery {
  sampleId: string;
  startDate: string;
  endDate: string;
}

export interface CementEvaluationProfile {
  id: string;
  cementSampleId: string;
  cementSampleName: string;
  qaUnit: string;
  xrdSampleId: string | null;
  timezoneOverride: string | null;
  xrdLagMethod: XrdLagMethod;
  xrdLagConfig: {
    candidateDayOffsets?: number[];
    weights?: number[] | null;
    confidence?: EvaluationConfidence;
  };
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface CementEvaluationParameterMapping {
  id: string;
  profileId: string;
  sourceType: CementEvaluationSourceType;
  sourceRole: CementEvaluationSourceRole;
  sourceSampleId: string | null;
  sourceField: CementEvaluationSourceField;
  sourceParameter: string;
  canonicalCode: string;
  displayName: string;
  unit: string | null;
  conversionFactor: number;
  aggregationMethod: 'MEAN' | 'LAST' | 'SUM' | 'MIN' | 'MAX';
  validMin: number | null;
  validMax: number | null;
  includeZero: boolean;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface CementEvaluationTarget extends CementEvaluationTargetInput {
  id: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
}

export interface CementEvaluationConfig {
  profile: CementEvaluationProfile;
  parameterMap: CementEvaluationParameterMapping[];
}

export interface CementEvaluationConfigInput {
  profile: Omit<CementEvaluationProfile, 'id' | 'cementSampleName'> & {
    id?: string;
  };
  parameterMap: Array<
    Omit<CementEvaluationParameterMapping, 'id' | 'profileId'> & {
      id?: string;
    }
  >;
}

export interface CementEvaluationLabResult {
  date: string;
  unit: string;
  parameter_uji: string;
  value: number | null;
  imported_at?: string | null;
}

export interface BuildCementEvaluationRowsInput {
  profile: CementEvaluationProfile;
  parameterMap: CementEvaluationParameterMapping[];
  targets: CementEvaluationTarget[];
  analysisRecords: Array<
    DailyAggregationRecord & {
      sample_definition_id: string;
    }
  >;
  labResults: CementEvaluationLabResult[];
  psdRecords?: CementEvaluationPsdRecord[];
  timeSettings: {
    timezone: string;
    day_changeover_time: string;
  };
  startDate: string;
  endDate: string;
  dataAsOf: string;
}

export interface CementEvaluationPsdRecord {
  id: string;
  cementSampleId: string;
  sampleDate: string;
  metrics: Record<string, number | null>;
  resultSizes: PsdResultSizes;
  validationIssues: PsdValidationIssue[];
  sourceSampleName: string;
  sourceWorkbookName: string;
  updatedAt: string;
}

export interface DailyAggregationRecord {
  id?: string;
  scheduled_time: string | Date;
  values?: Record<string, unknown> | null;
  production_values?: Record<string, unknown> | null;
  updated_at?: string | Date | null;
}

export interface DailyParameterRule {
  includeZero?: boolean;
  validMin?: number;
  validMax?: number;
  aggregationMethod?: 'MEAN' | 'LAST' | 'SUM' | 'MIN' | 'MAX';
}

export interface DailyParameterAggregate {
  value: number | null;
  sum: number;
  min: number | null;
  max: number | null;
  validCount: number;
  totalCount: number;
  excludedCount: number;
  exclusionReasons: Partial<Record<AggregationExclusionReason, number>>;
}

export interface DailySourceAggregate {
  [parameterCode: string]: DailyParameterAggregate;
}

export interface DailyAggregate {
  productionDate: string;
  recordCount: number;
  values: DailySourceAggregate;
  productionValues: DailySourceAggregate;
  sourceMaxUpdatedAt: string | null;
}

export interface DailyAggregationResult {
  days: DailyAggregate[];
  totalRecordCount: number;
  excludedRecordCount: number;
  recordExclusions: {
    invalidTimestamp: number;
  };
  dataAsOf: string | null;
}

export interface CanonicalParameterInput {
  sourceType: CementEvaluationSourceType;
  sourceRole?: CementEvaluationSourceRole;
  sourceParameter: string;
}

export interface CanonicalParameterDefinition {
  canonicalCode: string;
  displayName: string;
  sourceType: CementEvaluationSourceType;
  sourceRole?: CementEvaluationSourceRole;
  aliases: string[];
  unit?: string | null;
}

export interface MaturityEvaluation {
  canonicalCode: string;
  maturityDays: number;
  dueDate: string;
  state: Extract<
    EvaluationValueState,
    'AVAILABLE' | 'PENDING_NOT_MATURE' | 'OVERDUE_MISSING' | 'SOURCE_STALE' | 'INVALID'
  >;
  sourceIsStale: boolean;
}

export type CementEvaluationTargetApprovalStatus =
  | 'DRAFT'
  | 'APPROVED'
  | 'RETIRED';

export interface CementEvaluationTargetInput {
  id?: string;
  cementSampleId: string;
  canonicalCode: string;
  minValue: number | null;
  maxValue: number | null;
  nominalValue: number | null;
  warnMin: number | null;
  warnMax: number | null;
  unit: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  specificationRef: string;
  approvalStatus: CementEvaluationTargetApprovalStatus;
}

export type CementEvaluationValidationIssueCode =
  | 'MISSING_REFERENCE_VALUE'
  | 'INVALID_RANGE'
  | 'INVALID_WARN_RANGE'
  | 'INVALID_EFFECTIVE_DATES'
  | 'MISSING_UNIT'
  | 'UNIT_MISMATCH'
  | 'MISSING_SPECIFICATION_REF'
  | 'OVERLAPPING_APPROVED_TARGET';

export interface CementEvaluationValidationIssue {
  code: CementEvaluationValidationIssueCode;
  field: keyof CementEvaluationTargetInput | 'target';
  message: string;
}
