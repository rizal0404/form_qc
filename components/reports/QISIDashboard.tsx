import React, { useState, useEffect, useMemo } from 'react';
import { Chart } from '../ui/Chart';
import type { EChartsOption } from 'echarts';
import { api } from '../../services/apiProvider';
import { ClinkerSampleConfig, QAFClinkerBlockData } from '../../types/qafClinker';
import { Factory, Calendar, CheckCircle, AlertTriangle, TrendingUp, Trophy, Activity, Target, Settings, Download, MoreVertical, Search, Zap, Droplets, Truck, History, Copy, Check } from 'lucide-react';
import html2canvas from 'html2canvas';
import { useTheme } from '../ThemeProvider';

const calculateQisiScore = (qisi: number | null | undefined): number | null => {
    if (qisi === null || qisi === undefined) return null;
    const val = qisi > 1 ? qisi : qisi * 100;
    if (val >= 90) return 20;
    if (val <= 70) return 0;
    // Excel formula: =IF(QISI>=90%,20,IF(QISI<=70%,0,(QISI-70%)/20%*20))
    return Number(((val - 70) / 20 * 20).toFixed(1));
};

export const QISIDashboard: React.FC<{ hideTitle?: boolean }> = ({ hideTitle = false }) => {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme === 'dark';
    const chartInk = dark ? '#f4f0e8' : '#202020';
    const chartMuted = dark ? '#c5bdb0' : '#4d4d4d';
    const chartLine = dark ? '#463f36' : '#e8e8e8';
    const chartAccent = dark ? '#ff9b75' : '#ae3c10';
    const chartBrass = dark ? '#d5b375' : '#816729';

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
                backgroundColor: '#f0f4f8',
                onclone: clonedDocument => {
                    clonedDocument.querySelector('[data-qisi-export-title]')?.removeAttribute('hidden');
                }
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



    // --- QAF Tab Logic ---
    const selectedSampleData = useMemo(() =>
        allData.find(d => d.sampleId === selectedSampleId) || null
        , [allData, selectedSampleId]);

    const qafCharts = useMemo<EChartsOption[]>(() => ([
        { name: 'QAF C3S %', key: 'qafC3S', color: chartInk },
        { name: 'QAF FCaO %', key: 'qafFCaO', color: chartAccent },
        { name: 'QAF Export %', key: 'export', color: chartBrass },
    ] as const).map(({ name, key, color }) => ({
        backgroundColor: 'transparent',
        tooltip: { trigger: 'axis', confine: true },
        grid: { top: 20, right: 12, bottom: 24, left: 42 },
        xAxis: { type: 'category', data: selectedSampleData?.days.map(day => String(day.day)) ?? [],
            axisLabel: { color: chartMuted, hideOverlap: true }, axisLine: { lineStyle: { color: chartLine } } },
        yAxis: { type: 'value', axisLabel: { color: chartMuted, formatter: '{value}%' }, splitLine: { lineStyle: { color: chartLine } } },
        series: [{ name, type: 'bar', data: selectedSampleData?.days.map(day => day[key] ?? 0) ?? [], itemStyle: { color } }],
    })), [selectedSampleData, chartInk, chartAccent, chartBrass, chartMuted, chartLine]);
    const [c3sChartOption, fcaoChartOption, exportChartOption] = qafCharts;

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
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">QAF Export</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{selectedSampleData?.statistics.average.export?.toFixed(1) ?? 0}%</span>
                            <span className="qc-qisi-badge mb-1 flex items-center text-sm font-medium text-pink-500 dark:text-pink-400 bg-pink-50 dark:bg-pink-900/20 px-2 py-0.5 rounded-full transition-colors">
                                <TrendingUp size={14} className="mr-1" /> Avg
                            </span>
                        </div>
                        <div className="mt-3 w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden transition-colors">
                            <div className="qc-qisi-meter h-full rounded-full" style={{ width: `${selectedSampleData?.statistics.average.export ?? 0}%` }}></div>
                        </div>
                    </div>
                </div>

                {/* Overall QISI */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Overall QISI</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">{selectedSampleData?.statistics.average.qisi?.toFixed(1) ?? 0}%</span>
                            <span className="qc-qisi-badge mb-1 flex items-center text-sm font-medium text-blue-500 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-full transition-colors">
                                Target: 85%
                            </span>
                        </div>
                        <div className="mt-3 w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden transition-colors">
                            <div className="qc-qisi-meter h-full rounded-full" style={{ width: `${selectedSampleData?.statistics.average.qisi ?? 0}%` }}></div>
                        </div>
                    </div>
                </div>

                {/* QISI Rating */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 relative overflow-hidden group transition-colors">
                    <div className="relative z-10">
                        <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">QISI Rating</p>
                        <div className="flex items-end gap-3">
                            <span className="text-4xl font-bold text-slate-900 dark:text-slate-100 transition-colors">
                                {Math.round(calculateQisiScore(selectedSampleData?.statistics.average.qisi ?? null))}
                            </span>
                            <span className="qc-qisi-badge mb-1 flex items-center text-sm font-medium text-amber-500 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full transition-colors">
                                <Activity size={14} className="mr-1" /> Score
                            </span>
                        </div>
                        <div className="flex gap-1 mt-3">
                            {[...Array(4)].map((_, i) => (
                                <div key={i} className={`h-1.5 w-full rounded-full transition-colors ${i < (calculateQisiScore(selectedSampleData?.statistics.average.qisi ?? 0) / 5) ? 'qc-qisi-meter' : 'bg-slate-200 dark:bg-slate-800'}`}></div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {/* QAF C3S */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[320px] transition-colors">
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
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[320px] transition-colors">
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

    // --- Overview Logic ---
    const t4Qisi = useMemo(() => t4Data?.statistics.average.qisi ?? null, [t4Data, dark]);
    const t4Rating = useMemo(() => calculateQisiScore(t4Qisi), [t4Qisi]);

    const t5Qisi = useMemo(() => t5Data?.statistics.average.qisi ?? null, [t5Data, dark]);
    const t5Rating = useMemo(() => calculateQisiScore(t5Qisi), [t5Qisi]);

    const overallQisi = useMemo(() => {
        let sum = 0, count = 0;
        if (t4Qisi !== null) { sum += t4Qisi; count++; }
        if (t5Qisi !== null) { sum += t5Qisi; count++; }
        return count > 0 ? sum / count : 0;
    }, [t4Qisi, t5Qisi]);

    const overallRating = useMemo(() => calculateQisiScore(overallQisi) ?? 0, [overallQisi]);

    // Breakdown Stats for Days
    const t4DaysWithData = useMemo(() => t4Data?.days.filter(d => d.qisi !== null && d.qisi !== undefined) ?? [], [t4Data, dark]);
    const t4LowDays = useMemo(() => t4DaysWithData.filter(d => d.qisi! < 90), [t4DaysWithData]);
    const t4OkDaysCount = t4DaysWithData.length - t4LowDays.length;

    const t5DaysWithData = useMemo(() => t5Data?.days.filter(d => d.qisi !== null && d.qisi !== undefined) ?? [], [t5Data, dark]);
    const t5LowDays = useMemo(() => t5DaysWithData.filter(d => d.qisi! < 90), [t5DaysWithData]);
    const t5OkDaysCount = t5DaysWithData.length - t5LowDays.length;

    const totalPlantDays = t4DaysWithData.length + t5DaysWithData.length;
    const totalOkPlantDays = t4OkDaysCount + t5OkDaysCount;
    const totalLowPlantDays = t4LowDays.length + t5LowDays.length;

    // Helper for Overview Charts
    const buildOverviewChartOption = (
        plantData: QAFClinkerBlockData | null,
        plantName: string
    ): EChartsOption => {
        if (!plantData || !plantData.days || plantData.days.length === 0) {
            return {};
        }

        const dayLabels = plantData.days.map(d => String(d.day));

        const qisiSeriesData = plantData.days.map(d => {
            const val = d.qisi;
            if (val === null || val === undefined) return null;

            const color = val <= 70 ? (dark ? '#fb7185' : '#be123c') : val < 90 ? chartBrass : chartInk;
            return { value: val, itemStyle: { color } };
        });

        const ratingSeriesData = plantData.days.map(d => {
            const qisiVal = d.qisi;
            if (qisiVal === null || qisiVal === undefined) return null;
            const ratingVal = calculateQisiScore(qisiVal);
            if (ratingVal === null) return null;

            let pointColor = '#10b981'; // Target Ok (Score 20) -> Green
            let borderColor = '#ffffff';
            let symbolSize = 6;

            if (qisiVal <= 70) {
                pointColor = '#e11d48'; // Score 0 -> Merah Muda / Soft Red
                borderColor = '#fecdd3';
                symbolSize = 9;
            } else if (qisiVal < 90) {
                pointColor = '#d97706'; // 0 < Score < 20 -> Kuning / Amber
                borderColor = '#fef08a';
                symbolSize = 8;
            }

            return {
                value: ratingVal,
                symbol: 'circle',
                symbolSize,
                itemStyle: {
                    color: pointColor,
                    borderColor,
                    borderWidth: ratingVal < 20 ? 2 : 1
                }
            };
        });

        return {
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis', confine: true,
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderColor: '#334155',
                borderWidth: 1,
                textStyle: { color: '#f8fafc', fontSize: 12 },
                padding: [10, 14],
                formatter: (params: any) => {
                    if (!Array.isArray(params) || params.length === 0) return '';
                    const dayIndex = params[0].dataIndex;
                    const dayObj = plantData.days[dayIndex];
                    const dayNum = dayObj ? dayObj.day : params[0].name;
                    const qisiVal = dayObj?.qisi;
                    const ratingVal = calculateQisiScore(qisiVal);

                    let statusBadge = `<span style="color: #10b981; font-weight: 600;">✓ TARGET OK (20 pts)</span>`;
                    if (qisiVal !== null && qisiVal !== undefined) {
                        if (qisiVal <= 70) {
                            statusBadge = `<span style="color: #fb7185; font-weight: 600;">🚨 CRITICAL (&le;70% / 0 pts)</span>`;
                        } else if (qisiVal < 90) {
                            statusBadge = `<span style="color: #f59e0b; font-weight: 600;">⚠️ WARNING (${ratingVal} pts)</span>`;
                        }
                    }

                    let html = `<div style="font-weight: bold; margin-bottom: 6px; border-bottom: 1px solid #334155; padding-bottom: 4px; display: flex; justify-content: space-between; gap: 12px;">
                        <span>Day ${dayNum} (${plantName})</span>
                        ${statusBadge}
                    </div>`;

                    if (qisiVal !== null && qisiVal !== undefined) {
                        const valColor = qisiVal <= 70 ? '#fb7185' : qisiVal < 90 ? '#f59e0b' : '#60a5fa';
                        html += `<div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 4px;">
                            <span style="color: #94a3b8;">Nilai QISI:</span>
                            <strong style="color: ${valColor}; font-size: 14px;">${qisiVal.toFixed(1)}%</strong>
                        </div>`;
                    } else {
                        html += `<div style="color: #64748b; font-style: italic;">Data QISI: Tidak Ada</div>`;
                    }

                    if (ratingVal !== null && ratingVal !== undefined) {
                        const scoreColor = ratingVal === 0 ? '#fb7185' : ratingVal < 20 ? '#f59e0b' : '#34d399';
                        html += `<div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 4px;">
                            <span style="color: #94a3b8;">QISI Rating:</span>
                            <strong style="color: ${scoreColor}; font-size: 14px;">${ratingVal} / 20</strong>
                        </div>`;
                    }

                    return html;
                }
            },
            grid: { top: 40, right: 45, bottom: 25, left: 45, containLabel: true },
            xAxis: {
                type: 'category',
                data: dayLabels,
                axisLabel: { color: chartMuted, fontSize: 11 },
                axisLine: { lineStyle: { color: chartLine } }
            },
            yAxis: [
                {
                    type: 'value',
                    name: 'QISI (%)',
                    min: 0,
                    max: 100,
                    nameTextStyle: { color: chartMuted, fontSize: 11 },
                    axisLabel: { color: chartMuted, fontSize: 11, formatter: '{value}%' },
                    splitLine: { lineStyle: { color: chartLine } }
                },
                {
                    type: 'value',
                    name: 'Rating Score',
                    min: 0,
                    max: 30,
                    position: 'right',
                    nameTextStyle: { color: chartMuted, fontSize: 11 },
                    axisLabel: { color: chartMuted, fontSize: 11 },
                    splitLine: { show: false }
                }
            ],
            series: [
                {
                    name: 'QISI',
                    type: 'bar',
                    data: qisiSeriesData,
                    yAxisIndex: 0,
                    barMaxWidth: 18,
                    markLine: {
                        symbol: 'none',
                        silent: true,
                        data: [
                            {
                                yAxis: 90,
                                lineStyle: { color: '#ef4444', type: 'dashed', width: 1.5 },
                                label: {
                                    show: true,
                                    position: 'insideStartTop',
                                    formatter: 'Target QISI 90%',
                                    color: '#ef4444',
                                    fontSize: 10,
                                    fontWeight: 'bold'
                                }
                            },
                            {
                                yAxis: 70,
                                lineStyle: { color: '#dc2626', type: 'dotted', width: 1.5 },
                                label: {
                                    show: true,
                                    position: 'insideStartBottom',
                                    formatter: 'Min QISI 70%',
                                    color: '#dc2626',
                                    fontSize: 10,
                                    fontWeight: 'bold'
                                }
                            }
                        ]
                    }
                },
                {
                    name: 'Rating',
                    type: 'line',
                    data: ratingSeriesData,
                    yAxisIndex: 1,
                    lineStyle: { color: chartAccent, width: 2 },
                    markLine: {
                        symbol: 'none',
                        silent: true,
                        data: [
                            {
                                yAxis: 20,
                                lineStyle: { color: '#10b981', type: 'dotted', width: 1.5 },
                                label: {
                                    show: true,
                                    position: 'insideEndTop',
                                    formatter: 'Target Rating 20',
                                    color: '#059669',
                                    fontSize: 10,
                                    fontWeight: 'bold'
                                }
                            }
                        ]
                    }
                }
            ]
        };
    };

    const t4ChartOption = useMemo(() => buildOverviewChartOption(t4Data, 'Tonasa 4'), [t4Data, dark]);

    const t5ChartOption = useMemo(() => buildOverviewChartOption(t5Data, 'Tonasa 5'), [t5Data, dark]);


    // --- Overview Render Component ---
    const OverviewTab = () => (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* KPI Breakdown Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">

                {/* Card 1: Overall QISI Summary */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between transition-colors relative overflow-hidden group">
                    <div className="flex items-start justify-between">
                        <div>
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Overall QISI Index</span>
                            <div className="flex items-baseline gap-2 mt-1">
                                <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                                    {overallQisi > 0 ? `${overallQisi.toFixed(1)}%` : '-'}
                                </span>
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${overallQisi >= 90 ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400' : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400'}`}>
                                    {overallQisi >= 90 ? 'Target Achieved' : 'Below Target'}
                                </span>
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-gradient-to-br from-pink-500/10 to-rose-500/10 text-pink-600 dark:text-pink-400">
                            <Target size={24} />
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Trophy size={14} className="text-amber-500" /> QISI Rating:
                        </span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                            {Math.round(overallRating)} / 20 pts
                        </span>
                    </div>

                    <div className="mt-2 w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ${overallQisi >= 90 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${Math.min(overallQisi, 100)}%` }}
                        ></div>
                    </div>
                </div>

                {/* Card 2: Tonasa 4 Breakdown */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between transition-colors relative overflow-hidden group">
                    <div className="flex items-start justify-between">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Tonasa 4 (CL 4)</span>
                            </div>
                            <div className="flex items-baseline gap-2 mt-1">
                                <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                                    {t4Qisi !== null ? `${t4Qisi.toFixed(1)}%` : '-'}
                                </span>
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${t4Qisi !== null && t4Qisi >= 90 ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400' : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400'}`}>
                                    {t4Qisi !== null && t4Qisi >= 90 ? 'Good' : 'Needs Attn'}
                                </span>
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400">
                            <Factory size={24} />
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Rating: <strong className="text-slate-800 dark:text-slate-200">{t4Rating !== null ? Math.round(t4Rating) : '-'} / 20</strong></span>
                        {t4LowDays.length > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold bg-rose-50 dark:bg-rose-900/30 px-1.5 py-0.5 rounded">
                                {t4LowDays.length}d &lt; 90%
                            </span>
                        ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">100% Target Pass</span>
                        )}
                    </div>

                    <div className="mt-2 w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ${t4Qisi !== null && t4Qisi >= 90 ? 'bg-blue-500' : 'bg-amber-500'}`}
                            style={{ width: `${Math.min(t4Qisi ?? 0, 100)}%` }}
                        ></div>
                    </div>
                </div>

                {/* Card 3: Tonasa 5 Breakdown */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between transition-colors relative overflow-hidden group">
                    <div className="flex items-start justify-between">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                                <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Tonasa 5 (CL 5)</span>
                            </div>
                            <div className="flex items-baseline gap-2 mt-1">
                                <span className="text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                                    {t5Qisi !== null ? `${t5Qisi.toFixed(1)}%` : '-'}
                                </span>
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${t5Qisi !== null && t5Qisi >= 90 ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400' : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400'}`}>
                                    {t5Qisi !== null && t5Qisi >= 90 ? 'Good' : 'Needs Attn'}
                                </span>
                            </div>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400">
                            <Factory size={24} />
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Rating: <strong className="text-slate-800 dark:text-slate-200">{t5Rating !== null ? Math.round(t5Rating) : '-'} / 20</strong></span>
                        {t5LowDays.length > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold bg-rose-50 dark:bg-rose-900/30 px-1.5 py-0.5 rounded">
                                {t5LowDays.length}d &lt; 90%
                            </span>
                        ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">100% Target Pass</span>
                        )}
                    </div>

                    <div className="mt-2 w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all duration-500 ${t5Qisi !== null && t5Qisi >= 90 ? 'bg-blue-500' : 'bg-amber-500'}`}
                            style={{ width: `${Math.min(t5Qisi ?? 0, 100)}%` }}
                        ></div>
                    </div>
                </div>

                {/* Card 4: SIG Standard / Target Metrics */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between transition-colors relative overflow-hidden">
                    <div className="flex items-start justify-between">
                        <div>
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Quality Target</span>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="text-xl font-bold text-slate-900 dark:text-slate-100">QISI &ge; 90.0%</span>
                                <CheckCircle className="text-emerald-500" size={18} />
                            </div>
                        </div>
                        <div className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-black tracking-wider text-slate-600 dark:text-slate-400">
                            SIG
                        </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                        <div className="flex justify-between text-slate-500 dark:text-slate-400">
                            <span>Rating Target:</span>
                            <strong className="text-slate-700 dark:text-slate-300">&ge; 20 pts</strong>
                        </div>
                        <div className="flex justify-between text-slate-500 dark:text-slate-400">
                            <span>Total Low Days:</span>
                            <strong className={totalLowPlantDays > 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-emerald-600 font-bold'}>
                                {totalLowPlantDays} plant-days
                            </strong>
                        </div>
                    </div>

                    <div className="mt-2 text-[10px] text-slate-400 dark:text-slate-500 flex items-center justify-between">
                        <span title="IF(QISI>=90%, 20, IF(QISI<=70%, 0, (QISI-70%)/20%*20))">Excel Formula Active</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Standard Active</span>
                    </div>
                </div>

            </div>

            {/* Legend Banner */}
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur rounded-xl p-3 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                    <Activity size={16} className="text-blue-500" />
                    <span>Legenda QISI</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                        <span className="qc-qisi-key" aria-hidden="true"></span>
                        <span>Target tercapai (&ge;90% &rarr; 20 pts)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="qc-qisi-key" data-kind="warning" aria-hidden="true"></span>
                        <span className="font-semibold text-amber-600 dark:text-amber-400">Perlu perhatian (&gt;70% dan &lt;90%)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="qc-qisi-key" data-kind="critical" aria-hidden="true"></span>
                        <span className="font-semibold text-rose-600 dark:text-rose-400">Kritis (&le;70% / skor 0)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                        <span>Rating Point (&ge;20)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full bg-amber-500 border-2 border-amber-200 inline-block"></span>
                        <span className="font-semibold text-amber-600 dark:text-amber-400">Rating Alert (&lt;20)</span>
                    </div>
                </div>
            </div>

            {/* Analysis Grids for T4 and T5 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* T4 Analysis */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[520px] transition-colors">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <span className="w-3 h-6 bg-blue-500 rounded-full"></span>
                            {t4Data?.sampleName || "Tonasa 4 (CL 4)"} Analysis
                        </h2>
                        {t4LowDays.length > 0 && (
                            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-2.5 py-1 rounded-full flex items-center gap-1">
                                <AlertTriangle size={13} /> {t4LowDays.length} Low Days
                            </span>
                        )}
                    </div>
                    <div className="flex-grow relative w-full">
                        {t4Data ? (
                            <Chart option={t4ChartOption} height="100%" />
                        ) : (
                            <div className="flex items-center justify-center h-full text-slate-400 dark:text-slate-600">
                                No Data Available
                            </div>
                        )}
                    </div>
                </div>

                {/* T5 Analysis */}
                <div className="qc-special-panel bg-white dark:bg-slate-900 rounded-xl shadow-md border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-[520px] transition-colors">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <span className="w-3 h-6 bg-blue-500 rounded-full"></span>
                            {t5Data?.sampleName || "Tonasa 5 (CL 5)"} Analysis
                        </h2>
                        {t5LowDays.length > 0 && (
                            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 px-2.5 py-1 rounded-full flex items-center gap-1">
                                <AlertTriangle size={13} /> {t5LowDays.length} Low Days
                            </span>
                        )}
                    </div>
                    <div className="flex-grow relative w-full">
                        {t5Data ? (
                            <Chart option={t5ChartOption} height="100%" />
                        ) : (
                            <div className="flex items-center justify-center h-full text-slate-400 dark:text-slate-600">
                                No Data Available
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    return (
        <div ref={dashboardRef} className="qc-qisi-report flex-1 min-h-0 h-full bg-[#f0f4f8] dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans p-6 overflow-y-auto transition-colors">
            {/* Header */}
            <header className="qc-special-toolbar qc-qisi-header max-w-7xl mx-auto mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/20 flex items-center justify-center border border-red-200 dark:border-red-900/30 flex-shrink-0 shadow-sm transition-colors">
                        <Factory className="text-red-600 dark:text-red-400" size={24} />
                    </div>
                    <div>
                        <h1 hidden={hideTitle} data-qisi-export-title className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 transition-colors">QISI ST Dashboard</h1>
                        <div className="flex items-center gap-2 mt-1 text-slate-600 dark:text-slate-400 transition-colors">
                            <Calendar size={16} />
                            <span className="text-base font-medium">{monthLabel}</span>
                            {qisiTab === 'qaf-clinker' && (
                                <span className="text-slate-400 dark:text-slate-500 transition-colors">• {selectedSampleData?.sampleName || 'Select Sample'}</span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="qc-special-actions flex items-center gap-3">
                    {/* Year & Month Selector */}
                    <div className="flex flex-wrap gap-1.5">
                        <select
                            aria-label="Bulan" value={selectedMonth}
                            onChange={e => setSelectedMonth(Number(e.target.value))}
                            className="bg-transparent text-sm font-medium outline-none px-2 py-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                            {months.map(m => <option key={m.value} value={m.value} className="dark:bg-slate-800">{m.label}</option>)}
                        </select>
                        <select
                            aria-label="Tahun" value={selectedYear}
                            onChange={e => setSelectedYear(Number(e.target.value))}
                            className="bg-transparent text-sm font-medium outline-none px-2 py-1 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                            {[selectedYear - 2, selectedYear - 1, selectedYear, selectedYear + 1].map(y => (
                                <option key={y} value={y} className="dark:bg-slate-800">{y}</option>
                            ))}
                        </select>
                    </div>

                    <button type="button" className="qc-report-button qc-report-primary" onClick={handleCopyToClipboard}
                        disabled={loading} data-html2canvas-ignore>
                        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                        {copied ? 'Disalin' : 'Salin gambar'}
                    </button>
                </div>
            </header>

            {/* Navigation Tabs */}
            <div className="max-w-7xl mx-auto mb-6">
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        aria-pressed={qisiTab === 'overview'} onClick={() => setQisiTab('overview')}
                        className="qc-report-button"
                    >
                        Overview
                    </button>
                    <button
                        aria-pressed={qisiTab === 'qaf-clinker'} onClick={() => setQisiTab('qaf-clinker')}
                        className="qc-report-button"
                    >
                        QAF Clinker
                    </button>
                </div>
            </div>

            {/* Content Area */}
            <div className="max-w-7xl mx-auto">
                {qisiTab === 'overview' && <OverviewTab />}
                {qisiTab === 'qaf-clinker' && (
                    <div className="space-y-6">
                        {/* Filters specific to QAF Tab */}
                        <div className="flex justify-end mb-4">
                            <div className="flex items-center gap-2">
                                <Search size={16} className="text-slate-400 dark:text-slate-500 transition-colors" />
                                <select
                                    aria-label="Sampel" value={selectedSampleId}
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
            </div>

            <footer className="max-w-7xl mx-auto mt-12 mb-6 text-center text-slate-400 dark:text-slate-600 text-sm transition-colors">
                <p>© 2026 Semen Tonasa - QISI Internal Dashboard</p>
            </footer>
        </div>
    );
};
