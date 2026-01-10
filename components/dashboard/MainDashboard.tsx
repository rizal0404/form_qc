import React, { useState, useEffect } from 'react';
import { Activity, Database, Server, Calendar, TrendingUp, AlertCircle, CheckCircle2, HardDrive } from 'lucide-react';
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
    <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm hover:shadow-md transition-shadow">
        <div className="flex justify-between items-start mb-4">
            <div className={`p-3 rounded-xl bg-${color}-50 text-${color}-600`}>
                {Icon && <Icon size={20} />}
            </div>
            {trend && (
                <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full ${trendUp ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                    {trendUp ? <TrendingUp size={12} /> : <TrendingUp size={12} className="rotate-180" />}
                    {trend}
                </div>
            )}
        </div>
        <div className="space-y-1">
            <h4 className="text-slate-500 text-sm font-medium">{label}</h4>
            {loading ? (
                <div className="h-8 w-24 bg-slate-100 rounded animate-pulse" />
            ) : (
                <div className="text-2xl font-bold text-slate-800">{value}</div>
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
                <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <Icon size={14} className={iconColor} />
                    {label}
                </div>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isOnline ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                    {isOnline ? 'Online' : 'Offline'}
                </span>
            </div>
            {usedBytes !== null ? (
                <>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                            className={`h-full ${barColor} transition-all duration-500 ease-out rounded-full`}
                            style={{ width: `${percentage}%` }}
                        />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500">
                        <span>{formatBytes(usedBytes)} / {formatBytes(limitBytes)}</span>
                        <span className="font-medium">{percentage.toFixed(1)}%</span>
                    </div>
                </>
            ) : (
                <div className="text-xs text-slate-400 italic">Memuat...</div>
            )}
        </div>
    );
};

export const MainDashboard: React.FC = () => {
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

                const { count, error: samplesError } = await supabase
                    .from('analysis_records')
                    .select('*', { count: 'exact', head: true })
                    .gte('scheduled_time', startOfDay.toISOString());

                if (!samplesError && count !== null) {
                    setSamplesToday(count);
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
                    <h2 className="text-3xl font-bold text-slate-800 mb-2">Ringkasan Dasbor</h2>
                    <p className="text-slate-500">Selamat datang kembali! Berikut adalah ringkasan aktivitas laboratorium hari ini.</p>
                </div>
                <div className="flex gap-2">
                    {/* System Status Indicators moved here */}
                    <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm">
                        <div className={`w-2 h-2 rounded-full ${supabaseStatus ? 'bg-emerald-500' : 'bg-red-500'}`} />
                        <span className="text-xs font-bold text-slate-600">Aktif</span>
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
                <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
                    <div className="flex items-center gap-2 mb-4">
                        <HardDrive size={16} className="text-slate-600" />
                        <h4 className="text-slate-700 text-sm font-semibold">Penyimpanan Database</h4>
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
