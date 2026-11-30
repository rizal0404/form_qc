import React, { useEffect, useRef } from 'react';
import type { AssistantUiController, AssistantUiState } from '../../services/smartAssistant/uiController';
import { formatAssistantValue } from '../../services/domain/smartAssistant';
import { Button } from '../ui/Button';

export function AssistantEvidence({ evidence, controller, busy }: {
    evidence: NonNullable<AssistantUiState['evidence']>; controller: AssistantUiController; busy: boolean;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => { const element = dialog.current; const previous = document.activeElement as HTMLElement | null;
        element?.showModal(); return () => { element?.close(); previous?.focus(); }; }, []);
    return <dialog ref={dialog} onCancel={event => { event.preventDefault(); controller.closeEvidence(); }} aria-labelledby="assistant-evidence-title"
        className="m-auto max-h-[90vh] w-[min(96vw,1100px)] rounded-xl bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-900/50 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700"><div><h2 id="assistant-evidence-title" className="font-semibold">Evidence sumber</h2><p className="break-all text-xs text-slate-500">Run {evidence.runId} · {evidence.page.totalCount === undefined ? 'Jumlah belum tersedia' : `${evidence.page.totalCount} observasi`} · Halaman {evidence.index + 1}</p></div><Button size="sm" variant="ghost" disabled={busy} onClick={() => controller.closeEvidence()}>Tutup evidence</Button></div>
        <div role="region" aria-label="Baris evidence" tabIndex={0} className="max-h-[60vh] overflow-auto">
            <table className="w-full text-left text-xs"><caption className="p-3 text-left text-slate-500">Absent, null, dan invalid ditampilkan terpisah. Angka nol adalah nilai valid.</caption>
                <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800"><tr>{['Record / sampel', 'Tanggal / parameter', 'Nilai', 'Klasifikasi', 'Waktu / provenance'].map(label => <th key={label} scope="col" className="whitespace-nowrap px-3 py-2">{label}</th>)}</tr></thead>
                <tbody>{evidence.page.rows.map(row => <tr key={row.id} className="border-t border-slate-200 align-top dark:border-slate-700">
                    <td className="px-3 py-3"><p>{row.sourceId}</p><p>{row.sourceRecordId}</p><p>{row.sampleId}</p></td>
                    <td className="whitespace-nowrap px-3 py-3"><p>{row.productionDate}</p><p>{row.parameterCode ?? 'Tidak berlaku'} · {row.sourceField ?? 'Tidak berlaku'}</p></td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold">{row.classification === 'INVALID' ? 'Nilai invalid' : !row.valuePresent ? 'Tidak ada field (absent)' : row.observedValue === null ? 'Kosong (null)' : formatAssistantValue(row.observedValue)}</td>
                    <td className="whitespace-nowrap px-3 py-3"><p>{row.classification}</p><p>{row.status ?? 'Status belum diketahui'}</p><p>{row.validationStatus ?? 'Validasi belum diketahui'}</p></td>
                    <td className="whitespace-nowrap px-3 py-3"><p>Jadwal: {row.scheduledTime}</p><p>Dikumpulkan: {row.collectedTime ?? 'belum diketahui'}</p><p>Dibuat: {row.sourceCreatedAt ?? 'belum diketahui'}</p><p>Diperbarui: {row.sourceUpdatedAt ?? 'belum diketahui'}</p><p>Import: {row.sourceImportedAt ?? 'belum diketahui'}</p></td>
                </tr>)}</tbody>
            </table>
            {!evidence.page.rows.length && <p className="p-4 text-sm">Tidak ada evidence pada halaman ini.</p>}
        </div>
        <div className="flex justify-between border-t border-slate-200 p-4 dark:border-slate-700"><Button size="sm" variant="outline" disabled={busy || evidence.index === 0} onClick={() => controller.evidence(evidence.runId, 'previous')}>Sebelumnya</Button><Button size="sm" variant="outline" disabled={busy || !evidence.page.nextCursor} onClick={() => controller.evidence(evidence.runId, 'next')}>Evidence berikutnya</Button></div>
    </dialog>;
}
