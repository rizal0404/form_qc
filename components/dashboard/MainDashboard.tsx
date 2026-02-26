import React, { useState, useEffect } from 'react';
import { Activity, Database, Server, Calendar, TrendingUp, AlertCircle, CheckCircle2, HardDrive, Info, Clock, ArrowRight } from 'lucide-react';
import { useTheme } from '../ThemeProvider';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend,
    Filler
} from 'chart.js';
import { Line } from 'react-chartjs-2';

// Register ChartJS components
ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Title,
    Tooltip,
    Legend,
    Filler
);
import { supabase } from '../../services/supabaseClient';
import { qafClinkerService } from '../../services/api/qafClinker';

interface SimpleStatCardProps {
    label: string;
    value: string | number;
    trend?: string;
    trendUp?: boolean;
    icon?: any;
    color?: string;
    loading?: boolean;
}

const SimpleStatCard: React.FC<SimpleStatCardProps> = ({ label, value, trend, trendUp, icon: Icon, color = "blue", loading = false }) => (
    <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-100 dark:border-slate-700 shadow-sm hover:shadow-md transition-all">
        <div className="flex justify-between items-start mb-4">
            <div className={`p-3 rounded-xl bg-${color}-50 dark:bg-${color}-900/20 text-${color}-600 dark:text-${color}-400`}>
                {Icon && <Icon size={20} />}
            </div>
            {trend && (
                <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full ${trendUp ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400'}`}>
                    {trendUp ? <TrendingUp size={12} /> : <TrendingUp size={12} className="rotate-180" />}
                    {trend}
                </div>
            )}
        </div>
        <div className="space-y-1">
            <h4 className="text-slate-500 dark:text-slate-400 text-sm font-medium">{label}</h4>
            {loading ? (
                <div className="h-8 w-24 bg-slate-100 dark:bg-slate-700 rounded animate-pulse" />
            ) : (
                <div className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</div>
            )}
        </div>
    </div>
);

interface StorageStats {
    supabase_bytes: number | null;
    supabase_size: string | null;
    neon_bytes: number | null;
    neon_size: string | null;
    supabase_online: boolean;
    neon_online: boolean;
    history?: {
        date: string;
        supabase_bytes: number;
        neon_bytes: number;
    }[];
}

// Storage limits (in bytes)
const SUPABASE_LIMIT_BYTES = 500 * 1024 * 1024; // 500 MB Free tier
const NEON_LIMIT_BYTES = 512 * 1024 * 1024; // 512 MB Free tier

const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const StorageBar = ({ label, icon: Icon, iconColor, usedBytes, limitBytes, isOnline }: {
    label: string;
    icon: any;
    iconColor: string;
    usedBytes: number | null;
    limitBytes: number;
    isOnline: boolean;
}) => {
    const percentage = usedBytes !== null ? Math.min((usedBytes / limitBytes) * 100, 100) : 0;
    const barColor = percentage >= 90 ? 'bg-red-500' : percentage >= 70 ? 'bg-amber-500' : 'bg-emerald-500';

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                    <Icon size={14} className={iconColor} />
                    {label}
                </div>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isOnline ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400'}`}>
                    {isOnline ? 'Online' : 'Offline'}
                </span>
            </div>
            {usedBytes !== null ? (
                <>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                            className={`h-full ${barColor} transition-all duration-500 ease-out rounded-full`}
                            style={{ width: `${percentage}%` }}
                        />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatBytes(usedBytes)} / {formatBytes(limitBytes)}</span>
                        <span className="font-medium">{percentage.toFixed(1)}%</span>
                    </div>
                </>
            ) : (
                <div className="text-xs text-slate-400 dark:text-slate-500 italic">Memuat...</div>
            )}
        </div>
    );
};

