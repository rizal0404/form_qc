import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { ECharts } from 'echarts';
import type { AnswerResponse, ChartSpec, Dataset } from '../../shared/smartAssistant/contracts';
import type { AnswerResponseV3 } from '../../shared/smartAssistant/contractsV3';
import { validateAnswerResponseV3 } from '../../shared/smartAssistant/contractsV3';
import { buildAssistantChart, datasetCaption, formatAssistantValue, validatedAnswer } from '../../services/domain/smartAssistant';
import { useTheme } from '../ThemeProvider';
import { Button } from '../ui/Button';

const stateLabels = { COMPLETE: 'Lengkap', PARTIAL: 'Sebagian data', EMPTY: 'Tidak ada data', ERROR: 'Pembacaan gagal', NEEDS_CLARIFICATION: 'Perlu pilihan tambahan', REFUSED: 'Permintaan ditolak' };

/** Small Markdown subset represented as React nodes. Raw HTML/links never become DOM. */
function SafeText({ text }: { text: string }) {
    return <span className="whitespace-pre-wrap break-words">{text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong>
            : part.startsWith('`') && part.endsWith('`') ? <code key={index} className="rounded bg-slate-100 px-1 dark:bg-slate-800">{part.slice(1, -1)}</code>
                : part.startsWith('*') && part.endsWith('*') ? <em key={index}>{part.slice(1, -1)}</em> : <React.Fragment key={index}>{part}</React.Fragment>)}</span>;
}

export function AssistantDatasetTable({ dataset, columnIds }: { dataset: Dataset; columnIds?: readonly string[] }) {
    // Keep the server's explanation visible even if the model selects only statistical columns.
    const selected = columnIds ? [...columnIds] : dataset.columns.map(column => column.id);
    if (selected.some(id => ['mean', 'minimum', 'maximum'].includes(id))) {
        for (const id of ['availability', 'valid_count', 'excluded_count', 'provisional_valid_count']) {
            if (dataset.columns.some(column => column.id === id) && !selected.includes(id)) selected.push(id);
        }
    }
    const columns = selected.map(id => dataset.columns.find(column => column.id === id)!);
    return <div role="region" aria-label={`Tabel ${dataset.label}`} tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
        <table className="w-full text-left text-sm">
            <caption className="px-3 py-2 text-left text-xs text-slate-500 dark:text-slate-400">{dataset.label} · Nilai kosong ditulis “Tidak tersedia”.</caption>
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800"><tr>{columns.map(column => <th scope="col" key={column.id} className="whitespace-nowrap px-3 py-2 font-semibold">{column.label}{column.unit ? ` (${column.unit})` : column.role === 'measure' && column.unit === null ? ' (unit belum diketahui)' : ''}</th>)}</tr></thead>
            <tbody>{dataset.rows.map(row => <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">{columns.map(column => <td key={column.id} className="whitespace-nowrap px-3 py-2 tabular-nums">{formatAssistantValue(row.values[column.id])}</td>)}</tr>)}</tbody>
        </table>
        {!dataset.rows.length && <p className="p-3 text-sm text-slate-500">Tidak ada baris untuk pilihan ini.</p>}
    </div>;
}

function Provenance({ dataset }: { dataset: Dataset }) {
    const counts = dataset.counts;
    return <div className="space-y-2 break-words rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
        <p className="font-semibold">{datasetCaption(dataset)}</p>
        <p>Sampel: {dataset.filters.sampleIds.join(', ')} · Parameter: {dataset.filters.parameterCodes.join(', ')} · {dataset.filters.sourceField === 'values' ? 'Hasil laboratorium' : 'Nilai produksi'} · {dataset.filters.validationMode === 'confirmed_only' ? 'Hanya tervalidasi' : 'Termasuk belum tervalidasi'}</p>
        <p>{counts ? `Observasi ${counts.total} · valid ${counts.valid} · kosong ${counts.missing} · invalid ${counts.invalid} · excluded ${counts.excluded} · provisional ${counts.provisional}` : 'Jumlah populasi belum dapat ditetapkan.'}</p>
        {dataset.display.truncated && <p className="font-semibold text-amber-700 dark:text-amber-300">Tampilan dibatasi ({dataset.display.reason}); jumlah observasi tetap mencakup populasi query.</p>}
        <p>Query: {dataset.provenance.queriedAt} · Pembaruan sumber: {dataset.provenance.sourceUpdatedAt ?? 'belum diketahui'} · Import sumber: {dataset.provenance.sourceImportedAt ?? 'belum diketahui'}</p>
        <p>Policy: {dataset.provenance.validationPolicyVersion} · Target: {dataset.provenance.targetVersion ?? 'belum diketahui / tidak berlaku'} · Mapping: {dataset.provenance.mappingVersion ?? 'belum diketahui / tidak berlaku'} · Sumber: {dataset.provenance.sourceIds.join(', ')}</p>
    </div>;
}

function canvasPng(chart: ECharts, caption: string): Promise<Blob> {
    // A canvas produced by the trusted renderer; no remote media, SVG or model URL.
    const source = chart.renderToCanvas({ pixelRatio: 2, backgroundColor: '#ffffff' });
    const canvas = document.createElement('canvas'); canvas.width = source.width;
    const context = canvas.getContext('2d'); if (!context) throw new Error('CANVAS_UNAVAILABLE');
    context.font = '20px sans-serif'; const lines: string[] = []; let line = '';
    for (const word of caption.split(' ')) { if (line && context.measureText(line + word).width > canvas.width - 32) { lines.push(line); line = ''; } line += word + ' '; }
    lines.push(line); canvas.height = source.height + lines.length * 24 + 32;
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(source, 0, 0);
    context.fillStyle = '#334155'; context.font = '20px sans-serif';
    lines.forEach((text, index) => context.fillText(text, 16, source.height + 28 + index * 24));
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob && blob.size <= 5 * 1024 * 1024 ? resolve(blob) : reject(new Error('PNG_UNAVAILABLE')), 'image/png'));
}

