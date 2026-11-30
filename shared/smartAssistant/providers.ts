import type { ProviderId, SmartAssistantConfig } from './contracts.ts';

export const SUPPORTED_LLM_PROVIDERS: readonly ProviderId[] = Object.freeze(['openai', 'gemini', 'openrouter', 'sumopod', 'groq', '9router', 'custom']);
export type CompatibleProviderId = Exclude<ProviderId, 'openai' | 'gemini'>;
export const COMPATIBLE_LLM_PROVIDERS: readonly CompatibleProviderId[] = Object.freeze(['openrouter', 'sumopod', 'groq', '9router', 'custom']);
export const PROVIDER_LABELS: Readonly<Record<ProviderId, string>> = Object.freeze({
  openai: 'OpenAI', gemini: 'Gemini', openrouter: 'OpenRouter', sumopod: 'Sumopod', groq: 'Groq',
  '9router': '9router', custom: 'Custom (OpenAI compatible)',
});

export interface ApprovedModel {
  provider: ProviderId;
  modelId: string;
  toolCalling: boolean;
  structuredOutput: boolean;
  verification: { stage: 'staging' | 'production'; checkedAt: string; reference: string };
}

export interface ProviderRegistry {
  readonly models: readonly Readonly<ApprovedModel>[];
  listModels(provider: ProviderId): readonly Readonly<ApprovedModel>[];
  resolve(provider: ProviderId, modelId: string): Readonly<ApprovedModel>;
}

export class ProviderContractError extends Error {
  constructor(readonly code: 'UNSUPPORTED_MODEL' | 'UNSUPPORTED_PROVIDER' | 'INVALID_MODEL_CATALOG' | 'PROVIDER_NOT_CONFIGURED') {
    super(code);
    this.name = 'ProviderContractError';
  }
}

function assertProvider(provider: unknown): asserts provider is ProviderId {
  if (!SUPPORTED_LLM_PROVIDERS.includes(provider as ProviderId)) {
    throw new ProviderContractError('UNSUPPORTED_PROVIDER');
  }
}

export function isSupportedModelIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value);
}

/** Server-only allowlist input. Empty until SA-301 capability smoke is completed. */
export function createProviderRegistry(catalog: readonly ApprovedModel[] = []): ProviderRegistry {
  if (!Array.isArray(catalog)) throw new ProviderContractError('INVALID_MODEL_CATALOG');
  const seen = new Set<string>();
  const models = catalog.map((entry) => {
    if (!entry || typeof entry !== 'object') throw new ProviderContractError('INVALID_MODEL_CATALOG');
    assertProvider(entry.provider);
    if (!isSupportedModelIdentifier(entry.modelId)
      || entry.toolCalling !== true || entry.structuredOutput !== true
      || !['staging', 'production'].includes(entry.verification?.stage)
      || typeof entry.verification.checkedAt !== 'string' || !Number.isFinite(Date.parse(entry.verification.checkedAt))
      || typeof entry.verification.reference !== 'string' || entry.verification.reference.trim().length === 0
      || entry.verification.reference.length > 200) {
      throw new ProviderContractError('INVALID_MODEL_CATALOG');
    }
    const key = `${entry.provider}:${entry.modelId}`;
    if (seen.has(key)) throw new ProviderContractError('INVALID_MODEL_CATALOG');
    seen.add(key);
    return Object.freeze({
      provider: entry.provider,
      modelId: entry.modelId,
      toolCalling: true,
      structuredOutput: true,
      verification: Object.freeze({ ...entry.verification }),
    });
  });
  Object.freeze(models);
  return Object.freeze({
    models,
    listModels(provider: ProviderId) {
      assertProvider(provider);
      return Object.freeze(models.filter((model) => model.provider === provider));
    },
    resolve(provider: ProviderId, modelId: string) {
      assertProvider(provider);
      const model = models.find((entry) => entry.provider === provider && entry.modelId === modelId);
      if (!model) throw new ProviderContractError('UNSUPPORTED_MODEL');
      return model;
    },
  });
}

/** No default/latest model and no silent provider failover. */
export function resolveConfiguredModel(config: Pick<SmartAssistantConfig, 'provider' | 'modelId'>, registry: ProviderRegistry) {
  assertProvider(config.provider);
  if (!config.modelId) throw new ProviderContractError('PROVIDER_NOT_CONFIGURED');
  return registry.resolve(config.provider, config.modelId);
}

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmFunctionCall {
  id: string;
  name: string;
  arguments: unknown;
}

/** Calls/results remain structured, including Gemini function-response names. */
export type LlmMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls: readonly LlmFunctionCall[] }
  | { role: 'tool'; toolCallId: string; toolName: string; result: unknown };

/** Opaque model state is scoped to its originating provider/model by adapters. */
export interface LlmProviderState {
  provider: ProviderId;
  modelId: string;
  opaque: unknown;
}

export interface LlmTurnRequest {
  /** Trusted run identity; opaque state cannot be moved to another run. */
  runId: string;
  modelId: string;
  systemInstructions: string;
  messages: readonly LlmMessage[];
  tools: readonly LlmToolDefinition[];
  maxOutputTokens: number;
  signal: AbortSignal;
  providerState: LlmProviderState | null;
  answerSchema: Record<string, unknown>;
}

export interface LlmTurnResult {
  toolCalls: readonly LlmFunctionCall[];
  answer: unknown;
  refusal: string | null;
  usage: { inputTokens: number | null; outputTokens: number | null };
  providerState: LlmProviderState | null;
}

/** Transport is injected server-side; these adapters never load credentials. */
export interface LlmProviderAdapter {
  readonly provider: ProviderId;
  plan(request: LlmTurnRequest): Promise<LlmTurnResult>;
  answer(request: LlmTurnRequest): Promise<LlmTurnResult>;
}
