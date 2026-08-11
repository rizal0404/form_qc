import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    AlertCircle,
    CheckCircle2,
    FileSpreadsheet,
    Loader2,
    Pencil,
    ShieldCheck,
    Upload,
    X,
} from 'lucide-react';
import type { Plant, ProductionUnit, SubUnit } from '../../types/organization';
import type { SampleDefinition } from '../../types/sampling';
import type {
    PsdApprovedSourceCorrection,
    PsdImportCommitResult,
    PsdImportDryRunInput,
    PsdImportDryRunResult,
    PsdWorkbookParseResult,
} from '../../types/psdCementAnalysis';
import {
    buildPsdImportDryRun,
    buildPsdImportDryRunInput,
    inferPsdImportPeriod,
    parsePsdImportSource,
    PSD_BASELINE_APPROVED_CORRECTIONS,
    resolvePsdSampleMappings,
} from '../../services/domain/psdCementAnalysis';
import { PsdRejectEditor } from './PsdRejectEditor';

interface PsdImportDialogProps {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    canAccessPlant: (plantId: string) => boolean;
    dryRunImport: (input: PsdImportDryRunInput) => Promise<PsdImportDryRunResult>;
    commitImport: (input: {
        manifestId: string;
        manifestHash: string;
        sourceFileSha256: string;
        reviewedAt: string;
        payload: PsdImportDryRunInput;
    }) => Promise<PsdImportCommitResult>;
    onClose: () => void;
    onCommitted: (result: PsdImportCommitResult) => void;
    initialFile?: File | null;
}

const currentPeriod = (): string => new Date().toISOString().slice(0, 7);

const mappingReasonLabel: Record<string, string> = {
    PLANT_NOT_FOUND: 'Plant tidak ditemukan',
    SAMPLE_NOT_FOUND: 'Sample aktif tidak ditemukan',
    AMBIGUOUS: 'Lebih dari satu kandidat',
    OUT_OF_SCOPE: 'Di luar scope plant Anda',
};

const actionClass: Record<string, string> = {
    INSERT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    SKIP_IDENTICAL: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    REJECT: 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300',
    CONFLICT: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
};

