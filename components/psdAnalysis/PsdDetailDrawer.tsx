import React, { useEffect, useMemo, useRef } from 'react';
import type { EChartsOption } from 'echarts';
import {
    AlertTriangle,
    CheckCircle2,
    FileSpreadsheet,
    FlaskConical,
    Link2,
    X,
} from 'lucide-react';
import { Chart } from '../ui/Chart';
import type {
    PsdCementAnalysisRow,
    PsdParameterDefinition,
    PsdValidationIssue,
} from '../../types/psdCementAnalysis';
import {
    buildPsdCumulativeDistribution,
    getPsdParameterValue,
    getPsdReportParameterDisplayName,
    groupPsdParameters,
    PSD_PARAMETER_GROUP_LABELS,
} from '../../services/domain/psdCementAnalysis';

interface PsdDetailDrawerProps {
    row: PsdCementAnalysisRow;
    catalog: readonly PsdParameterDefinition[];
    onClose: () => void;
}

const formatNumber = (value: number | null): string => value === null
    ? '—'
    : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(value);

const formatTimestamp = (value: string): string => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString('id-ID') : value;
};

const DistributionCurve: React.FC<{ row: PsdCementAnalysisRow }> = ({ row }) => {
    const entries = useMemo(
        () => buildPsdCumulativeDistribution(row.resultSizes),
        [row.resultSizes],
    );
    const option = useMemo<EChartsOption>(() => {
        if (entries.length === 0) return {};

        const smallestSize = entries[0].sizeUm;
        const largestSize = entries.at(-1)?.sizeUm ?? smallestSize;
        const percentileValues = [row.dx10Um, row.dx50Um, row.dx90Um]
            .filter(value => Number.isFinite(value) && value > 0);
        const xMinimum = Math.min(
            smallestSize,
            ...percentileValues.map(value => value * 0.8),
        );
        const xMaximum = Math.max(
            largestSize,
            ...percentileValues.map(value => value * 1.2),
        );
        const maximumDistribution = Math.max(
            ...entries.map(entry => entry.distributionPercent),
            1,
        );
        const distributionAxisMaximum = Math.min(
            100,
            Math.max(10, Math.ceil(maximumDistribution / 5) * 5),
        );
        const percentiles = [
            { label: 'd10', percent: 10, value: row.dx10Um, color: '#059669' },
            { label: 'd50', percent: 50, value: row.dx50Um, color: '#d97706' },
            { label: 'd90', percent: 90, value: row.dx90Um, color: '#be123c' },
        ].filter(percentile => percentile.value > 0);
        const percentileSeries = percentiles.flatMap(percentile => [
            {
                name: `Panduan ${percentile.label}`,
                type: 'line' as const,
                data: [
                    [xMinimum, percentile.percent],
                    [percentile.value, percentile.percent],
                    [percentile.value, 0],
                ],
                showSymbol: false,
                silent: true,
                tooltip: { show: false },
                lineStyle: {
                    color: percentile.color,
                    type: 'dashed' as const,
                    width: 1.5,
                    opacity: 0.85,
                },
                z: 3,
            },
            {
                name: percentile.label,
                type: 'scatter' as const,
                data: [[percentile.value, percentile.percent]],
                symbolSize: 9,
                silent: true,
                tooltip: { show: false },
                itemStyle: {
                    color: percentile.color,
                    borderColor: '#ffffff',
                    borderWidth: 1.5,
                },
                label: {
                    show: true,
                    position: 'top' as const,
                    formatter: `${percentile.label}  ${formatNumber(percentile.value)} µm`,
                    color: percentile.color,
                    fontWeight: 700,
                    fontSize: 10,
                },
                z: 5,
            },
        ]);

        return {
            animationDuration: 450,
            aria: { enabled: true, decal: { show: false } },
            grid: { left: 58, right: 58, top: 64, bottom: 64 },
            legend: {
                top: 4,
                data: ['Distribusi per ukuran', 'Kumulatif Q₃'],
                textStyle: { fontSize: 10 },
            },
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'cross' },
                valueFormatter: value => `${formatNumber(Number(value))}%`,
            },
            xAxis: {
                type: 'log',
                min: xMinimum,
                max: xMaximum,
                logBase: 10,
                name: 'Ukuran partikel (µm)',
                nameLocation: 'middle',
                nameGap: 34,
                minorTick: { show: true },
                minorSplitLine: { show: true },
                axisLabel: { fontSize: 10 },
            },
            yAxis: [
                {
                    type: 'value',
                    min: 0,
                    max: 100,
                    interval: 10,
                    name: 'Kumulatif Q₃ (%)',
                    nameGap: 38,
                    nameLocation: 'middle',
                    splitLine: { show: true },
                    axisLabel: { fontSize: 10 },
                },
                {
                    type: 'value',
                    min: 0,
                    max: distributionAxisMaximum,
                    name: 'Distribusi (%)',
                    nameGap: 38,
                    nameLocation: 'middle',
                    splitLine: { show: false },
                    axisLabel: { fontSize: 10 },
                },
            ],
            series: [
                {
                    name: 'Distribusi per ukuran',
                    type: 'bar',
                    yAxisIndex: 1,
                    data: entries.map(entry => [entry.sizeUm, entry.distributionPercent]),
                    barMaxWidth: 14,
                    itemStyle: {
                        color: 'rgba(14, 165, 233, 0.55)',
                        borderColor: '#0284c7',
                        borderWidth: 1,
                    },
                    z: 1,
                },
                {
                    name: 'Kumulatif Q₃',
                    type: 'line',
                    data: entries.map(entry => [entry.sizeUm, entry.cumulativePercent]),
                    showSymbol: false,
                    smooth: 0.18,
                    lineStyle: { color: '#ef4444', width: 2.5 },
                    itemStyle: { color: '#ef4444' },
                    z: 4,
                },
                ...percentileSeries,
            ],
        };
    }, [entries, row.dx10Um, row.dx50Um, row.dx90Um]);

    const totalDistribution = entries.reduce(
        (total, entry) => total + entry.distributionPercent,
        0,
    );

    if (entries.length === 0) {
        return (
            <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700">
                Data distribusi tidak tersedia untuk membentuk kurva kumulatif.
            </div>
        );
    }

    return (
        <figure>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60 px-1 pt-2 dark:border-slate-800 dark:bg-slate-900/60">
                <Chart option={option} height={340} />
            </div>
            <figcaption className="mt-2 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                Kurva kumulatif Q₃ dinormalisasi terhadap total 42 bin ({formatNumber(totalDistribution)}%).
                Garis panduan menunjukkan d10, d50, dan d90 dari hasil analisis.
            </figcaption>
            <div className="mt-3 max-h-52 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                    <caption className="sr-only">Nilai distribusi ukuran partikel lengkap</caption>
                    <thead className="sticky top-0 bg-slate-50 text-slate-500 dark:bg-slate-900">
                        <tr>
                            <th className="px-3 py-2 text-left">Ukuran (µm)</th>
                            <th className="px-3 py-2 text-right">Distribusi (%)</th>
                            <th className="px-3 py-2 text-right">Kumulatif Q₃ (%)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.map(entry => (
                            <tr key={entry.sizeKey} className="border-t border-slate-100 dark:border-slate-900">
                                <td className="px-3 py-1.5 tabular-nums">{entry.sizeKey}</td>
                                <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{formatNumber(entry.distributionPercent)}</td>
                                <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{formatNumber(entry.cumulativePercent)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </figure>
    );
};

const IssueCard: React.FC<{ issue: PsdValidationIssue }> = ({ issue }) => (
    <div className={`rounded-lg border p-3 ${
        issue.severity === 'ERROR'
            ? 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/20'
            : 'border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/20'
    }`}>
        <div className="flex items-center gap-2">
            <AlertTriangle size={14} className={issue.severity === 'ERROR' ? 'text-red-500' : 'text-amber-500'} />
            <span className="text-[10px] font-bold uppercase tracking-wide">{issue.severity} • {issue.code}</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">{issue.message}</p>
        {issue.sourceColumnLetter || issue.parameterCode ? (
            <p className="mt-1 text-[10px] text-slate-400">
                {issue.parameterCode ?? 'Parameter tidak diketahui'}
                {issue.sourceColumnLetter ? ` • kolom ${issue.sourceColumnLetter}` : ''}
            </p>
        ) : null}
    </div>
);

export const PsdDetailDrawer: React.FC<PsdDetailDrawerProps> = ({ row, catalog, onClose }) => {
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const groups = useMemo(() => groupPsdParameters(catalog), [catalog]);

    useEffect(() => {
        closeButtonRef.current?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-[65] flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
            onMouseDown={event => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <aside
                role="dialog"
                aria-modal="true"
                aria-labelledby="psd-detail-title"
                className="flex h-full w-full max-w-3xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
            >
                <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                    <div>
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-600 dark:text-blue-400">
                            <FlaskConical size={14} /> Detail PSD & provenance
                        </div>
                        <h2 id="psd-detail-title" className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                            {row.sourceSampleName}
                        </h2>
                        <p className="text-xs text-slate-500">{row.sampleDate} • {row.plantName} • {row.cementSampleName}</p>
                    </div>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Tutup detail PSD"
                        className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:hover:bg-slate-800"
                    >
                        <X size={19} />
                    </button>
                </header>

                <div className="flex-1 space-y-5 overflow-y-auto p-5">
                    <section aria-labelledby="psd-mapping-heading" className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <h3 id="psd-mapping-heading" className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                            <Link2 size={14} className="text-blue-500" /> Mapping produk semen
                        </h3>
                        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                            <div><dt className="text-slate-400">Plant</dt><dd className="mt-0.5 font-semibold">{row.plantName}</dd></div>
                            <div><dt className="text-slate-400">Produk aktif</dt><dd className="mt-0.5 font-semibold">{row.cementSampleName}</dd></div>
                            <div className="sm:col-span-2"><dt className="text-slate-400">cement_sample_id</dt><dd className="mt-0.5 break-all font-mono text-[11px]">{row.cementSampleId}</dd></div>
                        </dl>
                    </section>

                    <section aria-labelledby="psd-provenance-heading" className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <h3 id="psd-provenance-heading" className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                            <FileSpreadsheet size={14} className="text-emerald-500" /> Provenance workbook
                        </h3>
                        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                            <div><dt className="text-slate-400">Workbook</dt><dd className="mt-0.5 font-semibold">{row.sourceWorkbookName}</dd></div>
                            <div><dt className="text-slate-400">Lokasi sumber</dt><dd className="mt-0.5 font-semibold">{row.sourceSheetName}!{row.sourceExcelRow}</dd></div>
                            <div><dt className="text-slate-400">Nama mentah</dt><dd className="mt-0.5 font-semibold">{row.sourceSampleName}</dd></div>
                            <div><dt className="text-slate-400">Nama ternormalisasi</dt><dd className="mt-0.5 font-semibold">{row.normalizedSampleName ?? 'Tidak berubah'}</dd></div>
                            <div className="sm:col-span-2"><dt className="text-slate-400">SHA-256 file</dt><dd className="mt-0.5 break-all font-mono text-[10px]">{row.sourceFileSha256}</dd></div>
                            <div className="sm:col-span-2"><dt className="text-slate-400">Record hash</dt><dd className="mt-0.5 break-all font-mono text-[10px]">{row.recordHash}</dd></div>
                            <div><dt className="text-slate-400">Dibuat</dt><dd className="mt-0.5">{formatTimestamp(row.createdAt)}</dd></div>
                            <div><dt className="text-slate-400">Diperbarui</dt><dd className="mt-0.5">{formatTimestamp(row.updatedAt)}</dd></div>
                            <div><dt className="text-slate-400">Status versi</dt><dd className="mt-0.5 font-semibold">{row.recordStatus}</dd></div>
                            <div><dt className="text-slate-400">Lineage</dt><dd className="mt-0.5 break-all font-mono text-[10px]">{row.supersedesId ?? row.supersededById ?? 'Versi awal'}</dd></div>
                        </dl>
                    </section>

                    <section aria-labelledby="psd-validation-heading">
                        <h3 id="psd-validation-heading" className="text-xs font-bold text-slate-700 dark:text-slate-200">Validation issues</h3>
                        {row.validationIssues.length === 0 ? (
                            <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300">
                                <CheckCircle2 size={15} /> Tidak ada warning atau error pada record aktif ini.
                            </div>
                        ) : (
                            <div className="mt-2 space-y-2">{row.validationIssues.map((issue, index) => <IssueCard key={`${issue.code}-${index}`} issue={issue} />)}</div>
                        )}
                    </section>

                    <section aria-labelledby="psd-distribution-heading">
                        <h3 id="psd-distribution-heading" className="text-xs font-bold text-slate-700 dark:text-slate-200">Kurva kumulatif distribusi ukuran partikel</h3>
                        <div className="mt-2"><DistributionCurve row={row} /></div>
                    </section>

                    <section aria-labelledby="psd-parameters-heading">
                        <h3 id="psd-parameters-heading" className="text-xs font-bold text-slate-700 dark:text-slate-200">Seluruh parameter</h3>
                        <div className="mt-2 space-y-3">
                            {groups.map(({ group, parameters }) => (
                                <div key={group} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                                    <div className="bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                                        {PSD_PARAMETER_GROUP_LABELS[group]}
                                    </div>
                                    <table className="w-full text-xs">
                                        <caption className="sr-only">{PSD_PARAMETER_GROUP_LABELS[group]}</caption>
                                        <tbody>
                                            {parameters.map(parameter => (
                                                <tr key={parameter.code} className="border-t border-slate-100 dark:border-slate-900">
                                                    <th scope="row" className="px-3 py-2 text-left font-medium text-slate-600 dark:text-slate-300">
                                                        {getPsdReportParameterDisplayName(parameter)}
                                                        <span className="ml-1 text-[9px] font-normal text-slate-400">{parameter.code}</span>
                                                    </th>
                                                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                                                        {formatNumber(getPsdParameterValue(row, parameter))}
                                                        {parameter.unit ? <span className="ml-1 font-normal text-slate-400">{parameter.unit}</span> : null}
                                                        {!parameter.unit && parameter.unitSource === 'CONTROLLED_SPEC_PENDING' ? (
                                                            <span className="ml-1 text-[9px] font-normal text-amber-500">unit pending</span>
                                                        ) : null}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs leading-5 text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-blue-200">
                        <b>QA/QC authority:</b> KT, Blaine, Residu, BTL, dan LOI pada laporan ini berasal dari tabel <code>lab_results</code>,
                        dicocokkan secara exact berdasarkan tanggal sampel dan nama produk semen. Nilai mentah workbook tetap tersimpan sebagai provenance PSD;
                        kode lama <code>PSD_FILE_*</code> dipertahankan untuk kompatibilitas kontrak import.
                    </section>
                </div>
            </aside>
        </div>
    );
};
