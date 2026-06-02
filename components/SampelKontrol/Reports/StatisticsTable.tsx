import React, { useState, useEffect, useMemo } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type {
    ControlSampleType,
    ControlSampleRecord,
    ControlSampleParameter,
    ControlSampleTrueValue,
} from '../../../types';
import { Calendar, ChevronRight, Hash, Target, TrendingUp, AlertTriangle, Maximize2, Minimize2, Info } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

export default function StatisticsTable({ selectedType }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [trueValue, setTrueValue] = useState<ControlSampleTrueValue | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [dateRange, setDateRange] = useState(() => {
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
            loadData();
        }
    }, [selectedType, dateRange]);

    const loadData = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const [recordData, paramData, tvData] = await Promise.all([
                controlSampleApi.records.getByDateRange(selectedType.id, dateRange),
                controlSampleApi.parameters.getByType(selectedType.id),
                controlSampleApi.trueValues.getActive(selectedType.id, dateRange.startDate),
            ]);
            setRecords(recordData);
            setParameters(paramData);
            setTrueValue(tvData);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat data statistik');
        } finally {
            setLoading(false);
        }
    };

    const statistics = useMemo(() => {
        if (records.length === 0 || parameters.length === 0) return [];
        const trueValues = trueValue?.values || {};
        return controlSampleApi.stats.calculateAllStatistics(records, parameters, trueValues);
    }, [records, parameters, trueValue]);

    const getBiasColor = (bias: number) => {
        const absBias = Math.abs(bias);
        if (absBias <= 0.1) return 'text-emerald-500 bg-emerald-500/5';
        if (absBias <= 0.3) return 'text-amber-500 bg-amber-500/5';
        return 'text-red-500 bg-red-500/5';
    };

    if (!selectedType) return null;

    return (
        <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-all duration-300">
            {/* Table Header/Toolbar */}
            <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600">
                        <TrendingUp size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">Ringkasan Statistik</h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Dianalisis dari {records.length} titik data</p>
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
                    <AlertTriangle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            <div className="p-0 overflow-x-auto no-scrollbar">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-3">
                        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <div className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Menghitung Statistik...</div>
                    </div>
                ) : statistics.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center px-6">
                        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800/50 rounded-2xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-4">
                            <Hash size={32} />
                        </div>
                        <h4 className="text-slate-400 font-bold mb-1 uppercase tracking-widest text-xs">Data Tidak Mencukupi</h4>
                        <p className="text-[10px] text-slate-400 uppercase tracking-widest italic">Pastikan ada catatan untuk rentang yang dipilih</p>
                    </div>
                ) : (
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="bg-slate-50/50 dark:bg-slate-800/20">
                                <th className="px-8 py-5 text-left border-b border-slate-100 dark:border-slate-800/50">
                                    <div className="flex items-center gap-2">
                                        <Hash size={12} className="text-slate-400" />
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Parameter</span>
                                    </div>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50 bg-amber-500/[0.02]">
                                    <div className="flex items-center justify-center gap-2">
                                        <Target size={12} className="text-amber-500" />
                                        <span className="text-[10px] font-black text-amber-500/80 uppercase tracking-widest">Nilai Sebenarnya</span>
                                    </div>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50 bg-blue-500/[0.02]">
                                    <span className="text-[10px] font-black text-blue-500/80 uppercase tracking-widest">Rata-rata</span>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">StdDev (σ)</span>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50 bg-purple-500/[0.02]">
                                    <span className="text-[10px] font-black text-purple-500/80 uppercase tracking-widest">Presisi (3σ)</span>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Bias (Δ)</span>
                                </th>
                                <th className="px-4 py-5 text-center border-b border-slate-100 dark:border-slate-800/50 opacity-40">
                                    <div className="flex items-center justify-center gap-2">
                                        <Minimize2 size={12} />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Min</span>
                                    </div>
                                </th>
                                <th className="px-8 py-5 text-center border-b border-slate-100 dark:border-slate-800/50 opacity-40">
                                    <div className="flex items-center justify-center gap-2">
                                        <Maximize2 size={12} />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Max</span>
                                    </div>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/40">
                            {statistics.map(stat => (
                                <tr key={stat.parameterCode} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                                    <td className="px-8 py-5 whitespace-nowrap">
                                        <div className="flex items-center gap-3">
                                            <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                                            <span className="text-sm font-black text-slate-700 dark:text-slate-200 tabular-nums">
                                                {stat.parameterCode}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-5 text-center bg-amber-500/[0.01]">
                                        <span className="text-sm font-mono font-black text-amber-600 dark:text-amber-400">
                                            {stat.trueValue?.toFixed(2) ?? '—'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-5 text-center bg-blue-500/[0.01]">
                                        <span className="text-sm font-mono font-black text-blue-600 dark:text-blue-400">
                                            {stat.average.toFixed(2)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-5 text-center opacity-60">
                                        <span className="text-sm font-mono font-bold text-slate-600 dark:text-slate-400">
                                            {stat.stdDev.toFixed(4)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-5 text-center bg-purple-500/[0.01]">
                                        <span className="text-sm font-mono font-black text-purple-600 dark:text-purple-400">
                                            {stat.precision.toFixed(4)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-5 text-center">
                                        <span className={`px-2.5 py-1 rounded-lg text-sm font-mono font-black tabular-nums transition-colors ${getBiasColor(stat.bias)}`}>
                                            {stat.bias > 0 ? `+${stat.bias.toFixed(4)}` : stat.bias.toFixed(4)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-5 text-center opacity-30 group-hover:opacity-60 transition-opacity">
                                        <span className="text-xs font-mono font-bold">{stat.min.toFixed(2)}</span>
                                    </td>
                                    <td className="px-8 py-5 text-center opacity-30 group-hover:opacity-60 transition-opacity">
                                        <span className="text-xs font-mono font-bold">{stat.max.toFixed(2)}</span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            {/* Formulas Footer */}
            <div className="px-8 py-6 bg-slate-50/50 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3 mb-4">
                    <Info size={14} className="text-slate-400" />
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Referensi Definisi Statistik</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {[
                        { label: 'Rata-rata', formula: 'Σ(X) / n' },
                        { label: 'Std Dev (σ)', formula: '√[Σ(X-μ)² / (n-1)]' },
                        { label: 'Presisi', formula: '3 × Standar Deviasi' },
                        { label: 'Bias (Δ)', formula: 'Nilai Sebenarnya - Rata-rata' }
                    ].map(f => (
                        <div key={f.label} className="bg-white dark:bg-slate-900/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800/50">
                            <div className="text-[9px] font-black text-slate-400 uppercase mb-1">{f.label}</div>
                            <div className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300">{f.formula}</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
