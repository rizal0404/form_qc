import { ASSISTANT_EDGE_PREFIX, ASSISTANT_HTTP_PREFIX, ASSISTANT_HTTP_MAX_BODY_BYTES, ASSISTANT_HTTP_MAX_RESPONSE_BYTES } from './api.ts';
import type { AssistantEnvelope, AssistantOperation } from './api.ts';
import type { SmartAssistantErrorCode } from './contracts.ts';
import { SMART_ASSISTANT_ERROR_CODES } from './contracts.ts';
import { SmartAssistantRunError } from './orchestrator.ts';
import { freezeJson, snapshotJson } from './jsonSafety.ts';
export interface AssistantGatewaySession {
    execute(operation: AssistantOperation, input: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
    /** Fresh identity, role/status, owner, all returned resources, plus integrity before delivery. */
    finalCheck(operation: AssistantOperation, input: Record<string, unknown>, output: unknown, signal: AbortSignal): Promise<void>;
}
export interface AssistantGatewayDependencies {
    open(token: string, signal: AbortSignal): Promise<AssistantGatewaySession>;
    enabled: boolean;
    allowedOrigins: readonly string[];
    /** Fixed stage/operation/error metadata only, never request/response/token/raw error. */
    onFailure?(diagnostic: Readonly<{ phase: 'request' | 'open' | 'execute' | 'response_buffer' | 'final_check' | 'delivery';
        operation: AssistantOperation | null; code: SmartAssistantErrorCode; httpStatus: number;
        authorizationFailure: import('./authorization.ts').SmartAssistantAuthorizationError | null; cancelled: boolean }>): void;
}
const stop = (code: SmartAssistantErrorCode): never => { throw new SmartAssistantRunError(code); };
export function assistantHttpError(error: unknown): {
    status: number;
    body: AssistantEnvelope;
} {
    const candidate = error && typeof error === 'object' && 'code' in error ? error.code : null;
    const code = typeof candidate === 'string' && SMART_ASSISTANT_ERROR_CODES.includes(candidate as SmartAssistantErrorCode) ? candidate as SmartAssistantErrorCode : 'INVALID_QUERY';
    const status = code === 'UNAUTHENTICATED' ? 401 : ['MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'STATUS_UNVERIFIED', 'PERMISSION_DENIED', 'SCOPE_DENIED'].includes(code) ? 403
        : ['CONFIG_CONFLICT', 'REQUEST_CONFLICT'].includes(code) ? 409 : ['RATE_LIMITED', 'BUDGET_EXCEEDED'].includes(code) ? 429
            : code === 'SOURCE_NOT_ENABLED' || code === 'PROVIDER_NOT_CONFIGURED' ? 503 : code.endsWith('TIMEOUT') ? 504 : code === 'REQUEST_CANCELLED' ? 408 : 400;
    return { status, body: { ok: false, error: { code, message: 'Permintaan Smart Assistant tidak dapat diselesaikan.',
                retryable: ['QUERY_TIMEOUT', 'PROVIDER_TIMEOUT', 'RATE_LIMITED'].includes(code) } } };
}
export async function readBoundedAssistantJson(response: Response | Request, maximum: number, signal?: AbortSignal): Promise<unknown> {
    if (signal?.aborted)
        return stop('REQUEST_CANCELLED');
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum))
        return stop('INVALID_QUERY');
    const reader = response.body?.getReader();
    if (!reader)
        return stop('INVALID_QUERY');
    const chunks: Uint8Array[] = [];
    let size = 0;
    const abort = () => { void reader.cancel(); };
    signal?.addEventListener('abort', abort, { once: true });
    try {
        for (;;) {
            const item = await reader.read();
            if (signal?.aborted)
                return stop('REQUEST_CANCELLED');
            if (item.done)
                break;
            size += item.value.byteLength;
            if (size > maximum)
                return stop('INVALID_QUERY');
            chunks.push(item.value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.length;
        }
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    }
    finally {
        signal?.removeEventListener('abort', abort);
        try {
            await reader.cancel();
        }
        catch { /* already consumed */ }
    }
}
function route(method: string, path: string): {
    operation: AssistantOperation;
    id?: string;
    keys: string[];
} {
    const fixed: Record<string, AssistantOperation> = { 'GET /capabilities': 'capabilities', 'GET /catalog': 'catalog', 'POST /chat': 'chat',
        'POST /conversations': 'conversation_create', 'GET /conversations': 'conversation_list', 'GET /config': 'config_get', 'PUT /config': 'config_update', 'POST /provider-test': 'provider_test' };
    if (fixed[`${method} ${path}`])
        return { operation: fixed[`${method} ${path}`], keys: path === '/catalog' ? ['sampleIds', 'cursor'] : [] };
    const conv = /^\/conversations\/([0-9a-f-]+)(\/reset)?$/i.exec(path);
    if (conv) {
        const operation = conv[2] ? method === 'POST' ? 'conversation_reset' : null : method === 'GET' ? 'conversation_get' : method === 'DELETE' ? 'conversation_delete' : null;
        if (operation)
            return { operation, id: conv[1], keys: [] };
    }
    const evidence = /^\/runs\/([0-9a-f-]+)\/evidence$/i.exec(path);
    if (evidence && method === 'GET')
        return { operation: 'evidence', id: evidence[1], keys: ['cursor', 'pageSize'] };
    return stop('INVALID_QUERY');
}
/** One buffered dispatcher shared by Edge and Express. No automatic retry or streaming partial answers. */
export function createAssistantGateway(mode: 'rest' | 'supabase', deps?: AssistantGatewayDependencies, inactiveAllowedOrigins: readonly string[] = []) {
    const allowedOrigins = deps?.allowedOrigins ?? inactiveAllowedOrigins;
    return async (request: Request): Promise<Response> => {
        const origin = request.headers.get('origin');
        const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff' };
        if (origin && allowedOrigins.includes(origin)) {
            headers['Access-Control-Allow-Origin'] = origin;
            headers['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type';
            headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
        }
        const controller = new AbortController();
        const abort = () => controller.abort();
        request.signal.addEventListener('abort', abort, { once: true });
        if (request.signal.aborted)
            controller.abort();
        const timer = setTimeout(abort, 45000);
        let phase: 'request' | 'open' | 'execute' | 'response_buffer' | 'final_check' | 'delivery' = 'request';
        let operation: AssistantOperation | null = null;
        try {
            if (origin && !allowedOrigins.includes(origin))
                return stop('PERMISSION_DENIED');
            if (request.method === 'OPTIONS')
                return new Response(null, { status: 204, headers });
            const token = /^Bearer ([^\s,]{1,8192})$/.exec(request.headers.get('authorization') ?? '')?.[1];
            if (!token)
                return stop('UNAUTHENTICATED');
            const url = new URL(request.url);
            // Hosted Supabase strips /functions/v1 before dispatching to the function.
            const prefixes = mode === 'rest' ? [ASSISTANT_HTTP_PREFIX] : [ASSISTANT_EDGE_PREFIX, '/smart-assistant'];
            const prefix = prefixes.find(value => url.pathname.startsWith(value + '/'));
            if (!prefix || url.pathname.includes('%'))
                return stop('INVALID_QUERY');
            const selected = route(request.method, url.pathname.slice(prefix.length));
            operation = selected.operation;
            for (const key of url.searchParams.keys())
                if (!selected.keys.includes(key) || url.searchParams.getAll(key).length !== 1)
                    return stop('INVALID_QUERY');
            let input: Record<string, unknown> = {};
            if (request.method === 'POST' || request.method === 'PUT') {
                if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
                    return stop('INVALID_QUERY');
                const body = await readBoundedAssistantJson(request, ASSISTANT_HTTP_MAX_BODY_BYTES, controller.signal);
                if (!body || typeof body !== 'object' || Array.isArray(body))
                    return stop('INVALID_QUERY');
                input = snapshotJson(body as Record<string, unknown>);
            }
            else if (request.body !== null)
                return stop('INVALID_QUERY');
            if (selected.id) {
                if ('id' in input)
                    return stop('INVALID_QUERY');
                input.id = selected.id;
            }
            if (selected.operation === 'catalog') {
                const requested = url.searchParams.get('sampleIds');
                input.sampleIds = requested ? requested.split(',') : [];
                if (url.searchParams.has('cursor')) input.cursor = url.searchParams.get('cursor');
            }
            if (selected.operation === 'evidence') {
                const size = url.searchParams.get('pageSize') ?? '100';
                if (!/^[1-9]\d{0,2}$/.test(size))
                    return stop('INVALID_QUERY');
                input = { runId: selected.id!, cursor: url.searchParams.get('cursor'), pageSize: Number(size) };
            }
            if (!deps?.enabled)
                return stop('SOURCE_NOT_ENABLED');
            async function bounded<T>(operation: () => Promise<T>): Promise<T> {
                if (controller.signal.aborted)
                    return stop('REQUEST_CANCELLED');
                let listener: (() => void) | undefined;
                const cancelled = new Promise<never>((_, reject) => { listener = () => reject(new SmartAssistantRunError('REQUEST_CANCELLED')); controller.signal.addEventListener('abort', listener, { once: true }); });
                try {
                    return await Promise.race([operation(), cancelled]);
                }
                finally {
                    if (listener)
                        controller.signal.removeEventListener('abort', listener);
                }
            }
            phase = 'open';
            const session = await bounded(() => deps.open!(token, controller.signal));
            phase = 'execute';
            const executed = await bounded(() => session.execute(selected.operation, input, controller.signal));
            phase = 'response_buffer';
            const output = freezeJson(snapshotJson(executed, ASSISTANT_HTTP_MAX_RESPONSE_BYTES));
            const body = JSON.stringify({ ok: true, data: snapshotJson(output, ASSISTANT_HTTP_MAX_RESPONSE_BYTES) });
            if (new TextEncoder().encode(body).length > ASSISTANT_HTTP_MAX_RESPONSE_BYTES)
                return stop('INVALID_QUERY');
            phase = 'final_check';
            await bounded(() => session.finalCheck(selected.operation, input, output, controller.signal));
            phase = 'delivery';
            if (controller.signal.aborted)
                return stop('REQUEST_CANCELLED');
            return new Response(body, { status: 200, headers });
        }
        catch (error) {
            const result = assistantHttpError(controller.signal.aborted ? new SmartAssistantRunError('REQUEST_CANCELLED') : error);
            if (!result.body.ok) {
                try { deps?.onFailure?.(Object.freeze({ phase, operation, code: result.body.error.code, httpStatus: result.status,
                    authorizationFailure: error instanceof SmartAssistantRunError ? error.authorizationFailure : null,
                    cancelled: controller.signal.aborted })); }
                catch { /* Diagnostics cannot change the HTTP result. */ }
            }
            return new Response(JSON.stringify(result.body), { status: result.status, headers });
        }
        finally {
            clearTimeout(timer);
            request.signal.removeEventListener('abort', abort);
        }
    };
}