function TrustedVisual({ answer, spec, image, alt, caption, authorizeExport, allowEvidenceFreeRows = false }: {
    answer: AnswerResponse; spec: ChartSpec; image: boolean; alt?: string; caption?: string; authorizeExport: () => Promise<boolean>;
    allowEvidenceFreeRows?: boolean;
}) {
    const { resolvedTheme } = useTheme();
    const chart = useRef<ECharts | null>(null); const mounted = useRef(true); const objectUrl = useRef<string | null>(null);
    const [url, setUrl] = useState<string | null>(null); const [failed, setFailed] = useState(false); const [exporting, setExporting] = useState(false);
    const dataset = answer.datasets.find(item => item.id === spec.datasetId)!;
    const option = useMemo(() => { try { return buildAssistantChart(answer, spec, { allowEvidenceFreeRows }); } catch { return null; } }, [answer, spec, allowEvidenceFreeRows]);
    const provenance = `${caption ? caption + ' · ' : ''}${datasetCaption(dataset)} · query ${dataset.provenance.queriedAt} · sumber diperbarui ${dataset.provenance.sourceUpdatedAt ?? 'belum diketahui'}`;
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }; }, []);
    const ready = async (instance: ECharts) => {
        chart.current = instance;
        if (!image) return;
        try {
            const blob = await canvasPng(instance, provenance);
            if (!mounted.current) return;
            if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
            objectUrl.current = URL.createObjectURL(blob); setUrl(objectUrl.current);
        } catch { if (mounted.current) setFailed(true); }
    };
    const download = async () => {
        if (!chart.current || exporting) return;
        setExporting(true);
        try {
            if (!await authorizeExport() || !mounted.current) return;
            const blob = await canvasPng(chart.current, provenance); if (!mounted.current) return;
            const downloadUrl = URL.createObjectURL(blob); const link = document.createElement('a');
            link.href = downloadUrl; link.download = `qc-${answer.runId}-${spec.kind}.png`; link.click();
            setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        } catch { if (mounted.current) setFailed(true); }
        finally { if (mounted.current) setExporting(false); }
    };
    return <figure className="min-w-0 space-y-3">
        {option && !failed && <div role={image ? undefined : 'img'} aria-hidden={image} aria-label={image ? undefined : `${spec.title}. Data lengkap tersedia di tabel alternatif.`} className={image ? 'sr-only' : ''}>
            <ReactECharts option={option} style={{ height: 320, width: image ? 680 : '100%' }} theme={image || resolvedTheme === 'light' ? undefined : 'dark'}
                opts={{ renderer: 'canvas' }} notMerge onChartReady={ready} />
        </div>}
        {image && url && !failed && <img src={url} alt={alt ?? spec.title} className="max-w-full rounded-lg border border-slate-200" />}
        {image && option && !url && !failed && <p role="status" className="text-sm text-slate-500">Membuat gambar analitis…</p>}
        {(!option || failed) && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Visual belum dapat dirender. Data tetap tersedia pada tabel berikut.</p>}
        <figcaption className="break-words text-xs text-slate-500 dark:text-slate-400">{provenance}</figcaption>
        {option && !failed && <Button size="sm" variant="outline" loading={exporting} onClick={download}>Unduh PNG</Button>}
        <p className="text-xs text-slate-500">Nilai kosong tidak diisi nol. Titik tanpa nilai numerik tidak digambar.</p>
        <details open={!option || failed}><summary className="cursor-pointer py-2 text-sm font-medium">Tabel alternatif {spec.title}</summary><AssistantDatasetTable dataset={dataset} columnIds={[...new Set([spec.xColumnId, ...spec.yColumnIds, ...(spec.zColumnId ? [spec.zColumnId] : [])])]} /></details>
    </figure>;
}

