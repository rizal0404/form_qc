import React, { useMemo } from 'react';
import { Chart } from './ui/Chart';
import type { EChartsOption } from 'echarts';
import { ParetoDataPoint } from '../types/abnormality';

interface Props {
    data: ParetoDataPoint[];
    loading?: boolean;
}

export const AbnormalityPareto: React.FC<Props> = ({ data, loading }) => {
    if (loading) {
        return (
            <div className="h-[400px] flex items-center justify-center bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-slate-400 animate-pulse">Loading Chart...</div>
            </div>
        );
    }

    if (!data || data.length === 0) {
        return (
            <div className="h-[400px] flex items-center justify-center bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-slate-400">No data available for Pareto Logic</div>
            </div>
        );
    }

    const option = useMemo<EChartsOption>(() => {
        return {
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'cross' }
            },
            legend: {
                data: ['Frequency', 'Cumulative %'],
                bottom: 0
            },
            grid: {
                top: 30,
                right: 50,
                bottom: 40,
                left: 50,
                containLabel: true
            },
            xAxis: {
                type: 'category',
                data: data.map(d => d.category),
                axisLabel: { color: '#64748b', fontSize: 12 },
                axisLine: { lineStyle: { color: '#cbd5e1' } }
            },
            yAxis: [
                {
                    type: 'value',
                    name: 'Count',
                    position: 'left',
                    axisLine: { show: true, lineStyle: { color: '#64748b' } },
                    axisLabel: { color: '#64748b' },
                    splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } }
                },
                {
                    type: 'value',
                    name: 'Cumulative %',
                    position: 'right',
                    min: 0,
                    max: 100,
                    axisLine: { show: true, lineStyle: { color: '#8b5cf6' } },
                    axisLabel: { formatter: '{value} %', color: '#8b5cf6' },
                    splitLine: { show: false }
                }
            ],
            series: [
                {
                    name: 'Frequency',
                    type: 'bar',
                    yAxisIndex: 0,
                    barMaxWidth: 40,
                    itemStyle: {
                        borderRadius: [4, 4, 0, 0]
                    },
                    data: data.map(d => ({
                        value: d.count,
                        itemStyle: { color: d.color || '#3b82f6' }
                    }))
                },
                {
                    name: 'Cumulative %',
                    type: 'line',
                    yAxisIndex: 1,
                    data: data.map(d => d.cumulativePercentage),
                    itemStyle: { color: '#8b5cf6' },
                    lineStyle: { width: 3, color: '#8b5cf6' },
                    symbol: 'circle',
                    symbolSize: 8
                }
            ]
        };
    }, [data]);

    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-[500px] flex flex-col">
            <h3 className="font-bold text-slate-700 dark:text-slate-200 mb-2 px-2">
                Pareto Chart Abnormalitas
            </h3>
            <div className="flex-1 w-full relative min-h-0">
                <Chart option={option} height="100%" />
            </div>
        </div>
    );
};
