import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, RotateCcw, X } from 'lucide-react';
import type {
    PsdApprovedSourceCorrection,
    PsdParameterCode,
    PsdParameterDefinition,
    PsdParameterGroup,
    PsdParsedWorkbookRow,
} from '../../types/psdCementAnalysis';
import { PSD_PARAMETER_CATALOG } from '../../services/domain/psdCementAnalysis';

interface PsdRejectEditorProps {
    row: PsdParsedWorkbookRow;
    existingCorrection?: PsdApprovedSourceCorrection;
    busy: boolean;
    onCancel: () => void;
    onSave: (correction: PsdApprovedSourceCorrection) => void | Promise<void>;
    onReset?: () => void | Promise<void>;
}

const GROUP_ORDER: PsdParameterGroup[] = ['CONTEXT', 'CORE', 'DERIVED', 'DISTRIBUTION'];
const GROUP_LABEL: Record<PsdParameterGroup, string> = {
    CONTEXT: 'Konteks file (boleh kosong)',
    CORE: 'Parameter inti',
    DERIVED: 'Parameter turunan',
    DISTRIBUTION: 'Distribusi ukuran partikel',
};

const parameterValue = (
    row: PsdParsedWorkbookRow,
    parameter: PsdParameterDefinition,
): number | null | undefined => parameter.storage.kind === 'TYPED_COLUMN'
    ? row.metrics[parameter.storage.field]
    : row.resultSizes[parameter.storage.sizeUm];

const inputValue = (value: number | null | undefined): string => (
    typeof value === 'number' ? String(value) : ''
);

const parseNumericInput = (value: string): number | null | undefined => {
    const normalized = value.trim().replace(',', '.');
    if (!normalized) return null;
    const numeric = Number(normalized);
    return Number.isFinite(numeric) ? numeric : undefined;
};