export const PsdImportDialog: React.FC<PsdImportDialogProps> = ({
    plants,
    units,
    subUnits,
    samples,
    canAccessPlant,
    dryRunImport,
    commitImport,
    onClose,
    onCommitted,
    initialFile = null,
}) => {
    const initialSourceName = String((initialFile as { name?: unknown } | null)?.name ?? '');
    const inferredInitialPeriod = initialSourceName ? inferPsdImportPeriod(initialSourceName) : null;
    const [file, setFile] = useState<File | null>(initialFile);
    const [periodValue, setPeriodValue] = useState(() => inferredInitialPeriod
        ? `${inferredInitialPeriod.year}-${String(inferredInitialPeriod.month).padStart(2, '0')}`
        : currentPeriod());
    const [isReviewing, setIsReviewing] = useState(false);
    const [isCommitting, setIsCommitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [localReview, setLocalReview] = useState<PsdImportDryRunResult | null>(null);
    const [remoteReview, setRemoteReview] = useState<PsdImportDryRunResult | null>(null);
    const [payload, setPayload] = useState<PsdImportDryRunInput | null>(null);
    const [parsedWorkbook, setParsedWorkbook] = useState<PsdWorkbookParseResult | null>(null);
    const [manualCorrections, setManualCorrections] = useState<PsdApprovedSourceCorrection[]>([]);
    const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
    const [reviewConfirmed, setReviewConfirmed] = useState(false);
    const [conflictsApproved, setConflictsApproved] = useState(false);
    const [commitResult, setCommitResult] = useState<PsdImportCommitResult | null>(null);
    const environment = import.meta.env.MODE || 'application';

    const mappingPreview = useMemo(() => resolvePsdSampleMappings({
        plants,
        units,
        subUnits,
        samples,
        environment,
        canAccessPlant,
    }), [plants, units, subUnits, samples, environment, canAccessPlant]);
    const review = remoteReview ?? localReview;
    const potentialUnresolved = mappingPreview.unresolved.filter(item => item.baselineRowCount > 0);
    const editingRow = editingRowKey
        ? parsedWorkbook?.rows.find(row => `${row.sourceSheetName}\u0000${row.sourceExcelRow}` === editingRowKey) ?? null
        : null;
    const editingCorrection = editingRow
        ? manualCorrections.find(correction =>
            correction.sourceSheetName === editingRow.sourceSheetName
            && correction.sourceExcelRow === editingRow.sourceExcelRow,
        )
        : undefined;
    const canCommit = Boolean(
        remoteReview
        && payload
        && remoteReview.totals.rejectedCount === 0
        && reviewConfirmed
        && (remoteReview.totals.conflictCount === 0 || conflictsApproved)
        && !commitResult,
    );

    const resetReview = () => {
        setError(null);
        setLocalReview(null);
        setRemoteReview(null);
        setPayload(null);
        setParsedWorkbook(null);
        setManualCorrections([]);
        setEditingRowKey(null);
        setReviewConfirmed(false);
        setConflictsApproved(false);
        setCommitResult(null);
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const selected = event.target.files?.[0] ?? null;
        setFile(selected);
        resetReview();
        if (selected) {
            const inferred = inferPsdImportPeriod(selected.name);
            if (inferred) {
                setPeriodValue(`${inferred.year}-${String(inferred.month).padStart(2, '0')}`);
            }
        }
    };

    const runDryRun = async (corrections: PsdApprovedSourceCorrection[]) => {
        if (!file) {
            setError('Pilih sumber .xlsx, .csv, atau .tsv terlebih dahulu.');
            return;
        }
        const [yearText, monthText] = periodValue.split('-');
        const year = Number(yearText);
        const month = Number(monthText);
        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
            setError('Periode import tidak valid.');
            return;
        }

        setError(null);
        setLocalReview(null);
        setRemoteReview(null);
        setPayload(null);
        setEditingRowKey(null);
        setReviewConfirmed(false);
        setConflictsApproved(false);
        setCommitResult(null);
        setIsReviewing(true);
        try {
            const resolution = resolvePsdSampleMappings({
                plants,
                units,
                subUnits,
                samples,
                environment,
                resolvedAt: new Date().toISOString(),
                canAccessPlant,
            });
            const parsed = await parsePsdImportSource(await file.arrayBuffer(), {
                sourceWorkbookName: file.name,
                period: { year, month, timezone: 'Asia/Makassar' },
                mappings: resolution.mappings,
                corrections: [...PSD_BASELINE_APPROVED_CORRECTIONS, ...corrections],
            });
            setParsedWorkbook(parsed);
            const local = await buildPsdImportDryRun(parsed);
            setLocalReview(local);
            if (local.status === 'BLOCKED') {
                const blockingIssues = local.rows
                    .flatMap(row => row.issues)
                    .filter(issue => issue.severity === 'ERROR');
                const issuePreview = [...new Set(blockingIssues.map(issue => issue.code))]
                    .slice(0, 4)
                    .join(', ');
                setError(
                    `Review lokal blocked: ${local.totals.rejectedCount} row ditolak${issuePreview ? ` (${issuePreview})` : ''}. Gunakan action Perbaiki pada row REJECT sebelum dry-run remote.`,
                );
                return;
            }
            const normalizedPayload = buildPsdImportDryRunInput(parsed);
            setPayload(normalizedPayload);
            const remote = await dryRunImport(normalizedPayload);
            setRemoteReview(remote);
        } catch (reviewError) {
            setError((reviewError as Error).message);
        } finally {
            setIsReviewing(false);
        }
    };

    const handleDryRun = async () => runDryRun(manualCorrections);

    const handleSaveCorrection = async (correction: PsdApprovedSourceCorrection) => {
        const nextCorrections = [
            ...manualCorrections.filter(candidate => !(
                candidate.sourceSheetName === correction.sourceSheetName
                && candidate.sourceExcelRow === correction.sourceExcelRow
            )),
            correction,
        ];
        setManualCorrections(nextCorrections);
        await runDryRun(nextCorrections);
    };

    const handleResetCorrection = async () => {
        if (!editingRow) return;
        const nextCorrections = manualCorrections.filter(candidate => !(
            candidate.sourceSheetName === editingRow.sourceSheetName
            && candidate.sourceExcelRow === editingRow.sourceExcelRow
        ));
        setManualCorrections(nextCorrections);
        await runDryRun(nextCorrections);
    };

    const handleCommit = async () => {
        if (!canCommit || !remoteReview || !payload) return;
        setIsCommitting(true);
        setError(null);
        try {
            const conflictIds = new Map(remoteReview.rows
                .filter(row => row.action === 'CONFLICT' && row.existingRecordId)
                .map(row => [`${row.sourceSheetName}\u0000${row.sourceExcelRow}`, row.existingRecordId!]));
            const approvedPayload: PsdImportDryRunInput = {
                ...payload,
                rows: payload.rows.map(row => ({
                    ...row,
                    supersedesId: conflictIds.get(`${row.sourceSheetName}\u0000${row.sourceExcelRow}`) ?? null,
                })),
            };
            const result = await commitImport({
                manifestId: remoteReview.manifestId,
                manifestHash: remoteReview.manifestHash,
                sourceFileSha256: remoteReview.sourceFileSha256,
                reviewedAt: new Date().toISOString(),
                payload: approvedPayload,
            });
            setCommitResult(result);
            onCommitted(result);
        } catch (commitError) {
            setError((commitError as Error).message);
        } finally {
            setIsCommitting(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" role="presentation">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="psd-import-title"
                className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            >
                <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-blue-600 dark:text-blue-400">
                            <Upload size={15} /> Import PSD
                        </div>
                        <h2 id="psd-import-title" className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                            Import tabular, dry-run, lalu commit
                        </h2>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Sumber diparse di browser. Commit hanya mengirim data ter-normalisasi, hash, mapping live, dan provenance.
                        </p>
                    </div>
                    <button
                        type="button"
                        aria-label="Tutup dialog import PSD"
                        onClick={onClose}
                        disabled={isReviewing || isCommitting}
                        className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                        <X size={18} />
                    </button>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto p-5">
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.7fr)]">
                        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">1. Sumber data dan periode</h3>
                            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
                                <label className="block text-xs font-bold text-slate-500">
                                    Sumber .xlsx / .csv / .tsv
                                    <span className="mt-1 flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50 px-3 py-2 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-300">
                                        <FileSpreadsheet size={16} className="shrink-0" />
                                        <span className="truncate">{file?.name ?? 'Pilih sumber data'}</span>
                                        <input type="file" accept=".xlsx,.csv,.tsv,text/csv,text/tab-separated-values" onChange={handleFileChange} className="sr-only" />
                                    </span>
                                </label>
                                <label className="block text-xs font-bold text-slate-500">
                                    Periode data
                                    <input
                                        type="month"
                                        value={periodValue}
                                        onChange={event => {
                                            setPeriodValue(event.target.value);
                                            resetReview();
                                        }}
                                        className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                                    />
                                </label>
                            </div>
                            <p className="mt-2 text-[11px] leading-5 text-slate-400">
                                Periode dapat diinfer dari nama file (misalnya JUNI 2026), tetapi tetap harus direview. Timezone import: Asia/Makassar.
                            </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                            <div className="flex items-center justify-between gap-3">
                                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">2. Mapping live</h3>
                                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {mappingPreview.mappings.length} resolved
                                </span>
                            </div>
                            {potentialUnresolved.length > 0 ? (
                                <div className="mt-3 space-y-2">
                                    {potentialUnresolved.map(item => (
                                        <div key={item.sourceSheetName} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
                                            <b>{item.sourceSheetName}</b> → {item.plantName} / {item.cementSampleName}: {mappingReasonLabel[item.reason]}
                                        </div>
                                    ))}
                                    <p className="text-[10px] leading-4 text-slate-400">
                                        Mapping yang belum resolve hanya memblokir bila sheet terkait berisi measurement row pada workbook terpilih.
                                    </p>
                                </div>
                            ) : (
                                <div className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] leading-5 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                                    <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                                    Semua mapping untuk sheet baseline non-empty menghasilkan tepat satu sample semen aktif dalam scope.
                                </div>
                            )}
                            {mappingPreview.unregisteredSheets.length > 0 ? (
                                <p className="mt-2 text-[10px] leading-4 text-slate-400">
                                    Fail-closed tanpa sample live: {mappingPreview.unregisteredSheets.join(', ')}. Sheet ini hanya dapat lolos bila tidak mempunyai measurement row.
                                </p>
                            ) : null}
                        </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={() => void handleDryRun()}
                            disabled={!file || isReviewing || isCommitting}
                            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {isReviewing ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                            {isReviewing ? 'Memeriksa sumber…' : 'Parse & dry-run'}
                        </button>
                        {review ? (
                            <span className="text-[11px] text-slate-400">
                                SHA-256 {review.sourceFileSha256.slice(0, 12)}… • manifest {review.manifestHash.slice(0, 12)}…
                                {manualCorrections.length > 0 ? ` • ${manualCorrections.length} koreksi manual` : ''}
                            </span>
                        ) : null}
                    </div>

                    {error ? (
                        <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
                            <AlertCircle size={16} className="mt-0.5 shrink-0" />
                            <span>{error}</span>
                        </div>
                    ) : null}

                    {review ? (
                        <div className="mt-5 space-y-4">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                                {[
                                    ['Source', review.totals.sourceCount, 'text-slate-700 dark:text-slate-200'],
                                    ['Insert', review.totals.insertCount, 'text-emerald-600'],
                                    ['Skip', review.totals.skipCount, 'text-slate-500'],
                                    ['Warning', review.totals.warningCount, 'text-amber-600'],
                                    ['Reject', review.totals.rejectedCount, 'text-red-600'],
                                    ['Conflict', review.totals.conflictCount, 'text-amber-700'],
                                ].map(([label, value, color]) => (
                                    <div key={String(label)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
                                        <div className={`mt-1 text-xl font-black ${color}`}>{value}</div>
                                    </div>
                                ))}
                            </div>

                            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">Review per sheet</h3>
                                    <span className={`rounded-full px-2 py-1 text-[10px] font-black ${review.status === 'READY_FOR_REVIEW' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                        {remoteReview ? `REMOTE • ${review.status}` : `LOCAL • ${review.status}`}
                                    </span>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="min-w-full text-left text-[11px]">
                                        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950/60">
                                            <tr>
                                                <th className="px-3 py-2 font-bold">Sheet</th>
                                                <th className="px-3 py-2 text-right font-bold">Total</th>
                                                <th className="px-3 py-2 text-right font-bold">Insert</th>
                                                <th className="px-3 py-2 text-right font-bold">Skip</th>
                                                <th className="px-3 py-2 text-right font-bold">Warning</th>
                                                <th className="px-3 py-2 text-right font-bold">Reject</th>
                                                <th className="px-3 py-2 text-right font-bold">Conflict</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {review.sheets.map(sheet => (
                                                <tr key={sheet.sourceSheetName}>
                                                    <td className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200">{sheet.sourceSheetName}</td>
                                                    <td className="px-3 py-2 text-right">{sheet.totalCount}</td>
                                                    <td className="px-3 py-2 text-right text-emerald-600">{sheet.insertCount}</td>
                                                    <td className="px-3 py-2 text-right">{sheet.skipCount}</td>
                                                    <td className="px-3 py-2 text-right text-amber-600">{sheet.warningCount}</td>
                                                    <td className="px-3 py-2 text-right text-red-600">{sheet.rejectedCount}</td>
                                                    <td className="px-3 py-2 text-right text-amber-700">{sheet.conflictCount}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <details className="rounded-xl border border-slate-200 dark:border-slate-800">
                                <summary className="cursor-pointer px-4 py-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                                    Detail {review.rows.length} row dan issues
                                </summary>
                                <div className="max-h-80 overflow-auto border-t border-slate-200 dark:border-slate-800">
                                    <table className="min-w-full text-left text-[10px]">
                                        <thead className="sticky top-0 bg-slate-100 text-slate-500 dark:bg-slate-950">
                                            <tr>
                                                <th className="px-3 py-2">Source</th>
                                                <th className="px-3 py-2">Tanggal</th>
                                                <th className="px-3 py-2">Sample</th>
                                                <th className="px-3 py-2">Action</th>
                                                <th className="px-3 py-2">Issues</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {review.rows.map(row => (
                                                <tr key={`${row.sourceSheetName}-${row.sourceExcelRow}`}>
                                                    <td className="whitespace-nowrap px-3 py-2">{row.sourceSheetName}!{row.sourceExcelRow}</td>
                                                    <td className="whitespace-nowrap px-3 py-2">{row.sampleDate ?? '—'}</td>
                                                    <td className="max-w-xs px-3 py-2">{row.sourceSampleName}</td>
                                                    <td className="px-3 py-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className={`rounded px-1.5 py-1 font-bold ${actionClass[row.action]}`}>{row.action}</span>
                                                            {row.action === 'REJECT' && parsedWorkbook?.rows.some(parsedRow =>
                                                                parsedRow.sourceSheetName === row.sourceSheetName
                                                                && parsedRow.sourceExcelRow === row.sourceExcelRow
                                                            ) ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setEditingRowKey(`${row.sourceSheetName}\u0000${row.sourceExcelRow}`)}
                                                                    disabled={isReviewing || isCommitting}
                                                                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-1 font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                                                                >
                                                                    <Pencil size={11} /> Perbaiki
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </td>
                                                    <td className="max-w-md px-3 py-2 text-slate-500">{row.issues.map(issue => `${issue.code}: ${issue.message}`).join(' • ') || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </details>

                            {editingRow ? (
                                <PsdRejectEditor
                                    key={`${editingRow.sourceSheetName}-${editingRow.sourceExcelRow}-${editingCorrection?.approvalReference ?? 'new'}`}
                                    row={editingRow}
                                    existingCorrection={editingCorrection}
                                    busy={isReviewing}
                                    onCancel={() => setEditingRowKey(null)}
                                    onSave={handleSaveCorrection}
                                    onReset={editingCorrection ? handleResetCorrection : undefined}
                                />
                            ) : null}

                            {remoteReview ? (
                                <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
                                    <label className="flex cursor-pointer items-start gap-2 text-xs text-blue-900 dark:text-blue-100">
                                        <input type="checkbox" checked={reviewConfirmed} onChange={event => setReviewConfirmed(event.target.checked)} className="mt-0.5" />
                                        <span>Saya telah memeriksa periode, mapping, correction warning, jumlah per sheet, dan provenance dry-run terbaru.</span>
                                    </label>
                                    {remoteReview.totals.conflictCount > 0 ? (
                                        <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                                            <input type="checkbox" checked={conflictsApproved} onChange={event => setConflictsApproved(event.target.checked)} className="mt-0.5" />
                                            <span>Saya menyetujui supersede + insert untuk {remoteReview.totals.conflictCount} conflict yang ditampilkan.</span>
                                        </label>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {commitResult ? (
                        <div role="status" className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:text-emerald-200">
                            <CheckCircle2 size={20} className="shrink-0" />
                            <div>
                                <b>Import berhasil {commitResult.wasNoOp ? '(idempotent no-op)' : 'di-commit'}.</b>
                                <div className="mt-1 text-xs">{commitResult.insertedCount} insert • {commitResult.skippedCount} skip • {commitResult.supersededCount} supersede • batch {commitResult.importBatchId}</div>
                            </div>
                        </div>
                    ) : null}
                </div>

                <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/50">
                    <p className="text-[10px] leading-4 text-slate-400">
                        All-or-nothing: reject memblokir commit. Conflict memerlukan persetujuan supersede eksplisit.
                    </p>
                    <div className="flex items-center justify-end gap-2">
                        <button type="button" onClick={onClose} disabled={isReviewing || isCommitting} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                            {commitResult ? 'Selesai' : 'Batal'}
                        </button>
                        <button
                            type="button"
                            onClick={handleCommit}
                            disabled={!canCommit || isCommitting}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {isCommitting ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                            {isCommitting ? 'Committing…' : 'Commit import'}
                        </button>
                    </div>
                </footer>
            </section>
        </div>,
        document.body,
    );
};
