import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    AlertTriangle,
    Download,
    FlaskConical,
    RefreshCw,
    Search,
    SlidersHorizontal,
    Upload,
} from 'lucide-react';
import { api } from '../services/apiProvider';
import { useQueryMetadata } from '../hooks/useQueryMetadata';
import { useAuthStore } from '../stores/authStore';
import { usePermissions } from '../services/permissions';
import { useToast } from '../components/Toast';
import { buildCementEvaluationProductOptions } from '../services/domain/cementEvaluation';
import {
    buildPsdExportRows,
    classifyPsdReportError,
    getPsdFreshness,
    groupPsdParameters,
    PSD_SUMMARY_PARAMETER_CODES,
    resolvePsdPresetParameterCodes,
    type PsdColumnPreset,
} from '../services/domain/psdCementAnalysis';
import type {
    PsdAnalysisQuery,
    PsdCementAnalysisRow,
    PsdParameterCode,
    PsdValidationSeverity,
} from '../types/psdCementAnalysis';
import {
    PsdColumnPicker,
    PsdDetailDrawer,
    PsdImportDialog,
    PsdReportTable,
    PsdStatePanel,
} from '../components/psdAnalysis';

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

const defaultStartDate = (): string => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - 30);
    return isoDate(date);
};

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200] as const;

