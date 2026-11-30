import type { Presentation, ResolvedFilters, SmartAssistantConfig, ToolName } from './contracts.ts';
import { canonicalJson, freezeJson, snapshotJson } from './jsonSafety.ts';
import { validateChatRequest } from './validation.ts';

/** Normalized selections only. No question, answer, measured value, instructions or native provider state. */
export interface MemoryTurn { intent: ToolName; filters: ResolvedFilters; presentation: Presentation }
const INTENTS: readonly ToolName[] = ['get_qc_summary', 'get_qc_timeseries', 'compare_qc_data',
  'get_recorded_abnormalities', 'detect_anomaly_candidates'];
export function boundConversationMemory(input: unknown, config: SmartAssistantConfig['memory']): readonly MemoryTurn[] {
  if (!config.enabled) return Object.freeze([]);
  if (!Array.isArray(input) || input.length > 12 || !Number.isInteger(config.maxTurns) || config.maxTurns < 1
      || config.maxTurns > 12 || !Number.isInteger(config.maxTokens) || config.maxTokens < 1 || config.maxTokens > 4_000) {
    throw new Error('INVALID_QUERY');
  }
  const turns = snapshotJson(input) as MemoryTurn[];
  for (const turn of turns) {
    if (canonicalJson(Object.keys(turn).sort()) !== canonicalJson(['filters', 'intent', 'presentation'])
        || !INTENTS.includes(turn.intent) || turn.filters === null) throw new Error('INVALID_QUERY');
    validateChatRequest({ clientRequestId: '11111111-1111-4111-8111-111111111111', conversationId: null,
      question: 'Memory selection', presentation: turn.presentation, filters: turn.filters });
  }
  const selected = turns.slice(-config.maxTurns);
  // UTF-8 bytes are a conservative upper bound, not a provider tokenizer estimate.
  while (selected.length && new TextEncoder().encode(canonicalJson(selected)).length > config.maxTokens) selected.shift();
  return freezeJson(selected);
}
