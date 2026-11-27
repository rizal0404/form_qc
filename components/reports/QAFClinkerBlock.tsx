import React from 'react';
import { QAFClinkerBlockData, QAF_CLINKER_COLUMNS, QAFClinkerStats } from '../../types/qafClinker';

interface QAFClinkerBlockProps {
    block: QAFClinkerBlockData;
    year: number;
    month: number;
}

/**
 * QAFClinkerBlock Component
 * Displays a single clinker sample's QAF data table
 * Layout matches the Excel reference with days 1-31 and QAF metrics
 */
export const QAFClinkerBlock: React.FC<QAFClinkerBlockProps> = ({ block, year, month }) => {
    // Calculate days in the selected month
    const daysInMonth = new Date(year, month, 0).getDate();
    const visibleDays = block.days.filter(d => d.day <= daysInMonth);

    const formatValue = (val: number | null): string => {
        if (val === null || val === undefined) return '';
        // All values are percentages, format with 2 decimal places
        return val.toFixed(2);
    };

    const renderStatRow = (label: string, stats: QAFClinkerStats, className: string = '') => (
        <tr className={`qc-special-total bg-slate-800 dark:bg-black/40 transition-colors ${className}`}>
            <td className="px-2 py-1.5 text-xs font-bold text-slate-300 dark:text-slate-500 border border-slate-700 dark:border-slate-800 sticky left-0 bg-slate-800 dark:bg-slate-900/90 z-10 transition-colors">
                {label}
            </td>
            {QAF_CLINKER_COLUMNS.map(col => (
                <td
                    key={col.key}
                    className="px-2 py-1.5 text-xs font-mono text-right text-slate-300 dark:text-slate-400 border border-slate-700 dark:border-slate-800 transition-colors"
                >
                    {formatValue(stats[col.key])}
                </td>
            ))}
        </tr>
    );

    return (
        <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            {/* Block Header */}
            <div className="qc-special-band bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3">
                <h3 className="text-white font-bold text-sm">{block.sampleName}</h3>
            </div>

            {/* Table */}
            <div className="qc-special-scroll overflow-auto max-h-[600px]">
                <table className="qc-special-table w-full text-left border-collapse min-w-[500px]">
                    <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-20 transition-colors">
                        {/* Header Row 1: Tgl + QAF group */}
                        <tr className="transition-colors">
                            <th
                                rowSpan={2}
                                className="px-2 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 text-center border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 sticky left-0 z-30 w-12 transition-colors"
                            >
                                Tgl
                            </th>
                            <th
                                colSpan={QAF_CLINKER_COLUMNS.length}
                                className="px-2 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-400 text-center border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/50 transition-colors"
                            >
                                QAF
                            </th>
                        </tr>
                        {/* Header Row 2: Column labels */}
                        <tr className="transition-colors">
                            {QAF_CLINKER_COLUMNS.map(col => (
                                <th
                                    key={col.key}
                                    className="px-1.5 py-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-500 text-center border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 whitespace-nowrap transition-colors"
                                    title={col.label}
                                >
                                    {col.shortLabel}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 transition-colors">
                        {visibleDays.map(dayRow => {
                            const hasData = QAF_CLINKER_COLUMNS.some(col => dayRow[col.key] !== null);

                            return (
                                <tr
                                    key={dayRow.day}
                                    className={`hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors ${!hasData ? 'opacity-50' : ''}`}
                                >
                                    <td className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 text-center border border-slate-100 dark:border-slate-800 sticky left-0 bg-white dark:bg-slate-900 z-10 transition-colors">
                                        {dayRow.day}
                                    </td>
                                    {QAF_CLINKER_COLUMNS.map(col => (
                                        <td
                                            key={col.key}
                                            className="px-1.5 py-1 text-xs font-mono text-right text-slate-600 dark:text-slate-400 border border-slate-100 dark:border-slate-800 transition-colors"
                                        >
                                            {formatValue(dayRow[col.key])}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>

                    {/* Footer: Statistics */}
                    <tfoot className="sticky bottom-0 z-20">
                        {renderStatRow('Average', block.statistics.average, 'border-t-2 border-slate-600')}
                        {renderStatRow('Std dev.', block.statistics.stdDev)}
                    </tfoot>
                </table>
            </div>
        </div>
    );
};

export default QAFClinkerBlock;
