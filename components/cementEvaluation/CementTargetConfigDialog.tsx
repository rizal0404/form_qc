import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../ui/Modal';
import { useToast } from '../Toast';
import { api } from '../../services/apiProvider';
import { validateCementEvaluationTarget } from '../../services/domain/cementEvaluation';
import type { CementEvaluationProductOption } from '../../services/domain/cementEvaluation';
import type {
    CementEvaluationTarget,
    CementEvaluationTargetApprovalStatus,
    CementEvaluationTargetInput,
} from '../../types';

const TARGET_CODES = ['KT3D', 'KT7D', 'KT28D', 'SET_AWAL', 'SET_AKHIR'] as const;

const TONASA_5_INTAKE: Record<
    (typeof TARGET_CODES)[number],
    Partial<CementEvaluationTargetInput>
> = {
    KT3D: { minValue: 150, warnMin: 152, unit: 'kg/cm2' },
    KT7D: { minValue: 210, warnMin: 212, unit: 'kg/cm2' },
    KT28D: { minValue: 295, warnMin: 297, unit: 'kg/cm2' },
    SET_AWAL: { minValue: 110, maxValue: 230 },
    SET_AKHIR: { minValue: 180, maxValue: 375 },
};

type TargetDraft = CementEvaluationTargetInput & { rowKey: string };

interface CementTargetConfigDialogProps {
    open: boolean;
    onClose: () => void;
    sampleId: string;
    productOptions: CementEvaluationProductOption[];
    onSaved?: (sampleId: string) => void;
}

