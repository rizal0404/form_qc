import React, { useMemo } from 'react';
import { Chart } from './ui/Chart';
import type { EChartsOption } from 'echarts';

interface HistogramChartProps {
    data: number[];
    targets: { min: number | null; max: number | null };
    label: string;
    unit?: string;
    xConfig?: { min?: number; max?: number; auto?: boolean };
    barColor?: string;
}

export const HistogramChart: React.FC<HistogramChartProps> = ({
    data,
    targets,
    label,
    unit = '',
    xConfig = { auto: true, min: undefined, max: undefined },
    barColor = '#3b82f6'
}) => {
    // Filter valid numbers
    const validData = useMemo(() => data.filter(d => typeof d === 'number' && !isNaN(d)), [data]);

    // Statistics
    const stats = useMemo(() => {
        if (validData.length === 0) return { min: 0, max: 0, avg: 0, std: 0, count: 0 };
        const n = validData.length;
        const min = Math.min(...validData);
        const max = Math.max(...validData);
        const avg = validData.reduce((a, b) => a + b, 0) / n;
        const variance = n > 1 ? validData.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / (n - 1) : 0;
        const std = Math.sqrt(variance);
        return { min, max, avg, std, count: n };
    }, [validData]);

    // Calculate bins
    const { bins, minRange, maxRange } = useMemo(() => {
        if (validData.length === 0) return { bins: [], minRange: 0, maxRange: 1 };

        let minR = xConfig.auto ? stats.min : (xConfig.min !== undefined && !isNaN(xConfig.min) ? xConfig.min : stats.min);
        let maxR = xConfig.auto ? stats.max : (xConfig.max !== undefined && !isNaN(xConfig.max) ? xConfig.max : stats.max);

        if (xConfig.auto) {
            const span = maxR - minR || 1;
            minR -= span * 0.1;
            maxR += span * 0.1;
        } else if (minR === maxR) {
            // Prevent division by zero and zero range if manual min/max are equal
            minR -= 0.5;
            maxR += 0.5;
        } else if (minR > maxR) {
            // Swap if min is greater than max
            const temp = minR;
            minR = maxR;
            maxR = temp;
        }

        const binCount = Math.max(5, Math.min(20, Math.ceil(Math.sqrt(validData.length))));
        const binSize = (maxR - minR) / binCount;

        const calculatedBins = Array.from({ length: binCount }, (_, i) => {
            const start = minR + i * binSize;
            const end = start + binSize;
            return { start, end, mid: (start + end) / 2, count: 0 };
        });

        validData.forEach(val => {
            const idx = Math.floor((val - minR) / binSize);
            if (idx >= 0 && idx < binCount) calculatedBins[idx].count++;
            else if (val === maxR) calculatedBins[binCount - 1].count++;
        });

        return { bins: calculatedBins, minRange: minR, maxRange: maxR };
    }, [validData, xConfig, stats]);

    // KDE overlay data
    const kdeData = useMemo(() => {
        if (validData.length === 0 || stats.std === 0 || bins.length === 0) return [];
        const n = validData.length;
        const h = Math.max(0.9 * Math.min(stats.std, (stats.max - stats.min) / 1.34) * Math.pow(n, -0.2), 0.001);
        const range = maxRange - minRange;
        if (range <= 0) return [];
        const step = range / 80;
        if (step <= 0) return [];
        const binWidth = bins[0].end - bins[0].start;
        const scaleFactor = n * binWidth;

        const results: [number, number][] = [];
        for (let x = minRange; x <= maxRange; x += step) {
            let sum = 0;
            for (let i = 0; i < n; i++) {
                const u = (x - validData[i]) / h;
                sum += Math.exp(-0.5 * u * u);
            }
            const density = sum / (n * h * Math.sqrt(2 * Math.PI));
            results.push([x, density * scaleFactor]);
        }
        return results;
    }, [validData, stats, bins, minRange, maxRange]);

    const chartOption = useMemo<EChartsOption>(() => {
        const markLines: any[] = [];
        if (targets.min !== null && targets.min !== undefined) {
            markLines.push({ xAxis: targets.min, lineStyle: { color: '#ef4444', type: 'dashed', width: 1.5 }, label: { formatter: `Min: ${targets.min}`, position: 'insideEndTop', fontSize: 10, color: '#ef4444' } });
        }
        if (targets.max !== null && targets.max !== undefined) {
            markLines.push({ xAxis: targets.max, lineStyle: { color: '#ef4444', type: 'dashed', width: 1.5 }, label: { formatter: `Max: ${targets.max}`, position: 'insideEndTop', fontSize: 10, color: '#ef4444' } });
        }

        return {
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                textStyle: { color: '#f8fafc', fontSize: 11 },
                borderWidth: 0,
                formatter: (params: any) => {
                    const barParam = Array.isArray(params) ? params.find((p: any) => p.seriesType === 'bar') : null;
                    if (!barParam) return '';
                    const binIdx = barParam.dataIndex;
                    const bin = bins[binIdx];
                    if (!bin) return '';
                    const pct = stats.count > 0 ? ((bin.count / stats.count) * 100).toFixed(1) : '0.0';
                    return `Range: ${bin.start.toFixed(2)} – ${bin.end.toFixed(2)}<br/>Count: ${bin.count} (${pct}%)`;
                }
            },
            grid: { top: 16, right: 16, bottom: 32, left: 36, containLabel: false },
            xAxis: {
                type: 'value',
                min: minRange,
                max: maxRange,
                axisLabel: { color: '#94a3b8', fontSize: 9 },
                axisLine: { lineStyle: { color: '#e2e8f0' } },
                splitLine: { show: false }
            },
            yAxis: [
                {
                    type: 'value',
                    axisLabel: { color: '#94a3b8', fontSize: 9 },
                    splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }
                },
                { type: 'value', show: false }
            ],
            series: [
                {
                    name: 'Frequency',
                    type: 'bar',
                    data: bins.map(b => ({ value: [b.mid, b.count], name: `${b.start.toFixed(2)}-${b.end.toFixed(2)}` })),
                    barWidth: '95%',
                    itemStyle: { color: barColor || '#3b82f6', opacity: 0.75 },
                    emphasis: { itemStyle: { opacity: 1 } },
                    markLine: markLines.length > 0 ? { silent: true, data: markLines, symbol: 'none' } : undefined
                },
                {
                    name: 'KDE',
                    type: 'line',
                    data: kdeData,
                    smooth: true,
                    symbol: 'none',
                    lineStyle: { color: '#f59e0b', width: 2 },
                    yAxisIndex: 0,
                    z: 10,
                    tooltip: { show: false }
                }
            ]
        };
    }, [bins, kdeData, minRange, maxRange, targets, barColor, stats]);

    if (validData.length === 0) {
        return (
            <div className="flex items-center justify-center bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 h-[220px] text-slate-400 dark:text-slate-600 text-xs transition-colors">
                No data
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 transition-colors">
            <div className="flex justify-between items-start mb-2">
                <div>
                    <h4 className="font-bold text-slate-700 dark:text-slate-200 text-sm transition-colors">{label}</h4>
                    <div className="text-[10px] text-slate-950 dark:text-slate-50 font-medium flex gap-2 transition-colors">
                        <span>n: {stats.count}</span>
                        <span>Avg: {stats.avg.toFixed(2)}</span>
                        <span>Std: {stats.std.toFixed(2)}</span>
                    </div>
                </div>
                {targets.min !== null && targets.max !== null && (
                    <div className="text-[10px] font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-slate-950 dark:text-slate-50 font-bold transition-colors">
                        Limit: {targets.min} - {targets.max}
                    </div>
                )}
            </div>
            <Chart option={chartOption} height={220} />
        </div>
    );
};
