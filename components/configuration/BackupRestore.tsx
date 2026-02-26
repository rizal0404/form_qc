
import React, { useState, useEffect, useRef } from 'react';
import {
    CloudUpload, Download, Upload, RotateCcw, History,
    RefreshCw, AlertTriangle, CheckCircle, XCircle,
    Database, Settings, FileJson, HardDrive, Play, Eye, Loader2, Lock, ShieldCheck
} from 'lucide-react';
import { supabase } from '../../services/supabaseClient';

interface RestoreLog {
    id: string;
    restore_type: string;
    source: string;
    executed_at: string;
    status: string;
    records_restored: number;
    snapshot_id: string | null;
    message: string;
    duration_ms: number;
}

interface RestoreSnapshot {
    id: string;
    snapshot_type: string;
    created_at: string;
    tables_affected: string[];
    record_count: number;
    is_used: boolean;
}

interface Props {
    showMessage: (type: 'success' | 'error', text: string) => void;
    isAdmin: boolean;
}

type Tab = 'backup' | 'download' | 'restore' | 'history';

export const BackupRestore: React.FC<Props> = ({ showMessage, isAdmin }) => {
    const [activeTab, setActiveTab] = useState<Tab>('backup');
    const [loading, setLoading] = useState(false);
    const [restoreLogs, setRestoreLogs] = useState<RestoreLog[]>([]);
    const [snapshots, setSnapshots] = useState<RestoreSnapshot[]>([]);

    // Password re-authentication state
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [password, setPassword] = useState('');
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [userEmail, setUserEmail] = useState<string | null>(null);

    // Backup states
    const [lastConfigBackup, setLastConfigBackup] = useState<string | null>(null);
    const [lastDataBackup, setLastDataBackup] = useState<string | null>(null);

    // Download states
    const [downloadType, setDownloadType] = useState<'config' | 'data' | 'full'>('config');
    const [downloadStartDate, setDownloadStartDate] = useState('');
    const [downloadEndDate, setDownloadEndDate] = useState('');
    const [downloading, setDownloading] = useState(false);

    // Restore states
    const [restoreSource, setRestoreSource] = useState<'cloud' | 'local'>('cloud');
    const [restoreType, setRestoreType] = useState<'config' | 'data'>('config');
    const [previewData, setPreviewData] = useState<any>(null);
    const [restoring, setRestoring] = useState(false);
    const [uploadedFile, setUploadedFile] = useState<File | null>(null);
    const [parsedBackupData, setParsedBackupData] = useState<any>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        // Get current user email for re-auth
        const getUser = async () => {
            if (!supabase) {
                // In REST mode, get email from localStorage session
                try {
                    const sessionStr = localStorage.getItem('cemlab_auth_session');
                    if (sessionStr) {
                        const session = JSON.parse(sessionStr);
                        setUserEmail(session?.user?.email || null);
                    }
                } catch { /* ignore */ }
                return;
            }
            const { data: { user } } = await supabase.auth.getUser();
            if (user?.email) {
                setUserEmail(user.email);
            }
        };
        getUser();
    }, []);

    useEffect(() => {
        if (isAuthenticated) {
            fetchData();
        }
    }, [isAuthenticated]);

    // Password re-authentication handler
    const handlePasswordAuth = async () => {
        if (!password || !userEmail) {
            setAuthError('Password diperlukan');
            return;
        }

        setAuthLoading(true);
        setAuthError(null);

        try {
            if (!supabase) {
                // In REST mode, verify via REST API
                const { http } = await import('../../services/providers/rest/httpClient');
                await http.post('/auth/verify-password', { email: userEmail, password });
                setIsAuthenticated(true);
                setPassword('');
                return;
            }
            // Use signInWithPassword to verify credentials
            const { error } = await supabase.auth.signInWithPassword({
                email: userEmail,
                password: password
            });

            if (error) {
                setAuthError('Password salah. Silakan coba lagi.');
                setPassword('');
            } else {
                setIsAuthenticated(true);
                setPassword(''); // Clear password from memory
            }
        } catch (e: any) {
            setAuthError(e.message || 'Verifikasi gagal');
        } finally {
            setAuthLoading(false);
        }
    };

    const fetchData = async () => {
        if (!supabase) return; // Backup data not available in REST mode
        try {
            // Fetch last backup timestamps
            const { data: configSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'last_config_backup')
                .maybeSingle();
            setLastConfigBackup(configSetting?.value || null);

            const { data: dataSetting } = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'last_data_backup_sync')
                .maybeSingle();
            setLastDataBackup(dataSetting?.value || null);

            // Fetch restore logs
            const { data: logs } = await supabase
                .from('restore_logs')
                .select('*')
                .order('executed_at', { ascending: false })
                .limit(20);
            setRestoreLogs(logs || []);

            // Fetch snapshots
            const { data: snaps } = await supabase
                .from('restore_snapshots')
                .select('id, snapshot_type, created_at, tables_affected, record_count, is_used')
                .order('created_at', { ascending: false })
                .limit(10);
            setSnapshots(snaps || []);
        } catch (e) {
            console.error('Failed to fetch backup data:', e);
        }
    };

    // ============ BACKUP TO CLOUD ============
    const handleBackupConfig = async () => {
        if (!supabase) { showMessage('error', 'Cloud backup tidak tersedia di mode REST/VPS'); return; }
        setLoading(true);
        try {
            const { data, error } = await supabase.functions.invoke('backup-config');
            if (error) throw error;
            showMessage('success', `Configuration backup completed: ${data?.totalRecords || 0} records`);
            fetchData();
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setLoading(false);
        }
    };

    const handleBackupData = async () => {
        if (!supabase) { showMessage('error', 'Cloud backup tidak tersedia di mode REST/VPS'); return; }
        setLoading(true);
        try {
            const { data, error } = await supabase.functions.invoke('backup-data');
            if (error) throw error;
            showMessage('success', data?.message || 'Data backup completed');
            fetchData();
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setLoading(false);
        }
    };

    // ============ DOWNLOAD TO LOCAL ============
    const handleDownload = async () => {
        if (!supabase) { showMessage('error', 'Cloud download tidak tersedia di mode REST/VPS'); return; }
        setDownloading(true);
        try {
            const { data, error } = await supabase.functions.invoke('export-backup', {
                body: {
                    type: downloadType,
                    start_date: downloadStartDate || null,
                    end_date: downloadEndDate || null
                }
            });

            if (error) throw error;

            // Create and download file
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            a.href = url;
            a.download = `backup_${downloadType}_${timestamp}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showMessage('success', `Downloaded ${data?.metadata?.statistics?.total_records || 0} records`);
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setDownloading(false);
        }
    };

    // ============ RESTORE ============
    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadedFile(file);

        try {
            const content = await file.text();
            const parsed = JSON.parse(content);
            setParsedBackupData(parsed);
            setPreviewData(null);
        } catch (e) {
            showMessage('error', 'Invalid JSON file');
            setUploadedFile(null);
            setParsedBackupData(null);
        }
    };

    const handlePreview = async () => {
        if (!supabase) { showMessage('error', 'Preview tidak tersedia di mode REST/VPS'); return; }
        setLoading(true);
        try {
            if (restoreSource === 'cloud') {
                const functionName = restoreType === 'config' ? 'restore-config' : 'restore-data';
                const { data, error } = await supabase.functions.invoke(functionName, {
                    body: { mode: 'preview' }
                });
                if (error) throw error;
                setPreviewData(data);
            } else if (parsedBackupData) {
                const { data, error } = await supabase.functions.invoke('import-backup', {
                    body: { mode: 'preview', backup_data: parsedBackupData }
                });
                if (error) throw error;
                setPreviewData(data);
            }
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setLoading(false);
        }
    };

    const handleRestore = async () => {
        if (!window.confirm('⚠️ Are you sure you want to restore? This will modify your database. A snapshot will be created for undo capability.')) {
            return;
        }

        setRestoring(true);
        try {
            if (!supabase) { showMessage('error', 'Restore tidak tersedia di mode REST/VPS'); setRestoring(false); return; }
            if (restoreSource === 'cloud') {
                const functionName = restoreType === 'config' ? 'restore-config' : 'restore-data';
                const { data, error } = await supabase.functions.invoke(functionName, {
                    body: { mode: 'execute' }
                });
                if (error) throw error;
                showMessage('success', data?.message || 'Restore completed');
            } else if (parsedBackupData) {
                const { data, error } = await supabase.functions.invoke('import-backup', {
                    body: { mode: 'execute', backup_data: parsedBackupData }
                });
                if (error) throw error;
                showMessage('success', data?.message || 'Import completed');
            }

            setPreviewData(null);
            setParsedBackupData(null);
            setUploadedFile(null);
            fetchData();
        } catch (e: any) {
            showMessage('error', e.message);
        } finally {
            setRestoring(false);
        }
    };

    const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
        { id: 'backup', label: 'Backup to Cloud', icon: <CloudUpload size={16} /> },
        { id: 'download', label: 'Download to Local', icon: <Download size={16} /> },
        { id: 'restore', label: 'Restore', icon: <RotateCcw size={16} /> },
        { id: 'history', label: 'History & Logs', icon: <History size={16} /> },
    ];

    // Check admin access first
    if (!isAdmin) {
        return (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-500/30 rounded-xl p-6 text-center">
                <AlertTriangle className="mx-auto mb-3 text-amber-600 dark:text-amber-400" size={48} />
                <h3 className="text-lg font-bold text-amber-800 dark:text-amber-200">Admin Access Required</h3>
                <p className="text-sm text-amber-700 dark:text-amber-400 mt-2">
                    Backup and restore operations can only be performed by administrators.
                </p>
            </div>
        );
    }

    // Password re-authentication screen (after admin check)
    if (!isAuthenticated) {
        return (
            <div className="max-w-md mx-auto">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl p-8 shadow-lg">
                    {/* Header */}
                    <div className="text-center mb-6">
                        <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Lock className="text-blue-600 dark:text-blue-400" size={32} />
                        </div>
                        <h3 className="text-xl font-bold text-slate-800 dark:text-white">Verifikasi Keamanan</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                            Untuk akses halaman Backup & Restore, silakan masukkan password akun Anda untuk verifikasi.
                        </p>
                    </div>

                    {/* Warning Box */}
                    <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-500/30 rounded-xl p-4 mb-6">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" size={18} />
                            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                                <strong>Area Sensitif:</strong> Halaman ini dapat melakukan operasi yang mempengaruhi seluruh database. Verifikasi password diperlukan untuk keamanan.
                            </p>
                        </div>
                    </div>

                    {/* User Info */}
                    <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 mb-4">
                        <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">Logged in as</div>
                        <div className="text-sm font-medium text-slate-700 dark:text-slate-300">{userEmail || 'Loading...'}</div>
                    </div>

                    {/* Password Input */}
                    <div className="mb-4">
                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                            Password
                        </label>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => { setPassword(e.target.value); setAuthError(null); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') handlePasswordAuth(); }}
                            placeholder="Masukkan password akun Anda"
                            className="w-full border border-slate-200 dark:border-slate-700 rounded-xl py-3 px-4 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-all"
                            autoFocus
                        />
                    </div>

                    {/* Error Message */}
                    {authError && (
                        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 rounded-lg p-3 mb-4 flex items-center gap-2">
                            <XCircle className="text-red-600 dark:text-red-400 flex-shrink-0" size={16} />
                            <span className="text-sm text-red-700 dark:text-red-400">{authError}</span>
                        </div>
                    )}

                    {/* Submit Button */}
                    <button
                        onClick={handlePasswordAuth}
                        disabled={authLoading || !password}
                        className="w-full bg-blue-600 dark:bg-blue-500 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-500 dark:hover:bg-blue-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-blue-200/30 dark:shadow-blue-900/40"
                    >
                        {authLoading ? (
                            <Loader2 className="animate-spin" size={18} />
                        ) : (
                            <ShieldCheck size={18} />
                        )}
                        {authLoading ? 'Memverifikasi...' : 'Verifikasi & Akses'}
                    </button>

                    {/* Footer Note */}
                    <p className="text-xs text-slate-400 dark:text-slate-500 text-center mt-4">
                        Sesi verifikasi berlaku selama halaman ini terbuka
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Tab Navigation */}
            <div className="flex gap-2 border-b border-slate-200 dark:border-white/10 pb-2">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => { setActiveTab(tab.id); setPreviewData(null); }}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === tab.id
                            ? 'bg-blue-600 text-white shadow-lg shadow-blue-200/30 dark:shadow-blue-900/40'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                    >
                        {tab.icon} {tab.label}
                    </button>
                ))}
            </div>

            {/* TAB: Backup to Cloud */}
            {activeTab === 'backup' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Config Backup Card */}
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-400">
                                    <Settings size={24} />
                                </div>
                                <div>
                                    <h4 className="font-bold text-slate-800 dark:text-white">Configuration Backup</h4>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">Plants, Units, Samples, Parameters, etc.</p>
                                </div>
                            </div>
                            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 mb-4">
                                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">Last Backup</div>
                                <div className="text-sm font-mono text-slate-700 dark:text-slate-300">
                                    {lastConfigBackup ? new Date(lastConfigBackup).toLocaleString('id-ID') : 'Never'}
                                </div>
                            </div>
                            <button
                                onClick={handleBackupConfig}
                                disabled={loading}
                                className="w-full bg-indigo-600 dark:bg-indigo-500 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-50 transition-all"
                            >
                                {loading ? <Loader2 className="animate-spin" size={16} /> : <CloudUpload size={16} />}
                                Backup Configuration
                            </button>
                        </div>

                        {/* Data Backup Card */}
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg text-emerald-600 dark:text-emerald-400">
                                    <Database size={24} />
                                </div>
                                <div>
                                    <h4 className="font-bold text-slate-800 dark:text-white">Data Backup</h4>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">Analysis Records (incremental sync)</p>
                                </div>
                            </div>
                            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 mb-4">
                                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">Last Sync</div>
                                <div className="text-sm font-mono text-slate-700 dark:text-slate-300">
                                    {lastDataBackup ? new Date(lastDataBackup).toLocaleString('id-ID') : 'Never'}
                                </div>
                            </div>
                            <button
                                onClick={handleBackupData}
                                disabled={loading}
                                className="w-full bg-emerald-600 dark:bg-emerald-500 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-emerald-500 dark:hover:bg-emerald-400 disabled:opacity-50 transition-all"
                            >
                                {loading ? <Loader2 className="animate-spin" size={16} /> : <CloudUpload size={16} />}
                                Backup Data
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB: Download to Local */}
            {activeTab === 'download' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 max-w-2xl shadow-sm">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
                            <HardDrive size={24} />
                        </div>
                        <div>
                            <h4 className="font-bold text-slate-800 dark:text-white">Download Backup to Local Storage</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Export data as JSON file to PC or external drive</p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-2">Backup Type</label>
                            <div className="flex gap-3">
                                {(['config', 'data', 'full'] as const).map(type => (
                                    <button
                                        key={type}
                                        onClick={() => setDownloadType(type)}
                                        className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${downloadType === type
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        {type === 'config' ? 'Configuration' : type === 'data' ? 'Data Only' : 'Full Backup'}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {downloadType !== 'config' && (
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-2">Start Date (Optional)</label>
                                    <input
                                        type="date"
                                        value={downloadStartDate}
                                        onChange={e => setDownloadStartDate(e.target.value)}
                                        className="w-full border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase mb-2">End Date (Optional)</label>
                                    <input
                                        type="date"
                                        value={downloadEndDate}
                                        onChange={e => setDownloadEndDate(e.target.value)}
                                        className="w-full border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                                    />
                                </div>
                            </div>
                        )}

                        <button
                            onClick={handleDownload}
                            disabled={downloading}
                            className="w-full bg-blue-600 dark:bg-blue-500 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-500 dark:hover:bg-blue-400 disabled:opacity-50 transition-all shadow-lg shadow-blue-200/20 dark:shadow-blue-900/40"
                        >
                            {downloading ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />}
                            Download {downloadType === 'config' ? 'Configuration' : downloadType === 'data' ? 'Data' : 'Full Backup'}
                        </button>
                    </div>
                </div>
            )}

            {/* TAB: Restore */}
            {activeTab === 'restore' && (
                <div className="space-y-6 max-w-2xl">
                    {/* Source Selection */}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                        <h4 className="font-bold text-slate-800 dark:text-white mb-4">Restore Source</h4>
                        <div className="flex gap-4">
                            <button
                                onClick={() => { setRestoreSource('cloud'); setPreviewData(null); }}
                                className={`flex-1 py-4 rounded-xl border-2 transition-all ${restoreSource === 'cloud'
                                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                            >
                                <CloudUpload className={`mx-auto mb-2 ${restoreSource === 'cloud' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} size={28} />
                                <div className={`text-sm font-bold ${restoreSource === 'cloud' ? 'text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400'}`}>Cloud (Neon)</div>
                            </button>
                            <button
                                onClick={() => { setRestoreSource('local'); setPreviewData(null); }}
                                className={`flex-1 py-4 rounded-xl border-2 transition-all ${restoreSource === 'local'
                                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                            >
                                <HardDrive className={`mx-auto mb-2 ${restoreSource === 'local' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} size={28} />
                                <div className={`text-sm font-bold ${restoreSource === 'local' ? 'text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400'}`}>Local File</div>
                            </button>
                        </div>
                    </div>

                    {/* Cloud Restore Options */}
                    {restoreSource === 'cloud' && (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                            <h4 className="font-bold text-slate-800 dark:text-white mb-4">Restore Type</h4>
                            <div className="flex gap-4 mb-6">
                                <button
                                    onClick={() => { setRestoreType('config'); setPreviewData(null); }}
                                    className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all ${restoreType === 'config'
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                        }`}
                                >
                                    <Settings size={16} className="inline mr-2" /> Configuration
                                </button>
                                <button
                                    onClick={() => { setRestoreType('data'); setPreviewData(null); }}
                                    className={`flex-1 py-3 rounded-lg font-bold text-sm transition-all ${restoreType === 'data'
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                        }`}
                                >
                                    <Database size={16} className="inline mr-2" /> Data
                                </button>
                            </div>

                            <div className="flex gap-3">
                                <button
                                    onClick={handlePreview}
                                    disabled={loading}
                                    className="flex-1 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-all"
                                >
                                    {loading ? <Loader2 className="animate-spin" size={16} /> : <Eye size={16} />}
                                    Preview
                                </button>
                                <button
                                    onClick={handleRestore}
                                    disabled={restoring || !previewData}
                                    className="flex-1 bg-amber-600 dark:bg-amber-500 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-50 transition-all"
                                >
                                    {restoring ? <Loader2 className="animate-spin" size={16} /> : <RotateCcw size={16} />}
                                    Restore
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Local File Upload */}
                    {restoreSource === 'local' && (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                            <h4 className="font-bold text-slate-800 dark:text-white mb-4">Upload Backup File</h4>

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".json"
                                onChange={handleFileUpload}
                                className="hidden"
                            />

                            <div
                                onClick={() => fileInputRef.current?.click()}
                                className="border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 dark:hover:border-blue-400 transition-all"
                            >
                                <FileJson className="mx-auto mb-3 text-slate-400" size={40} />
                                {uploadedFile ? (
                                    <div>
                                        <div className="font-bold text-slate-700 dark:text-slate-300">{uploadedFile.name}</div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400">{(uploadedFile.size / 1024).toFixed(1)} KB</div>
                                    </div>
                                ) : (
                                    <div className="text-slate-500 dark:text-slate-400">Click to select backup JSON file</div>
                                )}
                            </div>

                            {parsedBackupData && (
                                <div className="mt-4 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-4">
                                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2">File Info</div>
                                    <div className="text-sm text-slate-700 dark:text-slate-300">
                                        Type: <strong>{parsedBackupData.metadata?.type || 'Unknown'}</strong><br />
                                        Exported: <strong>{parsedBackupData.metadata?.exported_at ? new Date(parsedBackupData.metadata.exported_at).toLocaleString('id-ID') : 'Unknown'}</strong>
                                    </div>
                                </div>
                            )}

                            {parsedBackupData && (
                                <div className="flex gap-3 mt-4">
                                    <button
                                        onClick={handlePreview}
                                        disabled={loading}
                                        className="flex-1 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-all"
                                    >
                                        {loading ? <Loader2 className="animate-spin" size={16} /> : <Eye size={16} />}
                                        Preview
                                    </button>
                                    <button
                                        onClick={handleRestore}
                                        disabled={restoring || !previewData}
                                        className="flex-1 bg-amber-600 dark:bg-amber-500 text-white py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-50 transition-all"
                                    >
                                        {restoring ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                                        Import
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Preview Data */}
                    {previewData && (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 shadow-sm">
                            <h4 className="font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
                                <CheckCircle size={18} className="text-emerald-500" /> Preview Result
                            </h4>
                            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-4 font-mono text-sm overflow-auto max-h-64">
                                <div className="text-emerald-700 dark:text-emerald-400 font-bold">Total Records: {previewData.totalRecords || 0}</div>
                                {previewData.summary && (
                                    <div className="mt-2 text-slate-600 dark:text-slate-400">
                                        {Object.entries(previewData.summary).map(([table, count]) => (
                                            <div key={table}>{table}: {count as number}</div>
                                        ))}
                                    </div>
                                )}
                                {previewData.tables && (
                                    <div className="mt-2 text-slate-600 dark:text-slate-400">
                                        {Object.entries(previewData.tables).map(([table, count]) => (
                                            <div key={table}>{table}: {count as number}</div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <p className="text-xs text-amber-600 dark:text-amber-400 mt-3 flex items-center gap-1">
                                <AlertTriangle size={14} /> A snapshot will be created before restore for undo capability
                            </p>
                        </div>
                    )}
                </div>
            )}

            {/* TAB: History & Logs */}
            {activeTab === 'history' && (
                <div className="space-y-6">
                    {/* Snapshots */}
                    <div>
                        <div className="flex justify-between items-center mb-3">
                            <h4 className="font-bold text-slate-800 dark:text-white">Available Snapshots (for Undo)</h4>
                            <button onClick={fetchData} className="p-2 border border-slate-200 dark:border-white/10 rounded-lg hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                                <RefreshCw size={16} className="text-slate-500" />
                            </button>
                        </div>
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden shadow-sm">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10">
                                    <tr>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Created</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Type</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Tables</th>
                                        <th className="p-3 text-right text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Records</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {snapshots.map(snap => (
                                        <tr key={snap.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                                            <td className="p-3 text-slate-600 dark:text-slate-400">{new Date(snap.created_at).toLocaleString('id-ID')}</td>
                                            <td className="p-3">
                                                <span className={`px-2 py-1 rounded text-xs font-bold ${snap.snapshot_type === 'config' ? 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400' : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'}`}>
                                                    {snap.snapshot_type.toUpperCase()}
                                                </span>
                                            </td>
                                            <td className="p-3 text-xs text-slate-500 dark:text-slate-400">{snap.tables_affected?.join(', ') || '-'}</td>
                                            <td className="p-3 text-right font-mono text-slate-700 dark:text-slate-300">{snap.record_count}</td>
                                        </tr>
                                    ))}
                                    {snapshots.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="p-8 text-center text-slate-400 dark:text-slate-500 italic">No snapshots available</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Restore Logs */}
                    <div>
                        <h4 className="font-bold text-slate-800 dark:text-white mb-3">Restore History</h4>
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden shadow-sm">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10">
                                    <tr>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Executed</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Type</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Source</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Status</th>
                                        <th className="p-3 text-right text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Records</th>
                                        <th className="p-3 text-left text-slate-500 dark:text-slate-400 font-bold text-xs uppercase">Message</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {restoreLogs.map(log => (
                                        <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                                            <td className="p-3 text-slate-600 dark:text-slate-400">{new Date(log.executed_at).toLocaleString('id-ID')}</td>
                                            <td className="p-3 text-slate-700 dark:text-slate-300 font-medium">{log.restore_type}</td>
                                            <td className="p-3 text-slate-500 dark:text-slate-400">{log.source}</td>
                                            <td className="p-3">
                                                <span className={`px-2 py-1 rounded text-xs font-bold ${log.status === 'success' ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
                                                    {log.status.toUpperCase()}
                                                </span>
                                            </td>
                                            <td className="p-3 text-right font-mono text-slate-700 dark:text-slate-300">{log.records_restored}</td>
                                            <td className="p-3 text-slate-500 dark:text-slate-400 text-xs max-w-xs truncate">{log.message}</td>
                                        </tr>
                                    ))}
                                    {restoreLogs.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="p-8 text-center text-slate-400 dark:text-slate-500 italic">No restore history</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
