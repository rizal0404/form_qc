import type { AssistantRequestOptions, SmartAssistantApi } from './api.ts';
import { ASSISTANT_HTTP_MAX_RESPONSE_BYTES } from './api.ts';
import type { SmartAssistantError } from './contracts.ts';
import { SMART_ASSISTANT_ERROR_CODES } from './contracts.ts';
import { readBoundedAssistantJson } from './gateway.ts';
import { validateAnswerResponse, validateChatRequest, validateEvidencePageRequest } from './validation.ts';
export class AssistantApiError extends Error {
    constructor(readonly code: SmartAssistantError['code'], readonly retryable = false) { super(code); this.name = 'AssistantApiError'; }
}
/** Token is resolved anew per request; this adapter keeps no history/cache and never retries a mutation. */
export function createAssistantHttpClient(deps: {
    baseUrl: string;
    token(signal?: AbortSignal): Promise<string | null>;
    fetch: typeof fetch;
}): SmartAssistantApi {
    async function call<T>(method: string, path: string, body?: unknown, options?: AssistantRequestOptions): Promise<T> {
        if (options?.signal?.aborted)
            throw new AssistantApiError('REQUEST_CANCELLED');
        const token = await deps.token(options?.signal);
        if (!token)
            throw new AssistantApiError('UNAUTHENTICATED');
        let response: Response;
        try {
            response = await deps.fetch(deps.baseUrl.replace(/\/$/, '') + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: options?.signal, cache: 'no-store', redirect: 'error' });
        }
        catch {
            throw new AssistantApiError(options?.signal?.aborted ? 'REQUEST_CANCELLED' : 'INVALID_QUERY');
        }
        const envelope = await readBoundedAssistantJson(response, ASSISTANT_HTTP_MAX_RESPONSE_BYTES, options?.signal) as {
            ok?: unknown;
            data?: T;
            error?: SmartAssistantError;
        };
        if (envelope?.ok !== true || !response.ok) {
            const error = envelope?.error;
            throw new AssistantApiError(error && SMART_ASSISTANT_ERROR_CODES.includes(error.code) ? error.code : 'INVALID_QUERY', error?.retryable === true);
        }
        if (!Object.hasOwn(envelope, 'data'))
            throw new AssistantApiError('INVALID_QUERY');
        return envelope.data as T;
    }
    const id = (value: string) => { validateEvidencePageRequest({ runId: value, cursor: null, pageSize: 1 }); return value; };
    return {
        getCapabilities: options => call('GET', '/capabilities', undefined, options),
        getCatalog: (sampleIds, options) => call('GET', `/catalog?sampleIds=${encodeURIComponent(sampleIds.join(','))}${options?.cursor ? `&cursor=${encodeURIComponent(options.cursor)}` : ''}`, undefined, options),
        sendMessage: async (request, options) => {
            validateChatRequest(request);
            const result = await call<Awaited<ReturnType<SmartAssistantApi['sendMessage']>>>('POST', '/chat', request, options);
            if (result.response)
                validateAnswerResponse(result.response);
            return result;
        },
        createConversation: (input, options) => call('POST', '/conversations', input, options),
        listConversations: options => call('GET', '/conversations', undefined, options),
        getConversation: (value, options) => call('GET', `/conversations/${id(value)}`, undefined, options),
        deleteConversation: (value, options) => call('DELETE', `/conversations/${id(value)}`, undefined, options),
        resetConversation: (value, memoryEnabled, options) => call('POST', `/conversations/${id(value)}/reset`, { memoryEnabled }, options),
        getEvidence: (input, options) => { validateEvidencePageRequest(input); return call('GET', `/runs/${id(input.runId)}/evidence?pageSize=${input.pageSize}${input.cursor === null ? '' : `&cursor=${encodeURIComponent(input.cursor)}`}`, undefined, options); },
        getConfig: options => call('GET', '/config', undefined, options),
        updateConfig: (expectedVersion, config, options) => call('PUT', '/config', { expectedVersion, config }, options),
        testProvider: (clientRequestId, options) => call('POST', '/provider-test', { clientRequestId: id(clientRequestId) }, options),
    };
}