// Forecasting logic
const calculateForecast = (history: any[], limit: number, service: 'supabase' | 'neon') => {
    if (!history || history.length < 2) return null;

    const sorted = [...history].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const oldest = sorted[0];
    const newest = sorted[sorted.length - 1];

    const bytesKey = service === 'supabase' ? 'supabase_bytes' : 'neon_bytes';

    // Days between
    const daysDiff = (new Date(newest.date).getTime() - new Date(oldest.date).getTime()) / (1000 * 60 * 60 * 24);
    if (daysDiff === 0) return null;

    const growthPerDay = (newest[bytesKey] - oldest[bytesKey]) / daysDiff;

    if (growthPerDay <= 0) return { growthPerDay, daysUntilFull: Infinity, forecastDate: null };

    const remaining = limit - newest[bytesKey];
    const daysUntilFull = Math.max(0, remaining / growthPerDay);

    const forecastDate = new Date();
    forecastDate.setDate(forecastDate.getDate() + daysUntilFull);

    return { growthPerDay, daysUntilFull, forecastDate };
};

export const MainDashboard: React.FC = () => {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === 'dark';

    const [supabaseStatus, setSupabaseStatus] = useState(true);
    const [neonStatus, setNeonStatus] = useState(true);
    const [storageStats, setStorageStats] = useState<StorageStats | null>(null);

    // Data stats state
    const [qafExport, setQafExport] = useState<number | null>(null);
    const [qisiScore, setQisiScore] = useState<number | null>(null);
    const [samplesToday, setSamplesToday] = useState<number | null>(null);
    const [loadingData, setLoadingData] = useState(true);

    useEffect(() => {
        const checkConnection = async () => {
            if (!supabase) {
                // In REST mode, check API health instead
                try {
                    const res = await fetch('/api/health');
                    setSupabaseStatus(res.ok);
                    setNeonStatus(res.ok);
                } catch {
                    setSupabaseStatus(false);
                    setNeonStatus(false);
                }
                return;
            }
            const { error } = await supabase.from('plants').select('id').limit(1);
            setSupabaseStatus(!error);
            setNeonStatus(!error);
        };
        checkConnection();
        const interval = setInterval(checkConnection, 30000);
        return () => clearInterval(interval);
    }, []);

    // Fetch storage stats
    useEffect(() => {
        if (!supabase) return; // Skip in REST mode - no edge functions
        const fetchStorageStats = async () => {
            try {
                const { data, error } = await supabase.functions.invoke('get-db-stats');
                if (!error && data) {
                    setStorageStats(data);
                    setSupabaseStatus(data.supabase_online);
                    setNeonStatus(data.neon_online);
                }
            } catch (err) {
                console.error('Failed to fetch storage stats:', err);
            }
        };

        fetchStorageStats();
        // Refresh stats every 5 minutes
        const interval = setInterval(fetchStorageStats, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, []);

    // Fetch Dashboard Data (QAF, QISI, Samples)
    useEffect(() => {
        const fetchDashboardData = async () => {
            setLoadingData(true);
            try {
                const now = new Date();
                const year = now.getFullYear();
                const month = now.getMonth() + 1;

                // 1. Fetch QAF & QISI Data
                const clinkerSamples = await qafClinkerService.getClinkerSamples();
                const qafData = await qafClinkerService.getQAFClinkerData(clinkerSamples, year, month);

                // Calculate weighted averages or simple averages across all kilns
                let totalExport = 0;
                let countExport = 0;
                let totalQisi = 0;
                let countQisi = 0;

                qafData.forEach(item => {
                    if (item.statistics.average.export !== null) {
                        totalExport += item.statistics.average.export;
                        countExport++;
                    }
                    if (item.statistics.average.qisi !== null) {
                        totalQisi += item.statistics.average.qisi;
                        countQisi++;
                    }
                });

                setQafExport(countExport > 0 ? parseFloat((totalExport / countExport).toFixed(2)) : null);
                setQisiScore(countQisi > 0 ? parseFloat((totalQisi / countQisi).toFixed(2)) : null);

                // 2. Fetch Samples Processed Today
                const startOfDay = new Date();
                startOfDay.setHours(0, 0, 0, 0);

                if (supabase) {
                    const { count, error: samplesError } = await supabase
                        .from('analysis_records')
                        .select('*', { count: 'exact', head: true })
                        .gte('scheduled_time', startOfDay.toISOString());

                    if (!samplesError && count !== null) {
                        setSamplesToday(count);
                    }
                } else {
                    // In REST mode, try API endpoint
                    try {
                        const res = await fetch('/api/records/today-count');
                        if (res.ok) {
                            const data = await res.json();
                            setSamplesToday(data.count ?? 0);
                        }
                    } catch {
                        setSamplesToday(0);
                    }
                }

            } catch (err) {
                console.error('Error fetching dashboard data:', err);
            } finally {
                setLoadingData(false);
            }
        };

        fetchDashboardData();
        // Refresh every 5 minutes
        const interval = setInterval(fetchDashboardData, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold text-slate-800 dark:text-slate-100 mb-2">Ringkasan Dasbor</h2>
                    <p className="text-slate-500 dark:text-slate-400">Selamat datang kembali! Berikut adalah ringkasan aktivitas laboratorium hari ini.</p>
                </div>
                <div className="flex gap-2">
                    {/* System Status Indicators moved here */}
                    <div className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
                        <div className={`w-2 h-2 rounded-full ${supabaseStatus ? 'bg-emerald-500' : 'bg-red-500'}`} />
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Aktif</span>
                    </div>
                </div>
            </div>

            {/* Status Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <SimpleStatCard
                    label="QAF Clinker Export (Bulan)"
                    value={qafExport !== null ? `${qafExport}%` : "0%"}
                    icon={Activity}
                    color="blue"
                    loading={loadingData}
                />
                <SimpleStatCard
                    label="QISI Score (Bulan)"
                    value={qisiScore !== null ? `${qisiScore}%` : "0%"}
                    icon={TrendingUp}
                    color="violet"
                    loading={loadingData}
                />
                <SimpleStatCard
                    label="Sampel Diproses (Hari Ini)"
                    value={samplesToday ?? 0}
                    icon={Database}
                    color="emerald"
                    loading={loadingData}
                />
                {/* Storage Status Section with progress bars */}
                <div className="bg-white dark:bg-slate-800 rounded-2xl p-6 border border-slate-100 dark:border-slate-700 shadow-sm transition-colors">
                    <div className="flex items-center gap-2 mb-4">
                        <HardDrive size={16} className="text-slate-600 dark:text-slate-400" />
                        <h4 className="text-slate-700 dark:text-slate-200 text-sm font-semibold">Penyimpanan Database</h4>
                    </div>
                    <div className="space-y-4">
                        <StorageBar
                            label="Penyimpanan Utama (Hot)"
                            icon={Database}
                            iconColor="text-emerald-500"
                            usedBytes={storageStats?.supabase_bytes ?? null}
                            limitBytes={SUPABASE_LIMIT_BYTES}
                            isOnline={supabaseStatus}
                        />
                        <StorageBar
                            label="Arsip Lama (Cold)"
                            icon={Server}
                            iconColor="text-blue-500"
                            usedBytes={storageStats?.neon_bytes ?? null}
                            limitBytes={NEON_LIMIT_BYTES}
                            isOnline={neonStatus}
                        />
                    </div>
                </div>
            </div>

            {/* Storage Trend & Forecast Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Trend Chart */}
                <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-3xl p-6 border border-slate-100 dark:border-slate-700 shadow-sm transition-colors">
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-slate-100 dark:bg-slate-700 rounded-xl transition-colors">
                                <TrendingUp size={20} className="text-slate-600 dark:text-slate-300" />
                            </div>
                            <div>
                                <h3 className="font-bold text-slate-800 dark:text-slate-100">Tren & Prognosa Penyimpanan</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400">Pertumbuhan data dan prediksi kapasitas database.</p>
                            </div>
                        </div>
                    </div>

                    <div className="h-72 w-full">
                        {storageStats?.history && storageStats.history.length > 1 ? (
                            <Line
                                options={{
                                    responsive: true,
                                    maintainAspectRatio: false,
                                    interaction: {
                                        mode: 'index',
                                        intersect: false,
                                    },
                                    plugins: {
                                        legend: {
                                            position: 'top',
                                            labels: {
                                                usePointStyle: true,
                                                pointStyle: 'circle',
                                                font: { size: 10, weight: 600 }
                                            }
                                        },
                                        tooltip: {
                                            backgroundColor: 'rgba(15, 23, 42, 0.9)',
                                            padding: 12,
                                            titleFont: { size: 12 },
                                            bodyFont: { size: 11 },
                                            callbacks: {
                                                label: (context) => {
                                                    let label = context.dataset.label || '';
                                                    if (label) label += ': ';
                                                    if (context.parsed.y !== null) {
                                                        label += (context.parsed.y / (1024 * 1024)).toFixed(2) + ' MB';
                                                    }
                                                    return label;
                                                }
                                            }
                                        }
                                    },
                                    scales: {
                                        x: {
                                            grid: { display: false },
                                            ticks: { font: { size: 10 } }
                                        },
                                        y: {
                                            beginAtZero: true,
                                            grid: { color: isDark ? '#1e293b' : '#f1f5f9' },
                                            ticks: {
                                                color: isDark ? '#94a3b8' : '#64748b',
                                                font: { size: 10 },
                                                callback: (value) => (Number(value) / (1024 * 1024)).toFixed(0) + ' MB'
                                            }
                                        }
                                    }
                                }}
                                data={{
                                    labels: [
                                        ...storageStats.history.map(h => new Date(h.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })),
                                        // Add 3 forecast labels
                                        'Besok', '+7 Hari', '+30 Hari'
                                    ],
                                    datasets: [
                                        {
                                            label: 'Supabase (Hot)',
                                            data: [
                                                ...storageStats.history.map(h => h.supabase_bytes),
                                                // Forecast points
                                                ...[1, 7, 30].map(days => {
                                                    const fc = calculateForecast(storageStats.history || [], SUPABASE_LIMIT_BYTES, 'supabase');
                                                    if (!fc) return null;
                                                    return (storageStats.history![storageStats.history!.length - 1].supabase_bytes + fc.growthPerDay * days);
                                                })
                                            ],
                                            borderColor: '#10b981',
                                            backgroundColor: '#10b98120',
                                            fill: true,
                                            tension: 0.4,
                                            pointRadius: (context) => context.dataIndex >= storageStats.history!.length ? 0 : 3,
                                            segment: {
                                                borderDash: (context) => context.p0DataIndex >= storageStats.history!.length - 1 ? [5, 5] : undefined
                                            }
                                        },
                                        {
                                            label: 'Neon (Archive)',
                                            data: [
                                                ...storageStats.history.map(h => h.neon_bytes),
                                                // Forecast points
                                                ...[1, 7, 30].map(days => {
                                                    const fc = calculateForecast(storageStats.history || [], NEON_LIMIT_BYTES, 'neon');
                                                    if (!fc) return null;
                                                    return (storageStats.history![storageStats.history!.length - 1].neon_bytes + fc.growthPerDay * days);
                                                })
                                            ],
                                            borderColor: '#3b82f6',
                                            backgroundColor: '#3b82f620',
                                            fill: true,
                                            tension: 0.4,
                                            pointRadius: (context) => context.dataIndex >= storageStats.history!.length ? 0 : 3,
                                            segment: {
                                                borderDash: (context) => context.p0DataIndex >= storageStats.history!.length - 1 ? [5, 5] : undefined
                                            }
                                        }
                                    ]
                                }}
                            />
                        ) : (
                            <div className="h-72 flex items-center justify-center text-slate-400 dark:text-slate-500 italic bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 transition-colors">
                                <div className="text-center">
                                    <Clock size={24} className="mx-auto mb-2 opacity-20" />
                                    <p>Menunggu data historis untuk forecast...</p>
                                    <p className="text-[10px] mt-1">(Dibutuhkan minimal 2 hari pencatatan)</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Forecast Insights */}
                <div className="space-y-6">
                    <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 border border-slate-100 dark:border-slate-700 shadow-sm h-full transition-colors">
                        <div className="flex items-center gap-2 mb-4">
                            <Info size={16} className="text-slate-400 dark:text-slate-500" />
                            <h4 className="text-slate-800 dark:text-slate-200 text-sm font-bold uppercase tracking-wider">Estimasi Kapasitas</h4>
                        </div>

                        <div className="space-y-6">
                            {/* Supabase Forecast */}
                            {(() => {
                                const fc = calculateForecast(storageStats?.history || [], SUPABASE_LIMIT_BYTES, 'supabase');
                                const percentUsed = storageStats?.supabase_bytes ? (storageStats.supabase_bytes / SUPABASE_LIMIT_BYTES) * 100 : 0;

                                return (
                                    <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-900/10 border border-emerald-100/50 dark:border-emerald-800/20 transition-colors">
                                        <div className="flex items-center gap-2 mb-3">
                                            <Database size={14} className="text-emerald-600 dark:text-emerald-400" />
                                            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 uppercase">Supabase (Hot)</span>
                                        </div>
                                        <div className="space-y-1">
                                            <div className="text-2xl font-black text-emerald-900 dark:text-emerald-100 leading-none">
                                                {fc?.daysUntilFull === Infinity ? 'Aman' :
                                                    fc ? `${Math.ceil(fc.daysUntilFull)} Hari` : '--'}
                                            </div>
                                            <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 uppercase flex items-center gap-1">
                                                <Clock size={10} /> Sisa Hingga Penuh
                                            </div>
                                        </div>
                                        <div className="mt-4 pt-4 border-t border-emerald-100 dark:border-emerald-800/30 flex items-center justify-between">
                                            <div className="text-[10px] text-emerald-700/60 dark:text-emerald-400/60 font-bold uppercase">Growth: <span className="text-emerald-800 dark:text-emerald-300">{(fc?.growthPerDay ? fc.growthPerDay / 1024 : 0).toFixed(1)} KB/Hr</span></div>
                                            <div className="text-[10px] text-emerald-700/60 dark:text-emerald-400/60 font-bold uppercase">Limit: <span className="text-emerald-800 dark:text-emerald-300">500 MB</span></div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Neon Forecast */}
                            {(() => {
                                const fc = calculateForecast(storageStats?.history || [], NEON_LIMIT_BYTES, 'neon');
                                return (
                                    <div className="p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-900/10 border border-blue-100/50 dark:border-blue-800/20 transition-colors">
                                        <div className="flex items-center gap-2 mb-3">
                                            <Server size={14} className="text-blue-600 dark:text-blue-400" />
                                            <span className="text-xs font-bold text-blue-800 dark:text-blue-300 uppercase">Neon (Archive)</span>
                                        </div>
                                        <div className="space-y-1">
                                            <div className="text-2xl font-black text-blue-900 dark:text-blue-100 leading-none">
                                                {fc?.daysUntilFull === Infinity ? 'Aman' :
                                                    fc ? `${Math.ceil(fc.daysUntilFull)} Hari` : '--'}
                                            </div>
                                            <div className="text-[10px] font-medium text-blue-600 dark:text-blue-400 uppercase flex items-center gap-1">
                                                <Clock size={10} /> Sisa Hingga Penuh
                                            </div>
                                        </div>
                                        <div className="mt-4 pt-4 border-t border-blue-100 dark:border-blue-800/30 flex items-center justify-between">
                                            <div className="text-[10px] text-blue-700/60 dark:text-blue-400/60 font-bold uppercase">Growth: <span className="text-blue-800 dark:text-blue-300">{(fc?.growthPerDay ? fc.growthPerDay / 1024 : 0).toFixed(1)} KB/Hr</span></div>
                                            <div className="text-[10px] text-blue-700/60 dark:text-blue-400/60 font-bold uppercase">Limit: <span className="text-blue-800 dark:text-blue-300">512 MB</span></div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            </div>

            {/* Additional content */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-3xl p-8 text-white relative overflow-hidden">
                <div className="relative z-10 max-w-xl">
                    <h3 className="text-2xl font-bold mb-4">Pusat Analisis Kualitas</h3>
                    <p className="text-slate-300 mb-6">Akses tren waktu nyata, laporan histogram, dan metrik kualitas terperinci untuk semua unit produksi.</p>
                </div>
                <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
                <div className="absolute bottom-0 left-0 w-64 h-64 bg-violet-500/20 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2" />
            </div>
        </div>
    );
};
