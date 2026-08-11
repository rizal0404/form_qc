export type PsdParameterGroup =
  | 'CONTEXT'
  | 'CORE'
  | 'DISTRIBUTION'
  | 'DERIVED';

export type PsdParameterCode = `PSD_${string}`;

export type PsdQaContextParameter =
  | 'KT3D'
  | 'KT7D'
  | 'KT28D'
  | 'Res45'
  | 'Blaine'
  | 'BTL'
  | 'LOI';

export type PsdQaContextCode =
  | 'PSD_FILE_KT3D'
  | 'PSD_FILE_KT7D'
  | 'PSD_FILE_KT28D'
  | 'PSD_FILE_RESIDUE_45'
  | 'PSD_FILE_BLAINE'
  | 'PSD_FILE_BTL'
  | 'PSD_FILE_LOI';

export interface PsdQaContextValue {
  value: number | null;
  sourceParameter: PsdQaContextParameter;
  importedAt: string | null;
}

export type PsdQaContext = Partial<Record<PsdQaContextCode, PsdQaContextValue>>;

export type PsdUnitSource =
  | 'WORKBOOK_HEADER'
  | 'CONTROLLED_SPEC_PENDING';

export type PsdDistributionSize =
  | '0.1'
  | '0.2'
  | '0.3'
  | '0.4'
  | '0.5'
  | '0.6'
  | '0.7'
  | '0.8'
  | '1'
  | '1.5'
  | '2'
  | '2.5'
  | '3'
  | '3.5'
  | '4'
  | '4.5'
  | '5'
  | '7'
  | '8'
  | '10'
  | '15'
  | '20'
  | '25'
  | '30'
  | '35'
  | '45'
  | '50'
  | '55'
  | '60'
  | '75'
  | '90'
  | '100'
  | '125'
  | '150'
  | '180'
  | '200'
  | '205'
  | '210'
  | '215'
  | '220'
  | '225'
  | '250';

export type PsdTypedMetricField =
  | 'sourceKt3d'
  | 'sourceKt7d'
  | 'sourceKt28d'
  | 'sourceResidue45UmPct'
  | 'sourceBlaine'
  | 'sourceBtl'
  | 'sourceLoi'
  | 'dx10Um'
  | 'dx50Um'
  | 'dx90Um'
  | 'below3UmPct'
  | 'below30UmPct'
  | 'range3To30FormulaPct'
  | 'above45UmPct'
  | 'span'
  | 'weightedResidualPct'
  | 'd43Um'
  | 'laserObscurationPct'
  | 'asd3Um'
  | 'gsd3'
  | 'resultInRange3To30Pct'
  | 'span30To3'
  | 'specificSurfaceArea'
  | 'uniformity'
  | 'd32Um';

export interface PsdParameterDefinition {
  code: PsdParameterCode;
  displayName: string;
  unit: string | null;
  unitSource: PsdUnitSource;
  group: PsdParameterGroup;
  defaultVisible: boolean;
  /** True when a blank workbook cell is valid and is persisted as SQL NULL. */
  nullable: boolean;
  /** One-based workbook column number within the fixed A:BQ import range. */
  sourceColumnNumber: number;
  sourceColumnLetter: string;
  storage:
    | {
        kind: 'TYPED_COLUMN';
        field: PsdTypedMetricField;
      }
    | {
        kind: 'RESULT_SIZE';
        sizeUm: PsdDistributionSize;
      };
}

export interface PsdCementAnalysisMetrics {
  sourceKt3d: number | null;
  sourceKt7d: number | null;
  sourceKt28d: number | null;
  sourceResidue45UmPct: number | null;
  sourceBlaine: number | null;
  sourceBtl: number | null;
  sourceLoi: number | null;
  dx10Um: number;
  dx50Um: number;
  dx90Um: number;
  below3UmPct: number;
  below30UmPct: number;
  range3To30FormulaPct: number;
  above45UmPct: number;
  span: number;
  weightedResidualPct: number;
  d43Um: number;
  laserObscurationPct: number;
  asd3Um: number;
  gsd3: number;
  resultInRange3To30Pct: number;
  span30To3: number;
  specificSurfaceArea: number;
  uniformity: number;
  d32Um: number;
}

