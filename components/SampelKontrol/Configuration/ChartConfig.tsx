import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleConfig, ControlSampleType, ControlSampleParameter } from '../../../types';
import { AreaChart, Save, RefreshCw, AlertTriangle, Settings2, Info, Check, Eye, EyeOff, BarChart3 } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

export default function ChartConfig({ selectedType }: Props) {
    const [configs, setConfigs] = useState<ControlSampleConfig[]>([]);
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingConfigs, setEditingConfigs] = useState<Record<string, Partial<ControlSampleConfig>>>({});

    useEffect(() => {
        if (selectedType) {
            loadData();
        } else {
            setConfigs([]);
            setParameters([]);
        }
    }, [selectedType]);

    const loadData = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const [configData, paramData] = await Promise.all([
                controlSampleApi.config.getByType(selectedType.id),
                controlSampleApi.parameters.getByType(selectedType.id),
            ]);
            setConfigs(configData);
            setParameters(paramData);

            const editState: Record<string, Partial<ControlSampleConfig>> = {};
            paramData.forEach(param => {
                const existing = configData.find(c => c.parameter_code === param.code);
                editState[param.code] = existing || {
                    control_sample_type_id: selectedType.id,
                    parameter_code: param.code,
                    precision_multiplier: 3,
                    show_in_report: true,
                };
            });
            setEditingConfigs(editState);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat konfigurasi');
        } finally {
            setLoading(false);
        }
    };

    const handleConfigChange = (code: string, field: keyof ControlSampleConfig, value: number | boolean | undefined) => {
        setEditingConfigs(prev => ({
            ...prev,
            [code]: {
                ...prev[code],
                [field]: value,
            },
        }));
    };

    const handleSaveAll = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const configsToSave = (Object.values(editingConfigs) as Partial<ControlSampleConfig>[])
                .filter(c => c.parameter_code)
                .map(c => ({
                    control_sample_type_id: selectedType.id,
                    parameter_code: c.parameter_code!,
                    target_value: c.target_value,
                    lower_limit: c.lower_limit,
                    upper_limit: c.upper_limit,
                    precision_multiplier: c.precision_multiplier ?? 3,
                    chart_min: c.chart_min,
                    chart_max: c.chart_max,
                    show_in_report: c.show_in_report ?? true,
                }));

            await controlSampleApi.config.bulkSave(configsToSave);
            await loadData();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Sinkronisasi batch gagal');
        } finally {
            setLoading(false);
        }
    };

    if (!selectedType) return null;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-600 flex items-center justify-center text-white shadow-lg shadow-amber-500/20">
                        <AreaChart size={20} />
                    </div>
                    <div>
                        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">Skala Ambang Batas</h2>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{selectedType.name} Batas Visualisasi</p>
                    </div>
                </div>

                <button
                    onClick={handleSaveAll}
                    disabled={loading}
                    className="flex items-center gap-2 px-8 py-3 bg-slate-900 dark:bg-amber-600 hover:opacity-90 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg"
                >
                    {loading ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                    Simpan Skala Batch
                </button>
            </div>

            {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3 animate-in fade-in zoom-in">
                    <AlertTriangle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="bg-slate-50/50 dark:bg-slate-800/30">
                                <th className="px-6 py-4 text-left border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Parameter</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Target</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">BB (Min)</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">BA (Max)</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">σ Pengali</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">G-Min</span></th>
                                <th className="px-3 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">G-Max</span></th>
                                <th className="px-6 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Visibilitas</span></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                            {parameters.map(param => {
                                const config = editingConfigs[param.code] || {};
                                return (
                                    <tr key={param.id} className="group hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 group-hover:bg-amber-500/10 group-hover:text-amber-600 transition-colors">
                                                    <BarChart3 size={14} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <div className="text-sm font-black text-slate-700 dark:text-slate-200 font-mono">{param.code}</div>
                                                        {param.is_calculated && (
                                                            <span className="px-1.5 py-0.5 bg-purple-50 dark:bg-purple-900/20 text-[8px] font-black text-purple-500 uppercase tracking-tighter rounded border border-purple-100 dark:border-purple-800">
                                                                Kalkulasi
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{param.name}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={config.target_value ?? ''}
                                                onChange={(e) => handleConfigChange(param.code, 'target_value', e.target.value ? parseFloat(e.target.value) : undefined)}
                                                className="w-20 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-bold text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                                placeholder="0.00"
                                            />
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={config.lower_limit ?? ''}
                                                onChange={(e) => handleConfigChange(param.code, 'lower_limit', e.target.value ? parseFloat(e.target.value) : undefined)}
                                                className="w-20 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-bold text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                                placeholder="0.00"
                                            />
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={config.upper_limit ?? ''}
                                                onChange={(e) => handleConfigChange(param.code, 'upper_limit', e.target.value ? parseFloat(e.target.value) : undefined)}
                                                className="w-20 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-bold text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                                placeholder="0.00"
                                            />
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.5"
                                                value={config.precision_multiplier ?? 3}
                                                onChange={(e) => handleConfigChange(param.code, 'precision_multiplier', e.target.value ? parseFloat(e.target.value) : 3)}
                                                className="w-16 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-black text-amber-600 text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                            />
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.1"
                                                value={config.chart_min ?? ''}
                                                onChange={(e) => handleConfigChange(param.code, 'chart_min', e.target.value ? parseFloat(e.target.value) : undefined)}
                                                className="w-20 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-bold text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                                placeholder="Min"
                                            />
                                        </td>
                                        <td className="px-3 py-4">
                                            <input
                                                type="number"
                                                step="0.1"
                                                value={config.chart_max ?? ''}
                                                onChange={(e) => handleConfigChange(param.code, 'chart_max', e.target.value ? parseFloat(e.target.value) : undefined)}
                                                className="w-20 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-xl text-xs font-mono font-bold text-center focus:ring-4 focus:ring-amber-500/10 outline-none transition-all"
                                                placeholder="Max"
                                            />
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            <button
                                                onClick={() => handleConfigChange(param.code, 'show_in_report', !config.show_in_report)}
                                                className={`p-2 rounded-xl transition-all ${config.show_in_report !== false ? 'bg-amber-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}
                                            >
                                                {config.show_in_report !== false ? <Eye size={14} /> : <EyeOff size={14} />}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-6 bg-blue-500/5 border border-blue-500/10 rounded-3xl flex gap-4">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-600 shrink-0">
                        <Settings2 size={18} />
                    </div>
                    <div>
                        <h4 className="text-xs font-black text-blue-900 dark:text-blue-300 uppercase tracking-widest mb-2">Logika Ambang Batas</h4>
                        <p className="text-[10px] text-blue-700 dark:text-blue-400 leading-relaxed font-medium">
                            Target digunakan sebagai baseline. BB/BA akan dihitung secara otomatis jika dikosongkan menggunakan pengali σ terhadap standar deviasi data historis.
                        </p>
                    </div>
                </div>

                <div className="p-6 bg-slate-500/5 border border-slate-500/10 rounded-3xl flex gap-4">
                    <div className="w-10 h-10 rounded-2xl bg-slate-500/10 flex items-center justify-center text-slate-600 shrink-0">
                        <Info size={18} />
                    </div>
                    <div>
                        <h4 className="text-xs font-black text-slate-900 dark:text-slate-300 uppercase tracking-widest mb-2">Skala Grafik</h4>
                        <p className="text-[10px] text-slate-700 dark:text-slate-400 leading-relaxed font-medium">
                            G-Min/Max mendefinisikan rentang tetap sumbu Y. Jika kosong, grafik akan secara otomatis menyesuaikan rentang dengan padding vertikal 20%.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