export const PsdAnalysisPage: React.FC = () => {
    const { showToast } = useToast();
    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);
    const metadata = useQueryMetadata();
    const [startDate, setStartDate] = useState(defaultStartDate);
    const [endDate, setEndDate] = useState(() => isoDate(new Date()));
    const [plantId, setPlantId] = useState('');
    const [sampleId, setSampleId] = useState('');
    const [sourceSampleName, setSourceSampleName] = useState('');
    const [debouncedSourceName, setDebouncedSourceName] = useState('');
    const [issueSeverity, setIssueSeverity] = useState<PsdValidationSeverity | 'ANY'>('ANY');
    const [activePreset, setActivePreset] = useState<PsdColumnPreset>('SUMMARY');
    const [selectedCodes, setSelectedCodes] = useState<PsdParameterCode[]>([
        ...PSD_SUMMARY_PARAMETER_CODES,
    ]);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState<number>(50);
    const [sort, setSort] = useState<'SAMPLE_DATE_ASC' | 'SAMPLE_DATE_DESC'>('SAMPLE_DATE_DESC');
    const [selectedRow, setSelectedRow] = useState<PsdCementAnalysisRow | null>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [isImportOpen, setIsImportOpen] = useState(false);

    const hasPermission = permissions.canView('analysis')
        && permissions.canAccessAnalysis('psd_analysis');
    const canManageImport = ['admin', 'manager'].includes(
        String(userProfile?.role ?? '').trim().toLowerCase(),
    );

    useEffect(() => {
        const timeoutId = window.setTimeout(() => setDebouncedSourceName(sourceSampleName.trim()), 300);
        return () => window.clearTimeout(timeoutId);
    }, [sourceSampleName]);

    useEffect(() => {
        setPage(1);
        setSelectedRow(null);
    }, [debouncedSourceName]);

    const productOptions = useMemo(() => buildCementEvaluationProductOptions({
        plants: metadata.plants,
        units: metadata.units,
        subUnits: metadata.subUnits,
        samples: metadata.samples,
        canAccessPlant: candidatePlantId => permissions.canAccessScope('plants', candidatePlantId),
    }), [metadata.plants, metadata.units, metadata.subUnits, metadata.samples, userProfile]);

    const accessibleProducts = useMemo(
        () => productOptions.filter(option => option.accessible && option.plantId),
        [productOptions],
    );

    const plantOptions = useMemo(() => {
        const plants = new Map<string, string>();
        accessibleProducts.forEach(option => {
            if (option.plantId) plants.set(option.plantId, option.plantName);
        });
        return [...plants.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((left, right) => left.name.localeCompare(right.name, 'id', { numeric: true }));
    }, [accessibleProducts]);

    const filteredProductOptions = useMemo(
        () => accessibleProducts.filter(option => !plantId || option.plantId === plantId),
        [accessibleProducts, plantId],
    );

    const catalogQuery = useQuery({
        queryKey: ['psd-analysis', 'parameters'],
        queryFn: () => api.psdCementAnalysis.getParameters(),
        enabled: hasPermission,
        staleTime: 30 * 60_000,
        retry: false,
    });

    const catalog = catalogQuery.data ?? [];
    const visibleParameters = useMemo(() => {
        const selected = new Set(selectedCodes);
        return groupPsdParameters(catalog.filter(parameter => selected.has(parameter.code)))
            .flatMap(entry => entry.parameters);
    }, [catalog, selectedCodes]);

    const dateRangeValid = Boolean(startDate && endDate && startDate <= endDate);
    const reportQueryInput = useMemo<PsdAnalysisQuery>(() => ({
        plantIds: plantId ? [plantId] : undefined,
        cementSampleIds: sampleId ? [sampleId] : undefined,
        startDate,
        endDate,
        sourceSampleName: debouncedSourceName || undefined,
        issueSeverity,
        parameterCodes: selectedCodes,
        page,
        pageSize,
        sort,
    }), [
        plantId,
        sampleId,
        startDate,
        endDate,
        debouncedSourceName,
        issueSeverity,
        selectedCodes,
        page,
        pageSize,
        sort,
    ]);

    const report = useQuery({
        queryKey: ['psd-analysis', 'report', reportQueryInput],
        queryFn: () => api.psdCementAnalysis.getReport(reportQueryInput),
        enabled: hasPermission
            && dateRangeValid
            && selectedCodes.length > 0
            && catalogQuery.isSuccess
            && !metadata.isLoading
            && !metadata.isError
            && accessibleProducts.length > 0,
        staleTime: 60_000,
        placeholderData: previous => previous,
        retry: false,
    });

    const pageCount = Math.max(1, Math.ceil((report.data?.totalCount ?? 0) / pageSize));
    useEffect(() => {
        if (page > pageCount) setPage(pageCount);
    }, [page, pageCount]);

    const handlePlantChange = (nextPlantId: string) => {
        setPlantId(nextPlantId);
        if (sampleId) {
            const selectedProduct = accessibleProducts.find(option => option.sampleId === sampleId);
            if (nextPlantId && selectedProduct?.plantId !== nextPlantId) setSampleId('');
        }
        setPage(1);
        setSelectedRow(null);
    };

    const handlePresetChange = (preset: Exclude<PsdColumnPreset, 'CUSTOM'>) => {
        const codes = resolvePsdPresetParameterCodes(preset, catalog);
        if (codes.length === 0) return;
        setActivePreset(preset);
        setSelectedCodes(codes);
        setPage(1);
        setSelectedRow(null);
    };

    const handleColumnSelection = (codes: PsdParameterCode[]) => {
        if (codes.length === 0) return;
        setActivePreset('CUSTOM');
        setSelectedCodes(codes);
        setPage(1);
        setSelectedRow(null);
    };

    const refreshAll = () => {
        metadata.refetch();
        void catalogQuery.refetch();
        if (report.isEnabled) void report.refetch();
    };

    const handleExport = async () => {
        if (!report.data?.totalCount || visibleParameters.length === 0) return;
        setIsExporting(true);
        try {
            const exportQuery: PsdAnalysisQuery = {
                ...reportQueryInput,
                page: 1,
                pageSize: 200,
                sort,
            };
            const first = await api.psdCementAnalysis.getReport(exportQuery);
            const totalPages = Math.max(1, Math.ceil(first.totalCount / 200));
            const remaining = totalPages > 1
                ? await Promise.all(Array.from({ length: totalPages - 1 }, (_, index) =>
                    api.psdCementAnalysis.getReport({ ...exportQuery, page: index + 2 }),
                ))
                : [];
            const allRows = [first, ...remaining].flatMap(response => response.rows);
            const uniqueRows = [...new Map(allRows.map(row => [row.id, row])).values()];
            const exportRows = buildPsdExportRows(uniqueRows, visibleParameters);
            if (exportRows.length === 0) throw new Error('Tidak ada baris untuk diekspor.');

            const [{ default: ExcelJS }, { saveAs }] = await Promise.all([
                import('exceljs'),
                import('file-saver'),
            ]);
            const workbook = new ExcelJS.Workbook();
            workbook.creator = 'CemLab QC';
            workbook.created = new Date();
            const worksheet = workbook.addWorksheet('PSD Analysis');
            const headers = Object.keys(exportRows[0]);
            worksheet.columns = headers.map(header => ({
                header,
                key: header,
                width: Math.min(36, Math.max(13, header.length + 2)),
            }));
            worksheet.addRows(exportRows);
            worksheet.views = [{ state: 'frozen', xSplit: 4, ySplit: 1 }];
            worksheet.autoFilter = {
                from: { row: 1, column: 1 },
                to: { row: 1, column: headers.length },
            };
            const headerRow = worksheet.getRow(1);
            headerRow.height = 28;
            headerRow.eachCell(cell => {
                cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
                cell.alignment = { vertical: 'middle', wrapText: true };
            });
            worksheet.eachRow((row, rowNumber) => {
                if (rowNumber > 1) row.alignment = { vertical: 'top' };
            });
            const buffer = await workbook.xlsx.writeBuffer();
            saveAs(
                new Blob([buffer], {
                    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                }),
                `PSD_Analysis_${startDate}_${endDate}.xlsx`,
            );
            showToast('success', `${uniqueRows.length} baris PSD berhasil diekspor.`);
        } catch (error) {
            showToast('error', `Export PSD gagal: ${(error as Error).message}`);
        } finally {
            setIsExporting(false);
        }
    };

    const rows = report.data?.rows ?? [];
    const rowsWithIssues = rows.filter(row => row.validationIssues.length > 0).length;
    const freshness = page === 1 && sort === 'SAMPLE_DATE_DESC'
        ? getPsdFreshness(rows, endDate)
        : null;
    const pendingUnitCount = catalog.filter(parameter =>
        parameter.unitSource === 'CONTROLLED_SPEC_PENDING' && !parameter.unit,
    ).length;

    const content = (() => {
        if (!hasPermission) return <PsdStatePanel kind="PERMISSION_DENIED" />;
        if (metadata.isLoading || catalogQuery.isLoading) return <PsdStatePanel kind="LOADING" />;
        if (metadata.isError) {
            return <PsdStatePanel kind="ERROR" title="Metadata produk gagal dimuat" actionLabel="Coba lagi" onAction={refreshAll} />;
        }
        if (accessibleProducts.length === 0) {
            return (
                <PsdStatePanel
                    kind="CONFIG_MISSING"
                    description="Tidak ada sample semen aktif yang dapat dipetakan ke plant dalam scope Anda. Periksa hierarchy dan sample definition."
                    actionLabel="Muat ulang metadata"
                    onAction={refreshAll}
                />
            );
        }
        if (catalogQuery.isError) {
            const kind = classifyPsdReportError(catalogQuery.error);
            return <PsdStatePanel kind={kind} description={(catalogQuery.error as Error).message} actionLabel="Coba lagi" onAction={refreshAll} />;
        }
        if (!dateRangeValid) {
            return <PsdStatePanel kind="ERROR" title="Rentang tanggal tidak valid" description="Tanggal mulai tidak boleh setelah tanggal akhir." />;
        }
        if (report.isError) {
            const kind = classifyPsdReportError(report.error);
            return <PsdStatePanel kind={kind} description={(report.error as Error).message} actionLabel="Coba lagi" onAction={() => void report.refetch()} />;
        }
        if (report.isLoading || !report.data) return <PsdStatePanel kind="LOADING" />;
        if (rows.length === 0) {
            const hasNarrowingFilter = Boolean(debouncedSourceName || issueSeverity !== 'ANY');
            return <PsdStatePanel kind={sampleId && !hasNarrowingFilter ? 'NO_PRODUCT_DATA' : 'EMPTY'} />;
        }
        return (
            <PsdReportTable
                rows={rows}
                parameters={visibleParameters}
                selectedRowId={selectedRow?.id}
                onSelectRow={setSelectedRow}
            />
        );
    })();

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden pb-6">
            <section className="shrink-0 rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
                            <FlaskConical size={15} aria-hidden="true" /> PSD Analysis
                        </div>
                        <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                            Report distribusi ukuran partikel semen
                        </h1>
                        <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500 dark:text-slate-400">
                            Satu baris adalah satu pengukuran × produk semen × tanggal sampel. Klik baris untuk melihat seluruh parameter, curve distribusi, mapping, dan provenance.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {report.data ? (
                            <div className="mr-1 hidden text-right text-[10px] text-slate-400 sm:block">
                                <div>as of {new Date(report.data.dataAsOf).toLocaleString('id-ID')}</div>
                                {freshness?.latestSampleDate ? (
                                    <div className={freshness.state === 'LAGGING' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                                        Data terakhir {freshness.latestSampleDate}
                                        {freshness.lagDays ? ` • jeda ${freshness.lagDays} hari` : ' • sesuai akhir filter'}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                        {canManageImport ? (
                            <button
                                type="button"
                                onClick={() => setIsImportOpen(true)}
                                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
                            >
                                <Upload size={14} aria-hidden="true" /> Upload workbook
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={handleExport}
                            disabled={!report.data?.totalCount || isExporting || visibleParameters.length === 0}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <Download size={14} aria-hidden="true" /> {isExporting ? 'Exporting…' : 'Export sesuai filter'}
                        </button>
                        <button
                            type="button"
                            onClick={refreshAll}
                            disabled={report.isFetching || catalogQuery.isFetching}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <RefreshCw size={14} className={report.isFetching ? 'animate-spin' : ''} aria-hidden="true" /> Refresh
                        </button>
                    </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <label className="text-[11px] font-bold text-slate-500">
                        Plant
                        <select
                            aria-label="Filter plant PSD"
                            value={plantId}
                            onChange={event => handlePlantChange(event.target.value)}
                            disabled={metadata.isLoading}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:focus:ring-blue-950"
                        >
                            <option value="">Semua plant dalam scope</option>
                            {plantOptions.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Produk semen
                        <select
                            aria-label="Filter produk semen PSD"
                            value={sampleId}
                            onChange={event => {
                                setSampleId(event.target.value);
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            disabled={metadata.isLoading}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:focus:ring-blue-950"
                        >
                            <option value="">Semua produk semen</option>
                            {filteredProductOptions.map(product => (
                                <option key={product.sampleId} value={product.sampleId}>{product.sampleName}</option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Tanggal mulai
                        <input
                            type="date"
                            value={startDate}
                            max={endDate}
                            onChange={event => {
                                setStartDate(event.target.value);
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
                        />
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Tanggal akhir
                        <input
                            type="date"
                            value={endDate}
                            min={startDate}
                            onChange={event => {
                                setEndDate(event.target.value);
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
                        />
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Validation issue
                        <select
                            value={issueSeverity}
                            onChange={event => {
                                setIssueSeverity(event.target.value as typeof issueSeverity);
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
                        >
                            <option value="ANY">Semua kualitas data</option>
                            <option value="WARNING">Memiliki warning</option>
                            <option value="ERROR">Memiliki error</option>
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Nama sampel sumber
                        <span className="relative mt-1 block">
                            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" aria-hidden="true" />
                            <input
                                type="search"
                                value={sourceSampleName}
                                onChange={event => setSourceSampleName(event.target.value)}
                                placeholder="Cari nama sampel…"
                                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-2.5 text-xs outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:focus:ring-blue-950"
                            />
                        </span>
                    </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {catalog.length > 0 ? (
                        <PsdColumnPicker
                            catalog={catalog}
                            selectedCodes={selectedCodes}
                            activePreset={activePreset}
                            onPresetChange={handlePresetChange}
                            onSelectionChange={handleColumnSelection}
                        />
                    ) : (
                        <span className="text-xs text-slate-400">Katalog kolom sedang dimuat…</span>
                    )}
                    {pendingUnitCount > 0 ? (
                        <span className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
                            <AlertTriangle size={12} aria-hidden="true" /> {pendingUnitCount} unit menunggu controlled specification
                        </span>
                    ) : null}
                </div>
            </section>

            {rowsWithIssues > 0 && report.data ? (
                <div role="status" className="flex shrink-0 items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <span><b>Partial source:</b> {rowsWithIssues} baris pada halaman ini mempunyai warning/error validasi. Buka detail untuk melihat raw provenance dan correction evidence.</span>
                </div>
            ) : null}

            <section className="min-h-[360px] flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                {content}
            </section>

            <footer className="flex shrink-0 flex-col gap-2 text-[10px] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-1">
                    <SlidersHorizontal size={11} aria-hidden="true" />
                    {report.data ? `${rows.length} baris di halaman ini • ${report.data.totalCount} total • ${visibleParameters.length} kolom parameter` : 'Menunggu data report'}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1">
                        Baris
                        <select
                            aria-label="Jumlah baris per halaman"
                            value={pageSize}
                            onChange={event => {
                                setPageSize(Number(event.target.value));
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px] dark:border-slate-700 dark:bg-slate-950"
                        >
                            {PAGE_SIZE_OPTIONS.map(value => <option key={value} value={value}>{value}</option>)}
                        </select>
                    </label>
                    <label className="inline-flex items-center gap-1">
                        Urutan
                        <select
                            aria-label="Urutan tanggal PSD"
                            value={sort}
                            onChange={event => {
                                setSort(event.target.value as typeof sort);
                                setPage(1);
                                setSelectedRow(null);
                            }}
                            className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px] dark:border-slate-700 dark:bg-slate-950"
                        >
                            <option value="SAMPLE_DATE_DESC">Terbaru</option>
                            <option value="SAMPLE_DATE_ASC">Terlama</option>
                        </select>
                    </label>
                    <button
                        type="button"
                        onClick={() => {
                            setPage(current => Math.max(1, current - 1));
                            setSelectedRow(null);
                        }}
                        disabled={page <= 1 || report.isFetching}
                        className="rounded-lg border border-slate-200 px-2 py-1 font-bold text-slate-500 disabled:opacity-40 dark:border-slate-700"
                    >
                        Sebelumnya
                    </button>
                    <span aria-live="polite">Halaman {page} / {pageCount}</span>
                    <button
                        type="button"
                        onClick={() => {
                            setPage(current => Math.min(pageCount, current + 1));
                            setSelectedRow(null);
                        }}
                        disabled={page >= pageCount || report.isFetching}
                        className="rounded-lg border border-slate-200 px-2 py-1 font-bold text-slate-500 disabled:opacity-40 dark:border-slate-700"
                    >
                        Berikutnya
                    </button>
                </div>
            </footer>

            {selectedRow ? (
                <PsdDetailDrawer row={selectedRow} catalog={catalog} onClose={() => setSelectedRow(null)} />
            ) : null}

            {isImportOpen ? (
                <PsdImportDialog
                    plants={metadata.plants}
                    units={metadata.units}
                    subUnits={metadata.subUnits}
                    samples={metadata.samples}
                    canAccessPlant={candidatePlantId => permissions.canAccessScope('plants', candidatePlantId)}
                    dryRunImport={input => api.psdCementAnalysis.dryRunImport(input)}
                    commitImport={input => api.psdCementAnalysis.commitImport(input)}
                    onClose={() => setIsImportOpen(false)}
                    onCommitted={result => {
                        showToast(
                            'success',
                            result.wasNoOp
                                ? 'Workbook ini sudah pernah di-commit; tidak ada mutasi baru.'
                                : `${result.insertedCount} baris PSD berhasil di-commit.`,
                        );
                        void report.refetch();
                    }}
                />
            ) : null}
        </div>
    );
};