class VisualBoundary extends React.Component<{ children: React.ReactNode; dataset: Dataset }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() { return this.state.failed ? <><p role="status">Visual tidak tersedia; gunakan tabel.</p><AssistantDatasetTable dataset={this.props.dataset} /></> : this.props.children; }
}

export function AssistantAnswer({ answer, historical, onEvidence, authorizeExport }: {
    answer: AnswerResponse | AnswerResponseV3; historical: boolean; onEvidence: () => void; authorizeExport: () => Promise<boolean>;
}) {
    const isV3 = answer.contractVersion === 'smart-assistant-contract-v3';
    let v3: AnswerResponseV3 | null = null;
    let safe: AnswerResponse;
    try {
        if (isV3) v3 = validateAnswerResponseV3(answer);
        safe = validatedAnswer(answer, { allowEvidenceFreeRows: isV3 });
    } catch { return <p role="alert">Jawaban tidak lolos pemeriksaan. Angka dan visual tidak ditampilkan.</p>; }
    return <section className="min-w-0 space-y-4" aria-label="Jawaban Smart Assistant">
        <div className="flex flex-wrap items-center gap-2 text-xs"><span className={`rounded-full px-2.5 py-1 font-semibold ${safe.status === 'COMPLETE' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200'}`}>{stateLabels[safe.status]}</span>
            {historical && <span className="font-medium text-slate-500">Snapshot riwayat · bukan data terkini</span>}</div>
        {v3 && <div className="space-y-1 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
            <p className="font-semibold">Konteks analisis v3 · {v3.snapshot ? `ditanyakan ${v3.snapshot.queriedAt} · drift ${v3.snapshot.drift}` : 'tanpa pembacaan data QC'}</p>
            {v3.assumptions.map((item, index) => <p key={index}>{item.code}: {item.text} · sumber {item.source}</p>)}
            {v3.nextActions.map((item, index) => <p key={index}>Berikutnya: {item}</p>)}
        </div>}
        {safe.warnings.map((warning, index) => <p key={index} role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{warning.message}</p>)}
        {safe.status === 'NEEDS_CLARIFICATION' && <p>Perjelas sampel, parameter, periode, atau pembanding pada pertanyaan berikutnya.</p>}
        {safe.status === 'EMPTY' && <p>Tidak ada observasi pada filter terpilih. Sesuaikan periode atau pilihan sampel.</p>}
        {safe.status === 'ERROR' && <p>Data belum dapat dibaca. Tidak ada angka yang dapat disimpulkan dari hasil ini.</p>}
        {safe.blocks.map((block, index) => block.type === 'text' ? <p key={index} className="text-sm leading-7">{block.segments.map((segment, part) => {
            if (segment.type === 'literal') return <SafeText key={part} text={segment.text} />;
            const dataset = safe.datasets.find(item => item.id === segment.reference.datasetId)!;
            const row = dataset.rows.find(item => item.id === segment.reference.rowId)!;
            return isV3 ? <span key={part} className="font-semibold">{formatAssistantValue(row.values[segment.reference.columnId])}</span>
                : <button key={part} type="button" onClick={onEvidence} className="rounded px-1 font-semibold text-emerald-800 underline decoration-dotted underline-offset-4 dark:text-emerald-200" title={`Evidence ${dataset.label}`}>{formatAssistantValue(row.values[segment.reference.columnId])}</button>;
        })}</p> : block.type === 'table' ? <AssistantDatasetTable key={index} dataset={safe.datasets.find(item => item.id === block.datasetId)!} columnIds={block.columnIds} />
            : <VisualBoundary key={index} dataset={safe.datasets.find(item => item.id === block.spec.datasetId)!}><TrustedVisual answer={safe} spec={block.spec}
                image={block.type === 'image'} alt={block.type === 'image' ? block.alt : undefined} caption={block.type === 'image' ? block.caption : undefined} authorizeExport={authorizeExport} allowEvidenceFreeRows={isV3} /></VisualBoundary>)}
        {safe.datasets.map(dataset => <Provenance key={dataset.id} dataset={dataset} />)}
        {safe.datasets.length > 0 && !isV3 && <div className="flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" onClick={onEvidence}>Lihat evidence</Button><span className="text-xs text-slate-500">{safe.evidence.length} rujukan representatif di jawaban; seluruh evidence tersedia melalui pagination.</span></div>}
        {safe.datasets.length > 0 && isV3 && <p className="text-xs text-slate-500">Ringkasan ini memakai agregasi populasi; raw evidence per record tidak disimpan dalam snapshot.</p>}
    </section>;
}
