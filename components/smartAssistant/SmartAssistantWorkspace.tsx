import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { MessageSquare, Plus, Send, Square, RefreshCw } from 'lucide-react';
import type { AssistantCatalog, SmartAssistantApi } from '../../shared/smartAssistant/api';
import type { Presentation, SourceField, QcValidationMode, ResolvedFilters } from '../../shared/smartAssistant/contracts';
import { SMART_ASSISTANT_CONTRACT_VERSION_V3 } from '../../shared/smartAssistant/contracts';
import { createAssistantUiController } from '../../services/smartAssistant/uiController';
import { assistantErrorMessage } from '../../services/domain/smartAssistant';
import { Button } from '../ui/Button';
import { AssistantAnswer } from './AssistantAnswer';
import { AssistantEvidence } from './AssistantEvidence';

type Sample = AssistantCatalog['rows'][number];
const inputClass = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
const examples = ['Bagaimana kualitas klinker kemarin?', 'Cek penyebab FCaO klinker CL 5 >1.5%', 'Apa arti standar deviasi?', 'Bandingkan kualitas klinker minggu ini dan sebelumnya.'];

function completeFilters(samples: readonly Sample[], codes: readonly string[], from: string, to: string,
    sourceField: SourceField, validationMode: QcValidationMode): ResolvedFilters | null {
    if (!samples.length || !codes.length || !from || !to) return null;
    return { sampleIds: samples.map(sample => sample.id), parameterCodes: [...codes], dateFrom: from, dateTo: to, sourceField, validationMode };
}

