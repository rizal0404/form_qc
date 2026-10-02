import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SMART_ASSISTANT_CONFIG, SMART_ASSISTANT_CONTRACT_VERSION, SMART_ASSISTANT_LIMITS,
} from '../../shared/smartAssistant/contracts.ts';
import type { AnswerResponse, ChartSpec, ChatRequest } from '../../shared/smartAssistant/contracts.ts';
import {
  ContractValidationError, validateAnswerResponse, validateChatRequest, validateConfig,
  validateEvidencePageRequest, validateNullableFiniteNumber, validateResolvedFilters, validateToolCall,
} from '../../shared/smartAssistant/validation.ts';

const SAMPLE = '11111111-1111-4111-8111-111111111111';
const RUN = '22222222-2222-4222-8222-222222222222';
const CONVERSATION = '33333333-3333-4333-8333-333333333333';
const filters = () => ({
  sampleIds: [SAMPLE], dateFrom: '2026-09-01', dateTo: '2026-09-02',
  parameterCodes: ['SO3'], sourceField: 'values' as const, validationMode: 'confirmed_only' as const,
});
const request = (): ChatRequest => ({
  clientRequestId: RUN, conversationId: null, question: 'Ringkas nilai QC',
  presentation: 'auto', filters: filters(),
});
const chart = (): ChartSpec => ({
  kind: 'line', datasetId: 'qc', xColumnId: 'date', yColumnIds: ['SO3'], zColumnId: null, title: 'Tren hasil QC',
});
const answer = (): AnswerResponse => ({
  contractVersion: SMART_ASSISTANT_CONTRACT_VERSION, runId: RUN, conversationId: CONVERSATION,
  status: 'COMPLETE',
  blocks: [
    { type: 'text', segments: [
      { type: 'literal', text: 'Nilai observasi adalah ' },
      { type: 'value', reference: { datasetId: 'qc', rowId: 'zero', columnId: 'SO3' } },
    ] },
    { type: 'table', datasetId: 'qc', columnIds: ['date', 'SO3'] },
    { type: 'chart', spec: chart() },
    { type: 'image', mimeType: 'image/png', spec: chart(), artifactId: null,
      alt: 'Grafik tren hasil QC', caption: 'Visualisasi dari data observasi' },
  ],
  datasets: [{
    id: 'qc', label: 'Observasi QC', grain: 'observation', filters: filters(),
    timezone: 'Asia/Makassar', dayChangeoverTime: '00:00',
    columns: [
      { id: 'date', label: 'Tanggal produksi', valueType: 'date', role: 'dimension', unit: null },
      { id: 'SO3', label: 'SO3', valueType: 'number', role: 'measure', unit: '%' },
    ],
    rows: [
      { id: 'zero', values: { date: '2026-09-01', SO3: 0 }, evidenceIds: ['e_zero'] },
      { id: 'missing', values: { date: '2026-09-02', SO3: null }, evidenceIds: ['e_missing'] },
    ],
    counts: { total: 2, valid: 1, missing: 1, invalid: 0, excluded: 0, provisional: 0 }, completeness: 'COMPLETE',
    display: { truncated: false, reason: null }, evidenceIds: ['e_zero', 'e_missing'],
    evidencePage: { totalCount: 2, nextCursor: null },
    provenance: {
      sourceIds: ['analysis_records'], methodVersion: 'raw-observation-v1',
      validationPolicyVersion: 'SA_QC_CONFIRMED_V1', targetVersion: null, mappingVersion: null,
      queriedAt: '2026-10-02T02:00:00.000Z', sourceUpdatedAt: '2026-09-02T02:00:00.000Z',
      sourceImportedAt: null,
    },
  }],
  evidence: ['e_zero', 'e_missing'].map((id, index) => ({
    id, sourceId: 'analysis_records', sourceRecordId: index === 0 ? SAMPLE : CONVERSATION,
    sampleId: SAMPLE, productionDate: index === 0 ? '2026-09-01' : '2026-09-02',
    sourceField: 'values', parameterCode: 'SO3', observedValue: index === 0 ? 0 : null,
    observedAt: null, sourceUpdatedAt: '2026-09-02T02:00:00.000Z', sourceImportedAt: null,
  })),
  warnings: [],
});

