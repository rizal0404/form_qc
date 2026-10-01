import assert from 'node:assert/strict';
import test from 'node:test';
import type { SampleStatus } from '../../types/sampling';
import type { ValidationStatus } from '../../types/analysis';
import {
  classifyQcRecord, DEFAULT_QC_VALIDATION_POLICY, getMvpSourceDefinition,
  getMvpToolDefinition, QC_RECORD_STATUSES, QC_VALIDATION_STATUSES,
  resolveEnabledTool, SOURCE_CATALOG, TOOL_CATALOG,
} from '../../shared/smartAssistant/catalog.ts';
import type { QcRecordStatus, QcValidationStatus } from '../../shared/smartAssistant/catalog.ts';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const recordStatusParity: Equal<QcRecordStatus, SampleStatus> = true;
const validationStatusParity: Equal<QcValidationStatus, ValidationStatus> = true;

test('catalog status union exactly matches actual QC record and workflow source types', () => {
  assert.equal(recordStatusParity, true); assert.equal(validationStatusParity, true);
  assert.deepEqual(QC_RECORD_STATUSES, ['scheduled', 'partial', 'completed', 'validated', 'revision', 'stopped']);
  assert.deepEqual(QC_VALIDATION_STATUSES, ['none', 'pending', 'validated', 'rejected']);
});

test('confirmed-only policy distinguishes completed workflow approval from legacy status and missing approval', () => {
  assert.deepEqual(classifyQcRecord({ status: 'completed', validation_status: 'validated' }), {
    included: true, classification: 'CONFIRMED', reason: 'APPROVED_COMPLETE_RECORD',
  });
  assert.equal(classifyQcRecord({ status: 'validated', validation_status: 'validated' }).included, true);
  for (const validation_status of [undefined, null, 'none', 'pending']) {
    const classification = classifyQcRecord({ status: 'validated', validation_status });
    assert.equal(classification.included, false);
    assert.equal(classification.classification, 'PROVISIONAL');
  }
  assert.equal(DEFAULT_QC_VALIDATION_POLICY.activation, 'REQUIRES_DOMAIN_ACCEPTANCE');
});

test('provisional data requires explicit filter and does not override rejected, scheduled or stopped', () => {
  for (const status of ['partial', 'revision', 'completed', 'validated']) {
    assert.equal(classifyQcRecord({ status, validation_status: 'pending' }).included, false);
    assert.equal(classifyQcRecord({ status, validation_status: 'pending' }, 'include_provisional').included, true);
    assert.equal(classifyQcRecord({ status, validation_status: 'rejected' }, 'include_provisional').included, false);
  }
  for (const status of ['scheduled', 'stopped']) {
    assert.equal(classifyQcRecord({ status, validation_status: 'validated' }, 'include_provisional').included, false);
  }
  assert.equal(classifyQcRecord({ status: 'partial', validation_status: 'validated' }).classification, 'PROVISIONAL');
});

test('unknown or guessed statuses fail closed rather than inherit legacy inclusion', () => {
  for (const status of ['approved', 'invalid', '', null, undefined]) {
    assert.equal(classifyQcRecord({ status, validation_status: 'validated' }, 'include_provisional').included, false);
  }
  assert.equal(classifyQcRecord({ status: 'completed', validation_status: 'approved' }, 'include_provisional').reason, 'UNKNOWN_VALIDATION_STATUS');
});

test('MVP catalog contains only read definitions, minimal operational columns and no executable implementation', () => {
  assert.equal(getMvpToolDefinition('get_qc_summary')!.operation, 'READ');
  assert.equal(getMvpSourceDefinition('analysis_records')!.operation, 'SELECT');
  for (const entry of TOOL_CATALOG) {
    assert.equal(entry.executable, false);
    assert.equal(entry.implementationStatus, 'NOT_STARTED');
    assert.equal(entry.operation, 'READ');
    assert.throws(() => resolveEnabledTool(entry.name), /not implemented/u);
    for (const id of entry.sourceIds) assert.ok(SOURCE_CATALOG.some(source => source.id === id));
  }
  const operational = getMvpSourceDefinition('analysis_records')!.allowedColumns;
  for (const privateField of ['operator', 'entered_by', 'validated_by', 'notes', 'validation_notes']) {
    assert.equal(operational.includes(privateField), false);
  }
  assert.equal(operational.includes('production_values'), true);
});

test('disabled extension sources and mutation/cache-refresh paths cannot be resolved as MVP tools', () => {
  for (const name of ['compare_qa_qc', 'get_cement_evaluation', 'get_psd_summary', 'get_qaf_report', 'save', 'calculate', 'recalculateMonths', 'commit_psd_cement_import']) {
    assert.equal(getMvpToolDefinition(name), null);
  }
  for (const id of ['lab_results', 'psd_cements_analysis', 'qaf_monthly_cache', 'auth.users', 'user_profiles']) {
    assert.equal(getMvpSourceDefinition(id), null);
  }
  assert.equal(getMvpSourceDefinition('quality_targets')!.gate, 'CURRENT_REFERENCE_ONLY');
  assert.equal(getMvpSourceDefinition('abnormality_records')!.grain, 'abnormality_master_not_event');
});

test('catalog definitions cannot be modified to add fields or turn a read tool into a writer', () => {
  assert.throws(() => (TOOL_CATALOG[0] as { executable: boolean }).executable = true, TypeError);
  assert.throws(() => (getMvpSourceDefinition('analysis_records')!.allowedColumns as string[]).push('notes'), TypeError);
});
