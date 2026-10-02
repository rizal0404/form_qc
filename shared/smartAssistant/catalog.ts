import type { QcValidationMode, SourceId, ToolName } from './contracts.ts';

/** Mirror existing types/sampling.ts, with parity tests to catch drift. */
export const QC_RECORD_STATUSES = Object.freeze([
  'scheduled', 'partial', 'completed', 'validated', 'revision', 'stopped',
] as const);
/** Mirror existing types/analysis.ts; record status and workflow approval differ. */
export const QC_VALIDATION_STATUSES = Object.freeze([
  'none', 'pending', 'validated', 'rejected',
] as const);
export type QcRecordStatus = typeof QC_RECORD_STATUSES[number];
export type QcValidationStatus = typeof QC_VALIDATION_STATUSES[number];

export const DEFAULT_QC_VALIDATION_POLICY = Object.freeze({
  version: 'SA_QC_CONFIRMED_V1',
  mode: 'confirmed_only' as const,
  confirmedRecordStatuses: Object.freeze(['completed', 'validated'] as const),
  requiredWorkflowApproval: 'validated' as const,
  /** Contract selection, not a claim that this filter is already applied in QC. */
  activation: 'REQUIRES_DOMAIN_ACCEPTANCE' as const,
});

export type QcRecordClassification = {
  included: boolean;
  classification: 'CONFIRMED' | 'PROVISIONAL' | 'EXCLUDED';
  reason:
    | 'APPROVED_COMPLETE_RECORD' | 'PROVISIONAL_EXPLICITLY_INCLUDED'
    | 'PROVISIONAL_NOT_REQUESTED' | 'UNKNOWN_RECORD_STATUS'
    | 'UNKNOWN_VALIDATION_STATUS' | 'REJECTED_VALIDATION' | 'NON_ANALYTICAL_STATUS';
};

/** Classifies status only; finite/null/physical-value validation is a separate boundary. */
export function classifyQcRecord(
  record: { status: unknown; validation_status?: unknown },
  mode: QcValidationMode = 'confirmed_only',
): QcRecordClassification {
  if (!QC_RECORD_STATUSES.includes(record.status as QcRecordStatus)) {
    return { included: false, classification: 'EXCLUDED', reason: 'UNKNOWN_RECORD_STATUS' };
  }
  const validation = record.validation_status;
  if (validation !== undefined && validation !== null
      && !QC_VALIDATION_STATUSES.includes(validation as QcValidationStatus)) {
    return { included: false, classification: 'EXCLUDED', reason: 'UNKNOWN_VALIDATION_STATUS' };
  }
  if (validation === 'rejected') {
    return { included: false, classification: 'EXCLUDED', reason: 'REJECTED_VALIDATION' };
  }
  if (record.status === 'scheduled' || record.status === 'stopped') {
    return { included: false, classification: 'EXCLUDED', reason: 'NON_ANALYTICAL_STATUS' };
  }
  if ((record.status === 'completed' || record.status === 'validated') && validation === 'validated') {
    return { included: true, classification: 'CONFIRMED', reason: 'APPROVED_COMPLETE_RECORD' };
  }
  const include = mode === 'include_provisional';
  return {
    included: include,
    classification: 'PROVISIONAL',
    reason: include ? 'PROVISIONAL_EXPLICITLY_INCLUDED' : 'PROVISIONAL_NOT_REQUESTED',
  };
}

export interface SourceCatalogEntry {
  id: SourceId;
  phase: 'MVP' | 'EXTENSION';
  operation: 'SELECT';
  allowedColumns: readonly string[];
  grain: string;
  requiredDomainCapability: string;
  gate: string | null;
}

const source = (
  id: SourceId, phase: SourceCatalogEntry['phase'], allowedColumns: string[],
  grain: string, requiredDomainCapability: string, gate: string | null = null,
): Readonly<SourceCatalogEntry> => Object.freeze({
  id, phase, operation: 'SELECT', allowedColumns: Object.freeze(allowedColumns),
  grain, requiredDomainCapability, gate,
});