test('four answer formats preserve finite zero, missing null, units, grain and source provenance', () => {
  const checked = validateAnswerResponse(answer());
  assert.equal(checked.datasets[0].rows[0].values.SO3, 0);
  assert.equal(checked.datasets[0].rows[1].values.SO3, null);
  assert.equal(checked.evidence[0].observedValue, 0);
  assert.deepEqual(checked.datasets[0].counts, { total: 2, valid: 1, missing: 1, invalid: 0, excluded: 0, provisional: 0 });
  assert.notEqual(checked.datasets[0].provenance.queriedAt, checked.datasets[0].provenance.sourceUpdatedAt);
  assert.deepEqual(checked.blocks.map(block => block.type), ['text', 'table', 'chart', 'image']);
});

test('numeric boundary accepts true zero and negative finite values without coercing missing or invalid', () => {
  assert.equal(validateNullableFiniteNumber(0), 0);
  assert.equal(validateNullableFiniteNumber(-0.25), -0.25);
  assert.equal(validateNullableFiniteNumber(null), null);
  for (const invalid of ['', '0', undefined, true, NaN, Infinity, -Infinity]) {
    assert.throws(() => validateNullableFiniteNumber(invalid), ContractValidationError);
  }
});

test('request rejects forged authorization fields, HTML, URL-bearing instructions and excessive prompts', () => {
  assert.deepEqual(validateChatRequest(request()), request());
  for (const extra of [{ role: 'manager' }, { sql: 'SELECT * FROM analysis_records' }, { apiKey: 'fake' }]) {
    assert.throws(() => validateChatRequest({ ...request(), ...extra }), /unknown fields/u);
  }
  for (const question of ['<img src=x onerror=alert(1)>', 'https://untrusted.example/', 'javascript:alert(1)', 'x'.repeat(4_001)]) {
    assert.throws(() => validateChatRequest({ ...request(), question }), ContractValidationError);
  }
  assert.throws(() => validateChatRequest({ ...request(), clientRequestId: 'not-a-uuid' }), /UUID/u);
  assert.throws(() => validateChatRequest(JSON.parse('{"__proto__":{},"question":"x"}')), /unknown fields/u);
});

test('date, namespace and range boundaries reject impossible dates, empty scope and inclusive overflow', () => {
  for (const override of [
    { dateFrom: '2026-02-30' }, { dateTo: '2026-08-31' }, { dateFrom: '2026-01-01', dateTo: '2026-04-01' },
    { sampleIds: [] }, { sampleIds: [SAMPLE, SAMPLE] }, { parameterCodes: [] }, { sourceField: 'all' },
    { validationMode: 'everything' },
  ]) assert.throws(() => validateResolvedFilters({ ...filters(), ...override }), ContractValidationError);
  assert.equal(validateResolvedFilters({ ...filters(), dateFrom: '2026-01-01', dateTo: '2026-03-31' }).dateTo, '2026-03-31');
});

test('tool requests permit only strict MVP argument contracts and never arbitrary SQL, RPC, or extensions', () => {
  const call = { id: 'call_a', name: 'get_qc_summary', arguments: { filters: filters(), grain: 'daily' } };
  assert.deepEqual(validateToolCall(call), call);
  for (const name of ['execute_sql', 'saveTargets', 'get_psd_summary', 'calculate']) {
    assert.throws(() => validateToolCall({ ...call, name }), /disabled|unregistered/u);
  }
  assert.throws(() => validateToolCall({ ...call, arguments: { ...call.arguments, sql: 'SELECT 1' } }), /unknown fields/u);
  assert.throws(() => validateToolCall({ ...call, arguments: { ...call.arguments, grain: 'custom_sql_bucket' } }), /unsupported/u);
});

test('every reference is bound to actual dataset, row, column, source and selected sample', () => {
  const missingRow = answer();
  missingRow.blocks = [{ type: 'text', segments: [{ type: 'value', reference: { datasetId: 'qc', rowId: 'invented', columnId: 'SO3' } }] }];
  assert.throws(() => validateAnswerResponse(missingRow), /outside trusted dataset/u);
  const missingColumn = answer();
  missingColumn.blocks = [{ type: 'table', datasetId: 'qc', columnIds: ['hidden'] }];
  assert.throws(() => validateAnswerResponse(missingColumn), /outside dataset/u);
  const otherScope = answer();
  otherScope.evidence[0].sampleId = RUN;
  assert.throws(() => validateAnswerResponse(otherScope), /selected samples/u);
  const wrongNamespace = answer();
  wrongNamespace.evidence[0].sourceField = 'production_values';
  assert.throws(() => validateAnswerResponse(wrongNamespace), /namespace/u);
  const wrongSource = answer();
  wrongSource.evidence[0].sourceId = 'quality_targets';
  assert.throws(() => validateAnswerResponse(wrongSource), /dataset sources/u);
});

