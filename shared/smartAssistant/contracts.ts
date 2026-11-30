/** Portable data contracts only. No database, provider, or rendering side effects. */
export const SMART_ASSISTANT_CONTRACT_VERSION_V2 = 'smart-assistant-contract-v2' as const;
export const SMART_ASSISTANT_CONTRACT_VERSION_V3 = 'smart-assistant-contract-v3' as const;
/** Active runtime wire version. Keep this on v2 until the v3 executor and renderer ship together. */
export const SMART_ASSISTANT_CONTRACT_VERSION = SMART_ASSISTANT_CONTRACT_VERSION_V2;
export type SmartAssistantContractVersion = typeof SMART_ASSISTANT_CONTRACT_VERSION_V2 | typeof SMART_ASSISTANT_CONTRACT_VERSION_V3;

export const SMART_ASSISTANT_LIMITS = Object.freeze({
  maxQuestionCharacters: 4_000,
  maxTextCharacters: 4_000,
  maxLabelCharacters: 160,
  maxIdentifiers: 20,
  maxBlocks: 12,
  maxDatasets: 8,
  maxColumns: 24,
  maxResultRows: 200,
  maxEvidenceRows: 400,
  maxChartPoints: 1_000,
  maxDateRangeDays: 90,
  maxToolCalls: 4,
  requestTimeoutMs: 45_000,
  queryTimeoutMs: 5_000,
  maxOutputTokens: 8_000,
  maxMemoryTurns: 12,
  maxMemoryTokens: 4_000,
  maxRetentionDays: 90,
  maxRequestsPerMinute: 5,
  maxDailyTokenBudget: 1_000_000,
});

export type ProviderId = 'openai' | 'gemini' | 'openrouter' | 'sumopod' | 'groq' | '9router' | 'custom';
export type Presentation = 'auto' | 'text' | 'table' | 'chart' | 'image';
export type SourceField = 'values' | 'production_values';
export type Scalar = string | number | boolean | null;
export type Grain = 'observation' | 'hourly' | 'daily' | 'monthly' | 'summary';
export type Completeness = 'COMPLETE' | 'PARTIAL' | 'EMPTY' | 'ERROR';
export type QcValidationMode = 'confirmed_only' | 'include_provisional';
export type SourceId =
  | 'sample_definitions' | 'sub_units' | 'units' | 'plants' | 'parameters'
  | 'analysis_records' | 'quality_targets' | 'analysis_abnormalities'
  | 'abnormality_records' | 'lab_results' | 'cement_evaluation_profiles'
  | 'cement_evaluation_parameter_map' | 'cement_evaluation_targets'
  | 'psd_cements_analysis' | 'qaf_monthly_cache' | 'control_sample_records';

export type ToolName =
  | 'get_data_catalog' | 'get_qc_summary' | 'get_qc_timeseries'
  | 'compare_qc_data' | 'get_recorded_abnormalities'
  | 'detect_anomaly_candidates' | 'get_evidence_rows'
  | 'compare_qa_qc' | 'get_cement_evaluation'
  | 'get_psd_summary' | 'get_psd_distribution' | 'get_qaf_report'
  | 'get_control_sample_summary';

/** Selection narrows authorized scope; it is never an authorization assignment. */
export interface ResolvedFilters {
  sampleIds: string[];
  dateFrom: string;
  dateTo: string;
  parameterCodes: string[];
  sourceField: SourceField;
  validationMode: QcValidationMode;
}

export interface ChatRequest {
  clientRequestId: string;
  conversationId: string | null;
  question: string;
  presentation: Presentation;
  filters: ResolvedFilters | null;
}

export type ReadToolCall =
  | { id: string; name: 'get_data_catalog'; arguments: { sampleIds: string[] } }
  | { id: string; name: 'get_qc_summary' | 'get_qc_timeseries'; arguments: { filters: ResolvedFilters; grain: Grain } }
  | { id: string; name: 'compare_qc_data'; arguments: { left: ResolvedFilters; right: ResolvedFilters; grain: Grain } }
  | { id: string; name: 'get_recorded_abnormalities'; arguments: { filters: ResolvedFilters; limit: number } }
  | { id: string; name: 'detect_anomaly_candidates'; arguments: { filters: ResolvedFilters } }
  | { id: string; name: 'get_evidence_rows'; arguments: EvidencePageRequest };

export interface PopulationCounts {
  total: number;
  valid: number;
  missing: number;
  invalid: number;
  excluded: number;
  /** Included rows classified as provisional; subset of valid/missing/invalid. */
  provisional: number;
}

export interface DatasetColumn {
  id: string;
  label: string;
  valueType: 'number' | 'string' | 'boolean' | 'date' | 'datetime';
  role: 'dimension' | 'measure';
  /** null means unknown/not applicable, never an inferred unit. */
  unit: string | null;
}

export interface DatasetRow {
  id: string;
  values: Record<string, Scalar>;
  evidenceIds: string[];
}

export interface DatasetProvenance {
  sourceIds: SourceId[];
  methodVersion: string;
  validationPolicyVersion: string;
  targetVersion: string | null;
  mappingVersion: string | null;
  /** Query wall clock; this is not the freshness of operational data. */
  queriedAt: string;
  sourceUpdatedAt: string | null;
  sourceImportedAt: string | null;
}

