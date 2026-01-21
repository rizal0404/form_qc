import React from 'react';
import {
    ComposedChart,
    Bar,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
    Cell
} from 'recharts';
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

    if (data.length === 0) {
        return (
            <div className="h-[400px] flex items-center justify-center bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-slate-400">No data available for Pareto Logic</div>
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm h-[500px] flex flex-col">
            <h3 className="font-bold text-slate-700 dark:text-slate-200 mb-4 px-2">
                Pareto Chart Abnormalitas
            </h3>
            <div className="flex-1 w-full min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                        data={data}
                        margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                    >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                        <XAxis
                            dataKey="category"
                            scale="band"
                            tick={{ fontSize: 12, fill: '#64748b' }}
                            stroke="#cbd5e1"
                        />
                        <YAxis
                            yAxisId="left"
                            orientation="left"
                            stroke="#64748b"
                            label={{ value: 'Count', angle: -90, position: 'insideLeft' }}
                        />
                        <YAxis
                            yAxisId="right"
                            orientation="right"
                            stroke="#8b5cf6"
                            unit="%"
                            domain={[0, 100]}
                        />
                        <Tooltip
                            contentStyle={{
                                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                                borderRadius: '8px',
                                border: '1px solid #e2e8f0',
                                boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                            }}
                        />
                        <Legend />
                        <Bar yAxisId="left" dataKey="count" name="Frequency" barSize={40} radius={[4, 4, 0, 0]}>
                            {data.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color || '#3b82f6'} />
                            ))}
                        </Bar>
                        <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="cumulativePercentage"
                            name="Cumulative %"
                            stroke="#8b5cf6"
                            strokeWidth={3}
                            dot={{ fill: '#8b5cf6', r: 4 }}
                        />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
};
