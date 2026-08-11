import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataEditor, {
    GridCellKind,
    getDefaultTheme,
    type EditableGridCell,
    type GridCell,
    type GridColumn,
    type Item,
    type Theme,
} from '@glideapps/glide-data-grid';
import {
    ClipboardPaste,
    Eraser,
    FileCheck2,
    FileSpreadsheet,
    Loader2,
    ShieldCheck,
    Upload,
} from 'lucide-react';
import type { Plant, ProductionUnit, SubUnit } from '../../types/organization';
import type { SampleDefinition } from '../../types/sampling';
import type {
    PsdImportCommitResult,
    PsdImportDryRunInput,
    PsdImportDryRunResult,
} from '../../types/psdCementAnalysis';
import {
    buildPsdTabularCsv,
    emptyPsdTabularRow,
    inferPsdImportPeriod,
    isPsdTabularMatrix,
    PSD_TABULAR_COLUMNS,
    psdTabularRowsFromMatrix,
    readPsdTabularSource,
    type PsdTabularCellValue,
    type PsdTabularMatrix,
} from '../../services/domain/psdCementAnalysis';
import { PsdImportDialog } from '../psdAnalysis';
import '@glideapps/glide-data-grid/dist/index.css';

interface PsdDataEntryProps {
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
    showMessage: (type: 'success' | 'error', text: string) => void;
}

const MIN_GRID_ROWS = 12;
const SAMPLE_NAME_COLUMN = 1;

const currentPeriod = (): string => new Date().toISOString().slice(0, 7);

const blankRows = (count = MIN_GRID_ROWS): PsdTabularCellValue[][] =>
    Array.from({ length: count }, () => emptyPsdTabularRow());

const isBlankValue = (value: PsdTabularCellValue): boolean =>
    value === null || String(value).trim() === '';

const hasInput = (row: readonly PsdTabularCellValue[]): boolean =>
    row.some(value => !isBlankValue(value));

const normalizedNumber = (value: PsdTabularCellValue): number | undefined => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (value === null) return undefined;
    const trimmed = String(value).trim();
    if (!trimmed) return undefined;
    const parsed = Number(/^-?\d+(?:,\d+)?$/.test(trimmed) ? trimmed.replace(',', '.') : trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
};

const rowsWithBuffer = (rows: readonly (readonly PsdTabularCellValue[])[]): PsdTabularCellValue[][] => {
    const normalized = rows.map(row => PSD_TABULAR_COLUMNS.map((_, index) => row[index] ?? null));
    const required = Math.max(MIN_GRID_ROWS, normalized.length + 5);
    return [...normalized, ...blankRows(required - normalized.length)];
};

