import React, { useState, useEffect, useMemo } from 'react';
import { Chart } from '../../ui/Chart';
import type { EChartsOption } from 'echarts';
import { controlSampleApi } from '../../../services/api/controlSample';
import type {
    ControlSampleType,
    ControlSampleRecord,
    ControlSampleConfig,
    ControlSampleTrueValue,
    ControlSampleParameter,
    ControlChartDataPoint
} from '../../../types';
import { Calendar, ChevronRight, Activity, AlertCircle } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
    selectedParameter: string;
    isCompact?: boolean;
}

/**
 * Find the true value whose effective period covers the given date.
 * allTrueValues must be sorted by effective_date ascending.
 * Falls back to the most recent true value if no exact period match exists.
 */
function getTrueValueForDate(
    allTrueValues: ControlSampleTrueValue[],
    date: string
): ControlSampleTrueValue | null {
    // First try exact period match
    for (let i = allTrueValues.length - 1; i >= 0; i--) {
        const tv = allTrueValues[i];
        if (tv.effective_date <= date && (!tv.end_date || tv.end_date >= date)) {
            return tv;
        }
    }
    // Fallback: most recent true value whose effective_date <= date
    // (period may have expired but it's the closest reference)
    for (let i = allTrueValues.length - 1; i >= 0; i--) {
        const tv = allTrueValues[i];
        if (tv.effective_date <= date) {
            return tv;
        }
    }
    return null;
}

