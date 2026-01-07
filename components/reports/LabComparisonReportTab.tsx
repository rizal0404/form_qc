import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, RefreshCw, GitCompare, AlertCircle, BarChart3 } from 'lucide-react';
import { labComparisonService, ComparisonData, ComparisonRow } from '../../services/api/labComparison';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    Title,
    Tooltip,
    Legend
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';

// Register Chart.js components
ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    Title,
    Tooltip,
    Legend
);

type ViewMode = 'table' | 'chart';
type ChartType = 'line' | 'bar';

/**
 * LabComparisonReportTab Component
 * Compares QA (lab_results from Unit QA) vs QC (analysis_records - daily average)
 */
export const LabComparisonReportTab: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Sample selection
    const [matchingSamples, setMatchingSamples] = useState<{ id: string; name: string; unit: string }[]>([]);
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');

    // Date range
    const today = new Date();
    const defaultStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const [startDate, setStartDate] = useState(defaultStart.toISOString().slice(0, 10));
    const [endDate, setEndDate] = useState(today.toISOString().slice(0, 10));

    // Comparison data
    const [comparisonData, setComparisonData] = useState<ComparisonData | null>(null);

    // View mode
    const [viewMode, setViewMode] = useState<ViewMode>('table');
    const [chartType, setChartType] = useState<ChartType>('line');

    // Parameter filter
    const [selectedParam, setSelectedParam] = useState<string>('');

    // Fetch matching samples on mount
    useEffect(() => {
        fetchMatchingSamples();
    }, []);

    // Fetch comparison data when sample or date changes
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
            console.error('Error fetching matching samples:', err);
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
            const data = await labComparisonService.buildComparison(
                sample.id,
                sample.name,
                startDate,
                endDate
            );
            setComparisonData(data);
            // Set default parameter if not set
            if (!selectedParam && data.parameters.length > 0) {
                setSelectedParam(data.parameters[0]);
            }
            setError(null);
        } catch (err) {
            console.error('Error fetching comparison data:', err);
            setError('Gagal memuat data perbandingan.');
        } finally {
            setLoading(false);
        }
    };

    const handleRefresh = () => {
        fetchComparisonData();
    };

    // Filter rows by selected parameter for chart
    const filteredRows = useMemo(() => {
        if (!comparisonData || !selectedParam) return [];
        return comparisonData.rows.filter(row => row.parameter === selectedParam);
    }, [comparisonData, selectedParam]);

    // Get unique dates for the filtered data
    const uniqueDates = useMemo(() => {
        return [...new Set(filteredRows.map(r => r.date))].sort();
    }, [filteredRows]);

    // Check if IKest is selected - need to show IK_feed as "Prod" series
    const isIKestSelected = selectedParam.toLowerCase() === 'ikest';

    // Get IK_feed data when IKest is selected
    const ikFeedRows = useMemo(() => {
        if (!comparisonData || !isIKestSelected) return [];
        return comparisonData.rows.filter(row => row.parameter.toLowerCase() === 'ik_feed');
    }, [comparisonData, isIKestSelected]);

    // Chart data
    const chartData = useMemo(() => {
        const qaValues = uniqueDates.map(date => {
            const row = filteredRows.find(r => r.date === date);
            return row?.qaValue ?? null;
        });
        const qcValues = uniqueDates.map(date => {
            const row = filteredRows.find(r => r.date === date);
            return row?.qcValue ?? null;
        });

        const datasets = [
            {
                label: 'QA (Lab Results)',
                data: qaValues,
                borderColor: 'rgb(59, 130, 246)',
                backgroundColor: 'rgba(59, 130, 246, 0.5)',
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6
            },
            {
                label: 'QC (Daily Avg)',
                data: qcValues,
                borderColor: 'rgb(16, 185, 129)',
                backgroundColor: 'rgba(16, 185, 129, 0.5)',
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6
            }
        ];

        // Add IK_feed as "Prod" series when IKest is selected
        if (isIKestSelected && ikFeedRows.length > 0) {
            const prodValues = uniqueDates.map(date => {
                const row = ikFeedRows.find(r => r.date === date);
                return row?.qaValue ?? null; // IK_feed comes from lab_results (QA)
            });
            datasets.push({
                label: 'Prod (IK_feed)',
                data: prodValues,
                borderColor: 'rgb(249, 115, 22)', // Orange color
                backgroundColor: 'rgba(249, 115, 22, 0.5)',
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6
            });
        }

        return {
            labels: uniqueDates.map(d => {
                const [, month, day] = d.split('-');
                return `${day}/${month}`;
            }),
            datasets
        };
    }, [uniqueDates, filteredRows, isIKestSelected, ikFeedRows]);

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                position: 'top' as const
            },
            title: {
                display: true,
                text: `Perbandingan ${selectedParam || 'Parameter'} - QA vs QC`
            },
            tooltip: {
                callbacks: {
                    label: (context: any) => {
                        const value = context.parsed.y;
                        return `${context.dataset.label}: ${value !== null ? value.toFixed(2) : 'N/A'}`;
                    }
                }
            }
        },
        scales: {
            y: {
                beginAtZero: false
            }
        }
    };

    // Group rows by date for table display
    const tableData = useMemo(() => {
        if (!comparisonData) return [];

        // Group by date
        const byDate: Record<string, ComparisonRow[]> = {};
        for (const row of comparisonData.rows) {
            if (!byDate[row.date]) byDate[row.date] = [];
            byDate[row.date].push(row);
        }

        return Object.entries(byDate)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, rows]) => ({ date, rows }));
    }, [comparisonData]);

    const selectedSample = matchingSamples.find(s => s.id === selectedSampleId);

    return (
        <div className="flex flex-col h-full">
            {/* Header & Filters */}
            <div className="bg-white/60 backdrop-blur-sm rounded-2xl border border-white/40 shadow-lg shadow-slate-200/50 p-4 mb-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-xl">
                            <GitCompare size={20} className="text-indigo-600" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800">Komparasi QA vs QC</h3>
                            <p className="text-xs text-slate-500">
                                {matchingSamples.length} sampel tersedia • {selectedSample?.name || '-'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        {/* Sample selector */}
                        <select
                            value={selectedSampleId}
                            onChange={(e) => setSelectedSampleId(e.target.value)}
                            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[150px]"
                        >
                            {matchingSamples.length === 0 && (
                                <option value="">Tidak ada sampel</option>
                            )}
                            {matchingSamples.map(sample => (
                                <option key={sample.id} value={sample.id}>{sample.name}</option>
                            ))}
                        </select>

                        {/* Date range */}
                        <div className="flex items-center gap-2">
                            <div className="relative">
                                <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                    <Calendar size={14} className="text-slate-400" />
                                </div>
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500/20 outline-none"
                                />
                            </div>
                            <span className="text-xs text-slate-400">-</span>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500/20 outline-none"
                            />
                        </div>

                        {/* View mode toggle */}
                        <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
                            <button
                                onClick={() => setViewMode('table')}
                                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'table'
                                    ? 'bg-white text-slate-700 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Tabel
                            </button>
                            <button
                                onClick={() => setViewMode('chart')}
                                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'chart'
                                    ? 'bg-white text-slate-700 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                    }`}
                            >
                                Grafik
                            </button>
                        </div>

                        {/* Refresh button */}
                        <button
                            onClick={handleRefresh}
                            disabled={loading}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-100 transition-all shadow-sm disabled:opacity-50"
                            title="Refresh Data"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* Chart controls */}
                {viewMode === 'chart' && comparisonData && (
                    <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-3">
                        {/* Parameter selector for chart */}
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500">Parameter:</span>
                            <select
                                value={selectedParam}
                                onChange={(e) => setSelectedParam(e.target.value)}
                                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-indigo-500/20 outline-none min-w-[120px]"
                            >
                                {comparisonData.parameters.map(param => (
                                    <option key={param} value={param}>{param}</option>
                                ))}
                            </select>
                        </div>

                        {/* Chart type toggle */}
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500">Tipe:</span>
                            <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
                                <button
                                    onClick={() => setChartType('line')}
                                    className={`px-2 py-1 rounded-md text-xs font-medium transition-all ${chartType === 'line'
                                        ? 'bg-white text-slate-700 shadow-sm'
                                        : 'text-slate-500 hover:text-slate-700'
                                        }`}
                                >
                                    Line
                                </button>
                                <button
                                    onClick={() => setChartType('bar')}
                                    className={`px-2 py-1 rounded-md text-xs font-medium transition-all ${chartType === 'bar'
                                        ? 'bg-white text-slate-700 shadow-sm'
                                        : 'text-slate-500 hover:text-slate-700'
                                        }`}
                                >
                                    Bar
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-auto">
                {/* Loading State */}
                {loading && !comparisonData && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3">
                            <RefreshCw size={32} className="text-indigo-500 animate-spin" />
                            <span className="text-sm font-medium text-slate-500">Memuat data perbandingan...</span>
                        </div>
                    </div>
                )}

                {/* Error State */}
                {error && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 max-w-md text-center">
                            <div className="p-3 bg-red-100 rounded-full">
                                <AlertCircle size={32} className="text-red-600" />
                            </div>
                            <p className="text-sm text-slate-600">{error}</p>
                            <p className="text-xs text-slate-400">
                                Pastikan terdapat data QA di tabel lab_results dengan unit yang sama dengan sample name.
                            </p>
                        </div>
                    </div>
                )}

                {/* Empty State */}
                {!loading && !error && matchingSamples.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 text-center">
                            <div className="p-3 bg-slate-100 rounded-full">
                                <GitCompare size={32} className="text-slate-400" />
                            </div>
                            <p className="text-sm font-medium text-slate-600">Tidak ada data untuk dibandingkan</p>
                            <p className="text-xs text-slate-400 max-w-sm">
                                Import data QA ke tabel lab_results terlebih dahulu melalui menu Data QA.
                            </p>
                        </div>
                    </div>
                )}

                {/* No data for selected sample */}
                {!loading && !error && matchingSamples.length > 0 && comparisonData && comparisonData.rows.length === 0 && (
                    <div className="flex items-center justify-center h-64">
                        <div className="flex flex-col items-center gap-3 text-center">
                            <div className="p-3 bg-amber-100 rounded-full">
                                <AlertCircle size={32} className="text-amber-600" />
                            </div>
                            <p className="text-sm font-medium text-slate-600">Tidak ada data pada periode ini</p>
                            <p className="text-xs text-slate-400 max-w-sm">
                                Coba ubah rentang tanggal atau pilih sampel lain.
                            </p>
                        </div>
                    </div>
                )}

                {/* Table View */}
                {viewMode === 'table' && comparisonData && comparisonData.rows.length > 0 && (
                    <div className="bg-white/60 backdrop-blur-sm rounded-2xl border border-white/40 shadow-lg overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-slate-50 sticky top-0">
                                    <tr>
                                        <th className="px-4 py-3 text-left font-semibold text-slate-700 border-b">Tanggal</th>
                                        <th className="px-4 py-3 text-left font-semibold text-slate-700 border-b">Parameter</th>
                                        <th className="px-4 py-3 text-right font-semibold text-blue-600 border-b">QA (Lab)</th>
                                        <th className="px-4 py-3 text-right font-semibold text-emerald-600 border-b">QC (Avg)</th>
                                        <th className="px-4 py-3 text-right font-semibold text-slate-700 border-b">Selisih</th>
                                        <th className="px-4 py-3 text-right font-semibold text-slate-700 border-b">% Diff</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {comparisonData.rows.map((row, idx) => {
                                        const diffColor = row.difference !== null
                                            ? Math.abs(row.difference) > 1 ? 'text-red-600' : 'text-slate-600'
                                            : 'text-slate-400';
                                        const pctColor = row.percentDiff !== null
                                            ? Math.abs(row.percentDiff) > 5 ? 'text-red-600' : 'text-slate-600'
                                            : 'text-slate-400';

                                        return (
                                            <tr
                                                key={`${row.date}-${row.parameter}-${idx}`}
                                                className="hover:bg-slate-50/50 border-b border-slate-100"
                                            >
                                                <td className="px-4 py-2 text-slate-700 font-medium">
                                                    {row.date.split('-').reverse().join('/')}
                                                </td>
                                                <td className="px-4 py-2 text-slate-600">{row.parameter}</td>
                                                <td className="px-4 py-2 text-right text-blue-600 font-medium">
                                                    {row.qaValue !== null ? row.qaValue.toFixed(2) : '-'}
                                                </td>
                                                <td className="px-4 py-2 text-right text-emerald-600 font-medium">
                                                    {row.qcValue !== null ? row.qcValue.toFixed(2) : '-'}
                                                </td>
                                                <td className={`px-4 py-2 text-right font-medium ${diffColor}`}>
                                                    {row.difference !== null ? row.difference.toFixed(2) : '-'}
                                                </td>
                                                <td className={`px-4 py-2 text-right font-medium ${pctColor}`}>
                                                    {row.percentDiff !== null ? `${row.percentDiff.toFixed(1)}%` : '-'}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Chart View */}
                {viewMode === 'chart' && comparisonData && comparisonData.rows.length > 0 && (
                    <div className="bg-white/60 backdrop-blur-sm rounded-2xl border border-white/40 shadow-lg p-6">
                        <div className="h-[400px]">
                            {chartType === 'line' ? (
                                <Line data={chartData} options={chartOptions} />
                            ) : (
                                <Bar data={chartData} options={chartOptions} />
                            )}
                        </div>

                        {filteredRows.length > 0 && (
                            <div className="mt-6 pt-4 border-t border-slate-200">
                                <h4 className="text-sm font-semibold text-slate-700 mb-3">Ringkasan Statistik - {selectedParam}</h4>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                                    <StatCard
                                        label="Data Points"
                                        value={filteredRows.length.toString()}
                                        color="slate"
                                    />
                                    <StatCard
                                        label="Avg QA"
                                        value={calcAverage(filteredRows.map(r => r.qaValue))}
                                        color="blue"
                                    />
                                    <StatCard
                                        label="Avg QC"
                                        value={calcAverage(filteredRows.map(r => r.qcValue))}
                                        color="emerald"
                                    />
                                    <StatCard
                                        label="Avg Diff"
                                        value={calcAverage(filteredRows.map(r => r.difference))}
                                        color="amber"
                                    />
                                    {isIKestSelected && ikFeedRows.length > 0 && (
                                        <StatCard
                                            label="Avg Prod"
                                            value={calcAverage(ikFeedRows.map(r => r.qaValue))}
                                            color="orange"
                                        />
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

// Helper component for stats
const StatCard: React.FC<{ label: string; value: string; color: string }> = ({ label, value, color }) => {
    const colorClasses: Record<string, string> = {
        slate: 'bg-slate-50 text-slate-700',
        blue: 'bg-blue-50 text-blue-700',
        emerald: 'bg-emerald-50 text-emerald-700',
        amber: 'bg-amber-50 text-amber-700',
        orange: 'bg-orange-50 text-orange-700'
    };

    return (
        <div className={`p-3 rounded-xl ${colorClasses[color] || colorClasses.slate}`}>
            <p className="text-xs opacity-70">{label}</p>
            <p className="text-lg font-bold">{value}</p>
        </div>
    );
};

// Helper function
const calcAverage = (values: (number | null)[]): string => {
    const valid = values.filter((v): v is number => v !== null);
    if (valid.length === 0) return '-';
    const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
    return avg.toFixed(2);
};

export default LabComparisonReportTab;
