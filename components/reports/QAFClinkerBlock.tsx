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
        <tr className={`bg-slate-800 ${className}`}>
            <td className="px-2 py-1.5 text-xs font-bold text-slate-300 border border-slate-700 sticky left-0 bg-slate-800 z-10">
                {label}
            </td>
            {QAF_CLINKER_COLUMNS.map(col => (
                <td
                    key={col.key}
                    className="px-2 py-1.5 text-xs font-mono text-right text-slate-300 border border-slate-700"
                >
                    {formatValue(stats[col.key])}
                </td>
            ))}
        </tr>
    );

    return (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Block Header */}
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3">
                <h3 className="text-white font-bold text-sm">{block.sampleName}</h3>
            </div>

            {/* Table */}
            <div className="overflow-auto max-h-[600px]">
                <table className="w-full text-left border-collapse min-w-[500px]">
                    <thead className="bg-slate-50 sticky top-0 z-20">
                        {/* Header Row 1: Tgl + QAF group */}
                        <tr>
                            <th
                                rowSpan={2}
                                className="px-2 py-2 text-xs font-bold text-slate-600 text-center border border-slate-200 bg-slate-50 sticky left-0 z-30 w-12"
                            >
                                Tgl
                            </th>
                            <th
                                colSpan={QAF_CLINKER_COLUMNS.length}
                                className="px-2 py-1.5 text-xs font-bold text-slate-600 text-center border border-slate-200 bg-slate-100"
                            >
                                QAF
                            </th>
                        </tr>
                        {/* Header Row 2: Column labels */}
                        <tr>
                            {QAF_CLINKER_COLUMNS.map(col => (
                                <th
                                    key={col.key}
                                    className="px-1.5 py-1.5 text-[10px] font-semibold text-slate-500 text-center border border-slate-200 bg-slate-50 whitespace-nowrap"
                                    title={col.label}
                                >
                                    {col.shortLabel}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                        {visibleDays.map(dayRow => {
                            const hasData = QAF_CLINKER_COLUMNS.some(col => dayRow[col.key] !== null);

                            return (
                                <tr
                                    key={dayRow.day}
                                    className={`hover:bg-blue-50/50 transition-colors ${!hasData ? 'opacity-50' : ''}`}
                                >
                                    <td className="px-2 py-1 text-xs font-medium text-slate-700 text-center border border-slate-100 sticky left-0 bg-white z-10">
                                        {dayRow.day}
                                    </td>
                                    {QAF_CLINKER_COLUMNS.map(col => (
                                        <td
                                            key={col.key}
                                            className="px-1.5 py-1 text-xs font-mono text-right text-slate-600 border border-slate-100"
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