test('malformed scalar values, unmapped fields and unbacked numeric prose cannot enter answer blocks', () => {
  for (const invalid of ['0', NaN, Infinity, undefined]) {
    const response = answer();
    response.datasets[0].rows[0].values.SO3 = invalid as number;
    assert.throws(() => validateAnswerResponse(response), ContractValidationError);
  }
  const numericProse = answer();
  numericProse.blocks = [{ type: 'text', segments: [{ type: 'literal', text: 'Rata-rata adalah 90.' }] }];
  assert.throws(() => validateAnswerResponse(numericProse), /dataset references/u);
  const extraCell = answer();
  extraCell.datasets[0].rows[0].values.secret = 'private';
  assert.throws(() => validateAnswerResponse(extraCell), /unknown fields/u);
});

test('chart options, executable formatters, external image sources and unsupported chart kinds are rejected', () => {
  const response = answer();
  response.blocks = [{ type: 'chart', spec: { ...chart(), formatter: () => 'unsafe' } } as never];
  assert.throws(() => validateAnswerResponse(response), /unknown fields/u);
  response.blocks = [{ type: 'chart', spec: { ...chart(), kind: 'custom' } } as never];
  assert.throws(() => validateAnswerResponse(response), /unsupported/u);
  response.blocks = [{ type: 'image', mimeType: 'image/png', spec: chart(), artifactId: 'https://untrusted.example/a.png', alt: 'Plot', caption: 'Plot' }];
  assert.throws(() => validateAnswerResponse(response), /local identifier/u);
  response.blocks = [{ type: 'chart', spec: { ...chart(), kind: 'scatter' } }];
  assert.throws(() => validateAnswerResponse(response), /numeric X/u);
});

test('population and evidence counts reconcile without pretending downsampled display is the population', () => {
  const response = answer();
  response.datasets[0].counts = { total: 1_000, valid: 800, missing: 100, invalid: 0, excluded: 100, provisional: 0 };
  response.datasets[0].display = { truncated: true, reason: 'DOWNSAMPLED' };
  response.datasets[0].evidencePage = { totalCount: 1_000, nextCursor: 'page_2' };
  assert.equal(validateAnswerResponse(response).datasets[0].counts!.total, 1_000);
  response.datasets[0].counts.excluded = 99;
  assert.throws(() => validateAnswerResponse(response), /counts do not reconcile/u);
  response.datasets[0].counts.excluded = 100;
  response.datasets[0].counts.invalid = 1;
  assert.throws(() => validateAnswerResponse(response), /counts do not reconcile/u);
  response.datasets[0].counts.invalid = 0;
  response.datasets[0].counts.provisional = 901;
  assert.throws(() => validateAnswerResponse(response), /provisional count exceeds/u);
  response.datasets[0].counts.provisional = 0;
  response.datasets[0].evidencePage.nextCursor = null;
  assert.throws(() => validateAnswerResponse(response), /pagination does not reconcile/u);
});

test('partial/error/empty states preserve unknowns rather than turn query failures into zero success', () => {
  const partial = answer();
  partial.status = 'PARTIAL'; partial.datasets[0].completeness = 'PARTIAL'; partial.datasets[0].counts = null;
  assert.throws(() => validateAnswerResponse(partial), /explicit warning/u);
  partial.warnings = [{ code: 'PARTIAL_DATA', message: 'Sebagian sumber belum tersedia', retryable: true }];
  assert.equal(validateAnswerResponse(partial).datasets[0].counts, null);
  const failed = answer();
  failed.status = 'ERROR'; failed.blocks = []; failed.evidence = [];
  failed.warnings = [{ code: 'QUERY_TIMEOUT', message: 'Query melewati batas waktu', retryable: true }];
  Object.assign(failed.datasets[0], { completeness: 'ERROR', rows: [], evidenceIds: [], evidencePage: { totalCount: 0, nextCursor: null }, counts: null });
  assert.equal(validateAnswerResponse(failed).status, 'ERROR');
  failed.datasets[0].counts = { total: 0, valid: 0, missing: 0, invalid: 0, excluded: 0, provisional: 0 };
  assert.throws(() => validateAnswerResponse(failed), /failed query/u);
  const empty = answer();
  empty.status = 'EMPTY'; empty.blocks = []; empty.evidence = [];
  Object.assign(empty.datasets[0], { completeness: 'EMPTY', rows: [], evidenceIds: [], evidencePage: { totalCount: 0, nextCursor: null }, counts: { total: 0, valid: 0, missing: 0, invalid: 0, excluded: 0, provisional: 0 } });
  assert.equal(validateAnswerResponse(empty).status, 'EMPTY');
});

