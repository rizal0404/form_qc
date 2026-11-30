import type { ProviderId, ReadToolCall } from './contracts.ts';
import type { CompatibleProviderId, LlmMessage, LlmProviderAdapter, LlmProviderState, LlmTurnRequest, LlmTurnResult } from './providers.ts';
import { isSupportedModelIdentifier } from './providers.ts';
import { ContractValidationError, validateToolCall } from './validation.ts';
import { canonicalJson, freezeJson, snapshotJson } from './jsonSafety.ts';

type Json = Record<string, unknown>;
const PROVIDER_FAILURE_REASONS = ['REQUEST_CONTRACT', 'REPLAY_MISMATCH', 'RESPONSE_SHAPE', 'ARRAY_SHAPE',
  'USAGE_INVALID', 'ANSWER_JSON', 'TOOL_ARGUMENT_JSON', 'TOOL_CONTRACT', 'TOOL_NOT_OFFERED',
  'RESPONSE_ERROR', 'CHOICE_COUNT', 'FINISH_REASON', 'MESSAGE_ROLE', 'LEGACY_CALL', 'TOOL_TYPE',
  'FINAL_TOOL_CALL', 'REFUSAL_TOOL_CALL', 'TOOL_FINISH_MISMATCH', 'DUPLICATE_CALL', 'CONTENT_TYPE',
  'RESPONSE_PROCESSING', 'TRANSPORT_FAILURE', 'REQUEST_BODY_LIMIT', 'HTTP_STATUS', 'HTTP_CONTENT_TYPE',
  'HTTP_BODY_INVALID', 'TRANSPORT_TIMEOUT', 'TRANSPORT_CANCELLED', 'CONNECTION_CONFIG'] as const;
export type ProviderFailureReason = typeof PROVIDER_FAILURE_REASONS[number];
const TOOL_CONTRACT_FIELDS = ['CALL_SHAPE', 'CALL_ID', 'TOOL_NAME', 'ARGUMENT_SHAPE', 'FILTER_SHAPE',
  'SAMPLE_IDS', 'DATE_FROM', 'DATE_TO', 'DATE_RANGE', 'PARAMETER_CODES', 'SOURCE_FIELD', 'VALIDATION_MODE',
  'GRAIN', 'LIMIT', 'RUN_ID', 'CURSOR', 'PAGE_SIZE', 'OTHER'] as const;
const TOOL_CONTRACT_RULES = ['SHAPE', 'UNKNOWN_FIELDS', 'REQUIRED_FIELD', 'IDENTIFIER', 'UUID',
  'CALENDAR_DATE', 'DATE_RANGE', 'ENUM', 'INTEGER_LIMIT', 'ARRAY_LIMIT', 'DUPLICATE', 'TEXT', 'DISABLED_TOOL', 'OTHER'] as const;
