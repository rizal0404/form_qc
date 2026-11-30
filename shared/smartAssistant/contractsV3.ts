/** Proposed v3 wire and persistence contracts. The v2 runtime remains the active default. */
import {
  SMART_ASSISTANT_CONTRACT_VERSION, SMART_ASSISTANT_CONTRACT_VERSION_V2,
  SMART_ASSISTANT_CONTRACT_VERSION_V3, SMART_ASSISTANT_LIMITS,
} from './contracts.ts';
import type {
  AnswerBlock, AnswerResponse, Completeness, Dataset, Evidence, Presentation, QcValidationMode,
  Scalar, SmartAssistantError, SmartAssistantErrorCode, SourceId,
} from './contracts.ts';
import { ContractValidationError, validateAnswerResponse, validateChatRequest } from './validation.ts';
import { freezeJson, snapshotJson } from './jsonSafety.ts';

export type AssistantContractVersion = typeof SMART_ASSISTANT_CONTRACT_VERSION_V2 | typeof SMART_ASSISTANT_CONTRACT_VERSION_V3;
export const SMART_ASSISTANT_CONTRACT_VERSION_PREFERENCE: readonly AssistantContractVersion[] = Object.freeze([
  SMART_ASSISTANT_CONTRACT_VERSION_V3, SMART_ASSISTANT_CONTRACT_VERSION_V2,
]);

function fail(path: string, reason: string): never {
  throw new ContractValidationError(path, reason);
}

function object(input: unknown, required: readonly string[], optional: readonly string[], path: string): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail(path, 'expected a plain object');
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return fail(path, 'invalid object prototype');
  const keys = Reflect.ownKeys(input);
  if (keys.some(key => typeof key !== 'string' || (!required.includes(key) && !optional.includes(key)))) {
    return fail(path, 'unknown fields are not permitted');
  }
  for (const key of required) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !('value' in descriptor)) return fail(`${path}.${key}`, 'required data field');
  }
  for (const key of optional) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (descriptor && !('value' in descriptor)) return fail(`${path}.${key}`, 'expected data field');
  }
  return input as Record<string, unknown>;
}

function dataProperty(input: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
}

function text(input: unknown, path: string, maximum: number, allowEmpty = false): string {
  if (typeof input !== 'string' || input.length > maximum || (!allowEmpty && !input.trim())
      || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(input)
      || /<\/?[A-Za-z][^>]*>/u.test(input) || /(?:https?:\/\/|javascript:)/iu.test(input)) {
    return fail(path, 'invalid bounded text');
  }
  return input;
}

function identifier(input: unknown, path: string): string {
  if (typeof input !== 'string' || input.length < 1 || input.length > 128
      || !/^[A-Za-z0-9][A-Za-z0-9:_-]*$/u.test(input)) return fail(path, 'expected opaque local identifier');
  return input;
}

function uuid(input: unknown, path: string): string {
  const value = text(input, path, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)) return fail(path, 'expected UUID');
  return value;
}

function digest(input: unknown, path: string): string {
  if (typeof input !== 'string' || !/^[a-f0-9]{64}$/u.test(input)) return fail(path, 'expected lowercase SHA-256 digest');
  return input;
}

function integer(input: unknown, minimum: number, maximum: number, path: string): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < minimum || input > maximum) {
    return fail(path, 'integer is outside the supported range');
  }
  return input;
}

function finite(input: unknown, path: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) return fail(path, 'expected finite number');
  return input;
}

function choice<T extends string>(input: unknown, choices: readonly T[], path: string): T {
  if (typeof input !== 'string' || !choices.includes(input as T)) return fail(path, 'unsupported value');
  return input as T;
}

function array<T>(input: unknown, minimum: number, maximum: number, path: string, map: (item: unknown, itemPath: string) => T): T[] {
  if (!Array.isArray(input) || input.length < minimum || input.length > maximum) return fail(path, 'array outside supported limits');
  return input.map((item, index) => map(item, `${path}[${index}]`));
}

