import type { AnswerResponse, ChatRequest, Evidence, EvidencePage, EvidencePageRequest, SmartAssistantConfig, SmartAssistantError, ProviderId } from './contracts.ts';
import type { SmartAssistantContractVersion } from './contracts.ts';
import type { AnswerResponseV3, ChatRequestV3 } from './contractsV3.ts';
import type { ApprovedModel } from './providers.ts';
import type { ConversationHistory } from './storeServices.ts';
export const ASSISTANT_HTTP_PREFIX = '/api/smart-assistant';
export const ASSISTANT_EDGE_PREFIX = '/functions/v1/smart-assistant';
export const ASSISTANT_HTTP_MAX_BODY_BYTES = 32768;
export const ASSISTANT_HTTP_MAX_RESPONSE_BYTES = 600000;
export type AssistantOperation = 'capabilities' | 'catalog' | 'chat' | 'conversation_create' | 'conversation_list' | 'conversation_get' | 'conversation_delete' | 'conversation_reset' | 'evidence' | 'config_get' | 'config_update' | 'provider_test';
export interface AssistantCapabilities {
    contractVersion: string;
    /** Older clients may omit this; absence means only contractVersion is supported. */
    supportedContractVersions?: readonly SmartAssistantContractVersion[];
    enabled: boolean;
    configure: boolean;
    /** false permits configuration/probe only; QC chat stays disabled. */
    runtimeReady?: boolean;
    models: readonly Readonly<ApprovedModel>[];
    /** Safe server metadata only; never credentials. Absent on older gateways. */
    providers?: readonly { provider: ProviderId; configured: boolean; baseUrl: string | null }[];
    enabledTools: readonly string[];
    buffered: true;
}
export interface AssistantConversationListItem {
    id: string;
    title: string;
    memory_enabled: boolean;
    updated_at: string;
    expires_at: string;
}
export interface AssistantCatalog {
    /** Scoped discovery uses keyset pagination; explicit sample lookup has no cursor. */
    nextCursor?: string | null;
    totalSamples?: number;
    rows: readonly {
        id: string;
        name: string;
        category: string | null;
        isActive: null;
        parameters: readonly {
            code: string;
            name: string;
            unit: string | null;
        }[];
    }[];
    totalRows: number;
    completeness: 'COMPLETE' | 'PARTIAL';
}
export interface AssistantChatResult {
    status: 'running' | 'completed' | 'failed' | 'cancelled';
    runId: string | null;
    response: AnswerResponse | AnswerResponseV3 | null;
}
export interface AssistantProviderTestResult {
    status: 'running' | 'completed' | 'failed' | 'cancelled';
    provider: ProviderId | null;
    modelId: string | null;
}
export interface AssistantEvidenceRow extends Evidence {
    valuePresent: boolean;
    classification: 'VALID' | 'MISSING' | 'INVALID';
    status: string | null;
    validationStatus: string | null;
    scheduledTime: string;
    collectedTime: string | null;
    sourceCreatedAt: string | null;
}
export interface AssistantEvidencePage extends EvidencePage {
    totalCount?: number;
    rows: AssistantEvidenceRow[];
}
export type AssistantEnvelope<T = unknown> = {
    ok: true;
    data: T;
} | {
    ok: false;
    error: SmartAssistantError;
};
export interface AssistantRequestOptions {
    signal?: AbortSignal;
}
export interface SmartAssistantApi {
    getCapabilities(options?: AssistantRequestOptions): Promise<AssistantCapabilities>;
    getCatalog(sampleIds: readonly string[], options?: AssistantRequestOptions & { cursor?: string | null }): Promise<AssistantCatalog>;
    sendMessage(request: ChatRequest | ChatRequestV3, options?: AssistantRequestOptions): Promise<AssistantChatResult>;
    createConversation(input: {
        sampleIds: readonly string[];
        memoryEnabled: boolean;
    }, options?: AssistantRequestOptions): Promise<{
        conversationId: string;
    }>;
    listConversations(options?: AssistantRequestOptions): Promise<AssistantConversationListItem[]>;
    getConversation(id: string, options?: AssistantRequestOptions): Promise<ConversationHistory>;
    deleteConversation(id: string, options?: AssistantRequestOptions): Promise<{
        deleted: true;
    }>;
    resetConversation(id: string, memoryEnabled: boolean, options?: AssistantRequestOptions): Promise<{
        reset: true;
    }>;
    getEvidence(input: EvidencePageRequest, options?: AssistantRequestOptions): Promise<AssistantEvidencePage>;
    getConfig(options?: AssistantRequestOptions): Promise<SmartAssistantConfig>;
    updateConfig(expectedVersion: number, config: SmartAssistantConfig, options?: AssistantRequestOptions): Promise<SmartAssistantConfig>;
    testProvider(clientRequestId: string, options?: AssistantRequestOptions): Promise<AssistantProviderTestResult>;
}
