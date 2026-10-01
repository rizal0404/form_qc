function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Runtime checks shared by emitted Node code and the native Deno source import. */
export function assertPortableCore(core) {
  assert(Object.keys(core).length > 0, 'Core index must export a public contract.');
  assert(core.SMART_ASSISTANT_CORE_VERSION === '0.1.0-sa101', 'Unexpected core artifact version.');
  assert(typeof core.normalizeSmartAssistantScope === 'function',
    'Compiled core must export the scope normalizer.');
  const valid = core.normalizeSmartAssistantScope({
    permissions: { scope: { plants: ['plant-1'] } },
  });
  assert(valid.ok === true && valid.scope.plants?.[0] === 'plant-1',
    'Runtime scoped authorization fixture failed.');
  const missing = core.normalizeSmartAssistantScope({});
  assert(missing.ok === false, 'Runtime scope must deny missing authorization.');
  const request = core.validateChatRequest({
    clientRequestId: '11111111-1111-4111-8111-111111111111',
    conversationId: null,
    question: 'Ringkas data QC',
    presentation: 'auto',
    filters: null,
  });
  assert(request.question === 'Ringkas data QC', 'Runtime request contract fixture failed.');
  assert(core.classifyQcRecord({ status: 'completed', validation_status: 'validated' }).included === true,
    'Runtime QC validation policy fixture failed.');
  assert(core.getMvpToolDefinition('get_qc_summary').operation === 'READ',
    'Runtime catalog must expose only read operations.');
  assert(core.validateConfig(core.DEFAULT_SMART_ASSISTANT_CONFIG).enabled === false,
    'Runtime configuration must default to disabled.');
  let executionDenied = false;
  try { core.resolveEnabledTool('get_qc_summary'); } catch { executionDenied = true; }
  assert(executionDenied, 'SA-101 catalog must not activate a tool executor.');
  return { publicExports: Object.keys(core).length, scopedFixture: 'PASS', missingScope: 'PASS',
    requestContract: 'PASS', qcPolicy: 'PASS', readCatalog: 'PASS', defaultDisabled: 'PASS', executorAbsent: 'PASS' };
}