export const PsdRejectEditor: React.FC<PsdRejectEditorProps> = ({
    row,
    existingCorrection,
    busy,
    onCancel,
    onSave,
    onReset,
}) => {
    const effectiveName = row.normalizedSampleName ?? row.sourceSampleName;
    const [sourceDay, setSourceDay] = useState(inputValue(row.sourceDay));
    const [sampleName, setSampleName] = useState(effectiveName);
    const [reason, setReason] = useState(
        existingCorrection?.reason ?? 'Koreksi manual saat review dry-run',
    );
    const [values, setValues] = useState<Record<PsdParameterCode, string>>(() =>
        Object.fromEntries(PSD_PARAMETER_CATALOG.map(parameter => [
            parameter.code,
            inputValue(parameterValue(row, parameter)),
        ])) as Record<PsdParameterCode, string>,
    );
    const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

    const blockingIssues = useMemo(
        () => row.issues.filter(issue => issue.severity === 'ERROR'),
        [row.issues],
    );
    const errorParameters = useMemo(() => new Set(blockingIssues.flatMap(issue => {
        if (issue.parameterCode) return [issue.parameterCode];
        const parameter = PSD_PARAMETER_CATALOG.find(
            candidate => candidate.sourceColumnLetter === issue.sourceColumnLetter,
        );
        return parameter ? [parameter.code] : [];
    })), [blockingIssues]);

    const handleSave = async () => {
        const nextErrors: Record<string, string> = {};
        const parsedSourceDay = parseNumericInput(sourceDay);
        if (
            typeof parsedSourceDay !== 'number'
            || !Number.isInteger(parsedSourceDay)
            || parsedSourceDay < 1
            || parsedSourceDay > 31
        ) {
            nextErrors.sourceDay = 'Hari harus berupa bilangan bulat 1–31.';
        }
        if (!sampleName.trim()) nextErrors.sampleName = 'Nama sampel wajib diisi.';
        if (!reason.trim()) nextErrors.reason = 'Alasan koreksi wajib diisi.';

        const parsedValues: Partial<Record<PsdParameterCode, number | null>> = {};
        PSD_PARAMETER_CATALOG.forEach(parameter => {
            const parsed = parseNumericInput(values[parameter.code]);
            if (parsed === undefined || (parsed === null && !parameter.nullable)) {
                nextErrors[parameter.code] = parameter.nullable
                    ? 'Isi angka yang valid atau kosongkan.'
                    : 'Nilai numerik wajib diisi.';
                return;
            }
            parsedValues[parameter.code] = parsed;
        });

        setValidationErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0 || typeof parsedSourceDay !== 'number') return;

        const correctedValues: Partial<Record<PsdParameterCode, number | null>> = {
            ...existingCorrection?.correctedValues,
        };
        PSD_PARAMETER_CATALOG.forEach(parameter => {
            const parsed = parsedValues[parameter.code];
            if (!Object.is(parsed, parameterValue(row, parameter))) {
                correctedValues[parameter.code] = parsed!;
            }
        });

        const correctedSourceDay = parsedSourceDay !== row.sourceDay
            ? parsedSourceDay
            : existingCorrection?.correctedSourceDay;
        const normalizedSampleName = sampleName.trim() !== effectiveName
            ? sampleName.trim()
            : existingCorrection?.normalizedSampleName;

        await onSave({
            sourceSheetName: row.sourceSheetName,
            sourceExcelRow: row.sourceExcelRow,
            sourceSampleName: row.sourceSampleName,
            ...(correctedSourceDay === undefined ? {} : { correctedSourceDay }),
            ...(existingCorrection?.correctedDateSuffix
                ? { correctedDateSuffix: existingCorrection.correctedDateSuffix }
                : {}),
            ...(normalizedSampleName ? { normalizedSampleName } : {}),
            ...(Object.keys(correctedValues).length > 0 ? { correctedValues } : {}),
            reason: reason.trim(),
            approvalReference: existingCorrection?.approvalReference ?? 'MANUAL-DRY-RUN-EDIT',
        });
    };

    return (
        <section className="rounded-xl border-2 border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900 dark:bg-blue-950/20" aria-labelledby="psd-reject-editor-title">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 id="psd-reject-editor-title" className="text-sm font-bold text-slate-900 dark:text-white">
                        Perbaiki {row.sourceSheetName}!{row.sourceExcelRow}
                    </h3>
                    <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                        Workbook asli tidak diubah. Simpan akan menerapkan overlay koreksi, lalu mengulang parse dan dry-run.
                    </p>
                </div>
                <button type="button" onClick={onCancel} disabled={busy} aria-label="Tutup editor perbaikan" className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800">
                    <X size={16} />
                </button>
            </div>

            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                <div className="flex items-center gap-2 font-bold"><AlertCircle size={14} /> Penyebab REJECT</div>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                    {blockingIssues.map((issue, index) => (
                        <li key={`${issue.code}-${index}`}>{issue.code}: {issue.message}</li>
                    ))}
                </ul>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-[140px_minmax(260px,1fr)_minmax(260px,1fr)]">
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Hari sumber (A)
                    <input type="text" inputMode="numeric" value={sourceDay} onChange={event => setSourceDay(event.target.value)} className={`mt-1 h-9 w-full rounded-lg border bg-white px-3 text-xs outline-none dark:bg-slate-950 ${validationErrors.sourceDay ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'}`} />
                    {validationErrors.sourceDay ? <span className="mt-1 block font-normal text-red-600">{validationErrors.sourceDay}</span> : null}
                </label>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Nama sampel (B)
                    <input type="text" value={sampleName} onChange={event => setSampleName(event.target.value)} className={`mt-1 h-9 w-full rounded-lg border bg-white px-3 text-xs outline-none dark:bg-slate-950 ${validationErrors.sampleName ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'}`} />
                    {validationErrors.sampleName ? <span className="mt-1 block font-normal text-red-600">{validationErrors.sampleName}</span> : null}
                </label>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Alasan koreksi
                    <input type="text" value={reason} onChange={event => setReason(event.target.value)} className={`mt-1 h-9 w-full rounded-lg border bg-white px-3 text-xs outline-none dark:bg-slate-950 ${validationErrors.reason ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'}`} />
                    {validationErrors.reason ? <span className="mt-1 block font-normal text-red-600">{validationErrors.reason}</span> : null}
                </label>
            </div>

            <div className="mt-4 max-h-[48vh] space-y-3 overflow-auto pr-1">
                {GROUP_ORDER.map(group => {
                    const parameters = PSD_PARAMETER_CATALOG.filter(parameter => parameter.group === group);
                    return (
                        <details key={group} open={group !== 'DISTRIBUTION'} className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                            <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                                {GROUP_LABEL[group]} ({parameters.length})
                            </summary>
                            <div className="grid gap-2 border-t border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
                                {parameters.map(parameter => (
                                    <label key={parameter.code} className="text-[10px] font-semibold text-slate-500">
                                        <span className="flex items-center justify-between gap-2">
                                            <span className="truncate" title={parameter.displayName}>{parameter.displayName}</span>
                                            <span className="shrink-0 text-slate-400">{parameter.sourceColumnLetter}</span>
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={values[parameter.code]}
                                            onChange={event => setValues(current => ({ ...current, [parameter.code]: event.target.value }))}
                                            placeholder={parameter.nullable ? 'boleh kosong' : 'wajib numerik'}
                                            className={`mt-1 h-8 w-full rounded-md border bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-400 dark:bg-slate-950 dark:text-slate-200 ${validationErrors[parameter.code] || errorParameters.has(parameter.code) ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'}`}
                                        />
                                        {validationErrors[parameter.code] ? <span className="mt-0.5 block font-normal text-red-600">{validationErrors[parameter.code]}</span> : null}
                                    </label>
                                ))}
                            </div>
                        </details>
                    );
                })}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
                {existingCorrection && onReset ? (
                    <button type="button" onClick={() => void onReset()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        <RotateCcw size={14} /> Hapus koreksi baris
                    </button>
                ) : null}
                <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    Batal
                </button>
                <button type="button" onClick={() => void handleSave()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
                    <Check size={14} /> {busy ? 'Memeriksa ulang…' : 'Simpan & ulang dry-run'}
                </button>
            </div>
        </section>
    );
};
