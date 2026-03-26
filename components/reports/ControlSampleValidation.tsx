import React, { useState } from 'react';
import { ControlSampleValidation as IControlSampleValidation } from '../../types/abnormality';
import { CheckCircle, AlertTriangle, XCircle, ChevronDown, ChevronRight, Activity } from 'lucide-react';

interface Props {
    data: IControlSampleValidation[];
    loading?: boolean;
}

export const ControlSampleValidation: React.FC<Props> = ({ data, loading }) => {
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

    const toggleExpand = (id: string) => {
        const newExpanded = new Set(expandedIds);
        if (newExpanded.has(id)) {
            newExpanded.delete(id);
        } else {
            newExpanded.add(id);
        }
        setExpandedIds(newExpanded);
    };

    if (loading) {
        return (
            <div className="p-8 text-center text-slate-400 dark:text-slate-500 animate-pulse">
                Loading control sample validation...
            </div>
        );
    }

    // Filter data to only show items with warning (>5%) or outlier (>10%) status
    const filteredData = data.filter(item => item.outlierPercent > 5 || item.outlierCount > 0);

    if (filteredData.length === 0) {
        return (
            <div className="p-8 text-center text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800">
                <CheckCircle size={24} className="mx-auto mb-2 opacity-50 text-green-500" />
                <p>No outlier data found. All control samples within limits.</p>
            </div>
        );
    }

    return (
        <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <Activity size={18} className="text-amber-500" />
                    Validasi Sampel Kontrol (Outlier)
                </h3>
            </div>

            <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                            <th className="px-4 py-3 font-semibold w-10"></th>
                            <th className="px-4 py-3 font-semibold">Sampel Kontrol</th>
                            <th className="px-4 py-3 font-semibold">Parameter</th>
                            <th className="px-4 py-3 font-semibold text-center">Total Data</th>
                            <th className="px-4 py-3 font-semibold text-center">Outlier</th>
                            <th className="px-4 py-3 font-semibold text-center">% Invalid</th>
                            <th className="px-4 py-3 font-semibold text-center">Status</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredData.map((item, idx) => {
                            const uniqueKey = `${item.controlSampleTypeId}-${item.parameterCode}`;
                            // Determine status color
                            const statusColor = item.outlierPercent > 10 ? 'text-red-500' : item.outlierPercent > 5 ? 'text-amber-500' : 'text-green-500';
                            const statusIcon = item.outlierPercent > 10 ? <XCircle size={16} /> : item.outlierPercent > 5 ? <AlertTriangle size={16} /> : <CheckCircle size={16} />;

                            return (
                                <React.Fragment key={uniqueKey}>
                                    <tr
                                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${expandedIds.has(uniqueKey) ? 'bg-slate-50 dark:bg-slate-800/30' : ''}`}
                                        onClick={() => toggleExpand(uniqueKey)}
                                    >
                                        <td className="px-4 py-3 text-slate-400">
                                            {item.records.length > 0 && (
                                                expandedIds.has(uniqueKey) ? <ChevronDown size={16} /> : <ChevronRight size={16} />
                                            )}
                                        </td>
                                        <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-200">
                                            {item.controlSampleName}
                                        </td>
                                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                                            <span className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-xs">{item.parameterCode}</span>
                                        </td>
                                        <td className="px-4 py-3 text-center text-slate-600 dark:text-slate-300">
                                            {item.totalRecords}
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className={`font-bold ${item.outlierCount > 0 ? 'text-red-500' : 'text-slate-400'}`}>
                                                {item.outlierCount}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className={`font-bold ${statusColor}`}>
                                                {item.outlierPercent.toFixed(1)}%
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <div className={`flex items-center justify-center gap-1 ${statusColor}`}>
                                                {statusIcon}
                                            </div>
                                        </td>
                                    </tr>
                                    {expandedIds.has(uniqueKey) && item.records.length > 0 && (
                                        <tr className="bg-slate-50/50 dark:bg-slate-900/20">
                                            <td colSpan={7} className="px-4 py-3 pl-14">
                                                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Outlier Details</div>
                                                <div className="grid gap-2 max-h-60 overflow-y-auto">
                                                    {item.records.map((rec, rIdx) => (
                                                        <div key={rIdx} className="flex items-center gap-3 text-xs bg-white dark:bg-slate-800 p-2 rounded border border-slate-200 dark:border-slate-700">
                                                            <div className="p-1.5 bg-red-50 dark:bg-red-900/20 rounded-full text-red-500 dark:text-red-400">
                                                                <XCircle size={12} />
                                                            </div>
                                                            <div className="w-32">
                                                                <span className="font-medium text-slate-700 dark:text-slate-300 block">
                                                                    {new Date(rec.analysisDate).toLocaleDateString('id-ID')}
                                                                </span>
                                                                <span className="text-slate-400 text-[10px] block">Analysis Date</span>
                                                            </div>
                                                            <div className="grid grid-cols-3 gap-4 flex-1">
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px] uppercase">Value</span>
                                                                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{Number(rec.value).toFixed(2)}</span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px] uppercase">True Value</span>
                                                                    <span className="font-mono text-slate-500 dark:text-slate-400">{Number(rec.trueValue).toFixed(2)}</span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-400 block text-[10px] uppercase">Deviation</span>
                                                                    <span className="font-mono font-bold text-red-500">{Number(rec.deviation).toFixed(3)}</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