function date(input: unknown, path: string): string {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(input)) return fail(path, 'expected calendar date');
  const parsed = new Date(`${input}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== input) return fail(path, 'invalid calendar date');
  return input;
}

function timestamp(input: unknown, path: string): string {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(input)) {
    return fail(path, 'expected normalized UTC timestamp');
  }
  const parsed = new Date(input);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== input) return fail(path, 'invalid UTC timestamp');
  return input;
}

const v2 = SMART_ASSISTANT_CONTRACT_VERSION_V2;
const v3 = SMART_ASSISTANT_CONTRACT_VERSION_V3;
const VERSION_SET: readonly string[] = [v2, v3];

function versionList(input: unknown, path: string): AssistantContractVersion[] {
  return array(input, 0, VERSION_SET.length, path, (item, itemPath) => choice(item, VERSION_SET, itemPath) as AssistantContractVersion)
    .map(item => item);
}

/** Old capability replies without a version list are interpreted as supporting their single declared version. */
export function supportedContractVersions(capabilities: unknown): readonly AssistantContractVersion[] {
  if (capabilities === null || typeof capabilities !== 'object' || Array.isArray(capabilities)) return fail('capabilities', 'expected capabilities object');
  const prototype = Object.getPrototypeOf(capabilities);
  if (prototype !== Object.prototype && prototype !== null) return fail('capabilities', 'invalid capabilities object');
  const active = choice(dataProperty(capabilities, 'contractVersion'), VERSION_SET, 'capabilities.contractVersion') as AssistantContractVersion;
  const offered = Object.hasOwn(capabilities, 'supportedContractVersions')
    ? versionList(dataProperty(capabilities, 'supportedContractVersions'), 'capabilities.supportedContractVersions') : [active];
  if (new Set(offered).size !== offered.length || !offered.includes(active)) return fail('capabilities.supportedContractVersions', 'active contract must be uniquely advertised');
  return Object.freeze([...offered]);
}

/** Negotiation prefers v3, but returns v2 when talking to a legacy or v2-only server. */
export function negotiateSmartAssistantContractVersion(clientOffer: unknown, serverCapabilities: unknown): AssistantContractVersion | null {
  const client = versionList(clientOffer, 'clientOffer');
  if (new Set(client).size !== client.length) return fail('clientOffer', 'duplicate versions are not permitted');
  const server = supportedContractVersions(serverCapabilities);
  return SMART_ASSISTANT_CONTRACT_VERSION_PREFERENCE.find(version => client.includes(version) && server.includes(version)) ?? null;
}

export interface UserThresholdPatchV3 {
  operator: 'gt' | 'gte' | 'lt' | 'lte' | 'eq';
  value: number;
  unit: string | null;
}

/** Hints only: the client cannot provide sample IDs, grants, source permissions, SQL, or result data. */
export interface AnalysisContextPatchV3 {
  entityHints?: readonly string[];
  periodHint?: string | null;
  baselineHint?: string | null;
  threshold?: UserThresholdPatchV3 | null;
  validationMode?: QcValidationMode;
}

export interface ChatRequestV3 {
  contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V3;
  clientRequestId: string;
  conversationId: string | null;
  question: string;
  presentation: Presentation;
  contextEpoch: number | null;
  contextRevision: number | null;
  contextPatch: AnalysisContextPatchV3 | null;
  snapshotRef: string | null;
}

function validateThresholdPatch(input: unknown, path: string): UserThresholdPatchV3 {
  const value = object(input, ['operator', 'value', 'unit'], [], path);
  return {
    operator: choice(value.operator, ['gt', 'gte', 'lt', 'lte', 'eq'], `${path}.operator`),
    value: finite(value.value, `${path}.value`),
    unit: value.unit === null ? null : text(value.unit, `${path}.unit`, 64),
  };
}

export function validateAnalysisContextPatchV3(input: unknown, path = 'contextPatch'): AnalysisContextPatchV3 {
  const value = object(input, [], ['entityHints', 'periodHint', 'baselineHint', 'threshold', 'validationMode'], path);
  const result: AnalysisContextPatchV3 = {};
  if (Object.hasOwn(value, 'entityHints')) {
    const hints = array(value.entityHints, 0, 12, `${path}.entityHints`, (item, itemPath) => text(item, itemPath, SMART_ASSISTANT_LIMITS.maxLabelCharacters));
    result.entityHints = Object.freeze([...hints]);
  }
  if (Object.hasOwn(value, 'periodHint')) result.periodHint = value.periodHint === null ? null : text(value.periodHint, `${path}.periodHint`, 160);
  if (Object.hasOwn(value, 'baselineHint')) result.baselineHint = value.baselineHint === null ? null : text(value.baselineHint, `${path}.baselineHint`, 160);
  if (Object.hasOwn(value, 'threshold')) result.threshold = value.threshold === null ? null : validateThresholdPatch(value.threshold, `${path}.threshold`);
  if (Object.hasOwn(value, 'validationMode')) result.validationMode = choice(value.validationMode, ['confirmed_only', 'include_provisional'], `${path}.validationMode`) as QcValidationMode;
  return freezeJson(result);
}

export function validateChatRequestV3(input: unknown): ChatRequestV3 {
  const value = object(input,
    ['contractVersion', 'clientRequestId', 'conversationId', 'question', 'presentation', 'contextEpoch', 'contextRevision', 'contextPatch', 'snapshotRef'], [], 'request');
  choice(value.contractVersion, [v3], 'request.contractVersion');
  const clientRequestId = text(value.clientRequestId, 'request.clientRequestId', 36);
  const conversationId = value.conversationId === null ? null : text(value.conversationId, 'request.conversationId', 36);
  const presentation = choice(value.presentation, ['auto', 'text', 'table', 'chart', 'image'], 'request.presentation');
  const question = text(value.question, 'request.question', SMART_ASSISTANT_LIMITS.maxQuestionCharacters);
  // Reuse the existing prompt safety and UUID checks without inheriting its mandatory filter shape.
  validateChatRequest({ clientRequestId, conversationId, question, presentation, filters: null });
  const contextEpoch = value.contextEpoch === null ? null : integer(value.contextEpoch, 1, Number.MAX_SAFE_INTEGER, 'request.contextEpoch');
  const contextRevision = value.contextRevision === null ? null : integer(value.contextRevision, 0, Number.MAX_SAFE_INTEGER, 'request.contextRevision');
  if (conversationId === null && (contextEpoch !== null || contextRevision !== null || value.snapshotRef !== null)) {
    return fail('request', 'a new conversation cannot reuse context or snapshot references');
  }
  if (conversationId !== null && (contextEpoch === null || contextRevision === null)) {
    return fail('request', 'an existing conversation requires its context epoch and revision');
  }
  return freezeJson({
    contractVersion: v3, clientRequestId, conversationId, question, presentation, contextEpoch, contextRevision,
    contextPatch: value.contextPatch === null ? null : validateAnalysisContextPatchV3(value.contextPatch),
    snapshotRef: value.snapshotRef === null ? null : identifier(value.snapshotRef, 'request.snapshotRef'),
  });
}

export type AnalysisGoalV3 = 'explore' | 'summary' | 'compare' | 'trend' | 'statistics' | 'threshold' | 'diagnosis' | 'explanation' | 'unknown';
export type AnalysisEntityKindV3 = 'plant' | 'sample' | 'parameter' | 'unit' | 'process';
export interface AnalysisEntityBindingV3 {
  entityRef: string;
  kind: AnalysisEntityKindV3;
  label: string;
  canonicalCode: string | null;
  unit: string | null;
  catalogVersion: string;
}
export interface ResolvedPeriodV3 {
  from: string;
  to: string;
  timezone: string;
  dayChangeoverTime: string;
  label: string;
  resolvedFrom: 'user' | 'context' | 'production_calendar' | 'default';
  sourceText: string | null;
}
export interface BaselineContextV3 {
  kind: 'none' | 'previous_period' | 'rolling' | 'quality_target' | 'user_named';
  label: string | null;
  methodVersion: string | null;
}
export interface ThresholdContextV3 extends UserThresholdPatchV3 {
  origin: 'user' | 'domain_profile' | 'quality_target';
  sourceRef: string | null;
}
export interface PendingClarificationV3 {
  code: 'ENTITY' | 'PARAMETER' | 'PERIOD' | 'THRESHOLD' | 'UNIT' | 'BASELINE' | 'VALIDATION_MODE';
  prompt: string;
  choices: readonly string[];
}
/** Server-resolved analytical state. It contains no authorization assignment or raw QC values. */
export interface AnalysisContextV3 {
  schemaVersion: 'smart-assistant-analysis-context-v1';
  conversationId: string;
  epoch: number;
  revision: number;
  goal: AnalysisGoalV3;
  entities: readonly AnalysisEntityBindingV3[];
  period: ResolvedPeriodV3 | null;
  baseline: BaselineContextV3 | null;
  threshold: ThresholdContextV3 | null;
  validationMode: QcValidationMode;
  methods: readonly string[];
  presentation: Presentation;
  pendingClarification: PendingClarificationV3 | null;
  snapshotRefs: readonly string[];
}

function optionalText(input: unknown, path: string, max: number): string | null {
  return input === null ? null : text(input, path, max);
}

function validateEntityBinding(input: unknown, path: string): AnalysisEntityBindingV3 {
  const value = object(input, ['entityRef', 'kind', 'label', 'canonicalCode', 'unit', 'catalogVersion'], [], path);
  return {
    entityRef: identifier(value.entityRef, `${path}.entityRef`),
    kind: choice(value.kind, ['plant', 'sample', 'parameter', 'unit', 'process'], `${path}.kind`),
    label: text(value.label, `${path}.label`, SMART_ASSISTANT_LIMITS.maxLabelCharacters),
    canonicalCode: optionalText(value.canonicalCode, `${path}.canonicalCode`, 128),
    unit: optionalText(value.unit, `${path}.unit`, 64),
    catalogVersion: identifier(value.catalogVersion, `${path}.catalogVersion`),
  };
}

function validatePeriod(input: unknown, path: string): ResolvedPeriodV3 {
  const value = object(input, ['from', 'to', 'timezone', 'dayChangeoverTime', 'label', 'resolvedFrom', 'sourceText'], [], path);
  const from = date(value.from, `${path}.from`); const to = date(value.to, `${path}.to`);
  if (from > to) return fail(path, 'period start must not follow period end');
  const timezone = text(value.timezone, `${path}.timezone`, 80);
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { return fail(`${path}.timezone`, 'expected IANA timezone'); }
  if (typeof value.dayChangeoverTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/u.test(value.dayChangeoverTime)) {
    return fail(`${path}.dayChangeoverTime`, 'expected local HH:mm changeover');
  }
  return {
    from, to, timezone, dayChangeoverTime: value.dayChangeoverTime,
    label: text(value.label, `${path}.label`, SMART_ASSISTANT_LIMITS.maxLabelCharacters),
    resolvedFrom: choice(value.resolvedFrom, ['user', 'context', 'production_calendar', 'default'], `${path}.resolvedFrom`),
    sourceText: optionalText(value.sourceText, `${path}.sourceText`, 160),
  };
}

function validateBaseline(input: unknown, path: string): BaselineContextV3 {
  const value = object(input, ['kind', 'label', 'methodVersion'], [], path);
  return {
    kind: choice(value.kind, ['none', 'previous_period', 'rolling', 'quality_target', 'user_named'], `${path}.kind`),
    label: optionalText(value.label, `${path}.label`, SMART_ASSISTANT_LIMITS.maxLabelCharacters),
    methodVersion: optionalText(value.methodVersion, `${path}.methodVersion`, 128),
  };
}

function validateThresholdContext(input: unknown, path: string): ThresholdContextV3 {
  const value = object(input, ['operator', 'value', 'unit', 'origin', 'sourceRef'], [], path);
  const origin = choice(value.origin, ['user', 'domain_profile', 'quality_target'], `${path}.origin`);
  const sourceRef = value.sourceRef === null ? null : identifier(value.sourceRef, `${path}.sourceRef`);
  if ((origin === 'user') !== (sourceRef === null)) return fail(path, 'user threshold has no source ref; sourced limits require one');
  return {
    operator: choice(value.operator, ['gt', 'gte', 'lt', 'lte', 'eq'], `${path}.operator`),
    value: finite(value.value, `${path}.value`),
    unit: optionalText(value.unit, `${path}.unit`, 64), origin, sourceRef,
  };
}

function validateClarification(input: unknown, path: string): PendingClarificationV3 {
  const value = object(input, ['code', 'prompt', 'choices'], [], path);
  const choices = array(value.choices, 0, 8, `${path}.choices`, (item, itemPath) => text(item, itemPath, SMART_ASSISTANT_LIMITS.maxLabelCharacters));
  if (new Set(choices).size !== choices.length) return fail(`${path}.choices`, 'duplicate choices are not permitted');
  return {
    code: choice(value.code, ['ENTITY', 'PARAMETER', 'PERIOD', 'THRESHOLD', 'UNIT', 'BASELINE', 'VALIDATION_MODE'], `${path}.code`),
    prompt: text(value.prompt, `${path}.prompt`, SMART_ASSISTANT_LIMITS.maxTextCharacters),
    choices: Object.freeze(choices),
  };
}

export function validateAnalysisContextV3(input: unknown, path = 'analysisContext'): AnalysisContextV3 {
  const value = object(input, ['schemaVersion', 'conversationId', 'epoch', 'revision', 'goal', 'entities', 'period', 'baseline', 'threshold',
    'validationMode', 'methods', 'presentation', 'pendingClarification', 'snapshotRefs'], [], path);
  choice(value.schemaVersion, ['smart-assistant-analysis-context-v1'], `${path}.schemaVersion`);
  const entities = array(value.entities, 0, 20, `${path}.entities`, validateEntityBinding);
  const entityRefs = entities.map(entity => entity.entityRef);
  if (new Set(entityRefs).size !== entityRefs.length) return fail(`${path}.entities`, 'duplicate entity refs are not permitted');
  const methods = array(value.methods, 0, 24, `${path}.methods`, (item, itemPath) => identifier(item, itemPath));
  const snapshotRefs = array(value.snapshotRefs, 0, SMART_ASSISTANT_LIMITS.maxDatasets, `${path}.snapshotRefs`, identifier);
  if (new Set(methods).size !== methods.length || new Set(snapshotRefs).size !== snapshotRefs.length) return fail(path, 'duplicate method or snapshot ref');
  return freezeJson({
    schemaVersion: 'smart-assistant-analysis-context-v1',
    conversationId: uuid(value.conversationId, `${path}.conversationId`),
    epoch: integer(value.epoch, 1, Number.MAX_SAFE_INTEGER, `${path}.epoch`),
    revision: integer(value.revision, 0, Number.MAX_SAFE_INTEGER, `${path}.revision`),
    goal: choice(value.goal, ['explore', 'summary', 'compare', 'trend', 'statistics', 'threshold', 'diagnosis', 'explanation', 'unknown'], `${path}.goal`),
    entities, period: value.period === null ? null : validatePeriod(value.period, `${path}.period`),
    baseline: value.baseline === null ? null : validateBaseline(value.baseline, `${path}.baseline`),
    threshold: value.threshold === null ? null : validateThresholdContext(value.threshold, `${path}.threshold`),
    validationMode: choice(value.validationMode, ['confirmed_only', 'include_provisional'], `${path}.validationMode`),
    methods, presentation: choice(value.presentation, ['auto', 'text', 'table', 'chart', 'image'], `${path}.presentation`),
    pendingClarification: value.pendingClarification === null ? null : validateClarification(value.pendingClarification, `${path}.pendingClarification`),
    snapshotRefs,
  });
}

export interface ResourceDependencyV3 {
  dependencyRef: string;
  kind: 'sample' | 'parameter' | 'unit' | 'target' | 'process_mapping' | 'catalog' | 'method' | 'validation_policy';
  sourceId: SourceId | null;
  resourceRef: string;
  revision: string | null;
  digest: string;
  observedAt: string;
}
export interface DatasetDigestV3 { datasetId: string; digest: string }
export interface RunSnapshotV3 {
  schemaVersion: 'smart-assistant-run-snapshot-v1';
  snapshotRef: string;
  runId: string;
  conversationId: string;
  contextEpoch: number;
  contextRevision: number;
  queriedAt: string;
  queryFingerprint: string;
  dependencyFingerprint: string;
  dependencies: readonly ResourceDependencyV3[];
  datasetDigests: readonly DatasetDigestV3[];
  sourceFreshness: 'known' | 'unknown';
  sourceUpdatedAt: string | null;
}
export interface SnapshotBindingV3 {
  runId: string;
  conversationId: string;
  contextEpoch: number;
  contextRevision: number;
}

const SOURCE_IDS: readonly SourceId[] = [
  'sample_definitions', 'sub_units', 'units', 'plants', 'parameters', 'analysis_records', 'quality_targets',
  'analysis_abnormalities', 'abnormality_records', 'lab_results', 'cement_evaluation_profiles',
  'cement_evaluation_parameter_map', 'cement_evaluation_targets', 'psd_cements_analysis', 'qaf_monthly_cache', 'control_sample_records',
];

function validateDependency(input: unknown, path: string): ResourceDependencyV3 {
  const value = object(input, ['dependencyRef', 'kind', 'sourceId', 'resourceRef', 'revision', 'digest', 'observedAt'], [], path);
  return {
    dependencyRef: identifier(value.dependencyRef, `${path}.dependencyRef`),
    kind: choice(value.kind, ['sample', 'parameter', 'unit', 'target', 'process_mapping', 'catalog', 'method', 'validation_policy'], `${path}.kind`),
    sourceId: value.sourceId === null ? null : choice(value.sourceId, SOURCE_IDS, `${path}.sourceId`),
    resourceRef: identifier(value.resourceRef, `${path}.resourceRef`),
    revision: optionalText(value.revision, `${path}.revision`, 160),
    digest: digest(value.digest, `${path}.digest`), observedAt: timestamp(value.observedAt, `${path}.observedAt`),
  };
}

export function validateRunSnapshotV3(input: unknown, binding: SnapshotBindingV3, path = 'snapshot'): RunSnapshotV3 {
  const value = object(input, ['schemaVersion', 'snapshotRef', 'runId', 'conversationId', 'contextEpoch', 'contextRevision',
    'queriedAt', 'queryFingerprint', 'dependencyFingerprint', 'dependencies', 'datasetDigests', 'sourceFreshness', 'sourceUpdatedAt'], [], path);
  choice(value.schemaVersion, ['smart-assistant-run-snapshot-v1'], `${path}.schemaVersion`);
  const dependencies = array(value.dependencies, 1, 256, `${path}.dependencies`, validateDependency);
  const dependencyRefs = dependencies.map(item => item.dependencyRef);
  if (new Set(dependencyRefs).size !== dependencyRefs.length) return fail(`${path}.dependencies`, 'duplicate dependencies are not permitted');
  const datasetDigests = array(value.datasetDigests, 0, SMART_ASSISTANT_LIMITS.maxDatasets, `${path}.datasetDigests`, (item, itemPath) => {
    const row = object(item, ['datasetId', 'digest'], [], itemPath);
    return { datasetId: identifier(row.datasetId, `${itemPath}.datasetId`), digest: digest(row.digest, `${itemPath}.digest`) };
  });
  if (new Set(datasetDigests.map(item => item.datasetId)).size !== datasetDigests.length) return fail(`${path}.datasetDigests`, 'duplicate dataset digests are not permitted');
  const runId = text(value.runId, `${path}.runId`, 36); const conversationId = text(value.conversationId, `${path}.conversationId`, 36);
  const contextEpoch = integer(value.contextEpoch, 1, Number.MAX_SAFE_INTEGER, `${path}.contextEpoch`);
  const contextRevision = integer(value.contextRevision, 0, Number.MAX_SAFE_INTEGER, `${path}.contextRevision`);
  if (runId !== binding.runId || conversationId !== binding.conversationId
      || contextEpoch !== binding.contextEpoch || contextRevision !== binding.contextRevision) return fail(path, 'snapshot is outside the bound run, conversation, or context revision');
  const sourceFreshness = choice(value.sourceFreshness, ['known', 'unknown'], `${path}.sourceFreshness`);
  const sourceUpdatedAt = value.sourceUpdatedAt === null ? null : timestamp(value.sourceUpdatedAt, `${path}.sourceUpdatedAt`);
  if ((sourceFreshness === 'known') !== (sourceUpdatedAt !== null)) return fail(path, 'source freshness and timestamp must reconcile');
  return freezeJson({
    schemaVersion: 'smart-assistant-run-snapshot-v1', snapshotRef: identifier(value.snapshotRef, `${path}.snapshotRef`),
    runId, conversationId, contextEpoch, contextRevision, queriedAt: timestamp(value.queriedAt, `${path}.queriedAt`),
    queryFingerprint: digest(value.queryFingerprint, `${path}.queryFingerprint`),
    dependencyFingerprint: digest(value.dependencyFingerprint, `${path}.dependencyFingerprint`),
    dependencies, datasetDigests, sourceFreshness, sourceUpdatedAt,
  });
}

export type SnapshotDriftV3 = 'unchanged' | 'changed' | 'deleted' | 'unknown';
export type SnapshotAccessModeV3 = 'history' | 'evidence' | 'current_follow_up';
export type SnapshotAccessDecisionV3 =
  | { kind: 'deny_no_data' }
  | { kind: 'serve_as_of'; drift: SnapshotDriftV3 }
  | { kind: 'serve_evidence' }
  | { kind: 'source_changed' }
  | { kind: 'verify_before_evidence' }
  | { kind: 'requery_current'; reuseSnapshot: false };

/** Current authorization is mandatory on every path; an old snapshot never grants access or answers a current follow-up. */
export function decideSnapshotAccessV3(input: {
  mode: SnapshotAccessModeV3; authorization: 'allowed' | 'denied' | 'unknown'; drift: SnapshotDriftV3;
}): SnapshotAccessDecisionV3 {
  if (input.authorization !== 'allowed') return Object.freeze({ kind: 'deny_no_data' });
  if (input.mode === 'current_follow_up') return Object.freeze({ kind: 'requery_current', reuseSnapshot: false });
  if (input.mode === 'history') return Object.freeze({ kind: 'serve_as_of', drift: input.drift });
  if (input.drift === 'unchanged') return Object.freeze({ kind: 'serve_evidence' });
  if (input.drift === 'unknown') return Object.freeze({ kind: 'verify_before_evidence' });
  return Object.freeze({ kind: 'source_changed' });
}

export type ContextPreconditionV3 = 'new_conversation' | 'match' | 'stale_epoch' | 'stale_revision' | 'conversation_required' | 'conversation_mismatch';
export function checkContextPreconditionV3(request: ChatRequestV3, current: AnalysisContextV3 | null): ContextPreconditionV3 {
  if (request.conversationId === null) return current === null ? 'new_conversation' : 'conversation_required';
  if (current === null || request.contextEpoch !== current.epoch) return 'stale_epoch';
  if (request.conversationId !== current.conversationId) return 'conversation_mismatch';
  if (request.contextRevision !== current.revision) return 'stale_revision';
  return 'match';
}

export interface SnapshotDescriptorV3 {
  snapshotRef: string;
  runId: string;
  conversationId: string;
  contextEpoch: number;
  contextRevision: number;
  queriedAt: string;
  queryFingerprint: string;
  drift: SnapshotDriftV3;
  sourceFreshness: 'known' | 'unknown';
}
export interface AnalysisAssumptionV3 {
  code: 'PERIOD' | 'BASELINE' | 'VALIDATION_MODE' | 'UNIT' | 'ENTITY';
  source: 'user' | 'conversation' | 'production_calendar' | 'domain_profile' | 'default';
  text: string;
}
export interface AnswerResponseV3 extends Omit<AnswerResponse, 'contractVersion' | 'status'> {
  contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V3;
  status: AnswerResponse['status'] | 'NO_QUERY';
  analysisContext: AnalysisContextV3;
  snapshot: SnapshotDescriptorV3 | null;
  assumptions: readonly AnalysisAssumptionV3[];
  nextActions: readonly string[];
}

function validateSnapshotDescriptor(input: unknown, path: string): SnapshotDescriptorV3 {
  const value = object(input, ['snapshotRef', 'runId', 'conversationId', 'contextEpoch', 'contextRevision', 'queriedAt', 'queryFingerprint', 'drift', 'sourceFreshness'], [], path);
  return {
    snapshotRef: identifier(value.snapshotRef, `${path}.snapshotRef`),
    runId: text(value.runId, `${path}.runId`, 36), conversationId: text(value.conversationId, `${path}.conversationId`, 36),
    contextEpoch: integer(value.contextEpoch, 1, Number.MAX_SAFE_INTEGER, `${path}.contextEpoch`),
    contextRevision: integer(value.contextRevision, 0, Number.MAX_SAFE_INTEGER, `${path}.contextRevision`),
    queriedAt: timestamp(value.queriedAt, `${path}.queriedAt`),
    queryFingerprint: digest(value.queryFingerprint, `${path}.queryFingerprint`),
    drift: choice(value.drift, ['unchanged', 'changed', 'deleted', 'unknown'], `${path}.drift`),
    sourceFreshness: choice(value.sourceFreshness, ['known', 'unknown'], `${path}.sourceFreshness`),
  };
}

export function validateAnswerResponseV3(input: unknown): AnswerResponseV3 {
  const value = object(input, ['contractVersion', 'runId', 'conversationId', 'status', 'blocks', 'datasets', 'evidence', 'warnings',
    'analysisContext', 'snapshot', 'assumptions', 'nextActions'], [], 'answerV3');
  choice(value.contractVersion, [v3], 'answerV3.contractVersion');
  const context = validateAnalysisContextV3(value.analysisContext, 'answerV3.analysisContext');
  const runId = text(value.runId, 'answerV3.runId', 36); const conversationId = text(value.conversationId, 'answerV3.conversationId', 36);
  const status = choice(value.status, ['COMPLETE', 'PARTIAL', 'EMPTY', 'ERROR', 'NEEDS_CLARIFICATION', 'REFUSED', 'NO_QUERY'], 'answerV3.status');
  if (status === 'NO_QUERY' && (value.snapshot !== null || !Array.isArray(value.datasets) || value.datasets.length !== 0
      || !Array.isArray(value.evidence) || value.evidence.length !== 0)) {
    return fail('answerV3.status', 'no-query answers cannot contain QC data or a snapshot');
  }
  const snapshot = value.snapshot === null ? null : validateSnapshotDescriptor(value.snapshot, 'answerV3.snapshot');
  if (snapshot && (snapshot.runId !== runId || snapshot.conversationId !== conversationId
      || snapshot.contextEpoch !== context.epoch || snapshot.contextRevision !== context.revision
      || context.conversationId !== conversationId
      || !context.snapshotRefs.includes(snapshot.snapshotRef))) return fail('answerV3.snapshot', 'snapshot is outside the answer context');
  if (value.datasets instanceof Array && value.datasets.length && !snapshot) return fail('answerV3.snapshot', 'datasets require an as-of snapshot reference');
  const assumptions = array(value.assumptions, 0, 16, 'answerV3.assumptions', (item, path) => {
    const row = object(item, ['code', 'source', 'text'], [], path);
    return {
      code: choice(row.code, ['PERIOD', 'BASELINE', 'VALIDATION_MODE', 'UNIT', 'ENTITY'], `${path}.code`),
      source: choice(row.source, ['user', 'conversation', 'production_calendar', 'domain_profile', 'default'], `${path}.source`),
      text: text(row.text, `${path}.text`, SMART_ASSISTANT_LIMITS.maxLabelCharacters),
    };
  });
  const nextActions = array(value.nextActions, 0, 8, 'answerV3.nextActions', (item, path) => text(item, path, SMART_ASSISTANT_LIMITS.maxLabelCharacters));
  const checked = validateAnswerResponse({
    contractVersion: SMART_ASSISTANT_CONTRACT_VERSION, runId, conversationId,
    status: status === 'NO_QUERY' ? 'NEEDS_CLARIFICATION' : status,
    blocks: value.blocks, datasets: value.datasets, evidence: value.evidence, warnings: value.warnings,
  }, { allowEvidenceFreeRows: true });
  if (status === 'NO_QUERY' && (checked.datasets.length !== 0 || checked.evidence.length !== 0 || snapshot !== null)) {
    return fail('answerV3.status', 'no-query answers cannot contain QC data or a snapshot');
  }
  return freezeJson({ ...checked, contractVersion: v3, status, analysisContext: context, snapshot, assumptions, nextActions });
}

export type DecodedStoredAnswerV3 =
  | { contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V2; answer: AnswerResponse }
  | { contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V3; answer: AnswerResponseV3 };
export type DecodedStoredRequestV3 =
  | { contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V2; request: import('./contracts.ts').ChatRequest }
  | { contractVersion: typeof SMART_ASSISTANT_CONTRACT_VERSION_V3; request: ChatRequestV3 };

/** V2's unversioned request shape is recognized explicitly; unknown/mismatched versions never fall through to v3. */
export function decodeStoredChatRequestV3(input: unknown, storedVersion?: AssistantContractVersion): DecodedStoredRequestV3 {
  const hasVersion = input !== null && typeof input === 'object' && !Array.isArray(input) && Object.hasOwn(input, 'contractVersion');
  const declared = hasVersion ? dataProperty(input as object, 'contractVersion') : undefined;
  const version = declared === undefined ? storedVersion : choice(declared, VERSION_SET, 'storedRequest.contractVersion');
  if (storedVersion && version && storedVersion !== version) return fail('storedRequest.contractVersion', 'stored request version does not match its row');
  if (version === v3) return { contractVersion: v3, request: validateChatRequestV3(input) };
  const legacyInput = hasVersion ? (() => {
    const value = object(input, ['contractVersion', 'clientRequestId', 'conversationId', 'question', 'presentation', 'filters'], [], 'storedRequest');
    if (declared !== v2) return fail('storedRequest.contractVersion', 'unsupported stored request version');
    const { contractVersion: _version, ...request } = value;
    return request;
  })() : input;
  return { contractVersion: v2, request: validateChatRequest(legacyInput) };
}

/** A version column, when present, must agree with the payload. Unversioned legacy v2 answers require explicit row metadata. */
export function decodeStoredAnswerV3(input: unknown, storedVersion?: AssistantContractVersion): DecodedStoredAnswerV3 {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail('storedAnswer', 'expected answer object');
  const declared = dataProperty(input, 'contractVersion');
  if (declared === undefined && !storedVersion) return fail('storedAnswer.contractVersion', 'legacy answer version metadata is required');
  const version = declared === undefined ? storedVersion! : choice(declared, VERSION_SET, 'storedAnswer.contractVersion') as AssistantContractVersion;
  if (storedVersion && storedVersion !== version) return fail('storedAnswer.contractVersion', 'stored answer version does not match its row');
  if (version === v3) return { contractVersion: v3, answer: validateAnswerResponseV3(input) };
  const v2Input = declared === undefined ? { ...(snapshotJson(input) as Record<string, unknown>), contractVersion: v2 } : input;
  return { contractVersion: v2, answer: validateAnswerResponse(v2Input) };
}

/** Keep the old v2 hash material byte-for-byte compatible; v3 retry hashes are explicitly version namespaced. */
export function requestHashMaterialV3(input: unknown): unknown {
  const decoded = decodeStoredChatRequestV3(input);
  if (decoded.contractVersion === v2) {
    const request = snapshotJson(decoded.request);
    if (request.filters) {
      request.filters.sampleIds.sort();
      request.filters.parameterCodes.sort();
    }
    return freezeJson(request);
  }
  return freezeJson({ contractVersion: v3, request: snapshotJson(decoded.request) });
}

export type V3ClarificationCode = 'ENTITY' | 'PARAMETER' | 'PERIOD' | 'THRESHOLD' | 'UNIT' | 'BASELINE' | 'SCOPE';
export type V3DeniedCode = 'UNAUTHENTICATED' | 'PERMISSION_DENIED' | 'SCOPE_DENIED' | 'ACCOUNT_INACTIVE' | 'MANAGER_ONLY' | 'STATUS_UNVERIFIED';
export type ToolResultV3 =
  | { kind: 'DATA'; runId: string; conversationId: string; completeness: 'COMPLETE' | 'PARTIAL'; snapshot: RunSnapshotV3; datasets: readonly Dataset[]; evidence: readonly Evidence[]; warnings: readonly SmartAssistantError[] }
  | { kind: 'EMPTY'; runId: string; conversationId: string; reason: 'NO_MATCH' | 'NO_OBSERVATIONS'; snapshot: RunSnapshotV3; datasets: readonly Dataset[]; evidence: readonly Evidence[]; warnings: readonly SmartAssistantError[] }
  | { kind: 'NO_QUERY'; reason: 'GENERAL_QUESTION' | 'UNSUPPORTED_ANALYSIS' | 'INSUFFICIENT_CONTEXT' }
  | { kind: 'CLARIFICATION'; code: V3ClarificationCode; question: string; candidates: readonly string[] }
  | { kind: 'DENIED'; code: V3DeniedCode }
  | { kind: 'ERROR'; code: SmartAssistantErrorCode; retryable: boolean };

export function validateToolResultV3(input: unknown, binding: SnapshotBindingV3): ToolResultV3 {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return fail('toolResult', 'expected result object');
  const kind = dataProperty(input, 'kind');
  if (kind === 'DATA' || kind === 'EMPTY') {
    const keys = kind === 'DATA'
      ? ['kind', 'runId', 'conversationId', 'completeness', 'snapshot', 'datasets', 'evidence', 'warnings']
      : ['kind', 'runId', 'conversationId', 'reason', 'snapshot', 'datasets', 'evidence', 'warnings'];
    const value = object(input, keys, [], 'toolResult');
    const runId = text(value.runId, 'toolResult.runId', 36); const conversationId = text(value.conversationId, 'toolResult.conversationId', 36);
    if (runId !== binding.runId || conversationId !== binding.conversationId) return fail('toolResult', 'result is outside the bound run');
    const snapshot = validateRunSnapshotV3(value.snapshot, binding, 'toolResult.snapshot');
    if (!Array.isArray(value.datasets) || !Array.isArray(value.evidence) || !Array.isArray(value.warnings)) return fail('toolResult', 'datasets, evidence, and warnings must be arrays');
    const datasets = value.datasets as Dataset[]; const evidence = value.evidence as Evidence[]; const warnings = value.warnings as SmartAssistantError[];
    const status: Completeness = kind === 'EMPTY' ? 'EMPTY' : choice(value.completeness, ['COMPLETE', 'PARTIAL'], 'toolResult.completeness');
    if (kind === 'EMPTY' && (datasets.some(dataset => dataset.completeness !== 'EMPTY' || dataset.rows.length !== 0)
        || evidence.length !== 0)) return fail('toolResult', 'empty results cannot contain measured rows');
    if (kind === 'DATA' && (!datasets.length || datasets.every(dataset => dataset.completeness === 'EMPTY' || dataset.completeness === 'ERROR'))) {
      return fail('toolResult', 'data result requires at least one available dataset');
    }
    if (kind === 'DATA' && value.completeness === 'COMPLETE' && datasets.some(dataset => dataset.completeness === 'PARTIAL' || dataset.completeness === 'ERROR')) {
      return fail('toolResult.completeness', 'complete result cannot contain a partial or failed dataset');
    }
    const normalized = validateAnswerResponse({ contractVersion: SMART_ASSISTANT_CONTRACT_VERSION, runId, conversationId,
      status, blocks: [], datasets, evidence, warnings }, { allowEvidenceFreeRows: true });
    const digestIds = new Set(snapshot.datasetDigests.map(item => item.datasetId));
    if (normalized.datasets.some(dataset => !digestIds.has(dataset.id)) || normalized.datasets.length !== digestIds.size) {
      return fail('toolResult.snapshot.datasetDigests', 'snapshot must bind exactly the returned datasets');
    }
    if (kind === 'EMPTY') return freezeJson({ kind, runId, conversationId,
      reason: choice(value.reason, ['NO_MATCH', 'NO_OBSERVATIONS'], 'toolResult.reason'), snapshot,
      datasets: normalized.datasets, evidence: normalized.evidence, warnings: normalized.warnings });
    return freezeJson({ kind, runId, conversationId, completeness: status as 'COMPLETE' | 'PARTIAL', snapshot,
      datasets: normalized.datasets, evidence: normalized.evidence, warnings: normalized.warnings });
  }
  if (kind === 'NO_QUERY') {
    const value = object(input, ['kind', 'reason'], [], 'toolResult');
    return { kind, reason: choice(value.reason, ['GENERAL_QUESTION', 'UNSUPPORTED_ANALYSIS', 'INSUFFICIENT_CONTEXT'], 'toolResult.reason') };
  }
  if (kind === 'CLARIFICATION') {
    const value = object(input, ['kind', 'code', 'question', 'candidates'], [], 'toolResult');
    return freezeJson({ kind, code: choice(value.code, ['ENTITY', 'PARAMETER', 'PERIOD', 'THRESHOLD', 'UNIT', 'BASELINE', 'SCOPE'], 'toolResult.code'),
      question: text(value.question, 'toolResult.question', SMART_ASSISTANT_LIMITS.maxTextCharacters),
      candidates: array(value.candidates, 0, 8, 'toolResult.candidates', (item, path) => text(item, path, SMART_ASSISTANT_LIMITS.maxLabelCharacters)) });
  }
  if (kind === 'DENIED') {
    const value = object(input, ['kind', 'code'], [], 'toolResult');
    return { kind, code: choice(value.code, ['UNAUTHENTICATED', 'PERMISSION_DENIED', 'SCOPE_DENIED', 'ACCOUNT_INACTIVE', 'MANAGER_ONLY', 'STATUS_UNVERIFIED'], 'toolResult.code') };
  }
  if (kind === 'ERROR') {
    const value = object(input, ['kind', 'code', 'retryable'], [], 'toolResult');
    if (typeof value.retryable !== 'boolean') return fail('toolResult.retryable', 'expected boolean');
    const codes: readonly SmartAssistantErrorCode[] = [
      'UNAUTHENTICATED', 'MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'STATUS_UNVERIFIED', 'PERMISSION_DENIED', 'SCOPE_DENIED',
      'SOURCE_NOT_ENABLED', 'INVALID_QUERY', 'NEEDS_CLARIFICATION', 'PROVIDER_NOT_CONFIGURED', 'UNSUPPORTED_MODEL',
      'RATE_LIMITED', 'BUDGET_EXCEEDED', 'QUERY_TIMEOUT', 'PROVIDER_TIMEOUT', 'INVALID_MODEL_OUTPUT', 'PARTIAL_DATA',
      'VALIDATION_FILTERED', 'PROVISIONAL_DATA', 'NO_VALID_VALUES', 'HISTORY_SAVE_FAILED', 'CONFIG_CONFLICT',
      'REQUEST_CONFLICT', 'REQUEST_CANCELLED',
    ];
    const code = choice(value.code, codes, 'toolResult.code');
    if (['UNAUTHENTICATED', 'MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'STATUS_UNVERIFIED', 'PERMISSION_DENIED', 'SCOPE_DENIED', 'NEEDS_CLARIFICATION'].includes(code)) {
      return fail('toolResult.code', 'use the dedicated denial or clarification result variant');
    }
    return { kind, code, retryable: value.retryable };
  }
  return fail('toolResult.kind', 'unsupported tool result variant');
}