export type PsdResultSizes = Record<PsdDistributionSize, number>;

export type PsdValidationSeverity = 'WARNING' | 'ERROR';

export type PsdValidationIssueCode =
  | 'WORKBOOK_SIGNATURE_INVALID'
  | 'SHEET_NOT_ALLOWED'
  | 'HEADER_MISMATCH'
  | 'SAMPLE_NAME_REQUIRED'
  | 'DATE_SUFFIX_INVALID'
  | 'SOURCE_DAY_MISMATCH'
  | 'DATE_OUTSIDE_IMPORT_PERIOD'
  | 'SOURCE_DATE_CORRECTED'
  | 'SOURCE_VALUE_CORRECTED'
  | 'CONTEXT_VALUE_MISSING'
  | 'VALUE_NOT_NUMERIC'
  | 'VALUE_NOT_FINITE'
  | 'VALUE_OUT_OF_RANGE'
  | 'DX_ORDER_INVALID'
  | 'BELOW_ORDER_INVALID'
  | 'RANGE_FORMULA_MISMATCH'
  | 'IN_RANGE_MISMATCH'
  | 'SPAN_MISMATCH'
  | 'DISTRIBUTION_KEYS_INVALID'
  | 'DISTRIBUTION_SUM_OUT_OF_RANGE'
  | 'SAMPLE_MAPPING_MISSING'
  | 'SAMPLE_MAPPING_AMBIGUOUS'
  | 'SAMPLE_MAPPING_INVALID'
  | 'SOURCE_ROW_DUPLICATE'
  | 'BUSINESS_KEY_DUPLICATE'
  | 'EXISTING_RECORD_CONFLICT'
  | 'SOURCE_NAME_NORMALIZED'
  | 'SEQUENCE_REUSED_ON_DIFFERENT_DATE';

export interface PsdValidationIssue {
  code: PsdValidationIssueCode;
  severity: PsdValidationSeverity;
  message: string;
  sourceSheetName?: string;
  sourceExcelRow?: number;
  sourceColumnLetter?: string;
  parameterCode?: PsdParameterCode;
}

export type PsdRecordStatus = 'ACTIVE' | 'SUPERSEDED';

export interface PsdCementAnalysisRow extends PsdCementAnalysisMetrics {
  id: string;
  cementSampleId: string;
  cementSampleName: string;
  plantId: string;
  plantName: string;
  sampleDate: string;
  sourceDay: number;
  sourceSampleName: string;
  normalizedSampleName: string | null;
  sourceSheetName: string;
  sourceExcelRow: number;
  sourceWorkbookName: string;
  sourceFileSha256: string;
  recordHash: string;
  resultSizes: PsdResultSizes;
  validationIssues: PsdValidationIssue[];
  recordStatus: PsdRecordStatus;
  supersedesId: string | null;
  supersededById: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  /** Official QA values hydrated from lab_results for the same sample date and product. */
  qaContext?: PsdQaContext;
}

export interface PsdAnalysisQuery {
  plantIds?: string[];
  cementSampleIds?: string[];
  startDate: string;
  endDate: string;
  sourceSampleName?: string;
  issueSeverity?: PsdValidationSeverity | 'ANY';
  parameterCodes?: PsdParameterCode[];
  page?: number;
  pageSize?: number;
  sort?: 'SAMPLE_DATE_ASC' | 'SAMPLE_DATE_DESC';
}

export interface PsdAnalysisResponse {
  rows: PsdCementAnalysisRow[];
  parameters: PsdParameterDefinition[];
  totalCount: number;
  page: number;
  pageSize: number;
  dataAsOf: string;
}

export interface PsdImportPeriod {
  year: number;
  month: number;
  timezone: string;
}

export interface PsdApprovedSourceCorrection {
  sourceSheetName: string;
  sourceExcelRow?: number;
  sourceSampleName?: string;
  correctedSourceDay?: number;
  correctedDateSuffix?: string;
  normalizedSampleName?: string;
  correctedValues?: Partial<Record<PsdParameterCode, number | null>>;
  reason: string;
  approvalReference: string;
}

