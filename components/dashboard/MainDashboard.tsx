import React, { useState, useEffect } from 'react';
import { Activity, Database, Server, Calendar, TrendingUp, AlertCircle, CheckCircle2, HardDrive } from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { t } from '../../utils/i18n';

interface SimpleStatCardProps {
    label: string;
    value: string | number;
    trend?: string;
    trendUp?: boolean;
    icon?: any;
    color?: string;
}

const SimpleStatCard: React.FC<SimpleStatCardProps> = ({ label, value, trend, trendUp, icon: Icon, color = "blue" }) => (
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
            <div className="text-2xl font-bold text-slate-800">{value}</div>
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
                <div className="text-xs text-slate-400 italic">Loading...</div>
            )}
        </div>
    );
};

export const MainDashboard: React.FC = () => {
    const [supabaseStatus, setSupabaseStatus] = useState(true);
    const [neonStatus, setNeonStatus] = useState(true);
    const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
    const [loadingStats, setLoadingStats] = useState(true);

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
            } finally {
                setLoadingStats(false);
            }
        };

        fetchStorageStats();
        // Refresh stats every 5 minutes
        const interval = setInterval(fetchStorageStats, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, []);

    // Placeholder data - in a real implementation this would come from an API
    const summaryData = {
        yesterdayQuality: 98.5,
        monthQuality: 97.2,
        samplesProcessed: 142,
        pendingValidations: 3
    };

    return (
        <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold text-slate-800 mb-2">Dashboard Overview</h2>
                    <p className="text-slate-500">Welcome back! Here's what's happening in the lab today.</p>
                </div>
                <div className="flex gap-2">
                    {/* System Status Indicators moved here */}
                    <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm">
                        <div className={`w-2 h-2 rounded-full ${supabaseStatus ? 'bg-emerald-500' : 'bg-red-500'}`} />
                        <span className="text-xs font-bold text-slate-600">Live</span>
                    </div>
                </div>
            </div>

            {/* Status Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <SimpleStatCard
                    label="Quality Score (Yest)"
                    value={`${summaryData.yesterdayQuality}%`}
                    trend="+1.2%"
                    trendUp={true}
                    icon={Activity}
                    color="blue"
                />
                <SimpleStatCard
                    label="Quality Score (Month)"
                    value={`${summaryData.monthQuality}%`}
                    trend="-0.5%"
                    trendUp={false}
                    icon={Calendar}
                    color="violet"
                />
                <SimpleStatCard
                    label="Samples Processed"
                    value={summaryData.samplesProcessed}
                    icon={Database}
                    color="emerald"
                />
                {/* Storage Status Section with progress bars */}
                <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
                    <div className="flex items-center gap-2 mb-4">
                        <HardDrive size={16} className="text-slate-600" />
                        <h4 className="text-slate-700 text-sm font-semibold">Database Storage</h4>
                    </div>
                    <div className="space-y-4">
                        <StorageBar
                            label="Hot Storage"
                            icon={Database}
                            iconColor="text-emerald-500"
                            usedBytes={storageStats?.supabase_bytes ?? null}
                            limitBytes={SUPABASE_LIMIT_BYTES}
                            isOnline={supabaseStatus}
                        />
                        <StorageBar
                            label="Cold Archive"
                            icon={Server}
                            iconColor="text-blue-500"
                            usedBytes={storageStats?.neon_bytes ?? null}
                            limitBytes={NEON_LIMIT_BYTES}
                            isOnline={neonStatus}
                        />
                    </div>
                </div>
            </div>

            {/* Additional content can go here, e.g. recent alerts or quick actions */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-3xl p-8 text-white relative overflow-hidden">
                <div className="relative z-10 max-w-xl">
                    <h3 className="text-2xl font-bold mb-4">Quality Analysis Center</h3>
                    <p className="text-slate-300 mb-6">Access real-time trends, histogram reports, and detailed quality metrics for all production units.</p>
                </div>
                <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
                <div className="absolute bottom-0 left-0 w-64 h-64 bg-violet-500/20 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2" />
            </div>
        </div>
    );
};