/** Static definitions. No table name or SQL expression may be supplied by a model. */
export const SOURCE_CATALOG: readonly Readonly<SourceCatalogEntry>[] = Object.freeze([
  source('plants', 'MVP', ['id', 'name'], 'plant', 'features.dashboard'),
  source('units', 'MVP', ['id', 'name', 'plant_id'], 'unit', 'features.dashboard'),
  source('sub_units', 'MVP', ['id', 'name', 'unit_id'], 'sub_unit', 'features.dashboard'),
  source('sample_definitions', 'MVP', [
    'id', 'name', 'sub_unit_id', 'category', 'product_type', 'is_active',
    'schedule_interval_hours', 'sample_type',
  ], 'sample', 'features.dashboard'),
  source('parameters', 'MVP', [
    'id', 'sample_definition_id', 'code', 'name', 'unit', 'parameter_type', 'category',
  ], 'sample_parameter', 'features.dashboard'),
  source('analysis_records', 'MVP', [
    'id', 'sample_definition_id', 'scheduled_time', 'collected_time', 'status',
    'values', 'production_values', 'validation_status', 'created_at',
  ], 'sample_scheduled_time', 'features.analysis'),
  source('quality_targets', 'MVP', [
    'id', 'parameter_id', 'min_value', 'max_value', 'target_category', 'updated_at',
  ], 'parameter_target_category_current_reference', 'features.analysis', 'CURRENT_REFERENCE_ONLY'),
  source('analysis_abnormalities', 'MVP', [
    'id', 'analysis_record_id', 'abnormality_record_id', 'created_at',
  ], 'deduplicated_record_abnormality_link', 'analysis.abnormality'),
  source('abnormality_records', 'MVP', [
    'id', 'sample_category', 'kategori', 'abnormal_desc', 'is_active',
  ], 'abnormality_master_not_event', 'analysis.abnormality'),
  source('lab_results', 'EXTENSION', [
    'id', 'date', 'unit', 'parameter_uji', 'value', 'imported_at',
  ], 'sample_date_product_parameter', 'analysis.lab_comparison', 'SA-701_EXACT_MAPPING_UNITS_MATURITY'),
  source('cement_evaluation_profiles', 'EXTENSION', [
    'id', 'cement_sample_id', 'qa_unit', 'xrd_sample_id', 'effective_from', 'effective_to',
  ], 'effective_profile', 'analysis.cement_evaluation', 'SA-701_DOMAIN_ACCEPTANCE'),
  source('cement_evaluation_parameter_map', 'EXTENSION', [
    'id', 'profile_id', 'canonical_code', 'source_type', 'source_role',
    'source_sample_id', 'source_field', 'unit', 'effective_from', 'effective_to',
  ], 'effective_source_mapping', 'analysis.cement_evaluation', 'SA-701_DOMAIN_ACCEPTANCE'),
  source('cement_evaluation_targets', 'EXTENSION', [
    'id', 'cement_sample_id', 'canonical_code', 'min_value', 'max_value', 'unit',
    'approval_status', 'effective_from', 'effective_to',
  ], 'approved_effective_sample_target', 'analysis.cement_evaluation', 'SA-701_DOMAIN_ACCEPTANCE'),
  source('psd_cements_analysis', 'EXTENSION', [
    'id', 'cement_sample_id', 'sample_date', 'record_status', 'dx_10_um',
    'dx_50_um', 'dx_90_um', 'result_sizes', 'updated_at',
  ], 'active_measurement_sample_date', 'analysis.psd_analysis', 'SA-702_POSTFLIGHT_UAT_UNITS'),
  source('qaf_monthly_cache', 'EXTENSION', [
    'id', 'sample_definition_id', 'parameter_code', 'year', 'month',
    'meet_count', 'total_count', 'calculated_at',
  ], 'cached_sample_parameter_month', 'reports.qaf_report', 'SA-703_CACHED_READ_ONLY_FRESHNESS'),
  source('control_sample_records', 'EXTENSION', [
    'id', 'control_sample_type_id', 'analysis_date', 'values',
  ], 'control_sample_observation', 'features.sampel_kontrol', 'SA-703_DOMAIN_RECONCILIATION'),
]);

export interface ToolCatalogEntry {
  name: ToolName;
  operation: 'READ';
  phase: 'MVP' | 'EXTENSION';
  sourceIds: readonly SourceId[];
  implementationStatus: 'NOT_STARTED';
  executable: false;
  gate: string | null;
}

const tool = (
  name: ToolName, phase: ToolCatalogEntry['phase'], sourceIds: SourceId[], gate: string | null = null,
): Readonly<ToolCatalogEntry> => Object.freeze({
  name, operation: 'READ', phase, sourceIds: Object.freeze(sourceIds),
  implementationStatus: 'NOT_STARTED', executable: false, gate,
});

export const TOOL_CATALOG: readonly Readonly<ToolCatalogEntry>[] = Object.freeze([
  tool('get_data_catalog', 'MVP', ['plants', 'units', 'sub_units', 'sample_definitions', 'parameters']),
  tool('get_qc_summary', 'MVP', ['analysis_records', 'parameters']),
  tool('get_qc_timeseries', 'MVP', ['analysis_records', 'parameters']),
  tool('compare_qc_data', 'MVP', ['analysis_records', 'parameters']),
  tool('get_recorded_abnormalities', 'MVP', ['analysis_records', 'analysis_abnormalities', 'abnormality_records']),
  tool('detect_anomaly_candidates', 'MVP', ['analysis_records', 'parameters', 'quality_targets']),
  tool('get_evidence_rows', 'MVP', ['analysis_records', 'analysis_abnormalities', 'abnormality_records']),
  tool('compare_qa_qc', 'EXTENSION', ['analysis_records', 'lab_results'], 'SA-701'),
  tool('get_cement_evaluation', 'EXTENSION', [
    'analysis_records', 'lab_results', 'cement_evaluation_profiles',
    'cement_evaluation_parameter_map', 'cement_evaluation_targets',
  ], 'SA-701'),
  tool('get_psd_summary', 'EXTENSION', ['psd_cements_analysis'], 'SA-702'),
  tool('get_psd_distribution', 'EXTENSION', ['psd_cements_analysis'], 'SA-702'),
  tool('get_qaf_report', 'EXTENSION', ['qaf_monthly_cache'], 'SA-703'),
  tool('get_control_sample_summary', 'EXTENSION', ['control_sample_records'], 'SA-703'),
]);

export function getMvpToolDefinition(name: unknown): Readonly<ToolCatalogEntry> | null {
  return TOOL_CATALOG.find(entry => entry.name === name && entry.phase === 'MVP') ?? null;
}

export function getMvpSourceDefinition(id: unknown): Readonly<SourceCatalogEntry> | null {
  return SOURCE_CATALOG.find(entry => entry.id === id && entry.phase === 'MVP') ?? null;
}

/** Tool definitions stay inactive until the bounded reader adapters pass their database gates. */
export function resolveEnabledTool(_name: unknown): never {
  throw new Error('SOURCE_NOT_ENABLED: bounded tool executors are not enabled.');
}