type ToolContractField = typeof TOOL_CONTRACT_FIELDS[number];
type ToolContractRule = typeof TOOL_CONTRACT_RULES[number];
export interface ProviderFailureDiagnostic {
  stage: 'request' | 'transport' | 'response'; reason: ProviderFailureReason;
  httpStatus: number | null;
  finishReason: 'stop' | 'tool_calls' | 'length' | 'content_filter' | 'function_call' | 'other' | 'missing' | null;
  toolContractField?: ToolContractField | null; toolContractRule?: ToolContractRule | null;
  nativeCallIdLength?: number | null;
}
export class ProviderRuntimeError extends Error {
  readonly diagnostic: Readonly<ProviderFailureDiagnostic> | null;
  constructor(readonly code: 'INVALID_MODEL_OUTPUT' | 'PROVIDER_NOT_CONFIGURED' | 'PROVIDER_TIMEOUT' | 'RATE_LIMITED' | 'REQUEST_CANCELLED',
    diagnostic: ProviderFailureDiagnostic | null = null) {
    super(code); this.name = 'ProviderRuntimeError';
    this.diagnostic = diagnostic && ['request', 'transport', 'response'].includes(diagnostic.stage)
      && PROVIDER_FAILURE_REASONS.includes(diagnostic.reason) ? Object.freeze({
        stage: diagnostic.stage, reason: diagnostic.reason,
        httpStatus: Number.isInteger(diagnostic.httpStatus) && diagnostic.httpStatus! >= 100 && diagnostic.httpStatus! <= 599 ? diagnostic.httpStatus : null,
        finishReason: diagnostic.finishReason !== null && ['stop', 'tool_calls', 'length', 'content_filter', 'function_call', 'other', 'missing'].includes(diagnostic.finishReason)
          ? diagnostic.finishReason : null,
        toolContractField: diagnostic.toolContractField && TOOL_CONTRACT_FIELDS.includes(diagnostic.toolContractField) ? diagnostic.toolContractField : null,
        toolContractRule: diagnostic.toolContractRule && TOOL_CONTRACT_RULES.includes(diagnostic.toolContractRule) ? diagnostic.toolContractRule : null,
        nativeCallIdLength: diagnostic.reason === 'TOOL_CONTRACT' && Number.isInteger(diagnostic.nativeCallIdLength)
          && diagnostic.nativeCallIdLength! >= 0 && diagnostic.nativeCallIdLength! <= 2048 ? diagnostic.nativeCallIdLength : null,
      }) : null;
  }
}
/** The future server wrapper owns the fixed endpoint, HTTP limits and secret. No URL/key comes from the model. */
export type ProviderTransport = (request: {
  provider: ProviderId; operation: 'responses' | 'generateContent' | 'chatCompletions'; modelId: string; body: Json;
}, signal: AbortSignal) => Promise<unknown>;

interface Replay {
  runId: string; modelId: string; instructions: string; schemas: string;
  messages: readonly LlmMessage[]; native: unknown[]; pending: readonly ReadToolCall[]; step: number;
}
const invalid = (reason: ProviderFailureReason = 'RESPONSE_SHAPE', detail: Partial<ProviderFailureDiagnostic> = {}): never => {
  throw new ProviderRuntimeError('INVALID_MODEL_OUTPUT', { stage: 'response', httpStatus: null, finishReason: null, ...detail, reason });
};
const obj = (value: unknown): Json => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Json : invalid();
const list = (value: unknown, maximum = 100): unknown[] => Array.isArray(value) && value.length <= maximum ? value : invalid('ARRAY_SHAPE');
const token = (value: unknown): number | null => value === undefined || value === null ? null
  : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : invalid('USAGE_INVALID');
const parse = (value: unknown, maximum = 32_000, reason: ProviderFailureReason = 'ANSWER_JSON'): unknown => {
  if (typeof value !== 'string' || value.length > maximum) return invalid(reason);
  try { return snapshotJson(JSON.parse(value), maximum); } catch { return invalid(reason); }
};

