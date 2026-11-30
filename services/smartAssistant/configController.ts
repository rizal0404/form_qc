import type { AssistantCapabilities, AssistantProviderTestResult, SmartAssistantApi } from '../../shared/smartAssistant/api';
import { SMART_ASSISTANT_CONTRACT_VERSION } from '../../shared/smartAssistant/contracts';
import type { SmartAssistantConfig } from '../../shared/smartAssistant/contracts';
import { createProviderRegistry } from '../../shared/smartAssistant/providers';
import { canonicalJson } from '../../shared/smartAssistant/jsonSafety';
import { validateConfig } from '../../shared/smartAssistant/validation';
import { ASSISTANT_ACCESS_ERRORS, assistantErrorMessage } from '../domain/smartAssistant';

export interface AssistantConfigState {
    phase: 'idle' | 'loading' | 'ready' | 'unavailable' | 'denied'; busy: string | null; error: string | null;
    capabilities: AssistantCapabilities | null; saved: SmartAssistantConfig | null; conflict: boolean;
    probe: { id: string; version: number; result: AssistantProviderTestResult | null; historical: boolean } | null;
    notice: string | null;
}
const empty = (): AssistantConfigState => ({ phase: 'idle', busy: null, error: null, capabilities: null, saved: null, conflict: false, probe: null, notice: null });
/** No persistence/retry. A timed-out PUT is reconciled by a fresh read; probes retain one ID. */
export function createAssistantConfigController(api: SmartAssistantApi, uuid: () => string) {
    let state = empty(); let generation = 0; let active: AbortController | null = null;
    const listeners = new Set<() => void>();
    const publish = (patch: Partial<AssistantConfigState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
    const clear = () => { generation++; active?.abort(); active = null; state = empty(); listeners.forEach(fn => fn()); };
    const checkedConfig = (value: SmartAssistantConfig) => structuredClone(validateConfig(value, state.capabilities!.models));
    async function operation(label: string, work: (signal: AbortSignal, accept: (patch: Partial<AssistantConfigState>) => void) => Promise<void>) {
        if (active || state.phase === 'denied') return;
        const token = generation; const controller = new AbortController(); active = controller;
        const accept = (patch: Partial<AssistantConfigState>) => { if (token === generation && !controller.signal.aborted) publish(patch); };
        publish({ busy: label, error: null, notice: null });
        try { await work(controller.signal, accept); }
        catch (error) {
            if (token !== generation) return;
            const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : 'INVALID_QUERY';
            if (ASSISTANT_ACCESS_ERRORS.includes(code)) { clear(); publish({ phase: 'denied', error: assistantErrorMessage(code) }); }
            else publish({ error: code === 'CONFIG_CONFLICT' ? 'Konfigurasi telah berubah. Muat versi terbaru sebelum menyimpan.' : assistantErrorMessage(code),
                conflict: label === 'save' || code === 'CONFIG_CONFLICT' || state.conflict,
                ...(label === 'load' ? { phase: 'unavailable' as const } : {}) });
        } finally { if (token === generation) { active = null; publish({ busy: null }); } }
    }
    return {
        getSnapshot: () => state,
        subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }, clear,
        async load() {
            if (!state.conflict && state.probe && (!state.probe.result || state.probe.result.status === 'running')) return;
            return operation('load', async (signal, accept) => {
            accept({ phase: 'loading', saved: null, capabilities: null, probe: null, conflict: false });
            const caps = await api.getCapabilities({ signal }); if (signal.aborted) return;
            if (caps.contractVersion !== SMART_ASSISTANT_CONTRACT_VERSION || caps.configure !== true || caps.buffered !== true) throw { code: 'PERMISSION_DENIED' };
            const models = createProviderRegistry(caps.models).models;
            const config = validateConfig(await api.getConfig({ signal }), models); if (signal.aborted) return;
            accept({ phase: 'ready', capabilities: { ...caps, models }, saved: structuredClone(config), conflict: false, probe: null });
        }); },
        async save(draft: SmartAssistantConfig) {
            if (!state.saved || !state.capabilities || state.conflict || state.probe && (!state.probe.result || state.probe.result.status === 'running')) return;
            const previous = state.saved; const next = checkedConfig({ ...structuredClone(draft), version: previous.version + 1 });
            return operation('save', async (signal, accept) => {
                const saved = checkedConfig(await api.updateConfig(previous.version, next, { signal }));
                if (saved.version !== next.version || canonicalJson(saved) !== canonicalJson(next)) throw { code: 'INVALID_QUERY' };
                accept({ saved, conflict: false, probe: null, notice: `Konfigurasi global versi ${saved.version} tersimpan.` });
            });
        },
        async probe(retry = false) {
            if (!state.saved || state.conflict || !state.saved.modelId || !state.capabilities) return;
            if (!retry && state.probe && (!state.probe.result || state.probe.result.status === 'running')) return;
            if (retry && (!state.probe || state.probe.result && state.probe.result.status !== 'running')) return;
            const saved = structuredClone(state.saved);
            const probe = retry ? state.probe! : { id: uuid(), version: saved.version, result: null, historical: false };
            return operation('probe', async (signal, accept) => {
                const current = checkedConfig(await api.getConfig({ signal })); if (signal.aborted) return;
                if (canonicalJson(current) !== canonicalJson(saved)) throw { code: 'CONFIG_CONFLICT' };
                accept({ probe });
                const result = await api.testProvider(probe.id, { signal }); if (signal.aborted) return;
                if (!['running', 'completed', 'failed', 'cancelled'].includes(result.status)
                    || (result.provider !== null && result.provider !== saved.provider)
                    || (result.modelId !== null && result.modelId !== saved.modelId)) throw { code: 'INVALID_MODEL_OUTPUT' };
                const after = checkedConfig(await api.getConfig({ signal })); if (signal.aborted) return;
                if (canonicalJson(after) !== canonicalJson(saved)) { accept({ probe: { ...probe, result, historical: true }, conflict: true,
                    notice: 'Konfigurasi berubah saat uji berjalan. Hasil ini tidak memverifikasi versi terkini.' }); return; }
                accept({ probe: { ...probe, result, historical: result.status === 'completed' && (result.provider === null || result.modelId === null) } });
            });
        },
    };
}
