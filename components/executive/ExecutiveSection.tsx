import React, { useState, useEffect, useMemo } from 'react';
import { TrendChart } from '../TrendChart';
import { BoxPlotChart, BoxPlotDataPoint } from '../BoxPlotChart';
import { HistogramChart } from '../HistogramChart';

import { api } from '../../services/apiProvider';
import { abnormalityService } from '../../services/api/abnormality';
import { ExecutiveReportConfigItem, ReportPeriod } from '../../services/api/executiveReport';
import { AnalysisParameter, QualityTarget, SampleDefinition } from '../../types';
import { AbnormalitySummary } from '../../types/abnormality';
import { Edit2, Save, AlertTriangle } from 'lucide-react';

interface Props {
    plantId: string;
    section: string;
    dateString: string;
    config: ExecutiveReportConfigItem;
    allParameters: AnalysisParameter[];
    allSamples: SampleDefinition[];
    noteContent: string;
    onSaveNote: (content: string) => void;
    isPrinting: boolean;
    dayChangeover: string;
    viewMode: 'line' | 'boxplot' | 'histogram';
    recordNotes?: string[];
    editedNote?: string;
    onLocalNoteChange?: (content: string) => void;
    // NEW: Report period and date range
    reportPeriod?: ReportPeriod;
    dateRange?: { from: string; to: string };
}