export default function ControlChart({ selectedType, selectedParameter, isCompact }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [config, setConfig] = useState<ControlSampleConfig | null>(null);
    const [allTrueValues, setAllTrueValues] = useState<ControlSampleTrueValue[]>([]);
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
                controlSampleApi.trueValues.getByDateRange(selectedType.id, dateRange.startDate, dateRange.endDate),
                controlSampleApi.parameters.getByType(selectedType.id),
            ]);
            setRecords(recordData);
            setConfig(configData);
            setAllTrueValues(tvData);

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

    /**
     * Compute per-record limits relative to the per-period target.
     * If config has explicit limits + target, the "band width" (offset) is preserved
     * but shifted to the per-period target. Otherwise, stdDev-based fallback.
     */
    const computeLimits = (
        periodTarget: number,
        configObj: ControlSampleConfig | null,
        recordValues: number[]
    ): { lowerLimit: number; upperLimit: number } => {
        // If config has both target and explicit limits, compute the offset from config's
        // own target and apply it to the period's true value target
        if (configObj?.target_value != null && configObj?.lower_limit != null && configObj?.upper_limit != null) {
            const configTarget = Number(configObj.target_value);
            const upperOffset = Number(configObj.upper_limit) - configTarget;
            const lowerOffset = configTarget - Number(configObj.lower_limit);
            return {
                lowerLimit: periodTarget - lowerOffset,
                upperLimit: periodTarget + upperOffset,
            };
        }

        // If config has explicit limits but no target, use them as absolute values
        if (configObj?.lower_limit != null && configObj?.upper_limit != null) {
            return {
                lowerLimit: Number(configObj.lower_limit),
                upperLimit: Number(configObj.upper_limit),
            };
        }

        // Fallback: compute from stdDev
        const multiplier = configObj?.precision_multiplier ?? 3;
        if (recordValues.length > 1) {
            const avg = recordValues.reduce((a, b) => a + b, 0) / recordValues.length;
            const variance = recordValues.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / (recordValues.length - 1);
            const stdDev = Math.sqrt(variance);
            return {
                lowerLimit: configObj?.lower_limit != null ? Number(configObj.lower_limit) : (periodTarget - multiplier * stdDev),
                upperLimit: configObj?.upper_limit != null ? Number(configObj.upper_limit) : (periodTarget + multiplier * stdDev),
            };
        }

        return {
            lowerLimit: configObj?.lower_limit != null ? Number(configObj.lower_limit) : periodTarget * 0.95,
            upperLimit: configObj?.upper_limit != null ? Number(configObj.upper_limit) : periodTarget * 1.05,
        };
    };

    const chartData = useMemo((): ControlChartDataPoint[] => {
        if (records.length === 0 || !selectedParameter) return [];

        // Pre-compute all valid values for stdDev fallback calculation
        const allValidValues = records
            .map(r => r.values[selectedParameter])
            .filter((v): v is number => v !== null && v !== undefined)
            .map(Number);

        return records.map(record => {
            let value = record.values[selectedParameter] ?? null;

            // On-the-fly calculation if it's a calculated parameter and value is null/missing
            if (value === null && parameter?.is_calculated && parameter.formula) {
                value = calculateFormulaValue(parameter.formula, record.values);
            }

            const numValue = value !== null ? Number(value) : null;

            // Find the true value for this specific record's date
            // Priority: true value for date > config target > fallback 0
            const matchingTv = getTrueValueForDate(allTrueValues, record.analysis_date);
            const target = Number(matchingTv?.values[selectedParameter] ?? config?.target_value ?? 0);
            const { lowerLimit, upperLimit } = computeLimits(target, config, allValidValues);
            const isOutOfSpec = numValue !== null && (numValue < lowerLimit || numValue > upperLimit);

            return {
                date: record.analysis_date,
                value: numValue,
                target,
                lowerLimit,
                upperLimit,
                isOutOfSpec,
            };
        });
    }, [records, selectedParameter, config, allTrueValues, parameter]);

    const yDomain = useMemo(() => {
        if (chartData.length === 0) return [0, 100];
        const values = chartData.map(d => d.value).filter((v): v is number => v !== null);
        const allTargets = chartData.map(d => d.target);
        const allLower = chartData.map(d => d.lowerLimit);
        const allUpper = chartData.map(d => d.upperLimit);
        const allValues = [...values, ...allTargets, ...allLower, ...allUpper];
        const min = Math.min(...allValues);
        const max = Math.max(...allValues);
        const padding = (max - min) * 0.2;
        return [config?.chart_min ?? (min - padding), config?.chart_max ?? (max + padding)];
    }, [chartData, config]);

    const option = useMemo<EChartsOption>(() => {
        if (chartData.length === 0) return {};

        return {
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                borderColor: '#e2e8f0',
                textStyle: { color: '#334155' },
                formatter: (params: any) => {
                    if (!params || !params.length) return '';
                    const dataIndex = params[0].dataIndex;
                    const dataPoint = chartData[dataIndex];
                    const dateStr = new Date(dataPoint.date).toLocaleDateString(undefined, { dateStyle: 'long' });

                    return `
                        <div style="padding: 4px;">
                            <div style="font-size: 10px; font-weight: 900; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 8px; border-bottom: 1px solid #f8fafc; padding-bottom: 4px;">
                                ${dateStr}
                            </div>
                            <div style="display: flex; justify-content: space-between; gap: 32px; align-items: center; margin-bottom: 4px;">
                                <span style="font-size: 10px; font-weight: bold; color: #64748b; text-transform: uppercase;">Aktual</span>
                                <span style="font-size: 14px; font-family: monospace; font-weight: 900; color: #2563eb;">${dataPoint.value?.toFixed(2) ?? 'N/A'}</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; gap: 32px; align-items: center; margin-bottom: 2px; opacity: 0.6;">
                                <span style="font-size: 10px; font-weight: bold; color: #10b981; text-transform: uppercase;">Target</span>
                                <span style="font-size: 12px; font-family: monospace; font-weight: bold; color: #10b981;">${dataPoint.target?.toFixed(2)}</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; gap: 32px; align-items: center; margin-bottom: 2px; opacity: 0.5;">
                                <span style="font-size: 9px; font-weight: bold; color: #3b82f6; text-transform: uppercase;">Batas Bawah</span>
                                <span style="font-size: 11px; font-family: monospace; font-weight: bold; color: #3b82f6;">${dataPoint.lowerLimit?.toFixed(2)}</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; gap: 32px; align-items: center; opacity: 0.5;">
                                <span style="font-size: 9px; font-weight: bold; color: #ef4444; text-transform: uppercase;">Batas Atas</span>
                                <span style="font-size: 11px; font-family: monospace; font-weight: bold; color: #ef4444;">${dataPoint.upperLimit?.toFixed(2)}</span>
                            </div>
                        </div>
                    `;
                }
            },
            legend: {
                data: ['Hasil Analisis', 'Target', 'Batas Bawah', 'Batas Atas'],
                top: 0,
                right: 0,
                icon: 'circle',
                textStyle: { fontSize: 10, fontWeight: 'bold', color: '#64748b' }
            },
            grid: {
                top: 40,
                right: 20,
                bottom: 20,
                left: 10,
                containLabel: true
            },
            xAxis: {
                type: 'category',
                data: chartData.map(d => new Date(d.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })),
                axisLine: { lineStyle: { color: '#cbd5e1' } },
                axisLabel: { color: '#64748b', fontSize: 10, fontFamily: 'monospace', margin: 12 },
                splitLine: { show: false }
            },
            yAxis: {
                type: 'value',
                min: yDomain[0],
                max: yDomain[1],
                axisLine: { show: false },
                axisLabel: { color: '#64748b', fontSize: 10, fontFamily: 'monospace', formatter: (val: number) => val.toFixed(2) },
                splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } }
            },
            series: [
                // Main data series
                {
                    name: 'Hasil Analisis',
                    type: 'line',
                    data: chartData.map(d => ({
                        value: d.value,
                        itemStyle: {
                            color: d.isOutOfSpec ? '#ef4444' : '#3b82f6',
                            borderColor: d.isOutOfSpec ? '#fee2e2' : '#dbeafe',
                            borderWidth: d.isOutOfSpec ? 3 : 2
                        },
                        symbolSize: d.isOutOfSpec ? 12 : 8
                    })),
                    itemStyle: { color: '#3b82f6' },
                    lineStyle: { width: 3, color: '#3b82f6' },
                    symbol: 'circle',
                    connectNulls: true,
                    z: 10,
                },
                // Target line — stepped, per-data-point
                {
                    name: 'Target',
                    type: 'line',
                    data: chartData.map(d => d.target),
                    itemStyle: { color: '#10b981' },
                    lineStyle: { color: '#10b981', width: 2, type: 'solid' },
                    symbol: 'none',
                    step: 'end',
                    z: 5,
                },
                // Lower limit line — stepped, per-data-point
                {
                    name: 'Batas Bawah',
                    type: 'line',
                    data: chartData.map(d => d.lowerLimit),
                    itemStyle: { color: '#3b82f6' },
                    lineStyle: { color: '#3b82f6', width: 1.5, type: [8, 4] },
                    symbol: 'none',
                    step: 'end',
                    z: 5,
                },
                // Upper limit line — stepped, per-data-point
                {
                    name: 'Batas Atas',
                    type: 'line',
                    data: chartData.map(d => d.upperLimit),
                    itemStyle: { color: '#ef4444' },
                    lineStyle: { color: '#ef4444', width: 1.5, type: [8, 4] },
                    symbol: 'none',
                    step: 'end',
                    z: 5,
                },
            ]
        };
    }, [chartData, yDomain]);

    // Summary stats: show latest period values
    const latestTrueValue = allTrueValues.length > 0 ? allTrueValues[allTrueValues.length - 1] : null;
    const summaryTarget = Number(latestTrueValue?.values[selectedParameter] ?? config?.target_value ?? 0);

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
                    <div className="w-full h-full relative">
                        <Chart option={option} height="100%" />
                    </div>
                )}
            </div>

            {!isCompact && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-emerald-500/5 border border-emerald-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-emerald-600 uppercase tracking-widest mb-1">
                            Nilai Target
                            {allTrueValues.length > 1 && (
                                <span className="ml-1 px-1 py-0.5 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-500 rounded text-[7px]">
                                    {allTrueValues.length} Periode
                                </span>
                            )}
                        </div>
                        <div className="text-lg font-mono font-black text-emerald-700">{summaryTarget ? summaryTarget.toFixed(2) : '—'}</div>
                    </div>
                    <div className="bg-blue-500/5 border border-blue-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-blue-600 uppercase tracking-widest mb-1">Batas Bawah (BB)</div>
                        <div className="text-lg font-mono font-black text-blue-700">{chartData[chartData.length - 1]?.lowerLimit?.toFixed(2) || '—'}</div>
                    </div>
                    <div className="bg-red-500/5 border border-red-500/10 p-4 rounded-2xl">
                        <div className="text-[9px] font-black text-red-600 uppercase tracking-widest mb-1">Batas Atas (BA)</div>
                        <div className="text-lg font-mono font-black text-red-700">{chartData[chartData.length - 1]?.upperLimit?.toFixed(2) || '—'}</div>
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
