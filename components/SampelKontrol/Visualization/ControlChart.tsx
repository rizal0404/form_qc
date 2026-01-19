import React, { useState, useEffect, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { controlSampleApi } from '../../../services/api/controlSample';
import type {
    ControlSampleType,
    ControlSampleRecord,
    ControlSampleConfig,
    ControlSampleTrueValue,
    ControlSampleParameter,
    ControlChartDataPoint
} from '../../../types';
import { Calendar, ChevronRight, Activity, AlertCircle, Info } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
    selectedParameter: string;
    isCompact?: boolean;
}

export default function ControlChart({ selectedType, selectedParameter, isCompact }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [config, setConfig] = useState<ControlSampleConfig | null>(null);
    const [trueValue, setTrueValue] = useState<ControlSampleTrueValue | null>(null);
    const [parameter, setParameter] = useState<ControlSampleParameter | null>(null);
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
        if (selectedType && selectedParameter) {
            loadData();
        }
    }, [selectedType, selectedParameter, dateRange]);

    const loadData = async () => {
        if (!selectedType || !selectedParameter) return;
        setLoading(true);
        setError(null);
        try {
            const [recordData, configData, tvData, allParams] = await Promise.all([
                controlSampleApi.records.getByDateRange(selectedType.id, dateRange),
                controlSampleApi.config.getByParameter(selectedType.id, selectedParameter),
                controlSampleApi.trueValues.getActive(selectedType.id),
                controlSampleApi.parameters.getByType(selectedType.id),
            ]);
            setRecords(recordData);
            setConfig(configData);
            setTrueValue(tvData);

            const param = allParams.find(p => p.code === selectedParameter);
            setParameter(param || null);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat data grafik');
        } finally {
            setLoading(false);
        }
    };

    const calculateFormulaValue = (formula: string, recordValues: Record<string, number | null>): number | null => {
        try {
            let expression = formula;
            for (const [code, value] of Object.entries(recordValues)) {
                if (value !== null && value !== undefined) {
                    expression = expression.replace(new RegExp(`\\b${code}\\b`, 'g'), value.toString());
                }
            }
            if (/[a-zA-Z]/.test(expression)) return null;
            // eslint-disable-next-line no-eval
            const result = eval(expression);
            return typeof result === 'number' && !isNaN(result) ? Number(result.toFixed(2)) : null;
        } catch {
            return null;
        }
    };

    const chartData = useMemo((): ControlChartDataPoint[] => {
        if (records.length === 0 || !selectedParameter) return [];

        const target = config?.target_value ?? trueValue?.values[selectedParameter] ?? 0;
        let lowerLimit = config?.lower_limit;
        let upperLimit = config?.upper_limit;

        if (lowerLimit === undefined || upperLimit === undefined) {
            const values = records
                .map(r => r.values[selectedParameter])
                .filter((v): v is number => v !== null && v !== undefined);

            if (values.length > 1) {
                const avg = values.reduce((a, b) => a + b, 0) / values.length;
                const variance = values.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / (values.length - 1);
                const stdDev = Math.sqrt(variance);
                const multiplier = config?.precision_multiplier ?? 3;

                lowerLimit = lowerLimit ?? (target - multiplier * stdDev);
                upperLimit = upperLimit ?? (target + multiplier * stdDev);
            } else {
                lowerLimit = lowerLimit ?? target * 0.95;
                upperLimit = upperLimit ?? target * 1.05;
            }
        }

        return records.map(record => {
            let value = record.values[selectedParameter] ?? null;

            // On-the-fly calculation if it's a calculated parameter and value is null/missing
            if (value === null && parameter?.is_calculated && parameter.formula) {
                value = calculateFormulaValue(parameter.formula, record.values);
            }

            const isOutOfSpec = value !== null && (value < lowerLimit! || value > upperLimit!);

            return {
                date: record.analysis_date,
                value,
                target,
                lowerLimit: lowerLimit!,
                upperLimit: upperLimit!,
                isOutOfSpec,
            };
        });
    }, [records, selectedParameter, config, trueValue]);

    const yDomain = useMemo(() => {
        if (chartData.length === 0) return [0, 100];
        const values = chartData.map(d => d.value).filter((v): v is number => v !== null);
        const allValues = [...values, chartData[0]?.target ?? 0, chartData[0]?.lowerLimit ?? 0, chartData[0]?.upperLimit ?? 0];
        const min = Math.min(...allValues);
        const max = Math.max(...allValues);
        const padding = (max - min) * 0.2;
        return [config?.chart_min ?? (min - padding), config?.chart_max ?? (max + padding)];
    }, [chartData, config]);

    if (!selectedType || !selectedParameter) {
        return (
            <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                    <Activity size={32} />
                </div>
                <p className="font-medium">Pilih parameter untuk visualisasi grafik kontrol.</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {!isCompact && (
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                            <Activity size={16} />
                        </div>
                        <div>
                            <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">
                                Grafik Kontrol: {selectedParameter}
                            </h3>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">{selectedType.name}</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 p-1.5 rounded-xl border border-slate-100 dark:border-slate-800">
                        <input
                            type="date"
                            value={dateRange.startDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                        <span className="text-slate-300 dark:text-slate-600"><ChevronRight size={14} /></span>
                        <input
                            type="date"
                            value={dateRange.endDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                        <div className="ml-2 pl-3 border-l border-slate-200 dark:border-slate-700 text-slate-400">
                            <Calendar size={14} />
                        </div>
                    </div>
                </div>
            )}

            {isCompact && (
                <div className="flex items-center justify-between px-2">
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-widest">{selectedParameter}</span>
                        {parameter?.is_calculated && (
                            <span className="px-1 py-0.5 bg-purple-50 dark:bg-purple-900/20 text-[7px] font-black text-purple-500 uppercase tracking-tighter rounded border border-purple-100 dark:border-purple-800">
                                Kalkulasi
                            </span>
                        )}
                    </div>
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">{selectedType.name}</span>
                </div>
            )}

            {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3 animate-in fade-in zoom-in">
                    <AlertCircle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            <div className={`${isCompact ? 'h-[250px]' : 'h-[450px]'} w-full bg-slate-50/50 dark:bg-slate-800/20 rounded-[2rem] border border-slate-100 dark:border-slate-800 p-6 relative`}>
                {loading && (
                    <div className="absolute inset-0 z-20 bg-white/50 dark:bg-slate-900/50 backdrop-blur-[2px] rounded-[2rem] flex flex-col items-center justify-center gap-3">
                        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Merender Grafik...</span>
                    </div>
                )}

                {chartData.length === 0 && !loading ? (
                    <div className="h-full flex flex-col items-center justify-center text-center">
                        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800/50 rounded-2xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-4 font-mono font-black italic">!</div>
                        <h4 className="text-slate-400 font-bold mb-1 uppercase tracking-widest text-xs">Tidak Ada Data dalam Rentang</h4>
                        <p className="text-[10px] text-slate-400 uppercase tracking-widest italic">Coba pilih periode tanggal yang berbeda</p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 20, right: 40, left: 10, bottom: 20 }}>
                            <defs>
                                <linearGradient id="lineGradient" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="4 4" stroke="currentColor" className="text-slate-200 dark:text-slate-800" vertical={false} />
                            <XAxis
                                dataKey="date"
                                stroke="currentColor"
                                className="text-slate-400 dark:text-slate-600 font-mono"
                                fontSize={10}
                                tickFormatter={(val) => new Date(val).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                                dy={10}
                            />
                            <YAxis
                                domain={yDomain as [number, number]}
                                stroke="currentColor"
                                className="text-slate-400 dark:text-slate-600 font-mono"
                                fontSize={10}
                                tickFormatter={(val) => val.toFixed(2)}
                                dx={-10}
                            />
                            <Tooltip
                                content={({ active, payload, label }) => {
                                    if (active && payload && payload.length) {
                                        return (
                                            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-2xl">
                                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 border-b border-slate-50 dark:border-slate-800 pb-1">
                                                    {new Date(label).toLocaleDateString(undefined, { dateStyle: 'long' })}
                                                </div>
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between gap-8">
                                                        <span className="text-[10px] font-bold text-slate-500 uppercase">Aktual</span>
                                                        <span className="text-sm font-mono font-black text-blue-600">{payload[0].value?.toFixed(2)}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-8 opacity-50">
                                                        <span className="text-[10px] font-bold text-slate-500 uppercase">Target</span>
                                                        <span className="text-xs font-mono font-bold">{chartData[0]?.target?.toFixed(2)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    }
                                    return null;
                                }}
                            />
                            <Legend
                                verticalAlign="top"
                                align="right"
                                iconType="circle"
                                wrapperStyle={{ paddingBottom: '20px', fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.1em' }}
                            />

                            <ReferenceLine y={chartData[0]?.target} stroke="#10b981" strokeWidth={2} strokeDasharray="3 3" />
                            <ReferenceLine y={chartData[0]?.lowerLimit} stroke="#3b82f6" strokeWidth={1} strokeDasharray="8 4" />
                            <ReferenceLine y={chartData[0]?.upperLimit} stroke="#ef4444" strokeWidth={1} strokeDasharray="8 4" />

                            <Line
                                type="monotone"
                                dataKey="value"
                                name="Hasil Analisis"
                                stroke="#3b82f6"
                                strokeWidth={3}
                                dot={(props) => {
                                    const { cx, cy, payload } = props;
                                    const isOut = payload.isOutOfSpec;
                                    return (
                                        <circle
                                            key={`dot-${payload.date}`}
                                            cx={cx} cy={cy} r={isOut ? 6 : 4}
                                            fill={isOut ? '#ef4444' : '#3b82f6'}
                                            stroke={isOut ? '#fee2e2' : '#dbeafe'}
                                            strokeWidth={isOut ? 3 : 2}
                                        />
                                    );
                                }}
                                activeDot={{ r: 8, strokeWidth: 0 }}
                                connectNulls
                                animationDuration={1500}
                                animationEasing="ease-in-out"
                            />
                        </LineChart>
                    </ResponsiveContainer>
                )}
            </div>

            {!isCompact && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-emerald-500/5 border border-emerald-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-emerald-600 uppercase tracking-widest mb-1">Nilai Target</div>
                        <div className="text-lg font-mono font-black text-emerald-700">{chartData[0]?.target?.toFixed(2) || '—'}</div>
                    </div>
                    <div className="bg-blue-500/5 border border-blue-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-blue-600 uppercase tracking-widest mb-1">Batas Bawah (BB)</div>
                        <div className="text-lg font-mono font-black text-blue-700">{chartData[0]?.lowerLimit?.toFixed(2) || '—'}</div>
                    </div>
                    <div className="bg-red-500/5 border border-red-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-red-600 uppercase tracking-widest mb-1">Batas Atas (BA)</div>
                        <div className="text-lg font-mono font-black text-red-700">{chartData[0]?.upperLimit?.toFixed(2) || '—'}</div>
                    </div>
                    <div className="bg-slate-500/5 border border-slate-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">Total Catatan</div>
                        <div className="text-lg font-mono font-black text-slate-700">{records.length}</div>
                    </div>
                </div>
            )}
        </div>
    );
}
