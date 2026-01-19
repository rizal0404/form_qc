import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleType, ControlSampleRecord, ControlSampleDateRange } from '../../../types';
import { Calendar, Trash2, Database, ChevronLeft, ChevronRight, Activity, User } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

export default function EntryHistory({ selectedType }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [dateRange, setDateRange] = useState<ControlSampleDateRange>(() => {
        const end = new Date();
        const start = new Date();
        start.setMonth(start.getMonth() - 1);
        return {
            startDate: start.toISOString().split('T')[0],
            endDate: end.toISOString().split('T')[0],
        };
    });

    useEffect(() => {
        if (selectedType) {
            loadRecords();
        } else {
            setRecords([]);
        }
    }, [selectedType, dateRange]);

    const loadRecords = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const data = await controlSampleApi.records.getByDateRange(selectedType.id, dateRange);
            setRecords(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load history data');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to permanently delete this record?')) return;
        try {
            await controlSampleApi.records.delete(id);
            await loadRecords();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Deletion failed');
        }
    };

    const getParameterCodes = (): string[] => {
        if (records.length === 0) return [];
        const allCodes = new Set<string>();
        records.forEach(r => Object.keys(r.values).forEach(k => allCodes.add(k)));
        return Array.from(allCodes).sort();
    };

    if (!selectedType) {
        return (
            <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                    <Database size={32} />
                </div>
                <p className="font-medium text-sm">Select a type to view archive.</p>
            </div>
        );
    }

    const paramCodes = getParameterCodes();

    return (
        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-all duration-300">
            {/* Toolbar */}
            <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                        <Activity size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">Entry Archive</h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">{selectedType.name}</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 p-1.5 rounded-xl border border-slate-100 dark:border-slate-800">
                    <div className="relative">
                        <input
                            type="date"
                            value={dateRange.startDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                    </div>
                    <span className="text-slate-300 dark:text-slate-600"><ChevronRight size={14} /></span>
                    <div className="relative">
                        <input
                            type="date"
                            value={dateRange.endDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                    </div>
                    <div className="ml-2 pl-3 border-l border-slate-200 dark:border-slate-700 text-slate-400">
                        <Calendar size={14} />
                    </div>
                </div>
            </div>

            {error && (
                <div className="mx-8 mt-6 p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3">
                    <div className="text-red-500"><Trash2 size={16} /></div>
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            <div className="p-0 overflow-x-auto no-scrollbar">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <div className="text-xs font-bold text-slate-400 uppercase tracking-widest">Querying database...</div>
                    </div>
                ) : records.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center px-6">
                        <div className="w-12 h-12 bg-slate-50 dark:bg-slate-800/50 rounded-2xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-4">
                            <ChevronLeft size={24} /><ChevronRight size={24} />
                        </div>
                        <h4 className="text-slate-400 font-bold mb-1">No Records Found</h4>
                        <p className="text-[10px] text-slate-400 uppercase tracking-widest">Try adjusting your date range filter</p>
                    </div>
                ) : (
                    <table className="w-full">
                        <thead>
                            <tr className="bg-slate-50/50 dark:bg-slate-800/30">
                                <th className="px-8 py-4 text-left">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Analysis Date</span>
                                </th>
                                <th className="px-4 py-4 text-left">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Analyst</span>
                                </th>
                                {paramCodes.map(code => (
                                    <th key={code} className="px-3 py-4 text-center">
                                        <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 uppercase tracking-tighter bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded-md">{code}</span>
                                    </th>
                                ))}
                                <th className="px-8 py-4 text-right">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Action</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                            {records.map(record => (
                                <tr key={record.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                    <td className="px-8 py-5 whitespace-nowrap">
                                        <div className="flex items-center gap-3">
                                            <div className="w-1 h-6 rounded-full bg-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                            <span className="text-sm font-black text-slate-700 dark:text-slate-200 tabular-nums">
                                                {new Date(record.analysis_date).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-5 font-bold text-slate-500 dark:text-slate-400 text-sm">
                                        <div className="flex items-center gap-2">
                                            <User size={12} className="opacity-40" />
                                            {record.analyst || <span className="italic font-normal opacity-50">Unknown</span>}
                                        </div>
                                    </td>
                                    {paramCodes.map(code => (
                                        <td key={code} className="px-3 py-5 text-center">
                                            <span className={`text-sm font-mono font-bold ${record.values[code] !== null && record.values[code] !== undefined
                                                    ? 'text-slate-700 dark:text-slate-200'
                                                    : 'text-slate-300 dark:text-slate-700'
                                                }`}>
                                                {record.values[code] !== null && record.values[code] !== undefined
                                                    ? Number(record.values[code]).toFixed(2)
                                                    : '—'}
                                            </span>
                                        </td>
                                    ))}
                                    <td className="px-8 py-5 text-right">
                                        <button
                                            onClick={() => handleDelete(record.id)}
                                            className="p-2 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all opacity-0 group-hover:opacity-100"
                                            title="Delete Entry"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="px-8 py-4 bg-slate-50/50 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Database size={10} />
                    <span>Total Synchronized: {records.length}</span>
                </div>
            </div>
        </div>
    );
}
