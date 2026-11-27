import React, { useState, useEffect, useMemo } from 'react';
import {
    Calendar, RefreshCw, GitCompare, AlertCircle, BarChart3,
    ChevronDown, ChevronRight, Search, Filter, AlertTriangle,
    Info, ArrowUpDown, ArrowUp, ArrowDown
} from 'lucide-react';
import { labComparisonService, ComparisonData, ComparisonRow } from '../../services/api/labComparison';
import { Chart } from '../ui/Chart';
import type { EChartsOption } from 'echarts';

// --- Types ---

type ViewMode = 'table' | 'chart' | 'pivot';
type ChartType = 'line' | 'bar';
type StatusType = 'OK' | 'WARNING' | 'OUTLIER' | 'N/A' | 'INFO';

interface ParameterSummary {
    parameter: string;
    group: string;
    unit: string;
    qaMean: number | null;
    qcMean: number | null;
    bias: number | null;
    percentDiff: number | null;
    countQA: number;
    countQC: number;
    status: StatusType;
    rows: ComparisonRow[];
}

// --- Helper Functions ---

const calculateMean = (values: (number | null)[]): number | null => {
    const valid = values.filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
};

const getStatusColor = (status: StatusType) => {
    switch (status) {
        case 'OK': return 'bg-emerald-100 text-emerald-700 border-emerald-200';
        case 'WARNING': return 'bg-amber-100 text-amber-700 border-amber-200';
        case 'OUTLIER': return 'bg-red-100 text-red-700 border-red-200';
        case 'INFO': return 'bg-blue-50 text-blue-600 border-blue-200';
        default: return 'bg-slate-100 text-slate-500 border-slate-200';
    }
};

const formatValue = (value: number | null, decimals: number = 2) => {
    if (value === null || value === undefined) return '-';
    return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
};

// --- Main Component ---

