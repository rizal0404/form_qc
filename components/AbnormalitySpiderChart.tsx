import React, { useMemo } from 'react';
import {
    Radar,
    RadarChart,
    PolarGrid,
    PolarAngleAxis,
    PolarRadiusAxis,
    ResponsiveContainer,
    Tooltip,
    Legend
} from 'recharts';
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

    // Transform data for Recharts Radar
    // Recharts expects array of objects, each object has "subject" (axis) and values A, B, etc.
    // Our data structure: { entityName, dataPoints: [{ axis, value, normalizedValue, displayValue }] }
    // We need to map dataPoints to the structure

    // Actually, Recharts Radar data structure:
    // [ { subject: 'Math', A: 120, B: 110, fullMark: 150 }, ... ]

    // We only have one series usually (the entity status), but we might want to compare with Target?
    // If Target exists, we can have 2 Radars? or just use fullMark?
    // Let's plot actual normalized value (0-100) and maybe Target (usually 100% or close).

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

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            const dataPoint = payload[0].payload;
            return (
                <div className="bg-white/95 dark:bg-slate-800/95 p-3 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg text-sm">
                    <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">{label}</p>
                    <div className="flex flex-col gap-1">
                        <div className="flex justify-between gap-4">
                            <span className="text-slate-500">Value:</span>
                            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                                {dataPoint.displayValue}
                            </span>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-slate-500">Score:</span>
                            <span className="font-mono text-slate-400">
                                {dataPoint.value.toFixed(1)}/100
                            </span>
                        </div>
                    </div>
                </div>
            );
        }
        return null;
    };

    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-[500px] flex flex-col relative">
            <div className="flex items-center justify-between mb-4 px-2">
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

            <div className="flex-1 w-full min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <RadarChart cx="50%" cy="50%" outerRadius="70%" data={chartData}>
                        <PolarGrid stroke="#e2e8f0" />
                        <PolarAngleAxis
                            dataKey="subject"
                            tick={{ fill: '#64748b', fontSize: 12 }}
                        />
                        <PolarRadiusAxis
                            angle={30}
                            domain={[0, 100]}
                            tick={false}
                            axisLine={false}
                        />
                        <Radar
                            name={data.entityName}
                            dataKey="value"
                            stroke="#3b82f6"
                            strokeWidth={3}
                            fill="#3b82f6"
                            fillOpacity={0.4}
                        />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend />
                    </RadarChart>
                </ResponsiveContainer>
            </div>

            <div className="absolute bottom-4 right-4 text-[10px] text-slate-300 dark:text-slate-600 italic">
                *Values normalized to 0-100 scale
            </div>
        </div>
    );
};
