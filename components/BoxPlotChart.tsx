import React, { useMemo } from 'react';
import { Chart } from './ui/Chart';
import type { EChartsOption } from 'echarts';

export interface BoxPlotDataPoint {
    label: string;
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
    avg: number;
    timestamp: number;
}

interface Props {
    title: string;
    data: BoxPlotDataPoint[];
    minValid?: number;
    maxValid?: number;
    unit: string;
    color?: string;
}

export const BoxPlotChart: React.FC<Props> = ({
    title, data, minValid, maxValid, unit, color = '#64748b'
}) => {
    const lastPoint = data.length > 0 ? data[data.length - 1] : null;
    const isLastValid = lastPoint
        && (minValid === undefined || lastPoint.avg >= minValid)
        && (maxValid === undefined || lastPoint.avg <= maxValid);

    const chartOption = useMemo<EChartsOption>(() => {
        const labels = data.map(d => d.label);
        // ECharts boxplot data format: [min, Q1, median, Q3, max]
        const boxData = data.map(d => [d.min, d.q1, d.median, d.q3, d.max]);
        const avgData = data.map(d => d.avg);

        const markLines: any[] = [];
        if (maxValid !== undefined) {
            markLines.push({ yAxis: maxValid, lineStyle: { color: '#ef4444', type: 'dashed', opacity: 0.4 }, label: { formatter: '' }, symbol: 'none' });
        }
        if (minValid !== undefined) {
            markLines.push({ yAxis: minValid, lineStyle: { color: '#ef4444', type: 'dashed', opacity: 0.4 }, label: { formatter: '' }, symbol: 'none' });
        }

        return {
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                textStyle: { color: '#f8fafc', fontSize: 11 },
                borderWidth: 0,
                formatter: (params: any) => {
                    const idx = params[0]?.dataIndex;
                    if (idx === undefined || idx === null) return '';
                    const d = data[idx];
                    if (!d) return '';
                    return `<div style="font-weight:700;margin-bottom:4px">${d.label}</div>
            <div>Max: ${d.max.toFixed(2)}</div>
            <div>Q3: ${d.q3.toFixed(2)}</div>
            <div style="font-weight:600;color:#fff">Median: ${d.median.toFixed(2)}</div>
            <div>Q1: ${d.q1.toFixed(2)}</div>
            <div>Min: ${d.min.toFixed(2)}</div>
            <div style="color:#fca5a5">Avg: ${d.avg.toFixed(2)}</div>`;
                }
            },
            grid: { top: 16, right: 16, bottom: 32, left: 48, containLabel: false },
            xAxis: {
                type: 'category',
                data: labels,
                axisLabel: { color: '#94a3b8', fontSize: 9 },
                axisLine: { lineStyle: { color: '#e2e8f0' } },
                splitLine: { show: false }
            },
            yAxis: {
                type: 'value',
                scale: true,
                axisLabel: { color: '#94a3b8', fontSize: 9 },
                splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }
            },
            series: [
                {
                    name: 'Box',
                    type: 'boxplot',
                    data: boxData,
                    itemStyle: {
                        color: color + '33', // 20% opacity fill
                        borderColor: color,
                        borderWidth: 1.5
                    },
                    markLine: markLines.length > 0
                        ? { silent: true, data: markLines, symbol: ['none', 'none'] }
                        : undefined
                },
                {
                    name: 'Avg',
                    type: 'line',
                    data: avgData,
                    symbol: 'circle',
                    symbolSize: 5,
                    lineStyle: { color: '#ef4444', width: 1, type: 'dashed', opacity: 0.5 },
                    itemStyle: { color: '#ef4444', borderColor: 'white', borderWidth: 1 },
                    tooltip: { show: false }
                }
            ]
        };
    }, [data, color, minValid, maxValid]);

    if (data.length === 0) {
        return (
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-800 h-64 flex items-center justify-center text-gray-400 dark:text-slate-600 text-sm transition-colors">
                No data for {title} (Boxplot)
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 hover:shadow-md transition-all">
            <div className="flex justify-between items-start mb-4">
                <div>
                    <h4 className="font-bold text-gray-800 dark:text-slate-200 text-sm transition-colors">{title}</h4>
                    {minValid !== undefined && maxValid !== undefined && (
                        <div className="text-[10px] text-gray-400 dark:text-slate-500 mt-0.5 transition-colors">Target: {minValid} - {maxValid} {unit}</div>
                    )}
                </div>
                {lastPoint && (
                    <div className={`px-3 py-1 rounded-lg text-right transition-colors ${isLastValid ? 'bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-800/30' : 'bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-800/30'}`}>
                        <div className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Latest Avg</div>
                        <div className={`font-mono font-bold text-lg leading-none ${isLastValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                            {lastPoint.avg.toFixed(2)} <span className="text-xs text-gray-400 dark:text-slate-500 ml-0.5">{unit}</span>
                        </div>
                    </div>
                )}
            </div>
            <Chart option={chartOption} height={220} />
        </div>
    );
};
