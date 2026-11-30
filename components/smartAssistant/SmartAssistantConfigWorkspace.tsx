import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Settings } from 'lucide-react';
import type { SmartAssistantApi } from '../../shared/smartAssistant/api';
import type { SmartAssistantConfig, ProviderId } from '../../shared/smartAssistant/contracts';
import { SMART_ASSISTANT_LIMITS } from '../../shared/smartAssistant/contracts';
import { canonicalJson } from '../../shared/smartAssistant/jsonSafety';
import { validateConfig } from '../../shared/smartAssistant/validation';
import { PROVIDER_LABELS, SUPPORTED_LLM_PROVIDERS } from '../../shared/smartAssistant/providers';
import { createAssistantConfigController } from '../../services/smartAssistant/configController';
import { Button } from '../ui/Button';

type Draft = Omit<SmartAssistantConfig, 'limits' | 'memory' | 'history'> & {
    limits: Record<keyof SmartAssistantConfig['limits'], string>;
    memory: { enabled: boolean; maxTurns: string; maxTokens: string }; history: { retentionDays: string };
};
const toDraft = (config: SmartAssistantConfig): Draft => ({ ...structuredClone(config),
    limits: Object.fromEntries(Object.entries(config.limits).map(([key, value]) => [key, String(value)])) as Draft['limits'],
    memory: { enabled: config.memory.enabled, maxTurns: String(config.memory.maxTurns), maxTokens: String(config.memory.maxTokens) },
    history: { retentionDays: String(config.history.retentionDays) } });
const numeric = (value: string) => { if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) throw new Error('INVALID_FIELD'); return Number(value); };
const limits: { key: keyof SmartAssistantConfig['limits']; label: string; max: number }[] = [
    { key: 'maxToolCalls', label: 'Maksimum pembacaan tool per run', max: SMART_ASSISTANT_LIMITS.maxToolCalls },
    { key: 'maxDateRangeDays', label: 'Maksimum rentang tanggal (hari)', max: SMART_ASSISTANT_LIMITS.maxDateRangeDays },
    { key: 'maxResultRows', label: 'Maksimum baris tampilan', max: SMART_ASSISTANT_LIMITS.maxResultRows },
    { key: 'requestTimeoutMs', label: 'Batas waktu permintaan (ms)', max: SMART_ASSISTANT_LIMITS.requestTimeoutMs },
    { key: 'queryTimeoutMs', label: 'Batas waktu pembacaan (ms)', max: SMART_ASSISTANT_LIMITS.queryTimeoutMs },
    { key: 'maxOutputTokens', label: 'Maksimum token jawaban', max: SMART_ASSISTANT_LIMITS.maxOutputTokens },
    { key: 'requestsPerMinute', label: 'Permintaan per menit per Manager', max: SMART_ASSISTANT_LIMITS.maxRequestsPerMinute },
    { key: 'dailyTokenBudget', label: 'Budget token harian per Manager', max: SMART_ASSISTANT_LIMITS.maxDailyTokenBudget },
];
const inputClass = 'mt-1 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900';