export const LabComparisonReportTab: React.FC = () => {
    // API State
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [matchingSamples, setMatchingSamples] = useState<{ id: string; name: string; unit: string }[]>([]);

    // Selection State
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');
    const today = new Date();
    const defaultStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const [startDate, setStartDate] = useState(defaultStart.toISOString().slice(0, 10));
    const [endDate, setEndDate] = useState(today.toISOString().slice(0, 10));

    // Data State
    const [comparisonData, setComparisonData] = useState<ComparisonData & { parameterMetadata?: Record<string, { unit: string; group: string }> } | null>(null);

    // UI State
    const [viewMode, setViewMode] = useState<ViewMode>('table');
    const [chartType, setChartType] = useState<ChartType>('line');
    const [expandedParams, setExpandedParams] = useState<Set<string>>(new Set());

    // Filter State
    const [searchParam, setSearchParam] = useState('');
    const [filterGroup, setFilterGroup] = useState<string>('All');
    const [onlyWarning, setOnlyWarning] = useState(false);

    // Initial Load
    useEffect(() => {
        fetchMatchingSamples();
    }, []);

    // Fetch Data on Selection Change
    useEffect(() => {
        if (selectedSampleId && startDate && endDate) {
            fetchComparisonData();
        }
    }, [selectedSampleId, startDate, endDate]);

    const fetchMatchingSamples = async () => {
        try {
            setLoading(true);
            const samples = await labComparisonService.findMatchingSamples();
            setMatchingSamples(samples);
            if (samples.length > 0 && !selectedSampleId) {
                setSelectedSampleId(samples[0].id);
            }
            setError(null);
        } catch (err) {
            console.error('Error fetching samples:', err);
            setError('Gagal memuat daftar sampel.');
        } finally {
            setLoading(false);
        }
    };

    const fetchComparisonData = async () => {
        if (!selectedSampleId) return;
        const sample = matchingSamples.find(s => s.id === selectedSampleId);
        if (!sample) return;

        try {
            setLoading(true);
            const data = await labComparisonService.buildComparison(sample.id, sample.name, startDate, endDate);
            setComparisonData(data);
            setError(null);
            setExpandedParams(new Set()); // Reset expansions
        } catch (err) {
            console.error('Error fetching comparison data:', err);
            setError('Gagal memuat data perbandingan.');
        } finally {
            setLoading(false);
        }
    };

    const toggleExpand = (param: string) => {
        const newSet = new Set(expandedParams);
        if (newSet.has(param)) newSet.delete(param);
        else newSet.add(param);
        setExpandedParams(newSet);
    };

    // --- Computed Summaries ---

    const summaries: ParameterSummary[] = useMemo(() => {
        if (!comparisonData) return [];

        return comparisonData.parameters.map(param => {
            const rows = comparisonData.rows.filter(r => r.parameter === param);
            const meta = comparisonData.parameterMetadata?.[param] || { unit: '', group: 'Other' };

            const qaValues = rows.map(r => r.qaValue);
            const qcValues = rows.map(r => r.qcValue);

            const qaMean = calculateMean(qaValues);
            const qcMean = calculateMean(qcValues);

            // Bias = QA - QC (based on user request: Rule: Bias = QA-QC)
            // Wait, standard is usually Reference - Test, but user said "Bias = QA - QC".
            // Let's re-verify user request: "Rule: Bias = QA−QC | %Diff = (QA−QC)/QC×100%"
            // Existing service uses qcValue - qaValue. I should calculate it here to be safe and consistent with UI.

            let bias: number | null = null;
            let percentDiff: number | null = null;

            if (qaMean !== null && qcMean !== null) {
                bias = qaMean - qcMean;
                if (qcMean !== 0) {
                    percentDiff = (bias / Math.abs(qcMean)) * 100;
                }
            }

            const countQA = qaValues.filter(v => v !== null).length;
            const countQC = qcValues.filter(v => v !== null).length;

            // Status Logic
            let status: StatusType = 'INFO'; // Default as per request
            // If we had tolerance, we would check it here.
            // For now, let's use a simple heuristic for "Warning" if percentDiff is large (>5%?) to be helpful, 
            // OR strictly follow "INFO" if no tolerance. 
            // User said: "Jika toleransi belum ada, tampilkan Toleransi: — dan status INFO"
            // So default is INFO. 

            return {
                parameter: param,
                group: meta.group,
                unit: meta.unit,
                qaMean,
                qcMean,
                bias,
                percentDiff,
                countQA,
                countQC,
                status,
                rows
            };
        });
    }, [comparisonData]);

    // --- Filtering & Sorting ---

    const filteredSummaries = useMemo(() => {
        return summaries.filter(s => {
            if (filterGroup !== 'All' && s.group !== filterGroup) return false;
            if (searchParam && !s.parameter.toLowerCase().includes(searchParam.toLowerCase())) return false;
            if (onlyWarning && s.status === 'OK') return false; // Hide OK if only warning
            // Note: currently status is INFO, so onlyWarning might hide everything if strict.
            // Let's assume INFO is acceptable to show unless specifically hiding OK only.
            return true;
        });
    }, [summaries, filterGroup, searchParam, onlyWarning]);

    const groups = useMemo(() => ['All', ...new Set(summaries.map(s => s.group))], [summaries]);
    const selectedSample = matchingSamples.find(s => s.id === selectedSampleId);

    // --- Chart Logic ---

    const [selectedChartParam, setSelectedChartParam] = useState<string>('');

    // Auto-select first parameter for chart when data loads
    useEffect(() => {
        if (comparisonData && comparisonData.parameters.length > 0 && !selectedChartParam) {
            setSelectedChartParam(comparisonData.parameters[0]);
        }
    }, [comparisonData, selectedChartParam]);

    const chartOption = useMemo<EChartsOption | null>(() => {
        if (!comparisonData || !selectedChartParam) return null;

        const rows = comparisonData.rows.filter(r => r.parameter === selectedChartParam);
        const uniqueDates = [...new Set(rows.map(r => r.date))].sort() as string[];

        const qaValues = uniqueDates.map(date => {
            const row = rows.find(r => r.date === date);
            return row?.qaValue ?? null;
        });

        const qcValues = uniqueDates.map(date => {
            const row = rows.find(r => r.date === date);
            return row?.qcValue ?? null;
        });

        // Special check for IKest to show Prod series
        const isIKest = selectedChartParam.toLowerCase() === 'ikest';
        const prodData = isIKest ? (() => {
            const prodRows = comparisonData.rows.filter(r => r.parameter.toLowerCase() === 'ik_feed');
            return uniqueDates.map(date => {
                const row = prodRows.find(r => r.date === date);
                return row?.qaValue ?? null;
            });
        })() : null;

        const series: any[] = [
            {
                name: 'QA (Lab)',
                type: chartType,
                data: qaValues,
                itemStyle: { color: 'rgb(59, 130, 246)' },
                lineStyle: { width: 2 },
                symbolSize: 6,
                smooth: true,
            },
            {
                name: 'QC (Avg)',
                type: chartType,
                data: qcValues,
                itemStyle: { color: 'rgb(16, 185, 129)' },
                lineStyle: { width: 2 },
                symbolSize: 6,
                smooth: true,
            }
        ];

        if (prodData) {
            series.push({
                name: 'Prod (IK_feed)',
                type: chartType,
                data: prodData,
                itemStyle: { color: 'rgb(249, 115, 22)' },
                lineStyle: { width: 2 },
                symbolSize: 6,
                smooth: true,
            });
        }

        return {
            title: {
                text: `Trend ${selectedChartParam} - QA vs QC`,
                left: 'center',
                textStyle: { fontSize: 14, color: '#334155' }
            },
            tooltip: {
                trigger: 'axis',
                backgroundColor: 'rgba(15, 23, 42, 0.9)',
                textStyle: { color: '#f8fafc' },
                borderWidth: 0,
                valueFormatter: (value: any) => value !== null && value !== undefined ? Number(value).toFixed(2) : 'N/A'
            },
            legend: {
                top: 30,
                textStyle: { color: '#64748b' }
            },
            grid: { top: 70, right: 30, bottom: 30, left: 40, containLabel: true },
            xAxis: {
                type: 'category',
                data: uniqueDates.map(d => d.split('-').reverse().join('/')),
                axisLabel: { color: '#94a3b8' },
                axisLine: { lineStyle: { color: '#e2e8f0' } }
            },
            yAxis: {
                type: 'value',
                scale: true,
                axisLabel: { color: '#94a3b8' },
                splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }
            },
            series
        };
    }, [comparisonData, selectedChartParam, chartType]);

    // Chart stats
    const chartStats = useMemo(() => {
        if (!comparisonData || !selectedChartParam) return null;
        const rows = comparisonData.rows.filter(r => r.parameter === selectedChartParam);

        const avgQA = calculateMean(rows.map(r => r.qaValue));
        const avgQC = calculateMean(rows.map(r => r.qcValue));
        const avgBias = (avgQA !== null && avgQC !== null) ? avgQA - avgQC : null;

        return { count: rows.length, avgQA, avgQC, avgBias };
    }, [comparisonData, selectedChartParam]);

    // --- Render ---

    return (
        <div className="qc-analytics-lab flex flex-col h-full bg-slate-50/50 p-6">

            {/* 1. Header & Controls */}
            <div className="qc-analytics-filters bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mb-6 sticky top-0 z-20">
                <div className="flex flex-col gap-4">
                    {/* Top Row: Title & Main Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                                <GitCompare size={24} />
                            </div>
                            <div>
                                <h1 className="qc-analytics-heading text-lg font-bold text-slate-800">Komparasi QA vs QC</h1>
                                <p className="text-xs text-slate-500 font-medium">
                                    {matchingSamples.length} sampel tersedia • {selectedSample?.name || '-'}
                                </p>
                            </div>
                        </div>

                        {/* View Switcher & Refresh */}
                        <div className="flex items-center gap-3">
                            <div className="flex bg-slate-100 p-1 rounded-lg">
                                <button
                                    onClick={() => setViewMode('table')}
                                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${viewMode === 'table' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                >
                                    Ringkasan
                                </button>
                                <button
                                    onClick={() => setViewMode('pivot')}
                                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${viewMode === 'pivot' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                >
                                    Per Tanggal
                                </button>
                                <button
                                    onClick={() => setViewMode('chart')}
                                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${viewMode === 'chart' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                                >
                                    Grafik
                                </button>
                            </div>
                            <button
                                onClick={fetchComparisonData}
                                disabled={loading}
                                className="p-2 hover:bg-slate-50 rounded-lg text-slate-500 transition-colors"
                            >
                                <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
                            </button>
                        </div>
                    </div>

                    {/* Filter Row */}
                    <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
                        {/* Sample Select */}
                        <div className="relative min-w-[200px]">
                            <select
                                value={selectedSampleId}
                                onChange={(e) => setSelectedSampleId(e.target.value)}
                                className="w-full pl-3 pr-10 py-2 bg-slate-50 border-0 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100 focus:ring-2 focus:ring-indigo-500/20 transition-all appearance-none cursor-pointer"
                            >
                                {matchingSamples.map(s => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                            <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        </div>

                        {/* Date Range */}
                        <div className="qc-analytics-date-range flex items-center bg-slate-50 rounded-lg p-1 border border-slate-100">
                            <div className="px-3 flex items-center gap-2 border-r border-slate-200">
                                <Calendar size={14} className="text-slate-400" />
                                <input
                                    type="date"
                                    aria-label="Tanggal awal komparasi"
                                    value={startDate}
                                    onChange={e => setStartDate(e.target.value)}
                                    className="bg-transparent text-xs font-medium text-slate-600 outline-none"
                                />
                            </div>
                            <div className="px-3">
                                <input
                                    type="date"
                                    aria-label="Tanggal akhir komparasi"
                                    value={endDate}
                                    onChange={e => setEndDate(e.target.value)}
                                    className="bg-transparent text-xs font-medium text-slate-600 outline-none"
                                />
                            </div>
                        </div>

                        <div className="h-6 w-px bg-slate-200 mx-1"></div>

                        {/* Search (only for table/pivot) */}
                        {viewMode !== 'chart' && (
                            <>
                                <div className="relative">
                                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search parameter..."
                                        value={searchParam}
                                        onChange={e => setSearchParam(e.target.value)}
                                        className="pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-500/20 outline-none w-[180px]"
                                    />
                                </div>

                                {/* Category Filter */}
                                <div className="relative">
                                    <select
                                        value={filterGroup}
                                        onChange={e => setFilterGroup(e.target.value)}
                                        className="pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none appearance-none cursor-pointer"
                                    >
                                        {groups.map(g => <option key={g} value={g}>{g}</option>)}
                                    </select>
                                    <Filter size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                </div>

                                {/* Warning Checkbox */}
                                <label className="flex items-center gap-2 cursor-pointer select-none px-2 py-1.5 rounded-lg hover:bg-slate-50">
                                    <input
                                        type="checkbox"
                                        checked={onlyWarning}
                                        onChange={e => setOnlyWarning(e.target.checked)}
                                        className="w-3.5 h-3.5 text-amber-500 rounded border-slate-300 focus:ring-amber-500"
                                    />
                                    <span className="text-xs font-medium text-slate-600">Hanya Warning</span>
                                </label>
                            </>
                        )}

                        {/* Chart Controls */}
                        {viewMode === 'chart' && comparisonData && (
                            <>
                                <div className="relative">
                                    <select
                                        value={selectedChartParam}
                                        onChange={(e) => setSelectedChartParam(e.target.value)}
                                        className="pl-3 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none appearance-none cursor-pointer min-w-[150px]"
                                    >
                                        {comparisonData.parameters.map(p => (
                                            <option key={p} value={p}>{p}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                </div>
                                <div className="flex bg-slate-100 p-0.5 rounded-lg">
                                    <button
                                        onClick={() => setChartType('line')}
                                        className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${chartType === 'line' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-400'}`}
                                    >
                                        Line
                                    </button>
                                    <button
                                        onClick={() => setChartType('bar')}
                                        className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${chartType === 'bar' ? 'bg-white shadow-sm text-slate-800' : 'text-slate-400'}`}
                                    >
                                        Bar
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* 2. Main Content */}
            <div className="flex-1 overflow-visible">
                {loading && (
                    <div className="flex items-center justify-center h-64">
                        <RefreshCw className="animate-spin text-indigo-500" size={32} />
                    </div>
                )}

                {error && (
                    <div className="flex items-center justify-center h-64 text-red-500 gap-2">
                        <AlertCircle size={24} />
                        <span>{error}</span>
                    </div>
                )}

                {!loading && !error && viewMode === 'table' && (
                    <div className="qc-analytics-surface bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="qc-analytics-table w-full text-sm text-left">
                                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold text-slate-700 w-[120px]">Grup</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 sticky left-0 bg-slate-50 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">Parameter</th>
                                        <th className="px-4 py-3 font-semibold text-slate-500 w-[60px]">Unit</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 text-right">QA Mean</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 text-right">QC Mean</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 text-right">Bias</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 text-right">% Diff</th>
                                        <th className="px-4 py-3 font-semibold text-slate-500 text-center text-xs">N QA/QC</th>
                                        <th className="px-4 py-3 font-semibold text-slate-500">Toleransi</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 text-center">Status</th>
                                        <th className="px-4 py-3 font-semibold text-slate-700 w-[80px]"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredSummaries.length === 0 ? (
                                        <tr>
                                            <td colSpan={11} className="p-8 text-center text-slate-400">
                                                Tidak ada data yang sesuai filter
                                            </td>
                                        </tr>
                                    ) : filteredSummaries.map(item => (
                                        <SummaryRow
                                            key={item.parameter}
                                            item={item}
                                            isExpanded={expandedParams.has(item.parameter)}
                                            onToggle={() => toggleExpand(item.parameter)}
                                        />
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Pivot View Idea */}
                {!loading && !error && viewMode === 'pivot' && (
                    <div className="qc-analytics-surface bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                        <div className="p-4 border-b border-slate-100 bg-slate-50/50">
                            <h3 className="text-sm font-bold text-slate-700">Detail Harian (Bias)</h3>
                            <p className="text-xs text-slate-500">Menampilkan nilai Bias (QA - QC). Max 8 parameter ditampilkan.</p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="qc-analytics-table w-full text-sm text-left">
                                <thead className="bg-slate-50 border-b border-slate-200">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold text-slate-700 w-[120px] sticky left-0 bg-slate-50 z-10 border-r border-slate-200">Tanggal</th>
                                        {filteredSummaries.slice(0, 8).map(s => (
                                            <th key={s.parameter} className="px-4 py-3 font-semibold text-slate-700 text-right min-w-[100px]">
                                                <div className="flex flex-col items-end">
                                                    <span>{s.parameter}</span>
                                                    <span className="text-[10px] text-slate-400 font-normal">{s.unit}</span>
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(() => {
                                        // Collect all unique dates from all rows
                                        const allDates = Array.from(new Set(
                                            filteredSummaries.flatMap(s => s.rows.map(r => r.date))
                                        )).sort() as string[];

                                        if (allDates.length === 0) {
                                            return (
                                                <tr>
                                                    <td colSpan={filteredSummaries.length + 1} className="p-8 text-center text-slate-400">
                                                        Tidak ada data untuk filter ini
                                                    </td>
                                                </tr>
                                            );
                                        }

                                        return allDates.map(date => (
                                            <tr key={date} className="hover:bg-slate-50">
                                                <td className="px-4 py-2 font-medium text-slate-700 sticky left-0 bg-white border-r border-slate-100">
                                                    {date.split('-').reverse().join('/')}
                                                </td>
                                                {filteredSummaries.slice(0, 8).map(s => {
                                                    const row = s.rows.find(r => r.date === date);
                                                    let bias: number | null = null;
                                                    if (row && row.qaValue !== null && row.qcValue !== null) {
                                                        bias = row.qaValue - row.qcValue;
                                                    }

                                                    const isWarning = bias !== null && row && row.qcValue && (Math.abs(bias / row.qcValue) > 0.05);

                                                    return (
                                                        <td key={s.parameter} className="px-4 py-2 text-right font-mono">
                                                            <div className="flex items-center justify-end gap-1">
                                                                <span className={bias !== null ? ((bias > 0) ? 'text-blue-600' : (bias < 0) ? 'text-orange-600' : 'text-slate-600') : 'text-slate-300'}>
                                                                    {bias !== null ? formatValue(bias) : '-'}
                                                                </span>
                                                                {isWarning && <AlertTriangle size={10} className="text-amber-500" />}
                                                            </div>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ));
                                    })()}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Chart View */}
                {!loading && !error && viewMode === 'chart' && chartOption && (
                    <div className="qc-analytics-surface bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                        <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="font-bold text-slate-800 text-lg">{selectedChartParam}</h3>
                                <p className="text-slate-500 text-sm">Comparison Trend</p>
                            </div>
                            {chartStats && (
                                <div className="flex gap-4 text-xs">
                                    <div className="px-3 py-1.5 bg-slate-50 rounded-lg">
                                        <span className="block text-slate-400 mb-0.5">Avg QA</span>
                                        <span className="font-mono font-bold text-blue-600 text-sm">{formatValue(chartStats.avgQA)}</span>
                                    </div>
                                    <div className="px-3 py-1.5 bg-slate-50 rounded-lg">
                                        <span className="block text-slate-400 mb-0.5">Avg QC</span>
                                        <span className="font-mono font-bold text-emerald-600 text-sm">{formatValue(chartStats.avgQC)}</span>
                                    </div>
                                    <div className="px-3 py-1.5 bg-slate-50 rounded-lg">
                                        <span className="block text-slate-400 mb-0.5">Avg Bias</span>
                                        <span className={`font-mono font-bold text-sm ${(chartStats.avgBias || 0) < 0 ? 'text-orange-600' : 'text-slate-700'}`}>
                                            {(chartStats.avgBias || 0) > 0 ? '+' : ''}{formatValue(chartStats.avgBias)}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="h-[400px]">
                            {chartOption ? (
                                <Chart option={chartOption} height="100%" />
                            ) : null}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

const SummaryRow: React.FC<{
    item: ParameterSummary;
    isExpanded: boolean;
    onToggle: () => void;
}> = ({ item, isExpanded, onToggle }) => {

    // Derived Styles
    const biasColor = (item.bias || 0) > 0 ? 'text-blue-600' : (item.bias || 0) < 0 ? 'text-orange-600' : 'text-slate-600';
    const biasSign = (item.bias || 0) > 0 ? '+' : '';

    return (
        <>
            <tr className={`group hover:bg-slate-50 transition-colors ${isExpanded ? 'bg-slate-50/80' : ''}`}>
                <td className="px-4 py-3 text-slate-500 text-xs font-medium">{item.group}</td>
                <td className="px-4 py-3 font-bold text-slate-700 sticky left-0 bg-white group-hover:bg-slate-50 transition-colors z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                    {item.parameter}
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">{item.unit}</td>
                <td className="px-4 py-3 text-slate-700 text-right font-mono">{formatValue(item.qaMean)}</td>
                <td className="px-4 py-3 text-slate-700 text-right font-mono">{formatValue(item.qcMean)}</td>
                <td className={`px-4 py-3 text-right font-mono font-medium ${biasColor}`}>
                    {item.bias !== null ? `${biasSign}${formatValue(item.bias)}` : '-'}
                </td>
                <td className={`px-4 py-3 text-right font-mono text-xs ${Math.abs(item.percentDiff || 0) > 5 ? 'text-red-500 font-bold' : 'text-slate-500'}`}>
                    {item.columns?.percentDiff !== null && item.percentDiff !== undefined && item.percentDiff !== null ? `${biasSign}${formatValue(item.percentDiff, 1)}%` : '-'}
                </td>
                <td className="px-4 py-3 text-center text-xs text-slate-400">
                    {item.countQA}/{item.countQC}
                </td>
                <td className="px-4 py-3 text-slate-400 text-xs italic">—</td>
                <td className="px-4 py-3 text-center">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getStatusColor(item.status)}`}>
                        {item.status}
                    </span>
                </td>
                <td className="px-4 py-3 text-right">
                    <button
                        onClick={onToggle}
                        className="flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                    >
                        {isExpanded ? 'Tutup' : 'Detail'}
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                </td>
            </tr>
            {isExpanded && (
                <tr>
                    <td colSpan={11} className="p-0 border-b border-indigo-100 bg-indigo-50/20">
                        <div className="p-4 pl-[140px] overflow-hidden">
                            <div className="mb-3 flex items-center gap-6 text-xs text-slate-500 border-b border-indigo-100 pb-2">
                                <span className="font-bold text-indigo-900">{item.parameter} Detail Harian</span>
                                <span className="flex items-center gap-1"><Info size={12} /> Bias = QA - QC</span>
                                <span>%Diff = (Bias / QC) × 100%</span>
                            </div>

                            <div className="max-w-4xl overflow-hidden rounded-lg border border-indigo-100 bg-white">
                                <table className="w-full text-xs">
                                    <thead className="bg-indigo-50/50 text-indigo-900">
                                        <tr>
                                            <th className="px-4 py-2 text-left">Tanggal</th>
                                            <th className="px-4 py-2 text-right">QA (Lab)</th>
                                            <th className="px-4 py-2 text-right">QC (Avg)</th>
                                            <th className="px-4 py-2 text-right">Bias</th>
                                            <th className="px-4 py-2 text-right">% Diff</th>
                                            <th className="px-4 py-2 text-left">Catatan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-indigo-50">
                                        {item.rows.map((row, idx) => {
                                            // Recalculate per row as per requirement Rule
                                            // row.difference is QC - QA from service? 
                                            // Service: difference = qcValue - qaValue
                                            // Requirement: Bias = QA - QC. 
                                            // So I should inverse existing difference or recalc.

                                            // Let's recalc to be safe
                                            let dailyBias: number | null = null;
                                            let dailyPct: number | null = null;
                                            if (row.qaValue !== null && row.qcValue !== null) {
                                                dailyBias = row.qaValue - row.qcValue;
                                                if (row.qcValue !== 0) dailyPct = (dailyBias / Math.abs(row.qcValue)) * 100;
                                            }

                                            return (
                                                <tr key={idx} className="hover:bg-slate-50">
                                                    <td className="px-4 py-2 font-medium text-slate-700">
                                                        {row.date.split('-').reverse().join('/')}
                                                    </td>
                                                    <td className="px-4 py-2 text-right text-blue-600 font-medium">
                                                        {formatValue(row.qaValue)}
                                                    </td>
                                                    <td className="px-4 py-2 text-right text-emerald-600 font-medium">
                                                        {formatValue(row.qcValue)}
                                                    </td>
                                                    <td className={`px-4 py-2 text-right font-medium ${(dailyBias || 0) < 0 ? 'text-orange-600' : 'text-blue-600'}`}>
                                                        {dailyBias !== null ? (dailyBias > 0 ? '+' : '') + formatValue(dailyBias) : '-'}
                                                    </td>
                                                    <td className="px-4 py-2 text-right text-slate-500">
                                                        {dailyPct !== null ? (dailyPct > 0 ? '+' : '') + formatValue(dailyPct, 1) + '%' : '-'}
                                                    </td>
                                                    <td className="px-4 py-2 text-slate-400 italic">
                                                        {row.qaValue === null ? 'Missing QA' : row.qcValue === null ? 'Missing QC' : 'OK'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </td>
                </tr>
            )}
        </>
    );
};

export default LabComparisonReportTab;