const newRowKey = (): string =>
    `target-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const createDraft = (
    sampleId: string,
    canonicalCode: string,
    values: Partial<CementEvaluationTargetInput> = {},
): TargetDraft => ({
    rowKey: newRowKey(),
    cementSampleId: sampleId,
    canonicalCode,
    minValue: null,
    maxValue: null,
    nominalValue: null,
    warnMin: null,
    warnMax: null,
    unit: canonicalCode.startsWith('KT') ? 'kg/cm2' : '',
    effectiveFrom: '',
    effectiveTo: null,
    specificationRef: '',
    approvalStatus: 'DRAFT',
    ...values,
});

const targetToDraft = (target: CementEvaluationTarget): TargetDraft => ({
    rowKey: target.id,
    id: target.id,
    cementSampleId: target.cementSampleId,
    canonicalCode: target.canonicalCode,
    minValue: target.minValue,
    maxValue: target.maxValue,
    nominalValue: target.nominalValue,
    warnMin: target.warnMin,
    warnMax: target.warnMax,
    unit: target.unit,
    effectiveFrom: target.effectiveFrom,
    effectiveTo: target.effectiveTo,
    specificationRef: target.specificationRef,
    approvalStatus: target.approvalStatus,
});

const draftToInput = ({ rowKey: _rowKey, ...target }: TargetDraft): CementEvaluationTargetInput =>
    target;

const numericValue = (value: string): number | null => {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const fieldClass =
    'w-full min-w-[92px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200';

export const CementTargetConfigDialog: React.FC<CementTargetConfigDialogProps> = ({
    open,
    onClose,
    sampleId,
    productOptions,
    onSaved,
}) => {
    const { showToast } = useToast();
    const queryClient = useQueryClient();
    const [draftRows, setDraftRows] = useState<TargetDraft[]>([]);
    const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
    const [editorSampleId, setEditorSampleId] = useState(sampleId);
    const selectedProduct = productOptions.find(
        option => option.sampleId === editorSampleId,
    );
    const editorPlantKey = selectedProduct?.plantKey ?? '';
    const editorPlantName = selectedProduct?.plantName ?? 'Plant belum dipilih';
    const editorSampleName = selectedProduct?.sampleName ?? 'Produk belum dipilih';
    const editorPlantOptions = useMemo(() => {
        const byPlant = new Map<string, { key: string; name: string }>();
        productOptions.forEach(option => {
            if (!byPlant.has(option.plantKey)) {
                byPlant.set(option.plantKey, {
                    key: option.plantKey,
                    name: option.plantName,
                });
            }
        });
        return [...byPlant.values()];
    }, [productOptions]);
    const editorProducts = useMemo(
        () => productOptions.filter(option => option.plantKey === editorPlantKey),
        [editorPlantKey, productOptions],
    );

    const targetsQuery = useQuery({
        queryKey: ['cement-evaluation-targets', editorSampleId],
        queryFn: () => api.cementEvaluation.getTargets(editorSampleId),
        enabled: open && Boolean(editorSampleId),
        staleTime: 30_000,
    });

    useEffect(() => {
        if (!open) return;
        const initialProduct =
            productOptions.find(option => option.sampleId === sampleId) ??
            productOptions[0];
        setEditorSampleId(initialProduct?.sampleId ?? '');
    }, [open, productOptions, sampleId]);

    useEffect(() => {
        if (!open) return;
        setDraftRows([]);
        setDirtyKeys(new Set());
    }, [editorSampleId, open]);

    useEffect(() => {
        if (!open || !targetsQuery.data) return;
        if (
            targetsQuery.data.some(
                target => target.cementSampleId !== editorSampleId,
            )
        ) {
            return;
        }
        setDraftRows(targetsQuery.data.map(targetToDraft));
        setDirtyKeys(new Set());
    }, [editorSampleId, open, targetsQuery.data]);

    const inputRows = useMemo(() => draftRows.map(draftToInput), [draftRows]);
    const issuesByRow = useMemo(() => {
        const issues = new Map<string, string[]>();
        draftRows.forEach((row, index) => {
            if (!dirtyKeys.has(row.rowKey)) return;
            const rowIssues = validateCementEvaluationTarget(inputRows[index], {
                existingTargets: inputRows,
            });
            if (rowIssues.length > 0) {
                issues.set(row.rowKey, rowIssues.map(issue => issue.message));
            }
        });
        return issues;
    }, [dirtyKeys, draftRows, inputRows]);

    const saveTargets = useMutation({
        mutationFn: ({
            activeSampleId,
            targets,
        }: {
            activeSampleId: string;
            targets: CementEvaluationTargetInput[];
        }) => api.cementEvaluation.saveTargets(activeSampleId, targets),
        onSuccess: async (savedTargets, variables) => {
            setDraftRows(savedTargets.map(targetToDraft));
            setDirtyKeys(new Set());
            queryClient.setQueryData(
                ['cement-evaluation-targets', variables.activeSampleId],
                savedTargets,
            );
            await queryClient.invalidateQueries({
                queryKey: ['cement-evaluation', variables.activeSampleId],
            });
            const savedProduct = productOptions.find(
                option => option.sampleId === variables.activeSampleId,
            );
            showToast(
                'success',
                `Target ${savedProduct?.plantName ?? editorPlantName} • ${savedProduct?.sampleName ?? editorSampleName} tersimpan.`,
            );
            onSaved?.(variables.activeSampleId);
        },
        onError: error => {
            showToast(
                'error',
                error instanceof Error ? error.message : 'Target gagal disimpan.',
            );
        },
    });

    const updateRow = <K extends keyof CementEvaluationTargetInput>(
        rowKey: string,
        field: K,
        value: CementEvaluationTargetInput[K],
    ) => {
        setDraftRows(current =>
            current.map(row => row.rowKey === rowKey ? { ...row, [field]: value } : row),
        );
        setDirtyKeys(current => new Set(current).add(rowKey));
    };

    const addBlankRow = () => {
        if (!editorSampleId) return;
        const nextCode =
            TARGET_CODES.find(code => !draftRows.some(row => row.canonicalCode === code)) ??
            TARGET_CODES[0];
        const row = createDraft(editorSampleId, nextCode);
        setDraftRows(current => [...current, row]);
        setDirtyKeys(current => new Set(current).add(row.rowKey));
    };

    const loadTonasa5Intake = () => {
        if (!editorSampleId) return;
        const existingCodes = new Set(draftRows.map(row => row.canonicalCode));
        const rows = TARGET_CODES
            .filter(code => !existingCodes.has(code))
            .map(code => createDraft(editorSampleId, code, TONASA_5_INTAKE[code]));
        if (rows.length === 0) {
            showToast('info', 'Semua parameter intake Tonasa 5 sudah tersedia.');
            return;
        }
        setDraftRows(current => [...current, ...rows]);
        setDirtyKeys(current => {
            const next = new Set(current);
            rows.forEach(row => next.add(row.rowKey));
            return next;
        });
    };

    const retireOrRemove = (row: TargetDraft) => {
        if (!row.id) {
            setDraftRows(current => current.filter(candidate => candidate.rowKey !== row.rowKey));
            setDirtyKeys(current => {
                const next = new Set(current);
                next.delete(row.rowKey);
                return next;
            });
            return;
        }
        updateRow(row.rowKey, 'approvalStatus', 'RETIRED');
    };

    const handleSave = () => {
        if (!editorSampleId) {
            showToast('warning', 'Pilih plant dan produk semen terlebih dahulu.');
            return;
        }
        if (dirtyKeys.size === 0) {
            showToast('info', 'Belum ada perubahan target.');
            return;
        }
        if (issuesByRow.size > 0) {
            showToast('warning', 'Lengkapi field wajib dan perbaiki target yang ditandai.');
            return;
        }
        const changedTargets = draftRows
            .filter(row => dirtyKeys.has(row.rowKey))
            .map(draftToInput);
        saveTargets.mutate({
            activeSampleId: editorSampleId,
            targets: changedTargets,
        });
    };

    const handleEditorPlantChange = (nextPlantKey: string) => {
        const firstProduct = productOptions.find(
            option => option.plantKey === nextPlantKey,
        );
        setEditorSampleId(firstProduct?.sampleId ?? '');
    };

    const isTonasa5 = /tonasa\s*5/i.test(editorPlantName);
    const selectionLocked = dirtyKeys.size > 0 || saveTargets.isPending;

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Input target Evaluasi Mutu Semen"
            description={`${editorPlantName} • ${editorSampleName}`}
            size="full"
            closeOnBackdrop={!saveTargets.isPending}
            closeOnEscape={!saveTargets.isPending}
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={saveTargets.isPending}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                        Tutup
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={!editorSampleId || saveTargets.isPending || dirtyKeys.size === 0 || issuesByRow.size > 0}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Save size={14} />
                        {saveTargets.isPending ? 'Menyimpan…' : `Simpan ${dirtyKeys.size} perubahan`}
                    </button>
                </>
            )}
        >
            <div className="space-y-4">
                <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900/60">
                    <label className="text-[11px] font-bold text-slate-500">
                        Plant target
                        <select
                            aria-label="Plant target mutu semen"
                            value={editorPlantKey}
                            onChange={event => handleEditorPlantChange(event.target.value)}
                            disabled={selectionLocked || editorPlantOptions.length === 0}
                            className={`${fieldClass} mt-1`}
                        >
                            {editorPlantOptions.length === 0 ? (
                                <option value="">Tidak ada plant semen</option>
                            ) : null}
                            {editorPlantOptions.map(plant => (
                                <option key={plant.key} value={plant.key}>
                                    {plant.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Produk semen target
                        <select
                            aria-label="Produk target mutu semen"
                            value={editorSampleId}
                            onChange={event => setEditorSampleId(event.target.value)}
                            disabled={selectionLocked || editorProducts.length === 0}
                            className={`${fieldClass} mt-1`}
                        >
                            {editorProducts.length === 0 ? (
                                <option value="">Tidak ada produk semen</option>
                            ) : null}
                            {editorProducts.map(product => (
                                <option key={product.sampleId} value={product.sampleId}>
                                    {product.sampleName}
                                </option>
                            ))}
                        </select>
                    </label>
                    {dirtyKeys.size > 0 ? (
                        <p className="text-[11px] text-amber-700 md:col-span-2 dark:text-amber-300">
                            Simpan atau hapus perubahan draft sebelum berpindah plant/produk.
                        </p>
                    ) : null}
                </div>
                <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
                    <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
                        <div className="flex items-start gap-2">
                            <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                            <div>
                                <p className="font-bold">Target tersimpan per plant dan produk</p>
                                <p className="mt-1 leading-5">
                                    Relasi menggunakan sample semen, sehingga target Tonasa 5 tidak
                                    diterapkan otomatis ke Tonasa 2/3 atau Tonasa 4. Status APPROVED
                                    memakai user login sebagai approver dan menolak periode overlap.
                                </p>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                        {isTonasa5 ? (
                            <button
                                type="button"
                                onClick={loadTonasa5Intake}
                                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                            >
                                Muat draft intake Tonasa 5
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={addBlankRow}
                            disabled={!editorSampleId}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <Plus size={14} /> Tambah target
                        </button>
                    </div>
                </div>

                {targetsQuery.isLoading ? (
                    <div className="rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
                        Memuat target…
                    </div>
                ) : targetsQuery.isError ? (
                    <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                        <AlertCircle size={16} />
                        {(targetsQuery.error as Error).message}
                    </div>
                ) : draftRows.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
                        {isTonasa5
                            ? 'Belum ada target untuk plant dan produk ini. Tambahkan target baru atau muat draft intake Tonasa 5.'
                            : `Belum ada target resmi untuk ${editorPlantName} • ${editorSampleName}. Tambahkan hanya berdasarkan spesifikasi terkendali plant ini.`}
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                        <table className="min-w-[1480px] w-full border-collapse text-left">
                            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                <tr>
                                    <th className="px-2 py-2">Parameter</th>
                                    <th className="px-2 py-2">Min</th>
                                    <th className="px-2 py-2">Max</th>
                                    <th className="px-2 py-2">Nominal</th>
                                    <th className="px-2 py-2">Warn min</th>
                                    <th className="px-2 py-2">Warn max</th>
                                    <th className="px-2 py-2">Unit</th>
                                    <th className="px-2 py-2">Effective from</th>
                                    <th className="px-2 py-2">Effective to</th>
                                    <th className="px-2 py-2">Specification reference/revision</th>
                                    <th className="px-2 py-2">Status</th>
                                    <th className="px-2 py-2">Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {draftRows.map(row => {
                                    const rowIssues = issuesByRow.get(row.rowKey) ?? [];
                                    return (
                                        <React.Fragment key={row.rowKey}>
                                            <tr className="border-t border-slate-100 align-top dark:border-slate-800">
                                                <td className="p-2">
                                                    <select
                                                        aria-label="Parameter target"
                                                        value={row.canonicalCode}
                                                        onChange={event => updateRow(row.rowKey, 'canonicalCode', event.target.value)}
                                                        className={fieldClass}
                                                    >
                                                        {TARGET_CODES.map(code => <option key={code}>{code}</option>)}
                                                    </select>
                                                </td>
                                                {([
                                                    ['minValue', row.minValue],
                                                    ['maxValue', row.maxValue],
                                                    ['nominalValue', row.nominalValue],
                                                    ['warnMin', row.warnMin],
                                                    ['warnMax', row.warnMax],
                                                ] as const).map(([field, value]) => (
                                                    <td key={field} className="p-2">
                                                        <input
                                                            aria-label={field}
                                                            type="number"
                                                            step="any"
                                                            value={value ?? ''}
                                                            onChange={event => updateRow(row.rowKey, field, numericValue(event.target.value))}
                                                            className={fieldClass}
                                                        />
                                                    </td>
                                                ))}
                                                <td className="p-2">
                                                    <input
                                                        aria-label="Unit target"
                                                        value={row.unit}
                                                        onChange={event => updateRow(row.rowKey, 'unit', event.target.value)}
                                                        placeholder="kg/cm2, menit, …"
                                                        className={fieldClass}
                                                    />
                                                </td>
                                                <td className="p-2">
                                                    <input
                                                        aria-label="Effective from"
                                                        type="date"
                                                        value={row.effectiveFrom}
                                                        onChange={event => updateRow(row.rowKey, 'effectiveFrom', event.target.value)}
                                                        className={fieldClass}
                                                    />
                                                </td>
                                                <td className="p-2">
                                                    <input
                                                        aria-label="Effective to"
                                                        type="date"
                                                        min={row.effectiveFrom || undefined}
                                                        value={row.effectiveTo ?? ''}
                                                        onChange={event => updateRow(row.rowKey, 'effectiveTo', event.target.value || null)}
                                                        className={fieldClass}
                                                    />
                                                </td>
                                                <td className="p-2">
                                                    <input
                                                        aria-label="Specification reference"
                                                        value={row.specificationRef}
                                                        onChange={event => updateRow(row.rowKey, 'specificationRef', event.target.value)}
                                                        placeholder="Nomor dokumen / revisi"
                                                        className={`${fieldClass} min-w-[210px]`}
                                                    />
                                                </td>
                                                <td className="p-2">
                                                    <select
                                                        aria-label="Approval status"
                                                        value={row.approvalStatus}
                                                        onChange={event => updateRow(
                                                            row.rowKey,
                                                            'approvalStatus',
                                                            event.target.value as CementEvaluationTargetApprovalStatus,
                                                        )}
                                                        className={fieldClass}
                                                    >
                                                        <option value="DRAFT">DRAFT</option>
                                                        <option value="APPROVED">APPROVED</option>
                                                        <option value="RETIRED">RETIRED</option>
                                                    </select>
                                                </td>
                                                <td className="p-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => retireOrRemove(row)}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1.5 text-[10px] font-bold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                                                    >
                                                        <Trash2 size={12} />
                                                        {row.id ? 'Retire' : 'Hapus draft'}
                                                    </button>
                                                </td>
                                            </tr>
                                            {rowIssues.length > 0 ? (
                                                <tr className="border-t border-red-100 bg-red-50/70 dark:border-red-950 dark:bg-red-950/20">
                                                    <td colSpan={12} className="px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
                                                        <span className="inline-flex items-center gap-1 font-bold">
                                                            <AlertCircle size={13} /> Perlu diperbaiki:
                                                        </span>{' '}
                                                        {rowIssues.join(' ')}
                                                    </td>
                                                </tr>
                                            ) : dirtyKeys.has(row.rowKey) ? (
                                                <tr className="border-t border-emerald-100 bg-emerald-50/60 dark:border-emerald-950 dark:bg-emerald-950/20">
                                                    <td colSpan={12} className="px-3 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                                                        <span className="inline-flex items-center gap-1">
                                                            <CheckCircle2 size={13} /> Siap disimpan
                                                        </span>
                                                    </td>
                                                </tr>
                                            ) : null}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                    {isTonasa5
                        ? 'Draft intake Tonasa 5 hanya mengisi angka yang telah dicatat pada CEM-EVAL-205. Unit setting, periode efektif, referensi spesifikasi, dan status approval tetap wajib dilengkapi sebelum disimpan.'
                        : `Tidak ada draft intake otomatis untuk ${editorPlantName}. Jangan menyalin target Tonasa 5; isi angka, unit, periode efektif, dan referensi dari spesifikasi resmi plant terpilih.`}
                </p>
            </div>
        </Modal>
    );
};
