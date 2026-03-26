import React, { useState } from 'react';
import { StartStopData } from '../../types/abnormality';
import { Clock, Activity, ChevronDown, ChevronRight, AlertCircle } from 'lucide-react';

interface Props {
    data: StartStopData[];
    loading?: boolean;
}

export const StartStopTable: React.FC<Props> = ({ data, loading }) => {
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
                Loading start-stop data...
            </div>
        );
    }

    if (data.length === 0) {
        return (
            <div className="p-8 text-center text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800">
                <Activity size={24} className="mx-auto mb-2 opacity-50" />
                <p>No start-stop data found for the selected period.</p>
            </div>
        );
    }

    return (
        <div className="overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors flex flex-col">
            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <Activity size={18} className="text-blue-500" />
                    Frekuensi Start-Stop & Durasi
                </h3>
            </div>

            <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
                <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                            <th className="px-4 py-3 font-semibold w-10"></th>
                            <th className="px-4 py-3 font-semibold">Unit / Sample</th>
                            <th className="px-4 py-3 font-semibold text-center">Stop Count</th>
                            <th className="px-4 py-3 font-semibold text-center">Total Duration</th>
                            <th className="px-4 py-3 font-semibold text-center">Avg Duration</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.map((item) => (
                            <React.Fragment key={item.entityId}>
                                <tr
                                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${expandedIds.has(item.entityId) ? 'bg-slate-50 dark:bg-slate-800/30' : ''}`}
                                    onClick={() => toggleExpand(item.entityId)}
                                >
                                    <td className="px-4 py-3 text-slate-400">
                                        {item.stops.length > 0 && (
                                            expandedIds.has(item.entityId) ? <ChevronDown size={16} /> : <ChevronRight size={16} />
                                        )}
                                    </td>
                                    <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-200">
                                        {item.entityName}
                                        <span className="text-xs text-slate-400 ml-2 font-normal uppercase">{item.entityType.replace('_', ' ')}</span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-bold ${item.stopCount > 5 ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' :
                                                item.stopCount > 2 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' :
                                                    'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                                            }`}>
                                            {item.stopCount}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-center font-mono text-slate-600 dark:text-slate-300">
                                        {item.totalStopDurationHours.toFixed(1)} h
                                    </td>
                                    <td className="px-4 py-3 text-center font-mono text-slate-500 dark:text-slate-400">
                                        {item.avgStopDurationHours.toFixed(1)} h
                                    </td>
                                </tr>
                                {expandedIds.has(item.entityId) && item.stops.length > 0 && (
                                    <tr className="bg-slate-50/50 dark:bg-slate-900/20">
                                        <td colSpan={5} className="px-4 py-3 pl-14">
                                            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Stop Events Detail</div>
                                            <div className="grid gap-2 max-h-60 overflow-y-auto">
                                                {item.stops.map((stop, idx) => (
                                                    <div key={idx} className="flex items-center gap-3 text-xs bg-white dark:bg-slate-800 p-2 rounded border border-slate-200 dark:border-slate-700">
                                                        <div className="p-1.5 bg-red-50 dark:bg-red-900/20 rounded-full text-red-500 dark:text-red-400">
                                                            <AlertCircle size={12} />
                                                        </div>
                                                        <div className="flex flex-col">
                                                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                                                {new Date(stop.startTime).toLocaleString('id-ID')}
                                                            </span>
                                                            <span className="text-slate-400">Start Stop</span>
                                                        </div>
                                                        <div className="text-slate-400 px-2">→</div>
                                                        <div className="flex flex-col">
                                                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                                                {new Date(stop.endTime).toLocaleString('id-ID')}
                                                            </span>
                                                            <span className="text-slate-400">Back Online</span>
                                                        </div>
                                                        <div className="ml-auto font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded">
                                                            {stop.durationText}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </React.Fragment>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