export const PsdDataEntry: React.FC<PsdDataEntryProps> = ({
    plants,
    units,
    subUnits,
    samples,
    canAccessPlant,
    dryRunImport,
    commitImport,
    showMessage,
}) => {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [rows, setRows] = useState<PsdTabularCellValue[][]>(() => blankRows());
    const [periodValue, setPeriodValue] = useState(currentPeriod);
    const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
    const [isLoadingFile, setIsLoadingFile] = useState(false);
    const [reviewFile, setReviewFile] = useState<File | null>(null);
    const [isDarkMode, setIsDarkMode] = useState(() =>
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
    );

    useEffect(() => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement;
        const syncTheme = () => setIsDarkMode(root.classList.contains('dark'));
        const observer = new MutationObserver(syncTheme);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const dataRows = useMemo(
        () => rows.filter(row => !isBlankValue(row[SAMPLE_NAME_COLUMN] ?? null)),
        [rows],
    );
    const partialRows = useMemo(
        () => rows.filter(row => hasInput(row) && isBlankValue(row[SAMPLE_NAME_COLUMN] ?? null)).length,
        [rows],
    );

    const columns = useMemo<GridColumn[]>(() => PSD_TABULAR_COLUMNS.map(column => ({
        id: column.key,
        title: column.header,
        group: column.group === 'SOURCE'
            ? 'Source'
            : column.group === 'CORE'
                ? 'Core PSD'
                : column.group === 'DERIVED'
                    ? 'Calculated'
                    : 'Size distribution (µm)',
        width: column.width,
    })), []);

    const theme = useMemo<Theme>(() => {
        const base = getDefaultTheme();
        return isDarkMode ? {
            ...base,
            fontFamily: 'Inter, sans-serif',
            bgHeader: '#0f172a',
            bgHeaderHovered: '#172554',
            bgCell: '#020617',
            bgCellMedium: '#0f172a',
            textDark: '#e2e8f0',
            textMedium: '#94a3b8',
            borderColor: '#1e293b',
            accentColor: '#3b82f6',
            accentLight: 'rgba(59, 130, 246, 0.18)',
        } : {
            ...base,
            fontFamily: 'Inter, sans-serif',
            bgHeader: '#f8fafc',
            bgHeaderHovered: '#eff6ff',
            textHeader: '#64748b',
            bgCell: '#ffffff',
            bgCellMedium: '#f8fafc',
            textDark: '#334155',
            borderColor: '#e2e8f0',
            accentColor: '#2563eb',
            accentLight: 'rgba(37, 99, 235, 0.12)',
        };
    }, [isDarkMode]);

    const getCellContent = useCallback(([columnIndex, rowIndex]: Item): GridCell => {
        const column = PSD_TABULAR_COLUMNS[columnIndex];
        const row = rows[rowIndex] ?? emptyPsdTabularRow();
        const value = row[columnIndex] ?? null;
        const populated = hasInput(row);
        const missingRequired = populated
            && column.key !== 'record-number'
            && column.key !== 'measurement-date-time'
            && isBlankValue(value);
        const invalidNumeric = column.kind === 'NUMBER'
            && !isBlankValue(value)
            && normalizedNumber(value) === undefined;
        const invalidSample = column.key === 'sample-name'
            && !isBlankValue(value)
            && !/\d{1,2}\s*\/\s*\d{1,2}\s*$/.test(String(value));
        const invalid = missingRequired || invalidNumeric || invalidSample;
        const themeOverride = invalid
            ? isDarkMode
                ? { bgCell: 'rgba(127, 29, 29, 0.28)', textDark: '#fca5a5' }
                : { bgCell: '#fef2f2', textDark: '#dc2626' }
            : column.group === 'SOURCE'
                ? isDarkMode
                    ? { bgCell: '#0f172a', textDark: '#cbd5e1' }
                    : { bgCell: '#f8fafc', textDark: '#475569' }
                : undefined;

        if (column.kind === 'NUMBER') {
            const numeric = normalizedNumber(value);
            return {
                kind: GridCellKind.Number,
                allowOverlay: true,
                readonly: false,
                data: numeric,
                displayData: isBlankValue(value) ? '' : String(value),
                allowNegative: true,
                thousandSeparator: false,
                contentAlign: 'right',
                themeOverride,
            };
        }

        return {
            kind: GridCellKind.Text,
            allowOverlay: true,
            readonly: false,
            data: isBlankValue(value) ? '' : String(value),
            displayData: isBlankValue(value) ? '' : String(value),
            contentAlign: column.key === 'sample-name' ? 'left' : 'center',
            themeOverride,
        };
    }, [isDarkMode, rows]);

    const handleCellEdited = useCallback(([columnIndex, rowIndex]: Item, value: EditableGridCell) => {
        let nextValue: PsdTabularCellValue = null;
        if (value.kind === GridCellKind.Number) nextValue = value.data ?? null;
        else if (value.kind === GridCellKind.Text) nextValue = value.data;
        setRows(current => current.map((row, index) => index === rowIndex
            ? row.map((cell, cellIndex) => cellIndex === columnIndex ? nextValue : cell)
            : row));
        setLoadedFileName(null);
    }, []);

    const handlePaste = useCallback((target: Item, pasted: readonly (readonly string[])[]) => {
        if (pasted.length === 0) return false;
        let pastedRows: readonly (readonly PsdTabularCellValue[])[] = pasted;
        let startColumn = target[0];
        if (target[0] === 0) {
            const candidate: PsdTabularMatrix = {
                sourceSheetName: 'Paste',
                values: pasted.map(row => [...row]),
            };
            if (isPsdTabularMatrix(candidate)) {
                try {
                    pastedRows = psdTabularRowsFromMatrix(candidate);
                    startColumn = 0;
                } catch {
                    pastedRows = pasted;
                }
            }
        }

        setRows(current => {
            const requiredRows = target[1] + pastedRows.length + 5;
            const next = rowsWithBuffer(current);
            while (next.length < requiredRows) next.push(emptyPsdTabularRow());
            pastedRows.forEach((sourceRow, sourceRowIndex) => {
                sourceRow.forEach((cell, sourceColumnIndex) => {
                    const destinationColumn = startColumn + sourceColumnIndex;
                    if (destinationColumn < PSD_TABULAR_COLUMNS.length) {
                        next[target[1] + sourceRowIndex][destinationColumn] = cell;
                    }
                });
            });
            return next;
        });
        setLoadedFileName(null);
        return false;
    }, []);

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const selected = event.target.files?.[0] ?? null;
        event.target.value = '';
        if (!selected) return;
        setIsLoadingFile(true);
        try {
            const matrices = await readPsdTabularSource(await selected.arrayBuffer(), selected.name);
            const tabularMatrices = matrices.filter(isPsdTabularMatrix);
            if (tabularMatrices.length === 0) {
                throw new Error('File tidak memakai header tabular PSD seperti contoh Agustus 2026.');
            }
            const importedRows = tabularMatrices.flatMap(psdTabularRowsFromMatrix);
            setRows(rowsWithBuffer(importedRows));
            setLoadedFileName(selected.name);
            const inferred = inferPsdImportPeriod(selected.name);
            if (inferred) setPeriodValue(`${inferred.year}-${String(inferred.month).padStart(2, '0')}`);
            showMessage('success', `${importedRows.length} row PSD dimuat ke grid.`);
        } catch (error) {
            showMessage('error', (error as Error).message);
        } finally {
            setIsLoadingFile(false);
        }
    };

    const handleReset = () => {
        if (dataRows.length > 0 && !window.confirm('Kosongkan seluruh draft entry PSD yang belum di-commit?')) return;
        setRows(blankRows());
        setLoadedFileName(null);
        setReviewFile(null);
    };

    const handleReview = () => {
        if (dataRows.length === 0) {
            showMessage('error', 'Isi atau paste minimal satu row PSD terlebih dahulu.');
            return;
        }
        if (partialRows > 0) {
            showMessage('error', `${partialRows} row berisi nilai tetapi Sample Name kosong.`);
            return;
        }
        const csv = buildPsdTabularCsv(dataRows);
        setReviewFile(new File(
            [csv],
            `PSD Entry ${periodValue}.csv`,
            { type: 'text/csv;charset=utf-8' },
        ));
    };

    const handleCommitted = (result: PsdImportCommitResult) => {
        showMessage(
            'success',
            result.wasNoOp
                ? 'Data PSD identik sudah tersimpan; commit menjadi no-op.'
                : `${result.insertedCount} row PSD berhasil di-commit.`,
        );
    };

    return (
        <div className="space-y-5 animate-fade-in-up">
            <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-blue-50/50 p-5 dark:border-slate-800 dark:from-slate-950 dark:to-blue-950/20">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="max-w-3xl">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] text-blue-600 dark:text-blue-400">
                            <ClipboardPaste size={16} /> PSD Data Entry
                        </div>
                        <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">Paste dari Excel atau muat CSV/XLSX</h2>
                        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                            Format mengikuti export instrumen Agustus 2026: 62 kolom dari Record Number sampai ukuran 250 µm. Tujuh context field legacy disimpan null, sedangkan Range 3–30 dihitung dari Below 30 dikurangi Below 3.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                        <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Periode data
                            <input
                                type="month"
                                value={periodValue}
                                onChange={event => setPeriodValue(event.target.value)}
                                className="mt-1 block h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                            />
                        </label>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.csv,.tsv,text/csv,text/tab-separated-values"
                            onChange={event => void handleFileChange(event)}
                            className="sr-only"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isLoadingFile}
                            className="inline-flex h-10 items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 text-xs font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-900 dark:bg-slate-900 dark:text-blue-300"
                        >
                            {isLoadingFile ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                            Muat file
                        </button>
                        <button
                            type="button"
                            onClick={handleReset}
                            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600 hover:bg-white dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <Eraser size={15} /> Reset
                        </button>
                    </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="rounded-full bg-white px-3 py-1.5 font-bold shadow-sm dark:bg-slate-900">{dataRows.length} row siap direview</span>
                    <span className="rounded-full bg-white px-3 py-1.5 dark:bg-slate-900">Klik cell pertama lalu Ctrl+V dari Excel</span>
                    {loadedFileName ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            <FileCheck2 size={13} /> {loadedFileName}
                        </span>
                    ) : null}
                </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                    <div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">Grid entry PSD</h3>
                        <p className="mt-0.5 text-[11px] text-slate-400">Cell merah menandai nilai kosong/invalid pada row yang sudah terisi. Record Number dan Measurement Date Time tidak menjadi tanggal bisnis; suffix dd/mm pada Sample Name tetap authoritative.</p>
                    </div>
                    <button
                        type="button"
                        onClick={handleReview}
                        disabled={dataRows.length === 0}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <ShieldCheck size={15} /> Review & dry-run
                    </button>
                </div>
                <div className="h-[62vh] min-h-[520px]">
                    <DataEditor
                        width="100%"
                        height="100%"
                        theme={theme}
                        columns={columns}
                        rows={rows.length}
                        getCellContent={getCellContent}
                        getCellsForSelection={true}
                        onCellEdited={handleCellEdited}
                        onPaste={handlePaste}
                        rowMarkers="number"
                        rowMarkerStartIndex={1}
                        rangeSelect="multi-rect"
                        columnSelect="multi"
                        freezeColumns={3}
                        headerHeight={40}
                        groupHeaderHeight={28}
                        rowHeight={34}
                        smoothScrollX
                        smoothScrollY
                    />
                </div>
            </section>

            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                <FileSpreadsheet size={16} className="mt-0.5 shrink-0" />
                <span>Review tetap all-or-nothing. Mapping sample, tanggal, distribusi 42 bin, duplicate, conflict, dan provenance diperiksa lokal lalu diverifikasi kembali oleh provider sebelum commit.</span>
            </div>

            {reviewFile ? (
                <PsdImportDialog
                    plants={plants}
                    units={units}
                    subUnits={subUnits}
                    samples={samples}
                    canAccessPlant={canAccessPlant}
                    dryRunImport={dryRunImport}
                    commitImport={commitImport}
                    initialFile={reviewFile}
                    onClose={() => setReviewFile(null)}
                    onCommitted={handleCommitted}
                />
            ) : null}
        </div>
    );
};