export const ExecutiveSection: React.FC<Props> = ({
    plantId, section, dateString, config, allParameters, allSamples, noteContent, onSaveNote, isPrinting, dayChangeover, viewMode,
    recordNotes = [], editedNote, onLocalNoteChange, reportPeriod = 'daily', dateRange
}) => {
    // Helper to format date to YYYY-MM-DD in local time
    const formatLocalDate = (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const date = useMemo(() => {
        const [y, m, d] = dateString.split('-').map(Number);
        return new Date(y, m - 1, d); // Create in local time
    }, [dateString]);
    const [trendData, setTrendData] = useState<Record<string, any[]>>({});
    const [boxPlotTrendData, setBoxPlotTrendData] = useState<Record<string, BoxPlotDataPoint[]>>({});
    const [dailyData, setDailyData] = useState<Record<string, number[]>>({});
    const [monthData, setMonthData] = useState<Record<string, number[]>>({});
    const [periodData, setPeriodData] = useState<Record<string, number[]>>({}); // For weekly/monthly
    const [targets, setTargets] = useState<QualityTarget[]>([]);
    const [chartConfigs, setChartConfigs] = useState<Record<string, { min?: number, max?: number, auto: boolean, color?: string }>>({});
    const [loading, setLoading] = useState(false);
    const [abnormalitySummary, setAbnormalitySummary] = useState<AbnormalitySummary | null>(null);

    const [note, setNote] = useState(noteContent);
    const [localNote, setLocalNote] = useState(editedNote || '');
    const [isEditingNote, setIsEditingNote] = useState(false);

    // Combine recordNotes into a single string for display (when not editing)
    const combinedRecordNotes = recordNotes.length > 0 ? recordNotes.join('\n• ') : '';
    const displayNote = editedNote !== undefined ? editedNote : combinedRecordNotes;

    useEffect(() => {
        setNote(noteContent);
    }, [noteContent]);

    useEffect(() => {
        // Initialize local note with edited note or combined record notes
        if (editedNote !== undefined) {
            setLocalNote(editedNote);
        } else if (recordNotes.length > 0) {
            setLocalNote('• ' + recordNotes.join('\n• '));
        } else {
            setLocalNote('');
        }
    }, [editedNote, recordNotes]);

    useEffect(() => {
        fetchData();
    }, [plantId, section, date, config, viewMode, reportPeriod, dateRange]);

    // Fetch abnormality summary when period/dateRange changes
    useEffect(() => {
        const fetchAbnormalitySummary = async () => {
            if (!config || !dateRange) return;

            // Get sample IDs from section config
            const allParamIds = [
                ...config.chart_parameter_ids,
                ...config.summary_parameter_ids,
                ...config.qaf_parameter_ids,
                ...(config.histogram_parameter_ids || [])
            ];
            const sampleIds = new Set<string>();
            allParamIds.forEach(pid => {
                const param = allParameters.find(p => p.id === pid);
                if (param) sampleIds.add(param.sample_definition_id);
            });

            if (sampleIds.size === 0) return;

            try {
                const summary = await abnormalityService.getAbnormalitySummaryForReport(
                    Array.from(sampleIds),
                    dateRange.from,
                    dateRange.to,
                    reportPeriod as 'daily' | 'weekly' | 'monthly'
                );
                setAbnormalitySummary(summary);
            } catch (e) {
                console.error('Failed to fetch abnormality summary', e);
            }
        };

        fetchAbnormalitySummary();
    }, [config, dateRange, reportPeriod, allParameters]);


    const fetchData = async () => {
        if (!config) return;
        setLoading(true);

        try {
            // 1. Identify all unique parameters needed
            const allParamIds = new Set([
                ...config.chart_parameter_ids,
                ...config.summary_parameter_ids,
                ...config.qaf_parameter_ids
            ]);
            const paramIds = Array.from(allParamIds);

            if (paramIds.length === 0) {
                setLoading(false);
                return;
            }

            // 2. Fetch Targets
            // We assume standard targets for now
            const qualityTargets = await api.qualityTargets.getByParameterIds(paramIds, 'standard');
            setTargets(qualityTargets);

            // 3. Calculation Dates
            const year = date.getFullYear();
            const month = date.getMonth();
            const day = date.getDate();

            // For weekly/monthly reports, use the dateRange prop
            let trendStartDate: Date;
            let mtdStartDate: Date;
            let fetchEnd: Date;

            if (dateRange && reportPeriod !== 'daily') {
                // Weekly/Monthly: Use the dateRange from parent
                const [fy, fm, fd] = dateRange.from.split('-').map(Number);
                const [ty, tm, td] = dateRange.to.split('-').map(Number);
                trendStartDate = new Date(fy, fm - 1, fd);
                mtdStartDate = new Date(fy, fm - 1, fd);
                fetchEnd = new Date(ty, tm - 1, td);
            } else {
                // Daily: Start from beginning of the day (respecting changeover)
                const [coH, coM] = (dayChangeover || '00:00').split(':').map(Number);
                trendStartDate = new Date(date);
                trendStartDate.setHours(coH, coM, 0, 0);

                const [y, m, d] = dateString.split('-').map(Number);
                mtdStartDate = new Date(y, m - 1, 1);
                fetchEnd = new Date(date);
                fetchEnd.setDate(fetchEnd.getDate() + 1);
                fetchEnd.setHours(coH, coM, 0, 0);
            }

            fetchEnd.setHours(23, 59, 59, 999);

            // Determine earliest start date for fetching
            const fetchStart = trendStartDate < mtdStartDate ? trendStartDate : mtdStartDate;

            // Group parameters by Sample ID to batch requests
            // This is a bit complex because params might belong to different samples
            const paramsBySample: Record<string, string[]> = {};
            paramIds.forEach(pid => {
                const p = allParameters.find(ap => ap.id === pid);
                if (p) {
                    if (!paramsBySample[p.sample_definition_id]) paramsBySample[p.sample_definition_id] = [];
                    paramsBySample[p.sample_definition_id].push(p.code);
                }
            });

            const sampleIds = Object.keys(paramsBySample);

            const newTrendData: Record<string, any[]> = {};
            const newDailyData: any[] = []; // merged daily data for Summary
            const newMonthData: any[] = []; // merged month data for QAF

            // Fetch Aggregated data for Trend Charts & Summary Stats (Raw)
            await Promise.all(sampleIds.map(async (sid) => {
                const [coH, coM] = (dayChangeover || '00:00').split(':').map(Number);
                const [changeoverHour] = (dayChangeover || '00:00').split(':');

                // 1. Fetch Aggregated Data for Trend Chart
                const trendInterval = reportPeriod === 'daily' ? 'hourly' : 'daily';
                const trendRecords = await api.records.getAggregatedReport(sid, trendStartDate, fetchEnd, trendInterval, changeoverHour);

                // Map to trend data
                config.chart_parameter_ids.forEach(pid => {
                    const p = allParameters.find(ap => ap.id === pid);
                    if (p && p.sample_definition_id === sid) {
                        if (!newTrendData[pid]) newTrendData[pid] = [];
                        const series = trendRecords
                            .map(d => {
                                const t = new Date(d.id);
                                let label = '';
                                if (reportPeriod === 'daily') {
                                    label = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                                } else {
                                    label = t.toLocaleDateString('id-ID', { day: 'numeric', month: 'numeric' });
                                }

                                return {
                                    label,
                                    value: d.values?.[p.code] ?? d.production_values?.[p.code],
                                    timestamp: t.getTime()
                                };
                            }).filter(d => typeof d.value === 'number');
                        newTrendData[pid] = series;
                    }
                });

                // 2. Fetch ALL Raw Samples for MTD Statistics
                // This ensures Avg and SD for both "Selected Period" and "MTD" are mathematically correct
                const rawMtdData = await api.records.getRawByDateRange(sid, mtdStartDate, fetchEnd);

                // Identify start/end for the specific "Selected Period" (Daily/Weekly/Monthly)
                let specificPeriodStart: Date;
                let specificPeriodEnd: Date;

                if (dateRange && reportPeriod !== 'daily') {
                    const [fy, fm, fd] = dateRange.from.split('-').map(Number);
                    const [ty, tm, td] = dateRange.to.split('-').map(Number);
                    specificPeriodStart = new Date(fy, fm - 1, fd);
                    specificPeriodStart.setHours(coH, coM, 0, 0);

                    specificPeriodEnd = new Date(ty, tm - 1, td);
                    specificPeriodEnd.setDate(specificPeriodEnd.getDate() + 1);
                    specificPeriodEnd.setHours(coH, coM, 0, 0);
                } else {
                    specificPeriodStart = new Date(date);
                    specificPeriodStart.setHours(coH, coM, 0, 0);

                    specificPeriodEnd = new Date(specificPeriodStart);
                    specificPeriodEnd.setDate(specificPeriodEnd.getDate() + 1);
                }

                // Split raw data into "MTD" and "Selected Period"
                const mtdSamples = rawMtdData; // rawMtdData is already filtered by fetchEnd
                const periodSamples = rawMtdData.filter(r => {
                    const t = new Date(r.scheduled_time);
                    return t >= specificPeriodStart && t < specificPeriodEnd;
                });

                // Populate Stats Data
                const allStatsParamIds = new Set([...config.qaf_parameter_ids, ...config.summary_parameter_ids]);
                allStatsParamIds.forEach(pid => {
                    const p = allParameters.find(ap => ap.id === pid);
                    if (p && p.sample_definition_id === sid) {
                        // MTD Data
                        newMonthData[pid] = mtdSamples.map(d => d.values?.[p.code] ?? d.production_values?.[p.code]).filter((v): v is number => typeof v === 'number');
                        // Period Data (Today/This Week/This Month)
                        newDailyData[pid] = periodSamples.map(d => d.values?.[p.code] ?? d.production_values?.[p.code]).filter((v): v is number => typeof v === 'number');
                    }
                });
            }));

            // If Boxplot mode, fetch raw history for charts
            if (viewMode === 'boxplot' && config.chart_parameter_ids.length > 0) {
                const newBoxPlotTrendData: Record<string, BoxPlotDataPoint[]> = {};

                await Promise.all(sampleIds.map(async (sid) => {
                    // Fetch Raw Data for 30 days
                    const rawHistory = await api.records.getRawByDateRange(sid, fetchStart, fetchEnd);

                    // Group by Logical Day (respecting changeover)
                    const groups: Record<string, number[]> = {};
                    const [coH, coM] = (dayChangeover || '00:00').split(':').map(Number);

                    config.chart_parameter_ids.forEach(pid => {
                        const p = allParameters.find(ap => ap.id === pid);
                        if (!p || p.sample_definition_id !== sid) return;

                        const valuesByDay: Record<string, { val: number, time: number }[]> = {};

                        rawHistory.forEach(r => {
                            const val = r.values?.[p.code] ?? r.production_values?.[p.code];
                            if (typeof val !== 'number') return;

                            const t = new Date(r.scheduled_time);
                            // Adjust for changeover to find logical date
                            // Logical Date = (Time - ChangeoverTime).Date
                            const adj = new Date(t);
                            adj.setHours(adj.getHours() - coH);
                            adj.setMinutes(adj.getMinutes() - coM);
                            const dayStr = formatLocalDate(adj);

                            if (!valuesByDay[dayStr]) valuesByDay[dayStr] = [];
                            valuesByDay[dayStr].push({ val, time: t.getTime() });
                        });

                        // Calc stats per day
                        const points: BoxPlotDataPoint[] = [];
                        Object.entries(valuesByDay).sort((a, b) => a[0].localeCompare(b[0])).forEach(([day, items]) => {
                            const vals = items.map(i => i.val).sort((a, b) => a - b);
                            if (vals.length === 0) return;

                            const min = vals[0];
                            const max = vals[vals.length - 1];
                            const median = vals[Math.floor(vals.length * 0.5)]; // Simplified Median
                            const q1 = vals[Math.floor(vals.length * 0.25)];
                            const q3 = vals[Math.floor(vals.length * 0.75)];
                            const sum = vals.reduce((a, b) => a + b, 0);
                            const avg = sum / vals.length;

                            // Proper Quartile (interpolation)?
                            // For visualization, simple percentile is usually fine unless N is very small.
                            // Let's use simple index for robustness.

                            points.push({
                                label: reportPeriod === 'daily'
                                    ? new Date(day).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                                    : new Date(day).toLocaleDateString('id-ID', { day: 'numeric', month: 'numeric' }),
                                min, q1, median, q3, max, avg,
                                timestamp: new Date(day).getTime()
                            });
                        });

                        // Filter to range
                        const finalPoints = points.filter(pt => pt.timestamp >= trendStartDate.getTime());
                        newBoxPlotTrendData[pid] = finalPoints;
                    });
                }));
                setBoxPlotTrendData(newBoxPlotTrendData);
            }

            setTrendData(newTrendData);
            setDailyData(newDailyData);

            setMonthData(newMonthData);

            setMonthData(newMonthData);

            // 4. Fetch Chart Configs (for colors and axis)
            const configs = await Promise.all(sampleIds.map(id => api.cementReportConfig.getConfig(id)));

            // Map Configs by Parameter ID (more robust than Code, to handle multiple samples correctly)
            const configByParamId: Record<string, { min?: number, max?: number, auto: boolean, color?: string }> = {};

            configs.forEach(c => {
                if (c && c.chart_configs) {
                    // Find samples that use this config
                    // Ideally config is 1:1 with sampleId.
                    // The 'configs' array aligns with 'sampleIds' array.
                    // But we used map, so we don't have the ID handy in the loop unless we use index or find.
                }
            });

            // Re-do iteration to have sampleID context
            sampleIds.forEach((sid, idx) => {
                const c = configs[idx];
                if (c?.chart_configs) {
                    // Find all parameters for this sample
                    const sampleParams = allParameters.filter(p => p.sample_definition_id === sid);

                    sampleParams.forEach(p => {
                        const cfg = c.chart_configs[p.code];
                        if (cfg) {
                            configByParamId[p.id] = cfg;
                        }
                    });
                }
            });

            setChartConfigs(configByParamId);

        } catch (e) {
            console.error("Error fetching section data", e);
        } finally {
            setLoading(false);
        }
    };

    // Helper to calc stats
    const calcStats = (values: number[]) => {
        if (!values || values.length === 0) return { avg: '-', std: '-' };
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = sum / values.length;

        // Standard Deviation (Sample SD formula: 1/(n-1) * sum((x - avg)^2))
        let std = 0;
        if (values.length > 1) {
            const squareDiffs = values.map(value => Math.pow(value - avg, 2));
            const sumSquareDiff = squareDiffs.reduce((a, b) => a + b, 0);
            std = Math.sqrt(sumSquareDiff / (values.length - 1));
        }

        return { avg: avg.toFixed(2), std: std.toFixed(2) };
    };

    const calcQAF = (values: number[], target?: QualityTarget) => {
        if (!values || values.length === 0 || !target) return 0;
        const meeting = values.filter(v => {
            const min = target.min_value ?? -Infinity;
            const max = target.max_value ?? Infinity;
            return v >= min && v <= max;
        }).length;
        return ((meeting / values.length) * 100);
    };

    return (
        <div className={`pdf-export-section mb-8 break-inside-avoid ${isPrinting ? 'mb-4' : ''}`}>
            <div className={`bg-gradient-to-r from-slate-800 to-slate-700 text-white px-4 py-2 rounded-t-xl flex justify-between items-center ${isPrinting ? 'py-1' : ''}`}>
                <h3 className="pdf-export-section-header font-bold text-lg uppercase tracking-widest">{section === 'rawmeal' ? 'Raw Meal' : section === 'kilnfeed' ? 'Kiln Feed' : section}</h3>
                {/* Notes Field in Header (or below?) Requirement says separate point 4. But layout wise it fits nicely or side by side. 
                Let's put notes at bottom of section or side.
            */}
            </div>

            <div className="bg-white border-x border-b border-slate-200 p-4 rounded-b-xl shadow-sm">
                {loading && <div className="text-center text-xs text-slate-400 py-4">Loading Data...</div>}

                {!loading && (
                    <div className="flex flex-col gap-6">

                        {/* Group parameters by Sample for rendering sub-sections */}
                        {(() => {
                            // Find all unique sample IDs in the config
                            const relevantParamIds = new Set([
                                ...config.chart_parameter_ids,
                                ...config.summary_parameter_ids,
                                ...config.qaf_parameter_ids
                            ]);

                            const relevantSamples = new Set<string>();
                            relevantParamIds.forEach(pid => {
                                const p = allParameters.find(ap => ap.id === pid);
                                if (p) relevantSamples.add(p.sample_definition_id);
                            });

                            const sampleIds = Array.from(relevantSamples).sort((a, b) => {
                                const sa = allSamples.find(s => s.id === a);
                                const sb = allSamples.find(s => s.id === b);
                                return (sa?.name || '').localeCompare(sb?.name || '');
                            });

                            return (
                                <div className="space-y-12">
                                    {sampleIds.map(sampleId => {
                                        const sample = allSamples.find(s => s.id === sampleId);
                                        if (!sample) return null;

                                        // Filter params for this sample
                                        const startParamIds = config.qaf_parameter_ids.filter(pid => allParameters.find(p => p.id === pid)?.sample_definition_id === sampleId);
                                        const summaryParamIds = config.summary_parameter_ids.filter(pid => allParameters.find(p => p.id === pid)?.sample_definition_id === sampleId);
                                        const trendParamIds = config.chart_parameter_ids.filter(pid => allParameters.find(p => p.id === pid)?.sample_definition_id === sampleId);

                                        // Skip if no params for this part
                                        if (startParamIds.length === 0 && summaryParamIds.length === 0 && trendParamIds.length === 0) return null;

                                        return (
                                            <div key={sampleId} className="pdf-export-sample border-b border-slate-100 pb-12 last:border-0 last:pb-0">
                                                <div>
                                                    <h4 className="text-sm font-black text-slate-800 uppercase mb-4 pl-2 border-l-4 border-slate-500">
                                                        {sample.name}
                                                    </h4>

                                                    {/* QAF & Summary */}
                                                    <div className="flex flex-col md:flex-row gap-6 mb-6">
                                                        {/* QAF */}
                                                        {startParamIds.length > 0 && (
                                                            <div className="flex-1 min-w-[300px]">
                                                                <div className="space-y-6">
                                                                    {/* MTD QAF */}
                                                                    <div>
                                                                        <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Fulfillment QAF (MTD)</h5>
                                                                        <div className="space-y-3">
                                                                            {startParamIds.map(pid => {
                                                                                const param = allParameters.find(p => p.id === pid);
                                                                                if (!param) return null;
                                                                                const target = targets.find(t => t.parameter_id === pid);
                                                                                const val = calcQAF(monthData[pid], target);
                                                                                return (
                                                                                    <div key={pid}>
                                                                                        <div className="flex justify-between text-xs font-bold mb-1">
                                                                                            <span className="text-slate-700">{param.name}</span>
                                                                                            <span className={val >= 100 ? 'text-emerald-600' : val >= 80 ? 'text-blue-600' : 'text-amber-600'}>{val.toFixed(1)}%</span>
                                                                                        </div>
                                                                                        <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                                                                                            <div className={`h-full rounded-full transition-all duration-500 ${val >= 100 ? 'bg-emerald-500' : val >= 80 ? 'bg-blue-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(val, 100)}%` }} />
                                                                                        </div>
                                                                                    </div>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    </div>

                                                                    {/* Daily/Weekly/Monthly QAF */}
                                                                    {reportPeriod !== 'monthly' && (
                                                                        <div>
                                                                            <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                                                                                Fulfillment QAF ({
                                                                                    reportPeriod === 'daily' ? date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long' }) :
                                                                                        reportPeriod === 'weekly' ? 'This Week' : 'This Month'
                                                                                })
                                                                            </h5>
                                                                            <div className="space-y-3">
                                                                                {startParamIds.map(pid => {
                                                                                    const param = allParameters.find(p => p.id === pid);
                                                                                    if (!param) return null;
                                                                                    const target = targets.find(t => t.parameter_id === pid);
                                                                                    const val = calcQAF(dailyData[pid], target);
                                                                                    return (
                                                                                        <div key={pid}>
                                                                                            <div className="flex justify-between text-xs font-bold mb-1">
                                                                                                <span className="text-slate-700">{param.name}</span>
                                                                                                <span className={val >= 100 ? 'text-emerald-600' : val >= 80 ? 'text-blue-600' : 'text-amber-600'}>{val.toFixed(1)}%</span>
                                                                                            </div>
                                                                                            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                                                                                                <div className={`h-full rounded-full transition-all duration-500 ${val >= 100 ? 'bg-emerald-500' : val >= 80 ? 'bg-blue-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(val, 100)}%` }} />
                                                                                            </div>
                                                                                        </div>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}

                                                        {/* Summary */}
                                                        {summaryParamIds.length > 0 && (
                                                            <div className="flex-1 space-y-6">
                                                                {/* MTD Summary */}
                                                                <div>
                                                                    <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Quality Summary (MTD)</h5>
                                                                    <table className="w-full text-xs">
                                                                        <thead>
                                                                            <tr className="border-b border-slate-200">
                                                                                <th className="text-left py-2 text-slate-500 font-medium">Param</th>
                                                                                <th className="text-right py-2 text-slate-500 font-medium">Avg</th>
                                                                                <th className="text-right py-2 text-slate-500 font-medium">SD</th>
                                                                                <th className="text-right py-2 text-slate-500 font-medium">Target</th>
                                                                            </tr>
                                                                        </thead>
                                                                        <tbody className='divide-y divide-slate-50'>
                                                                            {summaryParamIds.map(pid => {
                                                                                const param = allParameters.find(p => p.id === pid);
                                                                                if (!param) return null;
                                                                                const stats = calcStats(monthData[pid]);
                                                                                const target = targets.find(t => t.parameter_id === pid);
                                                                                const targetStr = target ? `${target.min_value ?? ''} - ${target.max_value ?? ''}` : '-';

                                                                                // Check validity (based on MTD avg)
                                                                                const avgVal = parseFloat(stats.avg);
                                                                                const isInvalid = !isNaN(avgVal) && target && (
                                                                                    (target.min_value !== undefined && avgVal < target.min_value) ||
                                                                                    (target.max_value !== undefined && avgVal > target.max_value)
                                                                                );

                                                                                return (
                                                                                    <tr key={pid}>
                                                                                        <td className="py-2 font-bold text-slate-700">{param.name}</td>
                                                                                        <td className={`py-2 text-right font-mono ${isInvalid ? 'text-red-600 font-bold' : 'text-slate-600'}`}>{stats.avg}</td>
                                                                                        <td className="py-2 text-right font-mono text-slate-600">{stats.std}</td>
                                                                                        <td className="py-2 text-right text-slate-400">{targetStr}</td>
                                                                                    </tr>
                                                                                );
                                                                            })}
                                                                        </tbody>
                                                                    </table>
                                                                </div>

                                                                {/* Daily/Weekly/Monthly Summary */}
                                                                {reportPeriod !== 'monthly' && (
                                                                    <div>
                                                                        <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                                                                            Quality Summary ({
                                                                                reportPeriod === 'daily' ? date.toLocaleDateString() :
                                                                                    reportPeriod === 'weekly' ? 'This Week' : 'This Month'
                                                                            })
                                                                        </h5>
                                                                        <table className="w-full text-xs">
                                                                            <thead>
                                                                                <tr className="border-b border-slate-200">
                                                                                    <th className="text-left py-2 text-slate-500 font-medium">Param</th>
                                                                                    <th className="text-right py-2 text-slate-500 font-medium">Avg</th>
                                                                                    <th className="text-right py-2 text-slate-500 font-medium">SD</th>
                                                                                    <th className="text-right py-2 text-slate-500 font-medium">Target</th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className='divide-y divide-slate-50'>
                                                                                {summaryParamIds.map(pid => {
                                                                                    const param = allParameters.find(p => p.id === pid);
                                                                                    if (!param) return null;
                                                                                    const stats = calcStats(dailyData[pid]);
                                                                                    const target = targets.find(t => t.parameter_id === pid);
                                                                                    const targetStr = target ? `${target.min_value ?? ''} - ${target.max_value ?? ''}` : '-';

                                                                                    // Check validity
                                                                                    const avgVal = parseFloat(stats.avg);
                                                                                    const isInvalid = !isNaN(avgVal) && target && (
                                                                                        (target.min_value !== undefined && avgVal < target.min_value) ||
                                                                                        (target.max_value !== undefined && avgVal > target.max_value)
                                                                                    );

                                                                                    return (
                                                                                        <tr key={pid}>
                                                                                            <td className="py-2 font-bold text-slate-700">{param.name}</td>
                                                                                            <td className={`py-2 text-right font-mono ${isInvalid ? 'text-red-600 font-bold' : 'text-slate-600'}`}>{stats.avg}</td>
                                                                                            <td className="py-2 text-right font-mono text-slate-600">{stats.std}</td>
                                                                                            <td className="py-2 text-right text-slate-400">{targetStr}</td>
                                                                                        </tr>
                                                                                    );
                                                                                })}
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Trends / Charts */}
                                                {trendParamIds.length > 0 && (
                                                    <div>
                                                        <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                                                            {reportPeriod === 'daily' ? 'Trends / Statistics' :
                                                                reportPeriod === 'weekly' ? 'Weekly Trends' : 'Monthly Trends'}
                                                        </h5>
                                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-12">
                                                            {trendParamIds.map(pid => {
                                                                const param = allParameters.find(p => p.id === pid);
                                                                if (!param) return null;
                                                                const target = targets.find(t => t.parameter_id === pid);
                                                                const histogramData = dailyData[pid] || monthData[pid] || [];
                                                                return (
                                                                    <div key={pid}>
                                                                        {viewMode === 'histogram' ? (
                                                                            <HistogramChart
                                                                                data={histogramData}
                                                                                label={param.name}
                                                                                unit={param.unit || ''}
                                                                                targets={{
                                                                                    min: target?.min_value ?? null,
                                                                                    max: target?.max_value ?? null
                                                                                }}
                                                                                barColor={chartConfigs[param.id]?.color}
                                                                                xConfig={chartConfigs[param.id] ? {
                                                                                    min: chartConfigs[param.id].min,
                                                                                    max: chartConfigs[param.id].max,
                                                                                    auto: chartConfigs[param.id].auto
                                                                                } : undefined}
                                                                            />
                                                                        ) : viewMode === 'boxplot' ? (
                                                                            <BoxPlotChart
                                                                                title={param.name}
                                                                                unit={param.unit || ''}
                                                                                data={boxPlotTrendData[pid] || []}
                                                                                minValid={target?.min_value ?? undefined}
                                                                                maxValid={target?.max_value ?? undefined}
                                                                                color="#3b82f6"
                                                                                xMode={reportPeriod === 'daily' ? 'auto' : 'detail'}
                                                                            />
                                                                        ) : (
                                                                            <TrendChart
                                                                                title={param.name}
                                                                                unit={param.unit || ''}
                                                                                data={trendData[pid] || []}
                                                                                minValid={target?.min_value ?? undefined}
                                                                                maxValid={target?.max_value ?? undefined}
                                                                                color="#3b82f6"
                                                                                xMode={reportPeriod === 'daily' ? 'auto' : 'detail'}
                                                                            />
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })()}

                        {/* Abnormality Summary - Pareto Chart */}
                        {abnormalitySummary && abnormalitySummary.totalCount > 0 && (
                            <div className="pdf-export-abnormality mt-4 bg-red-50/50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <AlertTriangle size={16} className="text-red-500" />
                                    <h4 className="text-xs font-bold text-red-700 dark:text-red-400 uppercase tracking-wider">
                                        Abnormality Summary ({reportPeriod})
                                    </h4>
                                    <span className="ml-auto text-xs text-red-600 dark:text-red-400 font-bold">
                                        Total: {abnormalitySummary.totalCount}
                                    </span>
                                </div>

                                {/* Pareto Bar Chart */}
                                <div className="space-y-2">
                                    {abnormalitySummary.byKategori.slice(0, 5).map((item, idx) => {
                                        const maxCount = abnormalitySummary.byKategori[0]?.count || 1;
                                        const barWidth = (item.count / maxCount) * 100;
                                        const colors = ['bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-yellow-500', 'bg-lime-500'];
                                        return (
                                            <div key={item.kategori} className="flex items-center gap-3">
                                                <div className="w-24 text-xs font-medium text-slate-600 dark:text-slate-400 truncate" title={item.kategori}>
                                                    {item.kategori}
                                                </div>
                                                <div className="flex-1 h-4 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                    <div
                                                        className={`h-full ${colors[idx % colors.length]} rounded-full transition-all duration-500`}
                                                        style={{ width: `${barWidth}%` }}
                                                    />
                                                </div>
                                                <div className="w-14 text-xs font-bold text-slate-700 dark:text-slate-300 text-right">
                                                    {item.count} ({item.percentage}%)
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Top Abnormalities List */}
                                {abnormalitySummary.topAbnormalities.length > 0 && (
                                    <div className="mt-3 pt-3 border-t border-red-100 dark:border-red-900/30">
                                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">Top Issues</div>
                                        <div className="space-y-1">
                                            {abnormalitySummary.topAbnormalities.slice(0, 3).map((item, idx) => (
                                                <div key={idx} className="flex items-center gap-2 text-xs">
                                                    <span className="w-5 h-5 flex items-center justify-center bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-full font-bold text-[10px]">
                                                        {item.count}
                                                    </span>
                                                    <span className="text-slate-600 dark:text-slate-400 truncate" title={item.abnormal_desc}>
                                                        {item.abnormal_desc}
                                                    </span>
                                                    <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500">
                                                        {item.kategori}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Notes Section */}
                        <div className="pdf-export-notes mt-2 bg-yellow-50/50 border border-yellow-100 rounded-xl p-4">
                            <div className="flex justify-between items-center mb-2">
                                <h4 className="text-xs font-bold text-yellow-700 uppercase tracking-wider flex items-center gap-2">
                                    ⚠️ Abnormalities / Notes
                                </h4>
                                {!isPrinting && !isEditingNote && (
                                    <button onClick={() => setIsEditingNote(true)} className="p-1 text-yellow-600 hover:bg-yellow-100 rounded transition-colors">
                                        <Edit2 size={14} />
                                    </button>
                                )}
                                {!isPrinting && isEditingNote && (
                                    <button
                                        onClick={() => {
                                            // Save to localStorage via parent callback
                                            if (onLocalNoteChange) {
                                                onLocalNoteChange(localNote);
                                            }
                                            setIsEditingNote(false);
                                        }}
                                        className="p-1 text-emerald-600 hover:bg-emerald-100 rounded transition-colors"
                                    >
                                        <Save size={14} />
                                    </button>
                                )}
                            </div>
                            {isEditingNote ? (
                                <textarea
                                    className="w-full bg-white border border-yellow-200 rounded-lg p-2 text-sm text-slate-700 focus:ring-2 focus:ring-yellow-400 outline-none"
                                    rows={4}
                                    value={localNote}
                                    onChange={(e) => setLocalNote(e.target.value)}
                                    placeholder="Enter daily notes or abnormalities..."
                                />
                            ) : (
                                <div className="text-sm text-slate-700 whitespace-pre-wrap min-h-[1.5rem]">
                                    {displayNote ? (
                                        <span>{displayNote.startsWith('• ') ? displayNote : '• ' + displayNote}</span>
                                    ) : (
                                        <span className="italic text-slate-400">No notes recorded.</span>
                                    )}
                                </div>
                            )}
                        </div>

                    </div>
                )}
            </div>
        </div >
    );
};