export interface Dataset {
  id: string;
  label: string;
  grain: Grain;
  filters: ResolvedFilters;
  timezone: string;
  dayChangeoverTime: string;
  columns: DatasetColumn[];
  rows: DatasetRow[];
  /** null when a failed/partial query cannot establish the population counts. */
  counts: PopulationCounts | null;
  completeness: Completeness;
  /** Population completeness is separate from bounded/downsampled display. */
  display: { truncated: boolean; reason: 'ROW_LIMIT' | 'DOWNSAMPLED' | null };
  evidenceIds: string[];
  evidencePage: { totalCount: number; nextCursor: string | null };
  provenance: DatasetProvenance;
}

export interface Evidence {
  id: string;
  sourceId: SourceId;
  sourceRecordId: string;
  sampleId: string;
  productionDate: string;
  sourceField: SourceField | null;
  parameterCode: string | null;
  observedValue: Scalar;
  observedAt: string | null;
  sourceUpdatedAt: string | null;
  sourceImportedAt: string | null;
}

export interface DatasetValueReference {
  datasetId: string;
  rowId: string;
  columnId: string;
}

/** Render numbers/dates from references, rather than model-authored literals. */
export type TextSegment =
  | { type: 'literal'; text: string }
  | { type: 'value'; reference: DatasetValueReference };

/** Renderer builds its own ECharts options; these are never executable options. */
export interface ChartSpec {
  kind: 'line' | 'bar' | 'scatter' | 'heatmap';
  datasetId: string;
  xColumnId: string;
  yColumnIds: string[];
  zColumnId: string | null;
  title: string;
}

export type AnswerBlock =
  | { type: 'text'; segments: TextSegment[] }
  | { type: 'table'; datasetId: string; columnIds: string[] }
  | { type: 'chart'; spec: ChartSpec }
  | {
      type: 'image';
      mimeType: 'image/png';
      spec: ChartSpec;
      artifactId: string | null;
      alt: string;
      caption: string;
    };

export const SMART_ASSISTANT_ERROR_CODES = [
  'UNAUTHENTICATED', 'MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'STATUS_UNVERIFIED',
  'PERMISSION_DENIED', 'SCOPE_DENIED', 'SOURCE_NOT_ENABLED', 'INVALID_QUERY', 'NEEDS_CLARIFICATION',
  'PROVIDER_NOT_CONFIGURED', 'UNSUPPORTED_MODEL', 'RATE_LIMITED', 'BUDGET_EXCEEDED',
  'QUERY_TIMEOUT', 'PROVIDER_TIMEOUT', 'INVALID_MODEL_OUTPUT', 'PARTIAL_DATA',
  'VALIDATION_FILTERED', 'PROVISIONAL_DATA', 'NO_VALID_VALUES',
  'HISTORY_SAVE_FAILED', 'CONFIG_CONFLICT', 'REQUEST_CONFLICT', 'REQUEST_CANCELLED',
] as const;
export type SmartAssistantErrorCode = typeof SMART_ASSISTANT_ERROR_CODES[number];
export interface SmartAssistantError {
  code: SmartAssistantErrorCode;
  message: string;
  retryable: boolean;
}

export interface AnswerResponse {
  contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION;
  runId: string;
  conversationId: string;
  status: Completeness | 'NEEDS_CLARIFICATION' | 'REFUSED';
  blocks: AnswerBlock[];
  datasets: Dataset[];
  evidence: Evidence[];
  warnings: SmartAssistantError[];
}

export interface SmartAssistantConfig {
  version: number;
  enabled: boolean;
  provider: ProviderId;
  modelId: string | null;
  language: 'id';
  memory: { enabled: boolean; maxTurns: number; maxTokens: number };
  limits: {
    maxToolCalls: number;
    maxDateRangeDays: number;
    maxResultRows: number;
    requestTimeoutMs: number;
    queryTimeoutMs: number;
    maxOutputTokens: number;
    requestsPerMinute: number;
    dailyTokenBudget: number;
  };
  history: { retentionDays: number };
  allowAnalyticalImages: boolean;
}

export const DEFAULT_SMART_ASSISTANT_CONFIG: Readonly<SmartAssistantConfig> = Object.freeze({
  version: 1,
  enabled: false,
  provider: 'openai',
  modelId: null,
  language: 'id',
  memory: Object.freeze({ enabled: false, maxTurns: 12, maxTokens: 4_000 }),
  limits: Object.freeze({
    maxToolCalls: 4, maxDateRangeDays: 90, maxResultRows: 200,
    requestTimeoutMs: 45_000, queryTimeoutMs: 5_000, maxOutputTokens: 4_000,
    requestsPerMinute: 5, dailyTokenBudget: 100_000,
  }),
  history: Object.freeze({ retentionDays: 30 }),
  allowAnalyticalImages: true,
});

export interface ConversationSummary {
  id: string;
  ownerUserId: string;
  title: string;
  memoryEnabled: boolean;
  scopeFingerprint: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

/** This object must be constructed by trusted storage code, never by a client role field. */
export interface HistoryMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  text: string;
  runId: string | null;
  createdAt: string;
}

export interface EvidencePageRequest {
  runId: string;
  cursor: string | null;
  pageSize: number;
}

export interface EvidencePage {
  runId: string;
  rows: Evidence[];
  nextCursor: string | null;
  completeness: Completeness;
}
