import type { AssistantCapabilities, AssistantCatalog, AssistantConversationListItem, AssistantEvidencePage, SmartAssistantApi } from '../../shared/smartAssistant/api';
import type { AnswerResponse, ChatRequest, Presentation, ResolvedFilters } from '../../shared/smartAssistant/contracts';
import { SMART_ASSISTANT_CONTRACT_VERSION_V2, SMART_ASSISTANT_CONTRACT_VERSION_V3 } from '../../shared/smartAssistant/contracts';
import { decodeStoredAnswerV3, decodeStoredChatRequestV3, negotiateSmartAssistantContractVersion, validateAnswerResponseV3, validateChatRequestV3 } from '../../shared/smartAssistant/contractsV3';
import type { AnswerResponseV3, ChatRequestV3, AssistantContractVersion } from '../../shared/smartAssistant/contractsV3';
import type { QcValidationMode } from '../../shared/smartAssistant/contracts';
import { validateAnswerResponse, validateChatRequest, validateEvidencePageRequest } from '../../shared/smartAssistant/validation';
import { ASSISTANT_ACCESS_ERRORS, assistantErrorMessage } from '../domain/smartAssistant';

export type AssistantUiRequest = ChatRequest | ChatRequestV3;
export type AssistantUiResponse = AnswerResponse | AnswerResponseV3;
export interface AssistantUiTurn { request: AssistantUiRequest; response: AssistantUiResponse | null; runId: string | null; historical: boolean }
export interface AssistantUiState {
    phase: 'idle' | 'loading' | 'ready' | 'unavailable' | 'denied'; busy: string | null; error: string | null;
    capabilities: AssistantCapabilities | null; catalog: AssistantCatalog | null; conversations: AssistantConversationListItem[];
    conversationId: string | null; conversationSamples: string[]; memoryEnabled: boolean;
    contractVersion: AssistantContractVersion; contextEpoch: number | null; contextRevision: number | null;
    turns: AssistantUiTurn[]; pending: AssistantUiRequest | null;
    evidence: { runId: string; page: AssistantEvidencePage; cursors: (string | null)[]; index: number } | null;
}
const empty = (): AssistantUiState => ({ phase: 'idle', busy: null, error: null, capabilities: null, catalog: null,
    conversations: [], conversationId: null, conversationSamples: [], memoryEnabled: false, contractVersion: SMART_ASSISTANT_CONTRACT_VERSION_V2,
    contextEpoch: null, contextRevision: null, turns: [], pending: null, evidence: null });
