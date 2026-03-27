import React, { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { Chart } from './ui/Chart';

export interface ComparisonTrendPoint {
    timestamp: number;
    value: number | null;
}

export interface ComparisonTrendSeries {
    id: string;
    name: string;
    unit: string;
    color: string;
    axis: 'primary' | 'secondary';
    data: ComparisonTrendPoint[];
}

interface Props {
    title: string;
    series: ComparisonTrendSeries[];
    xMode?: 'auto' | 'detail';
    height?: number;
}

const formatAxisTime = (value: number, xMode: 'auto' | 'detail') => {
    const date = new Date(value);

    if (xMode === 'detail') {
        return date.toLocaleString('id-ID', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Makassar'
        });
    }

    return date.toLocaleString('id-ID', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Makassar'
    });
};

export const ComparisonTrendChart: React.FC<Props> = ({
    title,
    series,
    xMode = 'auto',
    height = 420
}) => {
    const latestValues = useMemo(() => {
        return series.map(item => {
            const latestPoint = [...item.data].reverse().find(point => point.value !== null);
            return {
                ...item,
                latestValue: latestPoint?.value ?? null
            };
        });
    }, [series]);

    const secondaryAxisVisible = series.some(item => item.axis === 'secondary');

    const chartOption = useMemo<EChartsOption>(() => {
        return {
            color: series.map(item => item.color),
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                textStyle: { color: '#f8fafc', fontSize: 12 },
                borderWidth: 0,
                axisPointer: { type: 'cross' },
                formatter: (params: any) => {
                    const items = Array.isArray(params) ? params : [params];
                    if (items.length === 0) return '';

                    const axisLabel = formatAxisTime(items[0].value?.[0], 'detail');
                    const rows = items
                        .filter((item: any) => item.value?.[1] !== null && item.value?.[1] !== undefined)
                        .map((item: any) => {
                            const seriesMeta = series.find(entry => entry.name === item.seriesName);
                            const value = typeof item.value?.[1] === 'number' ? item.value[1].toFixed(2) : '-';
                            const unit = seriesMeta?.unit ? ` ${seriesMeta.unit}` : '';
                            return `${item.marker}${item.seriesName}: <b>${value}${unit}</b>`;
                        });

                    return [`<div style="font-weight:600; margin-bottom:4px">${axisLabel}</div>`, ...rows].join('<br/>');
                }
            },
            legend: {
                type: 'scroll',
                top: 0,
                data: series.map(item => item.name),
                textStyle: { color: '#64748b', fontSize: 11 }
            },
            toolbox: {
                show: true,
                feature: {
                    dataZoom: {
                        title: { zoom: 'Area Zoom', back: 'Undo Zoom' }
                    },
                    restore: { title: 'Reset Zoom' }
                },
                iconStyle: { borderColor: '#94a3b8' },
                right: 0,
                top: 0
            },
            dataZoom: [
                {
                    type: 'inside',
                    xAxisIndex: 0,
                    filterMode: 'filter'
                }
            ],
            grid: {
                top: 64,
                right: secondaryAxisVisible ? 64 : 32,
                bottom: 36,
                left: 56,
                containLabel: true
            },
            xAxis: {
                type: 'time',
                axisLabel: {
                    color: '#94a3b8',
                    fontSize: 10,
                    formatter: (value: number) => formatAxisTime(value, xMode)
                },
                axisLine: { lineStyle: { color: '#e2e8f0' } },
                splitLine: { show: false }
            },
            yAxis: [
                {
                    type: 'value',
                    name: 'Primary Y',
                    position: 'left',
                    axisLabel: { color: '#94a3b8', fontSize: 10 },
                    nameTextStyle: { color: '#64748b', fontWeight: 600, padding: [0, 0, 0, 6] },
                    splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } },
                    scale: true
                },
                {
                    type: 'value',
                    name: 'Secondary Y',
                    position: 'right',
                    show: secondaryAxisVisible,
                    axisLabel: { color: '#94a3b8', fontSize: 10 },
                    nameTextStyle: { color: '#64748b', fontWeight: 600, padding: [0, 6, 0, 0] },
                    splitLine: { show: false },
                    scale: true
                }
            ],
            series: series.map(item => ({
                name: item.name,
                type: 'line',
                smooth: 0.25,
                yAxisIndex: item.axis === 'secondary' ? 1 : 0,
                symbol: item.data.length <= 60 ? 'circle' : 'none',
                symbolSize: 6,
                showSymbol: item.data.length <= 60,
                lineStyle: { width: 2, color: item.color },
                itemStyle: { color: item.color },
                connectNulls: false,
                data: item.data.map(point => [point.timestamp, point.value])
            }))
        };
    }, [secondaryAxisVisible, series, xMode]);

    if (series.length === 0) {
        return (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 h-[360px] flex items-center justify-center text-slate-400 dark:text-slate-500">
                No comparison series selected.
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 hover:shadow-md transition-all">
            <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div>
                        <h4 className="font-bold text-gray-800 dark:text-slate-200 text-sm transition-colors">{title}</h4>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                            Bandingkan beberapa parameter dalam satu chart dan tempatkan seri pada sumbu Y primer atau sekunder.
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2 justify-end">
                        {latestValues.map(item => (
                            <div
                                key={item.id}
                                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 min-w-[140px]"
                            >
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                        {item.axis === 'primary' ? 'Y1' : 'Y2'}
                                    </span>
                                </div>
                                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">{item.name}</div>
                                <div className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                                    {item.latestValue !== null ? item.latestValue.toFixed(2) : '-'}
                                    <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">{item.unit}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <Chart option={chartOption} height={height} />
            </div>
        </div>
    );
};