test('duplicates, oversized datasets, invalid timezone and forged freshness are rejected', () => {
  const response = answer();
  response.datasets[0].rows.push(response.datasets[0].rows[0]);
  assert.throws(() => validateAnswerResponse(response), /duplicate row/u);
  const invalidTimezone = answer(); invalidTimezone.datasets[0].timezone = 'Mars/Olympus';
  assert.throws(() => validateAnswerResponse(invalidTimezone), /IANA/u);
  const futureSource = answer(); futureSource.datasets[0].provenance.sourceUpdatedAt = '2027-01-01T00:00:00.000Z';
  assert.throws(() => validateAnswerResponse(futureSource), /future/u);
  const excessive = answer();
  excessive.datasets[0].rows = Array.from({ length: SMART_ASSISTANT_LIMITS.maxResultRows + 1 }, () => response.datasets[0].rows[0]);
  assert.throws(() => validateAnswerResponse(excessive), /array outside server limits/u);
});

test('config is off by default, rejects credentials and unverified models, and obeys server ceilings', () => {
  assert.equal(validateConfig(DEFAULT_SMART_ASSISTANT_CONFIG).enabled, false);
  assert.equal(DEFAULT_SMART_ASSISTANT_CONFIG.modelId, null);
  assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG, enabled: true }), /verified model/u);
  assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG, apiKey: 'secret' }), /unknown fields/u);
  assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG, modelId: 'latest' }), /registry/u);
  const enabled = { ...DEFAULT_SMART_ASSISTANT_CONFIG, enabled: true, provider: 'gemini', modelId: 'tested-model' };
  assert.equal(validateConfig(enabled, [{ provider: 'gemini', modelId: 'tested-model' }]).provider, 'gemini');
  for (const field of ['maxToolCalls', 'maxDateRangeDays', 'maxResultRows', 'queryTimeoutMs'] as const) {
    assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG,
      limits: { ...DEFAULT_SMART_ASSISTANT_CONFIG.limits, [field]: SMART_ASSISTANT_LIMITS[field] + 1 } }), ContractValidationError);
  }
});

test('evidence pagination is bounded and cannot be changed into a URL or alternate run identity', () => {
  assert.equal(validateEvidencePageRequest({ runId: RUN, cursor: null, pageSize: 20 }).pageSize, 20);
  for (const override of [{ pageSize: 201 }, { cursor: 'https://attacker.example' }, { runId: 'wrong' }, { ownerUserId: SAMPLE }]) {
    assert.throws(() => validateEvidencePageRequest({ runId: RUN, cursor: null, pageSize: 20, ...override }), ContractValidationError);
  }
});

test('evidence production dates remain within the inclusive resolved period', () => {
  for (const productionDate of ['2026-08-31', '2026-09-03']) {
    const response = answer();
    response.evidence[0].productionDate = productionDate;
    assert.throws(() => validateAnswerResponse(response), /outside dataset filter/u);
  }
  assert.equal(validateAnswerResponse(answer()).evidence[1].productionDate, '2026-09-02');
});

test('config caps rate and token budgets and accepts exact namespaced verified models', () => {
  for (const [field, maximum] of [
    ['requestsPerMinute', SMART_ASSISTANT_LIMITS.maxRequestsPerMinute],
    ['dailyTokenBudget', SMART_ASSISTANT_LIMITS.maxDailyTokenBudget],
  ] as const) {
    for (const value of [0, maximum + 1, Infinity, NaN]) {
      assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG,
        limits: { ...DEFAULT_SMART_ASSISTANT_CONFIG.limits, [field]: value } }), ContractValidationError);
    }
  }
  const modelId = 'models/verified-fixture-model';
  assert.equal(validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG, provider: 'gemini', modelId },
    [{ provider: 'gemini', modelId }]).modelId, modelId);
  assert.throws(() => validateConfig({ ...DEFAULT_SMART_ASSISTANT_CONFIG, modelId: 'x'.repeat(129) },
    [{ provider: 'openai', modelId: 'x'.repeat(129) }]), /invalid model identifier/u);
});

test('input accessors cannot execute while validating a trusted JSON boundary', () => {
  let executed = false;
  const malicious = { ...request() };
  Object.defineProperty(malicious, 'question', { get: () => { executed = true; return 'Forged'; }, enumerable: true });
  assert.throws(() => validateChatRequest(malicious), /required data field/u);
  assert.equal(executed, false);
});