/** Per-mounted-workspace memory only. Generation fencing suppresses late replies even if a transport ignores abort. */
export function createAssistantUiController(api: SmartAssistantApi, uuid: () => string) {
    let state = empty(); let generation = 0; let active: AbortController | null = null;
    const listeners = new Set<() => void>();
    const publish = (patch: Partial<AssistantUiState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
    const clear = () => { generation++; active?.abort(); active = null; state = empty(); listeners.forEach(listener => listener()); };
    const errorCode = (error: unknown) => error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : 'INVALID_QUERY';
    async function operation<T>(label: string, work: (signal: AbortSignal, accept: (patch: Partial<AssistantUiState>) => void) => Promise<T>): Promise<T | undefined> {
        if (active || state.phase === 'denied') return;
        const token = generation; const controller = new AbortController(); active = controller;
        const accept = (patch: Partial<AssistantUiState>) => { if (token === generation && !controller.signal.aborted) publish(patch); };
        publish({ busy: label, error: null });
        try { const value = await work(controller.signal, accept); return token === generation && !controller.signal.aborted ? value : undefined; }
        catch (error) {
            if (token !== generation) return;
            const code = controller.signal.aborted ? 'REQUEST_CANCELLED' : errorCode(error);
            if (ASSISTANT_ACCESS_ERRORS.includes(code)) { clear(); publish({ phase: 'denied', error: assistantErrorMessage(code) }); }
            else publish({ error: assistantErrorMessage(code), ...(label === 'initial' ? { phase: code === 'SOURCE_NOT_ENABLED' || code === 'PROVIDER_NOT_CONFIGURED' ? 'unavailable' : 'idle' } : {}) });
            return;
        } finally { if (token === generation) { active = null; publish({ busy: null }); } }
    }
    async function dispatch(request: AssistantUiRequest, signal: AbortSignal, accept: (patch: Partial<AssistantUiState>) => void) {
        const result = await api.sendMessage(structuredClone(request), { signal });
        if (result.response) {
            if ('contractVersion' in request && request.contractVersion === SMART_ASSISTANT_CONTRACT_VERSION_V3) {
                const response = validateAnswerResponseV3(result.response);
                if (response.contractVersion !== SMART_ASSISTANT_CONTRACT_VERSION_V3) throw { code: 'INVALID_MODEL_OUTPUT' };
                accept({ contextEpoch: response.analysisContext.epoch, contextRevision: response.analysisContext.revision });
            } else {
                if (result.response.contractVersion === SMART_ASSISTANT_CONTRACT_VERSION_V3) throw { code: 'INVALID_MODEL_OUTPUT' };
                validateAnswerResponse(result.response);
            }
            if (result.response.conversationId !== request.conversationId || result.response.runId !== result.runId) throw { code: 'INVALID_MODEL_OUTPUT' };
        }
        if (result.status === 'completed' && !result.response) throw { code: 'INVALID_MODEL_OUTPUT' };
        accept({ pending: result.status === 'running' ? request : null,
            turns: state.turns.map(turn => turn.request.clientRequestId === request.clientRequestId ? { ...turn, response: result.response, runId: result.runId } : turn),
            error: result.status === 'failed' || result.status === 'cancelled' ? 'Permintaan berakhir tanpa jawaban. Anda dapat mengirim pertanyaan baru.' : null });
    }
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        clear,
        async initialize() {
            return operation('initial', async (signal, accept) => {
                accept({ phase: 'loading' });
                const capabilities = await api.getCapabilities({ signal });
                if (signal.aborted) return;
                const contractVersion = negotiateSmartAssistantContractVersion([SMART_ASSISTANT_CONTRACT_VERSION_V2, SMART_ASSISTANT_CONTRACT_VERSION_V3], capabilities);
                if (!contractVersion || capabilities.buffered !== true) throw { code: 'INVALID_MODEL_OUTPUT' };
                const conversations = await api.listConversations({ signal });
                if (signal.aborted) return;
                // A catalog is only needed when the user opens manual context.
                // Concept questions and chat history must not depend on QC-source grants.
                accept({ phase: 'ready', capabilities, conversations, contractVersion });
            });
        },
        async catalog(cursor: string | null) { return operation('catalog', async (signal, accept) => { accept({ catalog: await api.getCatalog([], { signal, cursor }) }); }); },
        async open(id: string) {
            return operation('history', async (signal, accept) => {
                accept({ turns: [], evidence: null, pending: null, conversationId: null, conversationSamples: [] });
                const history = await api.getConversation(id, { signal });
                if (signal.aborted) return;
                if (history.historical !== true || history.conversation.id !== id) throw { code: 'INVALID_MODEL_OUTPUT' };
                const turns = history.runs.map(run => {
                    const decodedRequest = decodeStoredChatRequestV3(run.request_json);
                    const request = decodedRequest.request;
                    const response = run.response_json ? decodeStoredAnswerV3(run.response_json).answer : null;
                    if (request.conversationId !== id || (response && (response.conversationId !== id || response.runId !== run.id))) throw { code: 'INVALID_MODEL_OUTPUT' };
                    return { request, response, runId: run.id, historical: true };
                });
                const catalog = history.conversation.sample_ids.length ? await api.getCatalog(history.conversation.sample_ids, { signal }) : state.catalog;
                const latestV3 = [...turns].reverse().find(turn => 'contractVersion' in turn.request && turn.request.contractVersion === SMART_ASSISTANT_CONTRACT_VERSION_V3);
                const latestV3Answer = latestV3?.response && 'contractVersion' in latestV3.response
                    && latestV3.response.contractVersion === SMART_ASSISTANT_CONTRACT_VERSION_V3 ? latestV3.response : null;
                accept({ turns, conversationId: id, conversationSamples: history.conversation.sample_ids, memoryEnabled: history.conversation.memory_enabled,
                    contextEpoch: latestV3Answer?.analysisContext.epoch ?? history.conversation.context_epoch ?? 1,
                    contextRevision: latestV3Answer?.analysisContext.revision ?? history.conversation.context_revision ?? 0, catalog });
            });
        },
        newConversation() { if (!active && !state.pending) publish({ conversationId: null, conversationSamples: [], memoryEnabled: false,
            contextEpoch: null, contextRevision: null, turns: [], pending: null, evidence: null, error: null }); },
        async send(question: string, filters: ResolvedFilters | null, presentation: Presentation, memoryEnabled: boolean,
            conversationSampleIds: readonly string[] = filters?.sampleIds ?? [],
            manualContext?: { entityHints?: readonly string[]; periodHint?: string | null; validationMode?: QcValidationMode }) {
            if (state.pending || !state.capabilities?.enabled) return;
            const sampleIds = [...conversationSampleIds];
            if (sampleIds.length > 20 || new Set(sampleIds).size !== sampleIds.length) throw { code: 'INVALID_QUERY' };
            const version = filters ? SMART_ASSISTANT_CONTRACT_VERSION_V2 : state.contractVersion;
            let request: AssistantUiRequest = version === SMART_ASSISTANT_CONTRACT_VERSION_V2
                ? validateChatRequest({ clientRequestId: uuid(), conversationId: state.conversationId, question, filters: structuredClone(filters), presentation })
                : validateChatRequestV3({ contractVersion: SMART_ASSISTANT_CONTRACT_VERSION_V3, clientRequestId: uuid(),
                    conversationId: state.conversationId, question, presentation, contextEpoch: state.conversationId ? state.contextEpoch : null,
                    contextRevision: state.conversationId ? state.contextRevision : null,
                    contextPatch: manualContext ? { entityHints: [...(manualContext.entityHints ?? [])].slice(0, 12),
                        ...(manualContext.periodHint !== undefined ? { periodHint: manualContext.periodHint } : {}),
                        ...(manualContext.validationMode ? { validationMode: manualContext.validationMode } : {}) } : null,
                    snapshotRef: null });
            return operation('chat', async (signal, accept) => {
                if (!request.conversationId) {
                    const created = await api.createConversation({ sampleIds, memoryEnabled }, { signal });
                    validateEvidencePageRequest({ runId: created.conversationId, cursor: null, pageSize: 1 });
                    if ('contractVersion' in request && request.contractVersion === SMART_ASSISTANT_CONTRACT_VERSION_V3) {
                        const history = await api.getConversation(created.conversationId, { signal });
                        const epoch = history.conversation.context_epoch ?? 1;
                        const revision = history.conversation.context_revision ?? 0;
                        request = validateChatRequestV3({ ...request, conversationId: created.conversationId, contextEpoch: epoch, contextRevision: revision });
                        accept({ contextEpoch: epoch, contextRevision: revision });
                    } else request = { ...request, conversationId: created.conversationId };
                    accept({ conversationId: created.conversationId, conversationSamples: sampleIds, memoryEnabled });
                }
                if (signal.aborted) return;
                accept({ pending: structuredClone(request), turns: [...state.turns, { request: structuredClone(request), response: null, runId: null, historical: false }], evidence: null });
                await dispatch(request, signal, accept);
            });
        },
        async retry() { if (!state.pending) return; const request = structuredClone(state.pending); return operation('chat', (signal, accept) => dispatch(request, signal, accept)); },
        cancel() { if (active) { generation++; active.abort(); active = null; publish({ busy: null, error: assistantErrorMessage('REQUEST_CANCELLED') }); } },
        async reset(memoryEnabled: boolean) { if (!state.conversationId || state.pending) return;
            return operation('reset', async (signal, accept) => { await api.resetConversation(state.conversationId!, memoryEnabled, { signal }); accept({ memoryEnabled }); }); },
        async remove() { if (!state.conversationId || state.pending) return; const id = state.conversationId;
            return operation('delete', async (signal, accept) => { await api.deleteConversation(id, { signal });
                accept({ conversationId: null, conversationSamples: [], memoryEnabled: false, turns: [], evidence: null, pending: null,
                    conversations: state.conversations.filter(item => item.id !== id) }); }); },
        closeEvidence() { if (!active) publish({ evidence: null }); },
        async evidence(runId: string, direction: 'first' | 'next' | 'previous' = 'first') {
            return operation('evidence', async (signal, accept) => {
                const old = state.evidence;
                const index = direction === 'first' || old?.runId !== runId ? 0 : direction === 'next' ? old.index + 1 : Math.max(0, old.index - 1);
                const cursors = index === 0 ? [null] : [...old!.cursors];
                if (direction === 'next') { if (!old?.page.nextCursor) return; cursors[index] = old.page.nextCursor; }
                const page = await api.getEvidence({ runId, cursor: cursors[index], pageSize: 25 }, { signal });
                if (page.runId !== runId) throw { code: 'INVALID_MODEL_OUTPUT' };
                accept({ evidence: { runId, page, cursors, index } });
            });
        },
        /** Await current owner/scope/source checks before capturing or downloading a PNG. */
        async authorizeExport(runId: string): Promise<boolean> {
            const checked = await operation('export', async signal => {
                const caps = await api.getCapabilities({ signal });
                if (signal.aborted) return false;
                if (!negotiateSmartAssistantContractVersion([SMART_ASSISTANT_CONTRACT_VERSION_V2, SMART_ASSISTANT_CONTRACT_VERSION_V3], caps)) throw { code: 'INVALID_MODEL_OUTPUT' };
                await api.getEvidence({ runId, cursor: null, pageSize: 1 }, { signal });
                return true;
            });
            return checked === true;
        },
    };
}
export type AssistantUiController = ReturnType<typeof createAssistantUiController>;
