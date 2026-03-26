import React, { useState, useEffect, useMemo } from 'react';
import { Chart } from '../ui/Chart';
import type { EChartsOption } from 'echarts';
import { api } from '../../services/apiProvider';
import { ClinkerSampleConfig, QAFClinkerBlockData } from '../../types/qafClinker';
import { Factory, Calendar, CheckCircle, AlertTriangle, TrendingUp, Trophy, Activity, Target, Settings, Download, MoreVertical, Search, Zap, Droplets, Truck, History, Copy, Check } from 'lucide-react';
import html2canvas from 'html2canvas';

const calculateQisiScore = (qisi: number | null): number => {
    if (qisi === null) return 0;
    if (qisi >= 90) return 20;
    if (qisi <= 70) return 0;
    return (qisi - 70);
};

export const QISIDashboard: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const dashboardRef = React.useRef<HTMLDivElement>(null);

    const handleCopyToClipboard = async () => {
        if (!dashboardRef.current) return;

        try {
            setLoading(true);
            const canvas = await html2canvas(dashboardRef.current, {
                scale: 2, // Better quality
                useCORS: true,
                windowWidth: 1920, // Verify desktop width render
                backgroundColor: '#f0f4f8'
            });

            canvas.toBlob(async (blob) => {
                if (!blob) return;
                try {
                    await navigator.clipboard.write([
                        new ClipboardItem({ 'image/png': blob })
                    ]);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                } catch (err) {
                    console.error('Failed to copy to clipboard:', err);
                    alert('Failed to copy image. Please try again or check browser permissions.');
                }
            });
        } catch (err) {
            console.error('Error capturing dashboard:', err);
        } finally {
            setLoading(false);
        }
    };

    // Tab State
    const [qisiTab, setQisiTab] = useState<'overview' | 'qaf-clinker'>('overview');

    // Date Selection
    const currentDate = new Date();
    const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
    // Default to current month for dashboard
    const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);

    // Data State
    const [clinkerSamples, setClinkerSamples] = useState<ClinkerSampleConfig[]>([]);
    const [allData, setAllData] = useState<QAFClinkerBlockData[]>([]);

    // Derived State
    const [t4Data, setT4Data] = useState<QAFClinkerBlockData | null>(null);
    const [t5Data, setT5Data] = useState<QAFClinkerBlockData | null>(null);
    const [selectedSampleId, setSelectedSampleId] = useState<string>(''); // For QAF Tab dropdown

    const months = [
        { value: 1, label: 'Jan' },
        { value: 2, label: 'Feb' },
        { value: 3, label: 'Mar' },
        { value: 4, label: 'Apr' },
        { value: 5, label: 'May' },
        { value: 6, label: 'Jun' },
        { value: 7, label: 'Jul' },
        { value: 8, label: 'Aug' },
        { value: 9, label: 'Sep' },
        { value: 10, label: 'Oct' },
        { value: 11, label: 'Nov' },
        { value: 12, label: 'Dec' }
    ];

    const monthLabel = `${months[selectedMonth - 1].label}-${selectedYear}`;

    useEffect(() => {
        fetchData();
    }, [selectedYear, selectedMonth]);

    const fetchData = async () => {
        setLoading(true);
        try {
            // 1. Get Samples
            const samples = await api.qafClinker.getClinkerSamples();
            setClinkerSamples(samples);

            if (samples.length > 0) {
                // Default selection for QAF Tab
                if (!selectedSampleId) {
                    // Try to find T4 or use first
                    const t4 = samples.find(s => s.sampleName.includes('4') || s.sampleName.includes('IV'));
                    setSelectedSampleId(t4 ? t4.sampleId : samples[0].sampleId);
                }

                // 2. Fetch Data for ALL samples (needed for overview and quick switching)
                const data = await api.qafClinker.getQAFClinkerData(samples, selectedYear, selectedMonth);
                setAllData(data);

                // 3. Set T4/T5 helpers for Overview
                const t4Sample = samples.find(s => s.sampleName.includes('4') || s.sampleName.includes('IV'));
                const t5Sample = samples.find(s => s.sampleName.includes('5') || s.sampleName.includes('V'));

                if (t4Sample) setT4Data(data.find(d => d.sampleId === t4Sample.sampleId) || null);
                if (t5Sample) setT5Data(data.find(d => d.sampleId === t5Sample.sampleId) || null);

            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    // --- Overview Logic ---
    const overallQisi = useMemo(() => {
        let sum = 0, count = 0;
        if (t4Data?.statistics.average.qisi) { sum += t4Data.statistics.average.qisi; count++; }
        if (t5Data?.statistics.average.qisi) { sum += t5Data.statistics.average.qisi; count++; }
        return count > 0 ? sum / count : 0;
    }, [t4Data, t5Data]);

    const overallRating = useMemo(() => calculateQisiScore(overallQisi), [overallQisi]);


    // --- QAF Tab Logic ---
    const selectedSampleData = useMemo(() =>
        allData.find(d => d.sampleId === selectedSampleId) || null
        , [allData, selectedSampleId]);

    // Helpers for QAF Charts
    const getDaysLabels = () => {
        if (!selectedSampleData) return [];
        return selectedSampleData.days.map(d => String(d.day));
    };

    // Chart: C3S (Bar)
    const c3sChartOption = useMemo<EChartsOption>(() => ({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(15, 23, 42, 0.9)', textStyle: { color: '#f8fafc' }, borderWidth: 0 },
        grid: { top: 20, right: 10, bottom: 20, left: 40 },
        xAxis: { type: 'category', data: getDaysLabels(), axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }, axisLabel: { color: '#94a3b8' } },
        series: [{
            name: 'QAF C3S %',
            type: 'bar',
            data: selectedSampleData?.days.map(d => d.qafC3S || 0) || [],
            itemStyle: {
                color: {
                    type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                    colorStops: [{ offset: 0, color: '#10b981' }, { offset: 1, color: '#059669' }]
                },
                borderRadius: [4, 4, 0, 0]
            }
        }]
    }), [selectedSampleData]);

    // Chart: FCaO (Bar)
    const fcaoChartOption = useMemo<EChartsOption>(() => ({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(15, 23, 42, 0.9)', textStyle: { color: '#f8fafc' }, borderWidth: 0 },
        grid: { top: 20, right: 10, bottom: 20, left: 40 },
        xAxis: { type: 'category', data: getDaysLabels(), axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }, axisLabel: { color: '#94a3b8' } },
        series: [{
            name: 'QAF FCaO %',
            type: 'bar',
            data: selectedSampleData?.days.map(d => d.qafFCaO || 0) || [],
            itemStyle: {
                color: {
                    type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                    colorStops: [{ offset: 0, color: '#3b82f6' }, { offset: 1, color: '#2563eb' }]
                },
                borderRadius: [4, 4, 0, 0]
            }
        }]
    }), [selectedSampleData]);

    // Chart: Export (Bar)
    const exportChartOption = useMemo<EChartsOption>(() => ({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(15, 23, 42, 0.9)', textStyle: { color: '#f8fafc' }, borderWidth: 0 },
        grid: { top: 20, right: 10, bottom: 20, left: 40 },
        xAxis: { type: 'category', data: getDaysLabels(), axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
        yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } }, axisLabel: { color: '#94a3b8' } },
        series: [{
            name: 'QAF Export %',
            type: 'bar',
            data: selectedSampleData?.days.map(d => d.export || 0) || [],
            itemStyle: {
                color: {
                    type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
                    colorStops: [{ offset: 0, color: '#8b5cf6' }, { offset: 1, color: '#7c3aed' }]
                },
                borderRadius: [4, 4, 0, 0]
            }
        }]
    }), [selectedSampleData]);

    // Yesterday's Snapshot
    const snapshotData = useMemo(() => {
        if (!selectedSampleData || selectedSampleData.days.length === 0) return null;
        // Find last day with data
        const sortedDays = [...selectedSampleData.days].sort((a, b) => b.day - a.day);
        const lastDay = sortedDays.find(d => d.qisi !== null || d.sig !== null); // simplistic check
        return lastDay || sortedDays[0];
    }, [selectedSampleData]);


    const QAFClinkerTab = () => (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* QAF Export */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <Zap className="text-pink-500" size={96} />
                    </div>
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">QAF Export</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{selectedSampleData?.statistics.average.export?.toFixed(1) ?? 0}%</span>
                            <span className="mb-1 flex items-center text-sm font-medium text-pink-500 dark:text-pink-400 bg-pink-50 dark:bg-pink-900/20 px-2 py-0.5 rounded-full transition-colors">
                                <TrendingUp size={14} className="mr-1" /> Avg
                            </span>
                        </div>
                        <div className="mt-3 w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden transition-colors">
                            <div className="bg-pink-500 h-full rounded-full" style={{ width: `${selectedSampleData?.statistics.average.export ?? 0}%` }}></div>
                        </div>
                    </div>
                </div>

                {/* Overall QISI */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <Target className="text-blue-500" size={96} />
                    </div>
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Overall QISI</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{selectedSampleData?.statistics.average.qisi?.toFixed(1) ?? 0}%</span>
                            <span className="mb-1 flex items-center text-sm font-medium text-blue-500 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-full transition-colors">
                                Target: 85%
                            </span>
                        </div>
                        <div className="mt-3 w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden transition-colors">
                            <div className="bg-blue-500 h-full rounded-full" style={{ width: `${selectedSampleData?.statistics.average.qisi ?? 0}%` }}></div>
                        </div>
                    </div>
                </div>

                {/* QISI Rating */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="absolute right-0 top-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <Trophy className="text-amber-500" size={96} />
                    </div>
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">QISI Rating</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">
                                {Math.round(calculateQisiScore(selectedSampleData?.statistics.average.qisi ?? null))}
                            </span>
                            <span className="mb-1 flex items-center text-sm font-medium text-amber-500 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full transition-colors">
                                <Activity size={14} className="mr-1" /> Score
                            </span>
                        </div>
                        <div className="flex gap-1 mt-3">
                            {[...Array(4)].map((_, i) => (
                                <div key={i} className={`h-1.5 w-full rounded-full transition-colors ${i < (calculateQisiScore(selectedSampleData?.statistics.average.qisi ?? 0) / 5) ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-800'}`}></div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* QAF C3S */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[320px] transition-colors">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-3 transition-colors">
                            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-500 dark:text-emerald-400 transition-colors">
                                <Activity size={20} />
                            </div>
                            QAF C3S CL Analysis
                        </h2>
                    </div>
                    <div className="flex-grow w-full relative">
                        <Chart option={c3sChartOption} height="100%" />
                    </div>
                </div>

                {/* QAF FCaO */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[320px] transition-colors">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-3 transition-colors">
                            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-500 dark:text-blue-400 transition-colors">
                                <Droplets size={20} />
                            </div>
                            QAF FCaO CL Analysis
                        </h2>
                    </div>
                    <div className="flex-grow w-full relative">
                        <Chart option={fcaoChartOption} height="100%" />
                    </div>
                </div>

                {/* QAF Export Analysis - Full Width */}
                <div className="xl:col-span-2 bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[350px] transition-colors">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-3 transition-colors">
                            <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-900/20 text-purple-500 dark:text-purple-400 transition-colors">
                                <Truck size={20} />
                            </div>
                            QAF CL Export Analysis
                        </h2>
                        <div className="flex gap-2">
                            <div className="hidden sm:flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 transition-colors">
                                <button className="px-3 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-700 shadow-sm text-slate-800 dark:text-slate-100 transition-colors">All</button>
                                <button className="px-3 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors">Target</button>
                            </div>
                        </div>
                    </div>
                    <div className="flex-grow w-full relative">
                        <Chart option={exportChartOption} height="100%" />
                    </div>
                </div>


            </div>

            {/* Yesterday's Snapshot */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-colors">
                <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/30 transition-colors">
                    <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 transition-colors">
                        <History className="text-indigo-500 dark:text-indigo-400" />
                        Yesterday's Snapshot
                    </h3>
                    <span className="text-xs font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider transition-colors">Data from Day {snapshotData?.day}</span>
                </div>
                <div className="p-6">
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">QAF C3S</p>
                            <p className="text-xl font-bold text-emerald-500 dark:text-emerald-400 transition-colors">{snapshotData?.qafC3S?.toFixed(1) ?? '-'}%</p>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">QAF FCaO</p>
                            <p className="text-xl font-bold text-blue-500 dark:text-blue-400 transition-colors">{snapshotData?.qafFCaO?.toFixed(2) ?? '-'}%</p>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-purple-300 dark:hover:border-purple-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">QAF Export</p>
                            <p className="text-xl font-bold text-purple-500 dark:text-purple-400 transition-colors">{snapshotData?.export?.toFixed(1) ?? '-'}%</p>
                        </div>
                        <div className="hidden lg:block w-px bg-slate-200 dark:bg-slate-800 h-full mx-auto transition-colors"></div>
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Mutu C3S</p>
                            <p className="text-xl font-bold text-slate-700 dark:text-slate-300 transition-colors">{snapshotData?.avgC3S?.toFixed(2) ?? '-'}</p>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Mutu FCaO</p>
                            <p className="text-xl font-bold text-slate-700 dark:text-slate-300 transition-colors">{snapshotData?.avgFCaO?.toFixed(2) ?? '-'}</p>
                        </div>
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 transition-colors">
                            <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Mutu LSF</p>
                            <p className="text-xl font-bold text-slate-700 dark:text-slate-300 transition-colors">{snapshotData?.avgLSF?.toFixed(2) ?? '-'}</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );

    // --- Overview Render Logic (Reused from previous step mostly) ---
    // (I will keep the Overview simple as implemented before, but now inside a sub-render function if needed, 
    // or just conditionally render)
    const OverviewTab = () => ( /* ... code from previous step refactored ... */
        <div className="space-y-8 animate-in fade-in duration-300">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
                    {/* Overall QISI */}
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between transition-colors">
                        <div>
                            <p className="text-sm font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 transition-colors">Overall QISI</p>
                            <div className="flex items-center gap-2">
                                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{overallQisi.toFixed(1)}%</span>
                                <Target className="text-pink-500 animate-pulse" size={24} />
                            </div>
                        </div>
                        <Activity className="hidden sm:flex text-slate-200 dark:text-slate-800 transition-colors" size={64} />
                    </div>

                    {/* QISI Rating */}
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between transition-colors">
                        <div>
                            <p className="text-sm font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 transition-colors">QISI Rating</p>
                            <div className="flex items-center gap-2">
                                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{Math.round(overallRating)}</span>
                                <Trophy className="text-amber-500" size={24} />
                            </div>
                        </div>
                        <TrendingUp className="hidden sm:flex text-slate-200 dark:text-slate-800 transition-colors" size={64} />
                    </div>

                    {/* SIG Metric */}
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between col-span-1 sm:col-span-2 lg:col-span-1 transition-colors">
                        <div>
                            <p className="text-sm font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 transition-colors">SIG Metric</p>
                            <div className="flex items-center gap-2">
                                <span className="text-3xl font-bold text-slate-900 dark:text-slate-100 transition-colors">Active</span>
                                <CheckCircle className="text-emerald-500" size={24} />
                            </div>
                        </div>
                        <div className="hidden sm:flex text-5xl font-black tracking-tighter text-slate-200 dark:text-slate-800 transition-colors">SIG</div>
                    </div>
                </div>
            </div>

            {/* Analysis Grids */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* T4 Analysis */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[500px] transition-colors">
                    <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-6 flex items-center gap-2 transition-colors">
                        <span className="w-2.5 h-6 bg-blue-500 dark:bg-blue-600 rounded-full"></span>
                        {t4Data?.sampleName || "QISI T4 Analysis"}
                    </h2>
                    <div className="flex-grow relative w-full">
                        {t4Data ? (
                            <Chart
                                option={{
                                    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15, 23, 42, 0.9)', textStyle: { color: '#f8fafc' }, borderWidth: 0 },
                                    grid: { top: 30, right: 30, bottom: 30, left: 30, containLabel: true },
                                    xAxis: { type: 'category', data: Array.from({ length: 31 }, (_, i) => String(i + 1)), axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
                                    yAxis: [
                                        { type: 'value', max: 100, axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } } },
                                        { type: 'value', max: 30, position: 'right', axisLabel: { color: '#94a3b8' }, splitLine: { show: false } }
                                    ],
                                    series: [
                                        {
                                            name: 'QISI',
                                            type: 'bar',
                                            data: t4Data.days.map(d => d.qisi),
                                            itemStyle: { color: '#3b82f6', borderRadius: [4, 4, 0, 0] },
                                            yAxisIndex: 0
                                        },
                                        {
                                            name: 'Rating',
                                            type: 'line',
                                            data: t4Data.days.map(d => calculateQisiScore(d.qisi)),
                                            itemStyle: { color: '#10b981' },
                                            lineStyle: { color: '#10b981', width: 2 },
                                            symbolSize: 6,
                                            yAxisIndex: 1
                                        }
                                    ]
                                }}
                                height="100%"
                            />
                        ) : <div className="text-center text-slate-400 dark:text-slate-600 mt-20 transition-colors">No Data</div>}
                    </div>
                </div>

                {/* T5 Analysis */}
                <div className="bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[500px] transition-colors">
                    <h2 className="text-xl font-semibold text-slate-800 dark:text-slate-100 mb-6 flex items-center gap-2 transition-colors">
                        <span className="w-2.5 h-6 bg-purple-500 dark:bg-purple-600 rounded-full"></span>
                        {t5Data?.sampleName || "QISI T5 Analysis"}
                    </h2>
                    <div className="flex-grow relative w-full">
                        {t5Data ? (
                            <Chart
                                option={{
                                    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15, 23, 42, 0.9)', textStyle: { color: '#f8fafc' }, borderWidth: 0 },
                                    grid: { top: 30, right: 30, bottom: 30, left: 30, containLabel: true },
                                    xAxis: { type: 'category', data: Array.from({ length: 31 }, (_, i) => String(i + 1)), axisLabel: { color: '#94a3b8' }, axisLine: { lineStyle: { color: '#e2e8f0' } } },
                                    yAxis: [
                                        { type: 'value', max: 100, axisLabel: { color: '#94a3b8' }, splitLine: { lineStyle: { color: 'rgba(0,0,0,0.05)' } } },
                                        { type: 'value', max: 30, position: 'right', axisLabel: { color: '#94a3b8' }, splitLine: { show: false } }
                                    ],
                                    series: [
                                        {
                                            name: 'QISI',
                                            type: 'bar',
                                            data: t5Data.days.map(d => d.qisi),
                                            itemStyle: { color: '#8b5cf6', borderRadius: [4, 4, 0, 0] },
                                            yAxisIndex: 0
                                        },
                                        {
                                            name: 'Rating',
                                            type: 'line',
                                            data: t5Data.days.map(d => calculateQisiScore(d.qisi)),
                                            itemStyle: { color: '#10b981' },
                                            lineStyle: { color: '#10b981', width: 2 },
                                            symbolSize: 6,
                                            yAxisIndex: 1
                                        }
                                    ]
                                }}
                                height="100%"
                            />
                        ) : <div className="text-center text-slate-400 mt-20">No Data</div>}
                    </div>
                </div>
            </div>
        </div>
    );

    return (
        <div ref={dashboardRef} className="flex-1 min-h-0 h-full bg-[#f0f4f8] dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans p-6 overflow-y-auto transition-colors">
            {/* Header */}
            <header className="max-w-7xl mx-auto mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/20 flex items-center justify-center border border-red-200 dark:border-red-900/30 flex-shrink-0 shadow-sm transition-colors">
                        <Factory className="text-red-600 dark:text-red-400" size={24} />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 transition-colors">QISI ST Dashboard</h1>
                        <div className="flex items-center gap-2 mt-1 text-slate-600 dark:text-slate-400 transition-colors">
                            <Calendar size={16} />
                            <span className="text-base font-medium">{monthLabel}</span>
                            {qisiTab === 'qaf-clinker' && (
                                <span className="text-slate-400 dark:text-slate-500 transition-colors">• {selectedSampleData?.sampleName || 'Select Sample'}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {/* Month Selector */}
                    <div className="flex bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 p-1 transition-colors">
                        <select
                            value={selectedMonth}
                            onChange={e => setSelectedMonth(Number(e.target.value))}
                            className="bg-transparent text-sm font-medium outline-none px-2 py-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                            {months.map(m => <option key={m.value} value={m.value} className="dark:bg-slate-800">{m.label}</option>)}
                        </select>
                    </div>

                    {/* Settings / User */}
                    <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold border border-blue-200 dark:border-blue-900/50 transition-colors">
                        JS
                    </div>
                </div>
            </header>

            {/* Floating Copy Button */}
            <button
                onClick={handleCopyToClipboard}
                disabled={loading}
                className="fixed bottom-8 right-8 z-50 h-14 pl-4 pr-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl flex items-center gap-3 text-slate-700 dark:text-slate-200 font-bold hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-2xl transition-all disabled:opacity-50 transform hover:-translate-y-1"
                title="Copy as Image (16:9 Slide Ready)"
            >
                <div className={`p-2 rounded-full transition-colors ${copied ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'}`}>
                    {copied ? <Check size={20} /> : <Copy size={20} />}
                </div>
                <span className="text-base">{copied ? 'Copied!' : 'Copy Report'}</span>
            </button>

            {/* Navigation Tabs */}
            <div className="max-w-7xl mx-auto mb-6">
                <div className="flex items-center gap-1 bg-white/50 dark:bg-slate-900/50 p-1 rounded-xl w-fit border border-slate-200/50 dark:border-slate-800/50 backdrop-blur-sm transition-colors">
                    <button
                        onClick={() => setQisiTab('overview')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${qisiTab === 'overview' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                    >
                        Overview
                    </button>
                    <button
                        onClick={() => setQisiTab('qaf-clinker')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${qisiTab === 'qaf-clinker' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                    >
                        QAF Clinker
                    </button>
                </div>
            </div>

            {/* Content Area */}
            <main className="max-w-7xl mx-auto">
                {qisiTab === 'overview' && <OverviewTab />}
                {qisiTab === 'qaf-clinker' && (
                    <div className="space-y-6">
                        {/* Filters specific to QAF Tab */}
                        <div className="flex justify-end mb-4">
                            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 rounded-lg px-3 py-2 shadow-sm border border-slate-200 dark:border-slate-800 transition-colors">
                                <Search size={16} className="text-slate-400 dark:text-slate-500 transition-colors" />
                                <select
                                    value={selectedSampleId}
                                    onChange={(e) => setSelectedSampleId(e.target.value)}
                                    className="bg-transparent outline-none text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer min-w-[150px]"
                                >
                                    {clinkerSamples.map(s => (
                                        <option key={s.sampleId} value={s.sampleId} className="dark:bg-slate-800">{s.sampleName}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <QAFClinkerTab />
                    </div>
                )}
            </main>

            <footer className="max-w-7xl mx-auto mt-12 mb-6 text-center text-slate-400 dark:text-slate-600 text-sm transition-colors">
                <p>© 2026 Semen Tonasa - QISI Internal Dashboard</p>
            </footer>
        </div>
    );
};