export interface PsdSampleMappingInput {
  sourceSheetName: string;
  plantName: string;
  cementSampleName: string;
}

export interface PsdResolvedSampleMapping extends PsdSampleMappingInput {
  cementSampleId: string;
  category: string;
  isActive: boolean;
  hierarchyPath: string[];
  resolvedAt: string;
  environment: string;
}

export interface PsdNormalizedImportRow extends PsdCementAnalysisMetrics {
  cementSampleId: string;
  sampleDate: string;
  sourceDay: number;
  sourceSampleName: string;
  normalizedSampleName: string | null;
  sourceSheetName: string;
  sourceExcelRow: number;
  recordHash: string;
  supersedesId?: string | null;
  resultSizes: PsdResultSizes;
  validationIssues: PsdValidationIssue[];
}

export interface PsdParsedWorkbookRow {
  cementSampleId: string | null;
  sampleDate: string | null;
  sourceDay: number | null;
  sourceSampleName: string;
  normalizedSampleName: string | null;
  sourceSheetName: string;
  sourceExcelRow: number;
  recordHash: string | null;
  metrics: Partial<PsdCementAnalysisMetrics>;
  resultSizes: Partial<Record<PsdDistributionSize, number>>;
  issues: PsdValidationIssue[];
}

export interface PsdWorkbookParseOptions {
  sourceWorkbookName: string;
  period: PsdImportPeriod;
  allowedSheetNames?: string[];
  mappings?: PsdResolvedSampleMapping[];
  corrections?: PsdApprovedSourceCorrection[];
}

export interface PsdWorkbookParseResult {
  sourceWorkbookName: string;
  sourceFileSha256: string;
  period: PsdImportPeriod;
  mappings: PsdResolvedSampleMapping[];
  rows: PsdParsedWorkbookRow[];
  workbookIssues: PsdValidationIssue[];
  excludedSheetNames: string[];
  emptyRowCount: number;
}

export interface PsdImportExistingRecord {
  id: string;
  cementSampleId: string;
  sampleDate: string;
  sourceSampleName: string;
  sourceFileSha256: string;
  sourceSheetName: string;
  sourceExcelRow: number;
  recordHash: string;
  recordStatus: PsdRecordStatus;
}

export interface PsdImportDryRunInput {
  sourceWorkbookName: string;
  sourceFileSha256: string;
  period: PsdImportPeriod;
  mappings: PsdResolvedSampleMapping[];
  rows: PsdNormalizedImportRow[];
}

export type PsdImportRowAction =
  | 'INSERT'
  | 'SKIP_IDENTICAL'
  | 'REJECT'
  | 'CONFLICT';

export interface PsdImportReviewRow {
  sourceSheetName: string;
  sourceExcelRow: number;
  sourceSampleName: string;
  normalizedSampleName: string | null;
  sampleDate: string | null;
  cementSampleId: string | null;
  existingRecordId: string | null;
  action: PsdImportRowAction;
  issues: PsdValidationIssue[];
}

export interface PsdImportSheetSummary {
  sourceSheetName: string;
  totalCount: number;
  insertCount: number;
  skipCount: number;
  warningCount: number;
  rejectedCount: number;
  conflictCount: number;
}

export interface PsdImportDryRunResult {
  manifestId: string;
  manifestHash: string;
  generatedAt: string;
  sourceWorkbookName: string;
  sourceFileSha256: string;
  period: PsdImportPeriod;
  status: 'READY_FOR_REVIEW' | 'BLOCKED';
  issues: PsdValidationIssue[];
  mappings: PsdResolvedSampleMapping[];
  sheets: PsdImportSheetSummary[];
  rows: PsdImportReviewRow[];
  totals: {
    sourceCount: number;
    insertCount: number;
    skipCount: number;
    warningCount: number;
    rejectedCount: number;
    conflictCount: number;
  };
}

export interface PsdImportCommitInput {
  manifestId: string;
  manifestHash: string;
  sourceFileSha256: string;
  reviewedAt: string;
  payload: PsdImportDryRunInput;
}

export interface PsdImportCommitResult {
  importBatchId: string;
  committedAt: string;
  insertedCount: number;
  skippedCount: number;
  supersededCount: number;
  wasNoOp: boolean;
}