export function SmartAssistantConfigWorkspace({ api }: { api: SmartAssistantApi }) {
    const controller = useMemo(() => createAssistantConfigController(api, () => crypto.randomUUID()), [api]);
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const [draft, setDraft] = useState<Draft | null>(null); const [formError, setFormError] = useState<string | null>(null);
    const [confirmReload, setConfirmReload] = useState(false);
    useEffect(() => { void controller.load(); return () => controller.clear(); }, [controller]);
    useEffect(() => { setDraft(state.saved ? toDraft(state.saved) : null); setFormError(null); setConfirmReload(false); }, [state.saved]);
    const dirty = !!draft && !!state.saved && canonicalJson(draft) !== canonicalJson(toDraft(state.saved));
    const pending = !!state.probe && (!state.probe.result || state.probe.result.status === 'running');
    const locked = !!state.busy || pending;
    const models = state.capabilities?.models.filter(model => model.provider === draft?.provider) ?? [];
    const selected = models.find(model => model.modelId === draft?.modelId);
    const providerStatus = state.capabilities?.providers?.find(provider => provider.provider === draft?.provider);
    const reload = () => { if (dirty) setConfirmReload(true); else void controller.load(); };
    const save = async (event: React.FormEvent) => {
        event.preventDefault(); setFormError(null); if (!draft || !state.capabilities || locked || state.conflict) return;
        try {
            const config = validateConfig({ ...draft, limits: Object.fromEntries(Object.entries(draft.limits).map(([key, value]) => [key, numeric(value)])),
                memory: { enabled: draft.memory.enabled, maxTurns: numeric(draft.memory.maxTurns), maxTokens: numeric(draft.memory.maxTokens) },
                history: { retentionDays: numeric(draft.history.retentionDays) } }, state.capabilities.models);
            await controller.save(config);
        } catch { setFormError('Periksa model dan isi angka bulat positif sesuai batas. Batas waktu pembacaan tidak boleh melebihi batas permintaan.'); }
    };
    const numberField = (label: string, value: string, max: number, onChange: (value: string) => void) => <label className="min-w-0 space-y-1 text-sm">{label}<input type="number" min="1" max={max} step="1" required value={value} onChange={event => onChange(event.target.value)} className={inputClass} /><small className="block text-slate-500">1–{max.toLocaleString('id-ID')}</small></label>;
    return <main className="mx-auto max-w-5xl space-y-5 p-4 text-slate-800 md:p-6 dark:text-slate-100">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Settings className="text-emerald-700" /><h1 className="text-2xl font-semibold">Konfigurasi Smart Assistant</h1></div><Button variant="outline" disabled={locked} onClick={reload}>Muat versi terbaru</Button></header>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200"><strong>Konfigurasi global.</strong> Perubahan berlaku untuk seluruh pengguna Smart Assistant yang memiliki akses. Preferensi percakapan tidak mengubah pengaturan ini.</div>
        {state.error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-900/20 dark:text-rose-200">{state.error}</p>}
        {state.notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-900/20 dark:text-emerald-200">{state.notice}</p>}
        {confirmReload && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 p-3 text-sm"><span>Draft belum disimpan. Muat versi terbaru dan buang draft?</span><Button onClick={() => controller.load()}>Ya, muat versi terbaru</Button><Button variant="ghost" onClick={() => setConfirmReload(false)}>Batal</Button></div>}
        {state.phase !== 'ready' && <section aria-live="polite" className="rounded-xl border border-slate-200 p-6 dark:border-slate-700"><h2 className="font-semibold">{state.phase === 'loading' ? 'Memeriksa akses konfigurasi…' : state.phase === 'denied' ? 'Akses konfigurasi perlu diverifikasi kembali' : 'Layanan konfigurasi belum tersedia'}</h2><p className="mt-2 text-sm text-slate-500">{state.phase === 'denied' ? 'Masuk kembali atau muat ulang setelah hak akses diperbarui.' : 'Pengaturan tersedia setelah layanan siap. Kunci provider dikelola di sisi layanan.'}</p></section>}
        {draft && state.phase === 'ready' && <form onSubmit={save} onChange={() => setFormError(null)} className="space-y-5">
            <p className="text-sm text-slate-500">Versi tersimpan {state.saved!.version} · {dirty ? 'Draft belum disimpan' : 'Sesuai versi tersimpan'}. Perubahan dicatat dengan identitas dan versi pada layanan; metadata pengubah terakhir belum tersedia di halaman ini.</p>
            <fieldset disabled={locked} className="space-y-5">
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><h2 className="font-semibold">Provider dan keluaran</h2>
                    {state.capabilities?.runtimeReady === false && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Mode persiapan: pengaturan dapat disimpan, tetapi chat belum diaktifkan oleh layanan.</p>}
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} disabled={!draft.enabled && (state.capabilities?.runtimeReady === false || !selected || providerStatus?.configured === false)} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />Aktifkan modul</label>
                    <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm">Provider<select className={inputClass} value={draft.provider} onChange={event => setDraft({ ...draft, provider: event.target.value as ProviderId, modelId: null, enabled: false })}>{SUPPORTED_LLM_PROVIDERS.map(provider => <option key={provider} value={provider}>{PROVIDER_LABELS[provider]}</option>)}</select></label>
                        <label className="text-sm">Model terverifikasi<select className={inputClass} value={draft.modelId ?? ''} onChange={event => setDraft({ ...draft, modelId: event.target.value || null })}><option value="">Belum dipilih</option>{models.map(model => <option key={model.modelId} value={model.modelId}>{model.modelId}</option>)}</select></label></div>
                    <div role="status" className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800">
                        <p>{providerStatus ? providerStatus.configured ? 'Koneksi provider sudah dikonfigurasi di layanan.' : 'Koneksi provider belum lengkap. Pengelola perlu menyiapkan API key dan endpoint di layanan.' : 'Status koneksi belum tersedia dari layanan.'}</p>
                        {providerStatus?.baseUrl && <p className="mt-1 break-all text-xs text-slate-500">Endpoint: {providerStatus.baseUrl}</p>}
                        <p className="mt-1 text-xs text-slate-500">{models.length} model terverifikasi. ID model custom mengikuti nama persis pada provider, termasuk awalan organisasi bila ada.</p>
                    </div>
                    {!models.length && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Belum ada model yang lolos verifikasi capability untuk provider ini. Modul dapat disimpan dalam keadaan tidak aktif.</p>}
                    {selected && <p className="break-words text-xs text-slate-500">Tool calling dan structured output terverifikasi di {selected.verification.stage} · {selected.verification.checkedAt} · {selected.verification.reference}. Hasil ini terpisah dari uji koneksi saat ini.</p>}
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.allowAnalyticalImages} onChange={event => setDraft({ ...draft, allowAnalyticalImages: event.target.checked })} />Izinkan gambar analitis PNG</label>
                    <p className="text-xs text-slate-500">Pilih provider dan model, aktifkan modul, lalu simpan. Pergantian provider menonaktifkan draft sampai model baru dipilih. Tidak ada perpindahan provider otomatis. API key tetap disimpan di layanan.</p>
                </section>
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><h2 className="font-semibold">Memory dan riwayat</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.memory.enabled} onChange={event => setDraft({ ...draft, memory: { ...draft.memory, enabled: event.target.checked } })} />Izinkan memory percakapan (tetap opt-in per percakapan)</label>
                    <div className="grid gap-4 sm:grid-cols-3">{numberField('Maksimum giliran konteks', draft.memory.maxTurns, 12, value => setDraft({ ...draft, memory: { ...draft.memory, maxTurns: value } }))}{numberField('Batas konteks token', draft.memory.maxTokens, 4000, value => setDraft({ ...draft, memory: { ...draft.memory, maxTokens: value } }))}{numberField('Retensi riwayat (hari)', draft.history.retentionDays, 90, value => setDraft({ ...draft, history: { retentionDays: value } }))}</div><p className="text-xs text-slate-500">Memory off mempertahankan riwayat. Retensi hanya untuk storage assistant; penjadwalan cleanup dikelola layanan.</p>
                </section>
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"><h2 className="font-semibold">Batas analisis dan budget</h2><div className="grid gap-4 sm:grid-cols-2">{limits.map(field => <React.Fragment key={field.key}>{numberField(field.label, draft.limits[field.key], field.max, value => setDraft({ ...draft, limits: { ...draft.limits, [field.key]: value } }))}</React.Fragment>)}</div><p className="text-xs text-slate-500">Baris tampilan berbeda dari populasi query. Policy validasi dan metode analisis mengikuti aturan terversi pada layanan. Dua run bersamaan per Manager; budget harian memakai tanggal UTC.</p></section>
            </fieldset>
            {formError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{formError}</p>}
            <div className="flex flex-wrap items-center gap-3"><Button type="submit" loading={state.busy === 'save'} disabled={!dirty || locked || state.conflict}>Simpan konfigurasi global</Button>{state.conflict && <span role="status" className="text-sm text-amber-700">Muat versi terbaru untuk memeriksa hasil simpan.</span>}</div>
            <section className="space-y-3 rounded-xl border border-slate-200 p-5 dark:border-slate-700"><h2 className="font-semibold">Uji koneksi provider</h2><p className="text-sm text-slate-500">Uji memakai konfigurasi tersimpan versi {state.saved!.version}, prompt tetap tanpa data QC, dan diperhitungkan dalam budget. Simpan draft sebelum menjalankan uji baru.</p>
                <Button type="button" variant="outline" disabled={dirty || locked || state.conflict || !state.saved!.modelId} onClick={() => controller.probe()}>Uji koneksi</Button>
                {pending && <Button type="button" variant="outline" disabled={!!state.busy || state.conflict} onClick={() => controller.probe(true)}>Periksa uji yang sama</Button>}
                {state.probe && <div role="status" className="space-y-1 break-words text-sm"><p>Request {state.probe.id} · konfigurasi versi {state.probe.version}</p><p>{!state.probe.result ? 'Hasil belum diterima; pemeriksaan ulang memakai request ID yang sama.' : state.probe.result.status === 'running' ? 'Uji masih berjalan.' : state.probe.result.status === 'completed' ? state.probe.historical ? 'Permintaan uji terselesaikan. Hasil historis/replay ini tidak memverifikasi konfigurasi terkini.' : 'Koneksi terverifikasi pada uji ini.' : 'Uji berakhir tanpa koneksi yang terverifikasi.'}</p></div>}
            </section>
        </form>}
    </main>;
}