/** The production view is injected with api.smartAssistant. Fixtures never replace the application API factory. */
export function SmartAssistantWorkspace({ api }: { api: SmartAssistantApi }) {
    const controller = useMemo(() => createAssistantUiController(api, () => crypto.randomUUID()), [api]);
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
    const [question, setQuestion] = useState(''); const [samples, setSamples] = useState<Sample[]>([]); const [codes, setCodes] = useState<string[]>([]);
    const [from, setFrom] = useState(''); const [to, setTo] = useState('');
    const [sourceField, setSourceField] = useState<SourceField>('values'); const [validationMode, setValidationMode] = useState<QcValidationMode>('include_provisional');
    const [presentation, setPresentation] = useState<Presentation>('auto'); const [memory, setMemory] = useState(false);
    const [resetMemory, setResetMemory] = useState(false); const [confirmDelete, setConfirmDelete] = useState(false); const [formError, setFormError] = useState<string | null>(null);
    const textarea = useRef<HTMLTextAreaElement>(null); const scopeDetails = useRef<HTMLDetailsElement>(null); const hydrated = useRef<string | null>(null);
    useEffect(() => { void controller.initialize(); return () => controller.clear(); }, [controller]);
    useEffect(() => { if (state.phase === 'denied') { setQuestion(''); setSamples([]); setCodes([]); setMemory(false); setConfirmDelete(false); setFormError(null); } }, [state.phase]);
    useEffect(() => {
        if (!state.conversationId) { hydrated.current = null; return; }
        if (hydrated.current === state.conversationId || !state.turns.some(turn => turn.historical)) return;
        hydrated.current = state.conversationId;
        const lastRequest = state.turns.at(-1)?.request;
        const filters = lastRequest && 'filters' in lastRequest ? lastRequest.filters : null;
        const rows = state.catalog?.rows ?? [];
        setSamples(rows.filter(row => state.conversationSamples.includes(row.id)));
        setMemory(state.memoryEnabled);
        setFrom(filters?.dateFrom ?? ''); setTo(filters?.dateTo ?? ''); setCodes(filters?.parameterCodes ?? []);
        setSourceField(filters?.sourceField ?? 'values'); setValidationMode(filters?.validationMode ?? 'include_provisional');
    }, [state.conversationId, state.turns, state.catalog, state.conversationSamples, state.memoryEnabled]);
    const parameters = samples.length ? samples[0].parameters.filter(parameter => samples.every(sample => sample.parameters.some(item => item.code === parameter.code))) : [];
    const locked = !!state.busy || !!state.pending;
    const available = state.phase === 'ready';
    const filters = completeFilters(samples, codes, from, to, sourceField, validationMode);
    const canSend = available && state.capabilities?.enabled && !locked && question.trim().length > 0;
    const submit = async (event: React.FormEvent) => {
        event.preventDefault(); setFormError(null);
        if (!canSend) return;
        if (codes.some(code => !parameters.some(item => item.code === code))) { setFormError('Pilih parameter yang tersedia pada seluruh sampel.'); return; }
        if (filters) {
            const days = (Date.parse(`${filters.dateTo}T00:00:00Z`) - Date.parse(`${filters.dateFrom}T00:00:00Z`)) / 86_400_000 + 1;
            if (days < 1 || days > 90) { setFormError('Periode analisis harus berurutan dan paling lama sembilan puluh hari.'); return; }
        }
        try {
            const previousTurns = state.turns.length;
            const entityHints = [...samples.map(sample => sample.name), ...codes.map(code => parameters.find(item => item.code === code)?.name ?? code)];
            const periodHint = from && to ? from + ' sampai ' + to : null;
            const sent = controller.send(question.trim(), filters, presentation, memory, samples.map(sample => sample.id),
                { entityHints, periodHint, validationMode });
            await sent;
            if (controller.getSnapshot().turns.length > previousTurns) setQuestion('');
        } catch { setFormError(assistantErrorMessage('NEEDS_CLARIFICATION')); }
    };
    const toggleSample = (sample: Sample) => {
        const next = samples.some(item => item.id === sample.id) ? samples.filter(item => item.id !== sample.id) : [...samples, sample];
        if (next.length > 20) { setFormError('Maksimum dua puluh sampel per percakapan.'); return; }
        setSamples(next); setCodes(codes.filter(code => next.every(item => item.parameters.some(parameter => parameter.code === code))));
    };
    const newChat = () => { controller.newConversation(); setSamples([]); setCodes([]); setFrom(''); setTo(''); setSourceField('values'); setValidationMode('include_provisional'); setPresentation('auto'); setQuestion(''); setMemory(false); setConfirmDelete(false); setFormError(null); textarea.current?.focus(); };

    return <main className="mx-auto w-full max-w-[1440px] space-y-5 p-4 text-slate-800 md:p-6 dark:text-slate-100">
        <header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200"><MessageSquare size={22} /></div><div><h1 className="text-2xl font-semibold tracking-tight">Smart Assistant</h1><p className="text-sm text-slate-500 dark:text-slate-400">Analisis QC dalam scope Anda, dengan evidence sumber.</p></div></div>
            <span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium dark:border-slate-700">{state.capabilities?.enabled ? 'Layanan tersedia' : 'Layanan belum aktif'}</span></header>
        {state.error && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">{state.error}</div>}
        {!available && <section className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-700 dark:bg-slate-900" aria-live="polite"><h2 className="font-semibold">{state.phase === 'loading' ? 'Memeriksa akses dan memuat katalog…' : state.phase === 'denied' ? 'Akses perlu diverifikasi kembali' : 'Smart Assistant belum tersedia'}</h2><p className="mt-2 text-sm text-slate-500">{state.phase === 'denied' ? 'Masuk kembali atau muat ulang halaman setelah hak akses diperbarui.' : 'Chat dapat digunakan setelah layanan dan sumber data diaktifkan oleh pengelola.'}</p>{state.phase !== 'loading' && state.phase !== 'denied' && <Button className="mt-4" variant="outline" onClick={() => controller.initialize()}>Periksa layanan</Button>}</section>}
        {available && <div className="grid min-w-0 gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
            <aside className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900" aria-label="Riwayat pribadi">
                <Button className="w-full" icon={<Plus size={16} />} disabled={locked} onClick={newChat}>Percakapan baru</Button>
                <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Riwayat Anda</h2><Button size="sm" variant="ghost" aria-label="Muat ulang riwayat" disabled={locked} onClick={() => controller.initialize()}><RefreshCw size={14} /></Button></div>
                <div className="max-h-56 space-y-1 overflow-auto lg:max-h-[65vh]">{state.conversations.map(conversation => <button key={conversation.id} type="button" disabled={locked} aria-current={state.conversationId === conversation.id ? 'true' : undefined}
                    onClick={() => { setConfirmDelete(false); setQuestion(''); void controller.open(conversation.id); }} className={`w-full rounded-lg p-2.5 text-left text-sm disabled:opacity-50 ${state.conversationId === conversation.id ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                    <span className="block truncate font-medium">{conversation.title}</span><span className="text-xs text-slate-500">{conversation.updated_at.slice(0, 10)} · memory {conversation.memory_enabled ? 'on' : 'off'}</span></button>)}
                    {!state.conversations.length && <p className="py-3 text-sm text-slate-500">Belum ada percakapan tersimpan.</p>}</div>
                <p className="text-xs leading-5 text-slate-500">Riwayat pribadi tersimpan di layanan sesuai retensi. Data chat tidak disimpan pada browser.</p>
            </aside>
            <div className="min-w-0 space-y-4">
                {!state.capabilities?.enabled && <p role="status" className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">Layanan belum aktif. Riwayat dapat dibaca sesuai akses Anda; pengiriman chat belum tersedia.</p>}
                <section aria-label="Konteks analisis aktif" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                    <span className="mr-1 text-xs font-semibold text-slate-500">Konteks opsional</span>
                    {samples.map(sample => <button key={sample.id} type="button" disabled={locked || (!!state.conversationId && !state.conversationSamples.includes(sample.id))}
                        onClick={() => toggleSample(sample)} aria-label={`Hapus konteks sampel ${sample.name}`}
                        className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-900/30 dark:text-emerald-100">{sample.name} ×</button>)}
                    {codes.map(code => { const parameter = parameters.find(item => item.code === code); return <button key={code} type="button" disabled={locked}
                        onClick={() => setCodes(current => current.filter(item => item !== code))} aria-label={`Hapus konteks parameter ${parameter?.name ?? code}`}
                        className="rounded-full bg-sky-50 px-2.5 py-1 text-xs text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:bg-sky-900/30 dark:text-sky-100">{parameter?.name ?? code} ×</button>; })}
                    {(from || to) && <button type="button" disabled={locked} onClick={() => { setFrom(''); setTo(''); }} aria-label="Hapus konteks periode"
                        className="rounded-full bg-violet-50 px-2.5 py-1 text-xs text-violet-900 hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-900/30 dark:text-violet-100">{from || 'awal belum diisi'} – {to || 'akhir belum diisi'} ×</button>}
                    {(state.contractVersion !== SMART_ASSISTANT_CONTRACT_VERSION_V3 || !!filters) && <button type="button" disabled={locked} onClick={() => setSourceField(value => value === 'values' ? 'production_values' : 'values')}
                        className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">{sourceField === 'values' ? 'Hasil laboratorium' : 'Nilai produksi'}</button>}
                    <button type="button" disabled={locked} onClick={() => setValidationMode(value => value === 'include_provisional' ? 'confirmed_only' : 'include_provisional')}
                        className="rounded-full border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">{validationMode === 'confirmed_only' ? 'Hanya tervalidasi' : 'Termasuk provisional'}</button>
                    {!samples.length && !codes.length && !from && !to && <span className="text-xs text-slate-500">Belum ada filter manual; Anda dapat mulai dengan pertanyaan.</span>}
                    <Button size="sm" variant="ghost" disabled={locked} onClick={() => { if (scopeDetails.current) scopeDetails.current.open = true; scopeDetails.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}>Ubah konteks</Button>
                </section>
                <details ref={scopeDetails} id="assistant-scope" onToggle={event => { if (event.currentTarget.open && !state.catalog && state.busy !== 'catalog') void controller.catalog(null); }} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"><summary className="cursor-pointer text-sm font-semibold">Konteks dan batas analisis · opsional</summary>
                    <div className="mt-4 space-y-4">
                        <fieldset disabled={locked} className="min-w-0"><legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Sampel yang dapat diakses</legend>
                            <div className="grid max-h-40 gap-2 overflow-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2 dark:border-slate-700">{state.catalog?.rows.map(sample => <label key={sample.id} className="flex min-w-0 items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-emerald-700" checked={samples.some(item => item.id === sample.id)} onChange={() => toggleSample(sample)} disabled={!!state.conversationId && !state.conversationSamples.includes(sample.id)} /><span className="break-words">{sample.name}{sample.category && <small className="ml-1 text-slate-500">{sample.category}</small>}</span></label>)}
                                {!state.catalog?.rows.length && <p className="text-sm text-slate-500">{state.busy === 'catalog' ? 'Memuat sampel yang dapat diakses…' : 'Tidak ada sampel tersedia dalam scope saat ini.'}</p>}</div>
                            {samples.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{samples.map(sample => <button type="button" key={sample.id} disabled={locked} onClick={() => toggleSample(sample)} aria-label={`Hapus pilihan ${sample.name}`} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100">{sample.name} ×</button>)}</div>}
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500"><span>{state.catalog?.totalSamples === undefined ? `${state.catalog?.rows.length ?? 0} sampel pada katalog` : `${state.catalog.totalSamples} sampel dalam scope`}{state.catalog?.completeness === 'PARTIAL' ? ' · halaman katalog dibatasi' : ''}</span>
                                {state.catalog?.nextCursor && <Button size="sm" variant="ghost" disabled={locked} onClick={() => controller.catalog(state.catalog!.nextCursor!)}>Sampel berikutnya</Button>}
                                <Button size="sm" variant="ghost" disabled={locked} onClick={() => controller.catalog(null)}>Awal katalog</Button></div>
                        </fieldset>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><label className="space-y-1 text-xs font-medium">Tanggal mulai (opsional)<input className={inputClass} type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} disabled={locked} /></label><label className="space-y-1 text-xs font-medium">Tanggal akhir (inklusif, opsional)<input className={inputClass} type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} disabled={locked} /></label>
                            <label className="space-y-1 text-xs font-medium">Field sumber<select className={inputClass} value={sourceField} onChange={event => setSourceField(event.target.value as SourceField)} disabled={locked}><option value="values">Hasil laboratorium</option><option value="production_values">Nilai produksi</option></select></label>
                            <label className="space-y-1 text-xs font-medium">Validasi<select className={inputClass} value={validationMode} onChange={event => setValidationMode(event.target.value as QcValidationMode)} disabled={locked}><option value="confirmed_only">Hanya tervalidasi</option><option value="include_provisional">Termasuk belum tervalidasi</option></select></label></div>
                        <p className="text-xs text-slate-500">{validationMode === 'confirmed_only' ? 'Hanya hasil dengan validasi formal yang dianalisis. Hasil yang sudah diisi tetapi belum divalidasi akan dikecualikan.' : 'Hasil yang sudah diisi tetapi belum divalidasi ikut dianalisis dan diberi label. Record ditolak, terjadwal, atau berhenti tetap dikecualikan.'}</p>
                        <fieldset disabled={locked}><legend className="mb-2 text-xs font-medium">Parameter bersama pada sampel terpilih</legend><div className="flex flex-wrap gap-3">{parameters.map(parameter => <label key={parameter.code} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-emerald-700" checked={codes.includes(parameter.code)} onChange={() => setCodes(codes.includes(parameter.code) ? codes.filter(code => code !== parameter.code) : codes.length < 20 ? [...codes, parameter.code] : codes)} />{parameter.name} ({parameter.code})</label>)}{!parameters.length && <p className="text-sm text-slate-500">Pilih sampel untuk melihat parameter yang tersedia.</p>}</div></fieldset>
                        <p className="text-xs text-slate-500">Maksimum dua puluh sampel/parameter dan sembilan puluh hari. Pilihan konteks hanya mempersempit analisis; hak akses tetap ditentukan server. Periode boleh ditulis dalam pertanyaan.</p>
                    </div>
                </details>
                {state.conversationId && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"><span>Memory {state.memoryEnabled ? 'on' : 'off'} · Riwayat tetap tersimpan</span><label className="flex items-center gap-2"><input type="checkbox" checked={resetMemory} onChange={event => setResetMemory(event.target.checked)} disabled={locked} />Memory setelah reset</label><Button size="sm" variant="ghost" disabled={locked} onClick={() => controller.reset(resetMemory)}>Reset memory</Button><Button size="sm" variant="ghost" disabled={locked} onClick={() => setConfirmDelete(!confirmDelete)}>Hapus percakapan</Button>
                    {confirmDelete && <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-rose-50 p-3 text-rose-900 dark:bg-rose-900/20 dark:text-rose-200"><span>Hapus riwayat percakapan ini?</span><Button size="sm" variant="danger" disabled={locked} onClick={() => { setConfirmDelete(false); void controller.remove(); setQuestion(''); setSamples([]); setCodes([]); }}>Ya, hapus riwayat</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Batal</Button></div>}</div>}
                <section aria-label="Percakapan QC" className="min-w-0 space-y-4">
                    {!state.turns.length && <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900"><h2 className="font-semibold">Apa yang ingin Anda periksa?</h2><p className="mt-2 text-sm text-slate-500">Tulis pertanyaan dengan bahasa sehari-hari. Filter sampel, parameter, dan periode dapat ditambahkan bila diperlukan.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{examples.map(example => <button key={example} type="button" onClick={() => { setQuestion(example); textarea.current?.focus(); }} disabled={locked} className="rounded-lg border border-slate-200 p-3 text-left text-sm hover:border-emerald-600 dark:border-slate-700">{example}</button>)}</div></div>}
                    {state.turns.map(turn => <article key={turn.request.clientRequestId} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"><div className="border-b border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40"><p className="mb-1 text-xs font-semibold text-slate-500">Anda</p><p className="whitespace-pre-wrap break-words text-sm">{turn.request.question}</p></div><div className="min-w-0 p-4 sm:p-5">{turn.response ? <AssistantAnswer answer={turn.response} historical={turn.historical} onEvidence={() => { if (!state.busy) void controller.evidence(turn.response!.runId); }} authorizeExport={() => controller.authorizeExport(turn.response!.runId)} />
                        : <p role="status" className="text-sm text-slate-500">{state.pending?.clientRequestId === turn.request.clientRequestId ? state.busy === 'chat' ? 'Menunggu layanan membaca data dan menyusun jawaban…' : 'Hasil belum diterima. Periksa permintaan yang sama.' : 'Run tersimpan tanpa jawaban yang tersedia.'}</p>}</div></article>)}
                </section>
                {state.pending && <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"><span>Request {state.pending.clientRequestId} · pemeriksaan ulang memakai payload yang sama.</span><Button size="sm" variant="outline" disabled={!!state.busy} onClick={() => controller.retry()}>Periksa permintaan yang sama</Button></div>}
                <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                    <label htmlFor="assistant-question" className="block text-sm font-semibold">Tanya Smart Assistant</label><textarea ref={textarea} id="assistant-question" rows={3} maxLength={4000} value={question} disabled={locked || !state.capabilities?.enabled} onChange={event => setQuestion(event.target.value)}
                        onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void submit(event); } }} placeholder="Contoh: Bagaimana kualitas klinker kemarin?" className={`${inputClass} resize-y`} aria-describedby="assistant-composer-help" />
                    {formError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{formError}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-xs font-medium">Format<select aria-label="Format jawaban" value={presentation} onChange={event => setPresentation(event.target.value as Presentation)} disabled={locked} className="rounded-md border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-600"><option value="auto">Otomatis</option><option value="text">Teks</option><option value="table">Tabel</option><option value="chart">Grafik</option><option value="image">Gambar PNG</option></select></label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={memory} disabled={locked || !!state.conversationId} onChange={event => setMemory(event.target.checked)} />Memory percakapan (opt-in)</label></div>
                        {state.busy === 'chat' ? <Button type="button" variant="outline" icon={<Square size={14} />} onClick={() => controller.cancel()}>Hentikan menunggu</Button> : <Button type="submit" disabled={!canSend} icon={<Send size={14} />}>Kirim pertanyaan</Button>}</div>
                    <p id="assistant-composer-help" className="text-xs text-slate-500">Ctrl/⌘ + Enter untuk mengirim · {question.length}/4000 karakter. Konteks kosong tidak memperluas hak akses; layanan dapat meminta klarifikasi bila perlu.</p>
                </form>
            </div>
        </div>}
        {available && state.evidence && <AssistantEvidence evidence={state.evidence} controller={controller} busy={!!state.busy} />}
    </main>;
}
