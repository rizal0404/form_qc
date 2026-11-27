import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react';
import type {
    PsdCementAnalysisRow,
    PsdParameterDefinition,
} from '../../types/psdCementAnalysis';
import {
    getPsdParameterValue,
    getPsdReportParameterDisplayName,
    groupPsdParameters,
    PSD_PARAMETER_GROUP_LABELS,
} from '../../services/domain/psdCementAnalysis';

interface PsdReportTableProps {
    rows: readonly PsdCementAnalysisRow[];
    parameters: readonly PsdParameterDefinition[];
    selectedRowId?: string | null;
    onSelectRow: (row: PsdCementAnalysisRow) => void;
}

const formatNumber = (value: number | null): string => value === null
    ? '—'
    : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value);

const formatDate = (value: string): string => new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
}).format(new Date(`${value}T00:00:00Z`));

export const PsdReportTable: React.FC<PsdReportTableProps> = ({
    rows,
    parameters,
    selectedRowId,
    onSelectRow,
}) => {
    const groups = useMemo(() => groupPsdParameters(parameters), [parameters]);
    const orderedParameters = useMemo(
        () => groups.flatMap(entry => entry.parameters),
        [groups],
    );

    return (
        <div className="h-full overflow-auto" tabIndex={0} aria-label="Report table PSD dapat digulir">
            <table className="qc-analytics-table min-w-max border-separate border-spacing-0 text-left text-xs">
                <caption className="sr-only">
                    Report PSD per tanggal, plant, produk, sampel sumber, dan parameter yang dipilih.
                </caption>
                <thead className="sticky top-0 z-30 bg-slate-50 text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300">
                    <tr>
                        <th
                            scope="col"
                            rowSpan={2}
                            className="sticky left-0 z-40 min-w-[112px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                        >
                            Tanggal
                        </th>
                        <th
                            scope="col"
                            rowSpan={2}
                            className="sticky left-[112px] z-40 min-w-[190px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                        >
                            Plant / produk
                        </th>
                        <th
                            scope="col"
                            rowSpan={2}
                            className="sticky left-[302px] z-40 min-w-[240px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                        >
                            Sampel sumber
                        </th>
                        <th
                            scope="col"
                            rowSpan={2}
                            className="min-w-[104px] border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800"
                        >
                            Validasi
                        </th>
                        {groups.map(({ group, parameters: grouped }) => (
                            <th
                                key={group}
                                scope="colgroup"
                                colSpan={grouped.length}
                                className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800"
                            >
                                {PSD_PARAMETER_GROUP_LABELS[group]}
                            </th>
                        ))}
                        <th scope="col" rowSpan={2} className="w-10 border-b border-slate-200 dark:border-slate-800">
                            <span className="sr-only">Buka detail</span>
                        </th>
                    </tr>
                    <tr>
                        {orderedParameters.map(parameter => (
                            <th
                                key={parameter.code}
                                scope="col"
                                title={`${parameter.code} • sumber ${parameter.sourceColumnLetter}`}
                                className="min-w-[126px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800"
                            >
                                <span className="block">{getPsdReportParameterDisplayName(parameter)}</span>
                                <span className="font-normal text-slate-400">
                                    {parameter.unit ?? (parameter.unitSource === 'CONTROLLED_SPEC_PENDING' ? 'unit pending' : '—')}
                                </span>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map(row => {
                        const issueCount = row.validationIssues.length;
                        const errorCount = row.validationIssues.filter(issue => issue.severity === 'ERROR').length;
                        const isSelected = selectedRowId === row.id;
                        return (
                            <tr
                                key={row.id}
                                onClick={() => onSelectRow(row)}
                                className={`cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-950/20 ${
                                    isSelected ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                                }`}
                                style={{ contentVisibility: 'auto', containIntrinsicSize: '58px' }}
                            >
                                <td className="sticky left-0 z-20 border-b border-r border-slate-100 bg-white px-3 py-2 font-bold tabular-nums dark:border-slate-900 dark:bg-slate-950">
                                    <span className="block">{formatDate(row.sampleDate)}</span>
                                    <span className="text-[10px] font-normal text-slate-400">{row.sampleDate}</span>
                                </td>
                                <td className="sticky left-[112px] z-20 border-b border-r border-slate-100 bg-white px-3 py-2 dark:border-slate-900 dark:bg-slate-950">
                                    <span className="block font-semibold text-slate-700 dark:text-slate-200">{row.cementSampleName}</span>
                                    <span className="block text-[10px] text-slate-400">{row.plantName}</span>
                                </td>
                                <td className="sticky left-[302px] z-20 max-w-[240px] border-b border-r border-slate-100 bg-white px-3 py-2 dark:border-slate-900 dark:bg-slate-950">
                                    <span className="block truncate font-medium text-slate-700 dark:text-slate-200" title={row.sourceSampleName}>
                                        {row.sourceSampleName}
                                    </span>
                                    <span className="block truncate text-[10px] text-slate-400">
                                        {row.normalizedSampleName && row.normalizedSampleName !== row.sourceSampleName
                                            ? `Normalisasi: ${row.normalizedSampleName}`
                                            : `${row.sourceSheetName}!${row.sourceExcelRow}`}
                                    </span>
                                </td>
                                <td className="border-b border-r border-slate-100 px-3 py-2 text-center dark:border-slate-900">
                                    {issueCount === 0 ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300">
                                            <CheckCircle2 size={12} aria-hidden="true" /> OK
                                        </span>
                                    ) : (
                                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${
                                            errorCount > 0
                                                ? 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300'
                                                : 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300'
                                        }`}>
                                            <AlertTriangle size={12} aria-hidden="true" /> {issueCount}
                                        </span>
                                    )}
                                </td>
                                {orderedParameters.map(parameter => {
                                    const value = getPsdParameterValue(row, parameter);
                                    return (
                                        <td
                                            key={parameter.code}
                                            className="border-b border-r border-slate-100 px-3 py-2 text-right font-semibold tabular-nums text-slate-700 dark:border-slate-900 dark:text-slate-200"
                                        >
                                            {formatNumber(value)}
                                        </td>
                                    );
                                })}
                                <td className="border-b border-slate-100 px-2 text-slate-300 dark:border-slate-900 dark:text-slate-700">
                                    <button
                                        type="button"
                                        aria-label={`Buka detail PSD ${row.sourceSampleName} tanggal ${row.sampleDate}`}
                                        aria-expanded={isSelected}
                                        onClick={event => {
                                            event.stopPropagation();
                                            onSelectRow(row);
                                        }}
                                        className="rounded p-1 hover:bg-blue-100 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:hover:bg-blue-950"
                                    >
                                        <ChevronRight size={15} aria-hidden="true" />
                                    </button>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};
