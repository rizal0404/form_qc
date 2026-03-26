import React, { useMemo } from 'react';
import { Chart } from './ui/Chart';
import type { EChartsOption } from 'echarts';
import { SpiderChartData } from '../types/abnormality';

interface Props {
    data: SpiderChartData;
    loading?: boolean;
    onEditConfig?: () => void;
}

export const AbnormalitySpiderChart: React.FC<Props> = ({ data, loading, onEditConfig }) => {
    if (loading) {
        return (
            <div className="h-[500px] flex items-center justify-center bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-slate-400 animate-pulse">Loading Chart...</div>
            </div>
        );
    }

    const chartData = useMemo(() => {
        return data?.dataPoints.map(dp => ({
            subject: dp.axis,
            value: dp.normalizedValue,
            displayValue: dp.displayValue,
            fullMark: 100,
            originalValue: dp.value
        })) || [];
    }, [data]);

    if (!data || chartData.length === 0) {
        return (
            <div className="h-[500px] flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
                <div className="text-slate-400 mb-4">No parameters configured for Spider Chart</div>
                {onEditConfig && (
                    <button
                        onClick={onEditConfig}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                    >
                        Configure Parameters
                    </button>
                )}
            </div>
        );
    }

    const option = useMemo<EChartsOption>(() => {
        return {
            tooltip: {
                trigger: 'item',
                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                borderColor: '#e2e8f0',
                textStyle: { color: '#334155' },
                formatter: (params: any) => {
                    let html = `<div style="padding: 4px; border-radius: 4px; font-family: ui-sans-serif, system-ui, sans-serif;">`;
                    html += `<div style="font-weight: bold; margin-bottom: 8px;">${params.name}</div>`;
                    chartData.forEach((dp, idx) => {
                        const val = params.value[idx];
                        html += `<div style="display: flex; justify-content: space-between; gap: 16px; margin-bottom: 4px;">
                            <span style="color: #64748b;">${dp.subject}:</span>
                            <div style="text-align: right;">
                                <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-weight: bold; color: #3b82f6; margin-right: 8px;">${dp.displayValue}</span>
                                <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; color: #94a3b8; font-size: 0.85em;">${val.toFixed(1)}/100</span>
                            </div>
                        </div>`;
                    });
                    html += `</div>`;
                    return html;
                }
            },
            legend: {
                data: [data.entityName],
                bottom: 0,
                textStyle: { color: '#64748b' }
            },
            radar: {
                indicator: chartData.map(d => ({ name: d.subject, max: 100 })),
                radius: '65%',
                center: ['50%', '50%'],
                splitNumber: 4,
                axisName: { color: '#64748b', fontSize: 12 },
                splitLine: { lineStyle: { color: ['#e2e8f0', '#e2e8f0', '#e2e8f0', '#e2e8f0', '#cbd5e1'].reverse() } },
                splitArea: { show: false },
                axisLine: { lineStyle: { color: '#e2e8f0' } }
            },
            series: [
                {
                    name: 'Spider Chart Analysis',
                    type: 'radar',
                    data: [
                        {
                            value: chartData.map(d => d.value),
                            name: data.entityName,
                            areaStyle: { color: 'rgba(59, 130, 246, 0.3)' },
                            lineStyle: { width: 3, color: '#3b82f6' },
                            itemStyle: { color: '#3b82f6', borderColor: '#fff', borderWidth: 2 }
                        }
                    ]
                }
            ]
        };
    }, [data, chartData]);

    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-[500px] flex flex-col relative">
            <div className="flex items-center justify-between mb-2 px-2">
                <div>
                    <h3 className="font-bold text-slate-700 dark:text-slate-200">
                        Spider Chart Analysis
                    </h3>
                    <p className="text-xs text-slate-400">{data.entityName}</p>
                </div>
                {onEditConfig && (
                    <button
                        onClick={onEditConfig}
                        className="text-xs px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg transition"
                    >
                        Configure
                    </button>
                )}
            </div>

            <div className="flex-1 w-full relative min-h-0">
                <Chart option={option} height="100%" />
            </div>

            <div className="absolute bottom-4 right-4 text-[10px] text-slate-300 dark:text-slate-600 italic">
                *Values normalized to 0-100 scale
            </div>
        </div>
    );
};