function call(input: unknown, request: LlmTurnRequest): ReadToolCall {
  try {
    const checked = validateToolCall(input);
    if (!request.tools.some(tool => tool.name === checked.name)) return invalid('TOOL_NOT_OFFERED');
    return checked;
  } catch (error) {
    if (error instanceof ProviderRuntimeError) throw error;
    let toolContractField: ToolContractField = 'OTHER'; let toolContractRule: ToolContractRule = 'OTHER';
    if (error instanceof ContractValidationError) {
      const path = error.path;
      toolContractField = path === 'toolCall' ? 'CALL_SHAPE' : path === 'toolCall.id' ? 'CALL_ID'
        : path === 'toolCall.name' ? 'TOOL_NAME' : path === 'toolCall.arguments' ? 'ARGUMENT_SHAPE'
          : path === 'filters' ? 'FILTER_SHAPE' : /(?:^|\.)sampleIds(?:\[|$)/u.test(path) ? 'SAMPLE_IDS'
            : path.endsWith('.dateFrom') ? 'DATE_FROM' : path.endsWith('.dateTo') ? 'DATE_TO'
              : /(?:^|\.)parameterCodes(?:\[|$)/u.test(path) ? 'PARAMETER_CODES'
                : path.endsWith('.sourceField') ? 'SOURCE_FIELD' : path.endsWith('.validationMode') ? 'VALIDATION_MODE'
                  : path.endsWith('.grain') ? 'GRAIN' : path.endsWith('.limit') ? 'LIMIT'
                    : path.endsWith('.runId') ? 'RUN_ID' : path.endsWith('.cursor') ? 'CURSOR'
                      : path.endsWith('.pageSize') ? 'PAGE_SIZE' : 'OTHER';
      const isReason = (text: string) => error.message === `${path}: ${text}`;
      toolContractRule = isReason('unknown fields are not permitted') ? 'UNKNOWN_FIELDS'
        : isReason('required data field') || isReason('required array data') ? 'REQUIRED_FIELD'
          : isReason('expected a bounded local identifier') ? 'IDENTIFIER' : isReason('expected a UUID') ? 'UUID'
            : isReason('expected calendar date') || isReason('invalid calendar date') ? 'CALENDAR_DATE'
              : isReason('invalid or excessive date range') ? 'DATE_RANGE'
                : isReason('unsupported value') ? 'ENUM' : isReason('integer outside server limits') ? 'INTEGER_LIMIT'
                  : isReason('array outside server limits') ? 'ARRAY_LIMIT'
                    : isReason('duplicate values are not permitted') ? 'DUPLICATE'
                      : isReason('expected a plain object') || isReason('invalid object prototype') || isReason('invalid array shape') ? 'SHAPE'
                        : isReason('unregistered or disabled extension tool') ? 'DISABLED_TOOL'
                          : isReason('expected bounded nonblank text') ? 'TEXT' : 'OTHER';
      if (toolContractRule === 'DATE_RANGE') toolContractField = 'DATE_RANGE';
    }
    const id = input && typeof input === 'object' ? Object.getOwnPropertyDescriptor(input, 'id')?.value : null;
    return invalid('TOOL_CONTRACT', { toolContractField, toolContractRule, nativeCallIdLength: typeof id === 'string' ? id.length : null });
  }
}

function initialMessages(messages: readonly LlmMessage[], provider: ProviderId): unknown[] {
  // Normalized conversation memory is added by SA-302. Opaque state is local to one run.
  if (messages.length !== 1 || messages[0].role !== 'user') return invalid();
  return [provider !== 'gemini' ? { role: 'user', content: messages[0].content }
    : { role: 'user', parts: [{ text: messages[0].content }] }];
}

function continuation(previous: Replay, request: LlmTurnRequest, provider: ProviderId): unknown[] {
  if (previous.runId !== request.runId || previous.modelId !== request.modelId
      || previous.instructions !== request.systemInstructions
      || previous.schemas !== canonicalJson({ tools: request.tools, answer: request.answerSchema })
      || canonicalJson(request.messages.slice(0, previous.messages.length)) !== canonicalJson(previous.messages)) return invalid('REPLAY_MISMATCH', { stage: 'request' });
  const suffix = request.messages.slice(previous.messages.length);
  if (previous.pending.length === 0) {
    if (suffix.length !== 0) return invalid();
    return snapshotJson(previous.native);
  }
  const assistant = suffix[0];
  if (suffix.length !== previous.pending.length + 1 || assistant?.role !== 'assistant'
      || assistant.content !== null || canonicalJson(assistant.toolCalls) !== canonicalJson(previous.pending)) return invalid();
  const parts: unknown[] = [];
  const seen = new Set<string>();
  for (const message of suffix.slice(1)) {
    if (message.role !== 'tool' || seen.has(message.toolCallId)) return invalid();
    const pending = previous.pending.find(entry => entry.id === message.toolCallId && entry.name === message.toolName);
    if (!pending) return invalid();
    seen.add(message.toolCallId);
    parts.push(provider === 'openai'
      ? { type: 'function_call_output', call_id: pending.id, output: JSON.stringify(message.result) }
      : provider !== 'gemini' ? { role: 'tool', tool_call_id: pending.id, content: JSON.stringify(message.result) }
      : { functionResponse: { name: pending.name,
        // Gemini may omit call IDs. Generated local IDs must never be sent as provider IDs.
        ...(pending.id.startsWith('gemini_local_') ? {} : { id: pending.id }), response: obj(message.result) } });
  }
  return [...snapshotJson(previous.native), ...(provider !== 'gemini' ? parts : [{ role: 'user', parts }])];
}

function parseChatCompletion(raw: unknown, request: LlmTurnRequest, final: boolean) {
  const response = obj(raw);
  if (response.error !== undefined) return invalid('RESPONSE_ERROR');
  const choices = list(response.choices, 1);
  if (choices.length !== 1) return invalid('CHOICE_COUNT');
  const choice = obj(choices[0]);
  const finishReason = choice.finish_reason === undefined || choice.finish_reason === null ? 'missing'
    : ['stop', 'tool_calls', 'length', 'content_filter', 'function_call'].includes(String(choice.finish_reason))
      ? choice.finish_reason as ProviderFailureDiagnostic['finishReason'] : 'other';
  if (!['stop', 'tool_calls'].includes(String(choice.finish_reason))) return invalid('FINISH_REASON', { finishReason });
  const message = obj(choice.message);
  if (message.role !== 'assistant') return invalid('MESSAGE_ROLE');
  if (message.function_call !== undefined) return invalid('LEGACY_CALL');
  const refused = typeof message.refusal === 'string' && message.refusal.length > 0;
  const nativeCalls = message.tool_calls === undefined ? [] : list(message.tool_calls, 4);
  const calls = nativeCalls.map(input => {
    const item = obj(input); const fn = obj(item.function);
    if (item.type !== 'function') return invalid('TOOL_TYPE');
    return call({ id: item.id, name: fn.name, arguments: parse(fn.arguments, 16_000, 'TOOL_ARGUMENT_JSON') }, request);
  });
  if (final && calls.length > 0) return invalid('FINAL_TOOL_CALL');
  if (refused && calls.length > 0) return invalid('REFUSAL_TOOL_CALL');
  if ((choice.finish_reason === 'tool_calls') !== (calls.length > 0)) return invalid('TOOL_FINISH_MISMATCH', { finishReason });
  if (new Set(calls.map(entry => entry.id)).size !== calls.length) return invalid('DUPLICATE_CALL');
  if (message.content !== null && message.content !== undefined && typeof message.content !== 'string') return invalid('CONTENT_TYPE');
  const usage = response.usage === undefined || response.usage === null ? {} : obj(response.usage);
  // Router aliases can resolve to a vendor model ID. Replay is bound to the requested model/run,
  // never to the remote model name. Keep provider reasoning/signatures private for native replay.
  return { native: [message], calls, answer: final && !refused ? parse(message.content) : null, refused,
    usage: { inputTokens: token(usage.prompt_tokens), outputTokens: token(usage.completion_tokens) } };
}

function parseOpenAi(raw: unknown, request: LlmTurnRequest, final: boolean) {
  const response = obj(raw);
  if (response.status !== 'completed' || (response.model !== undefined && response.model !== request.modelId)) return invalid();
  const native = list(response.output);
  const calls: ReadToolCall[] = [];
  let text = ''; let refused = false;
  for (const item of native) {
    const output = obj(item);
    if (output.type === 'function_call') {
      calls.push(call({ id: output.call_id, name: output.name, arguments: parse(output.arguments, 16_000, 'TOOL_ARGUMENT_JSON') }, request));
    } else if (output.type === 'message') {
      if (output.role !== 'assistant' || (output.status !== undefined && output.status !== 'completed')) return invalid();
      for (const entry of list(output.content)) {
        const content = obj(entry);
        if (content.type === 'refusal') refused = true;
        else if (content.type === 'output_text' && typeof content.text === 'string') text += content.text;
        else return invalid();
      }
    } else if (output.type !== 'reasoning') return invalid();
  }
  if ((refused && calls.length > 0) || (final && calls.length > 0)
      || new Set(calls.map(entry => entry.id)).size !== calls.length) return invalid();
  const usage = response.usage === undefined || response.usage === null ? {} : obj(response.usage);
  return { native, calls, answer: final && !refused ? parse(text) : null, refused,
    usage: { inputTokens: token(usage.input_tokens), outputTokens: token(usage.output_tokens) } };
}

function parseGemini(raw: unknown, request: LlmTurnRequest, final: boolean, step: number) {
  const response = obj(raw);
  const usage = response.usageMetadata === undefined ? {} : obj(response.usageMetadata);
  const inputTokens = token(usage.promptTokenCount);
  const total = token(usage.totalTokenCount);
  const candidates = token(usage.candidatesTokenCount);
  const thoughts = token(usage.thoughtsTokenCount);
  // Include thinking tokens; unknown accounting never becomes zero.
  const outputTokens = total !== null && inputTokens !== null ? total - inputTokens
    : candidates !== null && thoughts !== null ? candidates + thoughts : null;
  if (outputTokens !== null && (!Number.isSafeInteger(outputTokens) || outputTokens < 0)) return invalid();
  const feedback = response.promptFeedback === undefined ? {} : obj(response.promptFeedback);
  if (feedback.blockReason !== undefined) return { native: [], calls: [], answer: null, refused: true, usage: { inputTokens, outputTokens } };
  const choices = list(response.candidates, 1);
  if (choices.length !== 1) return invalid();
  const candidate = obj(choices[0]);
  if (['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(String(candidate.finishReason))) {
    return { native: [], calls: [], answer: null, refused: true, usage: { inputTokens, outputTokens } };
  }
  if (candidate.finishReason !== 'STOP') return invalid();
  const content = obj(candidate.content);
  if (content.role !== 'model') return invalid();
  const calls: ReadToolCall[] = []; let text = '';
  for (const [index, input] of list(content.parts).entries()) {
    const part = obj(input);
    if (part.functionCall !== undefined) {
      const fc = obj(part.functionCall);
      if (fc.id !== undefined && (typeof fc.id !== 'string' || fc.id.startsWith('gemini_local_'))) return invalid();
      calls.push(call({ id: fc.id ?? `gemini_local_${step}_${index}`, name: fc.name, arguments: fc.args }, request));
    } else if (typeof part.text === 'string') {
      if (part.thought !== true) text += part.text;
    } else return invalid();
  }
  if ((final && calls.length > 0) || new Set(calls.map(entry => entry.id)).size !== calls.length) return invalid();
  return { native: [content], calls, answer: final ? parse(text) : null, refused: false, usage: { inputTokens, outputTokens } };
}

function createAdapter(provider: ProviderId, transport: ProviderTransport): LlmProviderAdapter {
  const states = new WeakMap<LlmProviderState, Replay>();
  async function turn(input: LlmTurnRequest, final: boolean): Promise<LlmTurnResult> {
    let request: LlmTurnRequest; let previous: Replay | undefined; let native: unknown[];
    try {
      // AbortSignal is a runtime handle, not JSON or provider input.
      request = { ...snapshotJson({ ...input, signal: null }), signal: input.signal } as LlmTurnRequest;
      if (!isSupportedModelIdentifier(request.modelId) || !Number.isSafeInteger(request.maxOutputTokens)
          || request.maxOutputTokens < 1 || request.maxOutputTokens > 8_000 || input.signal.aborted) return invalid();
      if (input.providerState !== null) {
        previous = states.get(input.providerState);
        if (!previous || input.providerState.provider !== provider || input.providerState.modelId !== request.modelId) return invalid();
      }
      native = previous ? continuation(previous, request, provider) : initialMessages(request.messages, provider);
    } catch (error) {
      if (error instanceof ProviderRuntimeError && error.diagnostic) throw new ProviderRuntimeError(error.code, { ...error.diagnostic, stage: 'request' });
      return invalid('REQUEST_CONTRACT', { stage: 'request' });
    }
    const body: Json = provider === 'openai' ? {
      model: request.modelId, instructions: request.systemInstructions, input: native,
      store: false, include: ['reasoning.encrypted_content'], max_output_tokens: request.maxOutputTokens,
      parallel_tool_calls: false,
      tools: final ? [] : request.tools.map(tool => ({ type: 'function', ...tool, strict: true })),
      tool_choice: final ? 'none' : 'auto',
      ...(final ? { text: { format: { type: 'json_schema', name: 'smart_assistant_presentation', strict: true, schema: request.answerSchema } } } : {}),
    } : provider !== 'gemini' ? {
      model: request.modelId, messages: [{ role: 'system', content: request.systemInstructions }, ...native],
      stream: false, max_tokens: request.maxOutputTokens,
      ...(!final && request.tools.length ? {
        tools: request.tools.map(tool => ({ type: 'function', function: { ...tool } })),
        tool_choice: 'auto', parallel_tool_calls: false,
      } : {}),
      ...(final ? { response_format: { type: 'json_schema', json_schema: {
        name: 'smart_assistant_presentation', strict: true, schema: request.answerSchema,
      } } } : {}),
      ...(provider === 'openrouter' ? { provider: { require_parameters: true, allow_fallbacks: false } } : {}),
    } : {
      systemInstruction: { parts: [{ text: request.systemInstructions }] }, contents: native,
      tools: [{ functionDeclarations: request.tools.map(tool => ({
        name: tool.name, description: tool.description, parametersJsonSchema: tool.parameters,
      })) }],
      // Retain declarations for signed tool-result replay, prohibit new calls in the answer.
      toolConfig: { functionCallingConfig: { mode: final ? 'NONE' : 'AUTO' } },
      generationConfig: { maxOutputTokens: request.maxOutputTokens,
        ...(final ? { responseFormat: { text: { mimeType: 'application/json', schema: request.answerSchema } } } : {}) },
    };
    let raw: unknown;
    try { raw = await transport({ provider, operation: provider === 'openai' ? 'responses' : provider === 'gemini' ? 'generateContent' : 'chatCompletions',
      modelId: request.modelId, body: freezeJson(snapshotJson(body)) }, input.signal); }
    catch (error) {
      if (error instanceof ProviderRuntimeError) throw error;
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      if (code === 'PROVIDER_TIMEOUT' || code === 'REQUEST_CANCELLED' || code === 'RATE_LIMITED' || code === 'INVALID_MODEL_OUTPUT')
        throw new ProviderRuntimeError(code, { stage: 'transport', reason: 'TRANSPORT_FAILURE', httpStatus: null, finishReason: null });
      throw new ProviderRuntimeError('PROVIDER_NOT_CONFIGURED', { stage: 'transport', reason: 'TRANSPORT_FAILURE', httpStatus: null, finishReason: null });
    }
    try {
      const step = (previous?.step ?? 0) + 1;
      const parsed = provider === 'openai' ? parseOpenAi(snapshotJson(raw), request, final)
        : provider === 'gemini' ? parseGemini(snapshotJson(raw), request, final, step)
        : parseChatCompletion(snapshotJson(raw), request, final);
      const replay: Replay = freezeJson({ runId: request.runId, modelId: request.modelId,
        instructions: request.systemInstructions, schemas: canonicalJson({ tools: request.tools, answer: request.answerSchema }),
        messages: request.messages, native: [...native, ...parsed.native], pending: parsed.calls, step });
      const state: LlmProviderState = Object.freeze({ provider, modelId: request.modelId,
        // Only a conservative size estimate is exposed. Native reasoning/signatures stay inside this adapter.
        opaque: Object.freeze({ replayBytes: new TextEncoder().encode(JSON.stringify(replay.native)).length }) });
      states.set(state, replay);
      return { toolCalls: freezeJson(parsed.calls), answer: parsed.answer,
        refusal: parsed.refused ? 'REFUSED' : null, usage: parsed.usage, providerState: state };
    } catch (error) { if (error instanceof ProviderRuntimeError) throw error; return invalid('RESPONSE_PROCESSING'); }
  }
  return Object.freeze({ provider, plan: (request: LlmTurnRequest) => turn(request, false),
    answer: (request: LlmTurnRequest) => turn(request, true) });
}

export const createOpenAiAdapter = (transport: ProviderTransport): LlmProviderAdapter => createAdapter('openai', transport);
export const createGeminiAdapter = (transport: ProviderTransport): LlmProviderAdapter => createAdapter('gemini', transport);
export const createCompatibleAdapter = (provider: CompatibleProviderId, transport: ProviderTransport): LlmProviderAdapter => {
  if (!['openrouter', 'sumopod', 'groq', '9router', 'custom'].includes(provider)) throw new ProviderRuntimeError('PROVIDER_NOT_CONFIGURED');
  return createAdapter(provider, transport);
};
