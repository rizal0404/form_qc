

import React, { useState, useEffect } from 'react';
import { Archive, Save, Clock, RefreshCw, Play, Sheet, Link as LinkIcon, CheckCircle, XCircle, AlertTriangle, FileUp, Trash2, Search, CloudOff } from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { api } from '../../services/apiProvider';

import { ArchivingLog, GoogleSettings, ExportLog, TimeSettings, SampleDefinition } from '../../types';
import { IANA_TIMEZONES } from '../../services/timeUtils';

interface Props {
  googleSettings: GoogleSettings | null;
  exportLogs: ExportLog[];
  timeSettings: TimeSettings | null;
  samples: SampleDefinition[];
  onRefresh: () => void;
  showMessage: (type: 'success' | 'error', text: string) => void;
}

export const System: React.FC<Props> = ({ googleSettings, exportLogs, timeSettings, samples, onRefresh, showMessage }) => {
  const [backupSyncLogs, setBackupSyncLogs] = useState<ArchivingLog[]>([]);
  const [runningSync, setRunningSync] = useState(false);

  const [lastBackupSync, setLastBackupSync] = useState<string | null>(null);

  const [localTimeSettings, setLocalTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00' });

  // Google Settings State
  const [folderId, setFolderId] = useState('');
  const isFolderIdSaved = !!googleSettings?.folderId && googleSettings.folderId.length > 5;

  // Data Cleanup State
  const [cleanupDate, setCleanupDate] = useState<string>('');
  const [cleanupSampleId, setCleanupSampleId] = useState<string>('');
  const [cleanupPreview, setCleanupPreview] = useState<{ count: number; oldestDate: string | null } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);

  useEffect(() => {
    fetchBackupData();
    if (googleSettings) {
      setFolderId(googleSettings.folderId);
    }
    if (timeSettings) {
      setLocalTimeSettings(timeSettings);
    }
    // Set default cleanup date to 6 months ago
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    setCleanupDate(sixMonthsAgo.toISOString().split('T')[0]);
  }, [googleSettings, timeSettings]);

  const fetchBackupData = async () => {
    try {
      const logs = await api.system.getBackupSyncLogs();
      setBackupSyncLogs(logs);
      const lastSync = await api.system.getLastBackupSync();
      setLastBackupSync(lastSync);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveTimeSettings = async () => {
    try {
      await api.system.updateTimeSettings(localTimeSettings);
      showMessage('success', 'Time settings updated successfully.');
      onRefresh();
    } catch (e: any) {
      showMessage('error', e.message);
    }
  };

  const handleSaveGoogleSettings = async () => {
    if (!folderId || folderId.length < 10) {
      showMessage('error', 'Please enter a valid Google Drive Folder ID.');
      return;
    }
    try {
      await api.system.updateGoogleFolderId(folderId);
      showMessage('success', 'Google Drive Folder ID saved.');
      onRefresh();
    } catch (e: any) { showMessage('error', e.message); }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm("Are you sure you want to disconnect your Google Account? This will stop automatic exports.")) return;
    try {
      await api.system.disconnectGoogleAccount();
      showMessage('success', 'Google Account disconnected.');
      onRefresh();
    } catch (e: any) { showMessage('error', e.message); }
  };

  const handleConnectGoogle = () => {
    if (!supabase) {
      showMessage('error', 'Google OAuth tidak tersedia dalam mode REST/VPS. Fitur ini hanya tersedia di mode Supabase.');
      return;
    }
    sessionStorage.setItem('cemlab_pending_sheets_oauth', 'true');
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets',
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
        redirectTo: window.location.origin + window.location.pathname + '#config'
      },
    });
  };

  const handleRunBackupSync = async () => {
    setRunningSync(true);
    try {
      const result = await api.system.runManualBackupSync();
      if (result && result.error) {
        showMessage('error', result.error);
      } else {
        showMessage('success', `Backup sync completed. ${result?.message || ''}`);
        setTimeout(fetchBackupData, 2000);
      }
    } catch (e: any) {
      showMessage('error', `Failed to run backup sync: ${e.message}`);
    } finally {
      setRunningSync(false);
    }
  };

  // Data Cleanup Functions
  const handlePreviewCleanup = async () => {
    if (!cleanupDate) {
      showMessage('error', 'Please select a date.');
      return;
    }
    setIsPreviewing(true);
    try {
      const result = await api.system.getRecordsToDeleteCount(
        new Date(cleanupDate),
        cleanupSampleId || undefined
      );
      setCleanupPreview(result);
    } catch (e: any) {
      showMessage('error', e.message);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleDeleteRecords = async () => {
    if (!cleanupDate || !cleanupPreview || cleanupPreview.count === 0) {
      showMessage('error', 'No records to delete.');
      return;
    }

    const confirmed = window.confirm(
      `⚠️ PERINGATAN: Anda akan menghapus ${cleanupPreview.count.toLocaleString()} records dari Supabase.\n\n` +
      `Data yang dihapus:\n` +
      `• Sebelum: ${new Date(cleanupDate).toLocaleDateString('id-ID')}\n` +
      `• Sample: ${cleanupSampleId ? samples.find(s => s.id === cleanupSampleId)?.name : 'Semua Sample'}\n\n` +
      `Backup data tetap tersimpan di Neon database.\n\n` +
      `Lanjutkan penghapusan?`
    );

    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const result = await api.system.deleteOldRecords(
        new Date(cleanupDate),
        cleanupSampleId || undefined
      );
      showMessage('success', `Berhasil menghapus ${result?.deleted_count || 0} records.`);
      setCleanupPreview(null);
      onRefresh();
    } catch (e: any) {
      showMessage('error', e.message);
    } finally {
      setIsDeleting(false);
    }
  };





  return (
    <div className="space-y-8">
      {/* Time & Date Settings */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
          <Clock size={20} className="text-cement-600 dark:text-cement-400" /> Time & Date Settings
        </h3>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 max-w-2xl transition-colors shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-4">
            <div>
              <label className="block text-sm font-bold text-gray-600 dark:text-slate-400 mb-2 uppercase tracking-wider text-xs">Factory Timezone</label>
              <div className="relative">
                <select
                  value={localTimeSettings.timezone}
                  onChange={(e) => setLocalTimeSettings({ ...localTimeSettings, timezone: e.target.value })}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors appearance-none"
                >
                  {IANA_TIMEZONES.map(tz => <option key={tz} value={tz} className="dark:bg-slate-900">{tz}</option>)}
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                  <RefreshCw size={14} className="animate-spin-slow" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-600 dark:text-slate-400 mb-2 uppercase tracking-wider text-xs">Production Day Changeover</label>
              <input
                type="time"
                value={localTimeSettings.day_changeover_time}
                onChange={(e) => setLocalTimeSettings({ ...localTimeSettings, day_changeover_time: e.target.value })}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors"
              />
            </div>
          </div>
          <p className="text-xs text-gray-500 dark:text-slate-500 mb-4 leading-relaxed transition-colors">
            The changeover time determines when a production day ends. For example, a time of 23:00 means the new production day starts at 11 PM of the previous calendar day. This is crucial for accurate daily reports.
          </p>
          <div className="flex justify-end">
            <button
              onClick={handleSaveTimeSettings}
              className="bg-blue-600 dark:bg-blue-500 text-white px-6 py-2 rounded-xl font-bold hover:bg-blue-500 dark:hover:bg-blue-400 transition-all flex items-center gap-2 text-sm shadow-lg shadow-blue-200/20 dark:shadow-blue-900/40"
            >
              <Save size={16} /> Save Time Settings
            </button>
          </div>
        </div>
      </div>

      {/* Google Sheets Integration */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
          <Sheet size={20} className="text-emerald-600 dark:text-emerald-400" /> Google Sheets Integration
        </h3>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 max-w-2xl space-y-6 transition-colors shadow-sm">
          <div className="flex gap-4 items-start">
            <div className="flex-none w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold ring-4 ring-white dark:ring-slate-800 transition-colors">1</div>
            <div className="flex-1">
              <h4 className="font-bold text-gray-800 dark:text-white flex items-center gap-2 transition-colors">Set Google Drive Folder {isFolderIdSaved && <CheckCircle size={16} className="text-emerald-500" />}</h4>
              <p className="text-xs text-gray-500 dark:text-slate-500 mb-2 transition-colors">Specify the folder where monthly reports will be saved.</p>
              <div className="flex gap-2">
                <input
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors"
                  placeholder="e.g. 1a2b3c4d5e6f7g8h9i0j"
                />
                <button onClick={handleSaveGoogleSettings} className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-4 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 font-bold text-sm transition-colors border border-slate-200 dark:border-slate-700">Save</button>
              </div>
            </div>
          </div>
          <div className={`flex gap-4 items-start transition-opacity ${!isFolderIdSaved ? 'opacity-50' : ''}`}>
            <div className="flex-none w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold ring-4 ring-white dark:ring-slate-800 transition-colors">2</div>
            <div className="flex-1">
              <h4 className="font-bold text-gray-800 dark:text-white flex items-center gap-2 transition-colors">Authorize Account {googleSettings?.connected && <CheckCircle size={16} className="text-emerald-500" />}</h4>
              <p className="text-xs text-gray-500 dark:text-slate-500 mb-2 transition-colors">Connect a Google Account to give CemLab permission to write files.</p>
              {googleSettings?.connected ? (
                <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3 flex justify-between items-center transition-colors">
                  <span className="text-sm text-emerald-800 dark:text-emerald-400 font-bold transition-colors">Connected as {googleSettings.email}</span>
                  <button onClick={handleDisconnectGoogle} className="text-red-600 dark:text-red-400 text-xs font-bold hover:underline transition-colors">Disconnect</button>
                </div>
              ) : (
                <button
                  onClick={handleConnectGoogle}
                  disabled={!isFolderIdSaved}
                  className="bg-blue-600 dark:bg-blue-500 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-500 dark:hover:bg-blue-400 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-blue-200/20 dark:shadow-blue-900/40"
                >
                  <LinkIcon size={14} /> Connect Google Account
                </button>
              )}
              {!isFolderIdSaved && <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 flex items-center gap-1.5 transition-colors font-medium"><AlertTriangle size={14} />You must save a Folder ID before you can connect an account.</p>}
            </div>
          </div>
          <div className="border-t border-slate-100 dark:border-white/10 pt-4 flex justify-between items-center transition-colors">
            <div>
              <div className="text-sm font-bold text-slate-600 dark:text-slate-400 transition-colors">Overall Status</div>
              {(isFolderIdSaved && googleSettings?.connected) ? (
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-sm mt-1 font-bold transition-colors">
                  <CheckCircle size={16} /> Configuration Complete. Exports are active.
                </div>
              ) : (
                <div className="flex items-center gap-2 text-red-600 dark:text-red-400 text-sm mt-1 font-bold transition-colors">
                  <XCircle size={16} /> Incomplete. Please finish all steps above.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Google Sheets Export History */}
      <div>
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-lg font-bold text-gray-800 dark:text-white flex items-center gap-2 transition-colors">
            <FileUp size={20} className="text-emerald-600 dark:text-emerald-400" /> Google Sheets Export History
          </h3>
          <button onClick={onRefresh} className="p-2 border border-slate-200 dark:border-white/10 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400">
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden shadow-sm transition-colors">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 transition-colors">
              <tr>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Executed At</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Status</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs text-right">Records Exported</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Spreadsheet</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {exportLogs.map(log => (
                <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                  <td className="p-3 text-slate-600 dark:text-slate-400 font-medium">
                    {new Date(log.executed_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded text-xs font-bold transition-colors ${log.status === 'success' ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
                      {log.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="p-3 text-right font-mono text-slate-700 dark:text-slate-300">{log.records_exported}</td>
                  <td className="p-3 text-xs text-slate-500 dark:text-slate-500 font-medium">{log.spreadsheet_name}</td>
                  <td className="p-3 text-slate-500 dark:text-slate-400 text-xs max-w-md truncate">{log.message}</td>
                </tr>
              ))}
              {exportLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-slate-400 dark:text-slate-500 italic transition-colors">
                    No export history found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backup Sync Section (formerly Archiving) */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
          <CloudOff size={20} className="text-indigo-600 dark:text-indigo-400" /> Redundant Backup Storage
        </h3>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl p-6 max-w-2xl transition-colors shadow-sm">
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4 leading-relaxed transition-colors">
            Data disinkronkan secara berkala ke Neon Database sebagai backup redundant.
            Data <strong>TIDAK dihapus</strong> dari Supabase setelah sync - semua data tetap tersedia di Primary Storage.
          </p>
          <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-500/30 rounded-xl p-4 mb-4 transition-colors">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-indigo-800 dark:text-indigo-400 uppercase tracking-widest mb-1">Last Backup Sync</div>
                <div className="text-xl font-mono text-indigo-900 dark:text-slate-200 font-bold">
                  {lastBackupSync ? new Date(lastBackupSync).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : 'Never synced'}
                </div>
              </div>
              <button
                onClick={handleRunBackupSync}
                disabled={runningSync}
                className="bg-indigo-600 dark:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 hover:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-50 transition-all shadow-lg shadow-indigo-200/20 dark:shadow-indigo-900/40"
              >
                {runningSync ? <div className="animate-spin w-4 h-4 border-2 border-white rounded-full border-t-transparent" /> : <Play size={16} />}
                Sync Now
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Backup Sync History */}
      <div>
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-lg font-bold text-gray-800 dark:text-white flex items-center gap-2 transition-colors">
            <Clock size={20} className="text-indigo-600 dark:text-indigo-400" /> Backup Sync History
          </h3>
          <button onClick={fetchBackupData} className="p-2 border border-slate-200 dark:border-white/10 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400">
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden shadow-sm transition-colors">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-white/10 transition-colors">
              <tr>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Executed At</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Status</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs text-right">Synced</th>
                <th className="p-3 text-slate-500 dark:text-slate-400 font-bold uppercase text-xs">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {backupSyncLogs.map(log => (
                <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                  <td className="p-3 text-slate-600 dark:text-slate-400 font-medium">
                    {new Date(log.executed_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}
                  </td>
                  <td>
                    <span className={`px-2 py-1 rounded text-xs font-bold transition-colors ${log.status === 'success' ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
                      {log.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="p-3 text-right font-mono text-slate-700 dark:text-slate-300">{log.records_moved}</td>
                  <td className="p-3 text-slate-500 dark:text-slate-400 text-xs max-w-md truncate">{log.message}</td>
                </tr>
              ))}
              {backupSyncLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-10 text-center text-slate-400 dark:text-slate-500 italic transition-colors">
                    No sync history found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Cleanup Section - NEW */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 dark:text-white mb-3 flex items-center gap-2 transition-colors">
          <Trash2 size={20} className="text-rose-600 dark:text-rose-400" /> Data Cleanup
        </h3>
        <div className="bg-rose-50 dark:bg-rose-900/10 border border-rose-200 dark:border-rose-500/30 rounded-xl p-6 max-w-2xl transition-colors shadow-sm">
          <div className="flex items-start gap-4 mb-6">
            <div className="p-2 bg-rose-100 dark:bg-rose-900/30 rounded-lg text-rose-600 dark:text-rose-400 transition-colors">
              <AlertTriangle size={24} />
            </div>
            <div>
              <p className="text-sm text-rose-800 dark:text-rose-200 font-bold transition-colors">Hati-hati: Menghapus data akan menghilangkannya dari Supabase secara permanen.</p>
              <p className="text-xs text-rose-700/80 dark:text-rose-400/80 mt-1 transition-colors leading-relaxed">Backup data tetap tersimpan di Neon database untuk recovery operasional jika diperlukan.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-xs font-bold text-rose-800 dark:text-rose-400 mb-2 uppercase tracking-wider">Hapus records sebelum tanggal:</label>
              <input
                type="date"
                value={cleanupDate}
                onChange={(e) => { setCleanupDate(e.target.value); setCleanupPreview(null); }}
                className="w-full border border-rose-200 dark:border-rose-500/30 rounded-xl py-2.5 px-3 focus:ring-2 focus:ring-rose-500 outline-none text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-rose-800 dark:text-rose-400 mb-2 uppercase tracking-wider">Filter by Sample (opsional):</label>
              <select
                value={cleanupSampleId}
                onChange={(e) => { setCleanupSampleId(e.target.value); setCleanupPreview(null); }}
                className="w-full border border-rose-200 dark:border-rose-500/30 rounded-xl py-2.5 px-3 focus:ring-2 focus:ring-rose-500 outline-none text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors appearance-none"
              >
                <option value="" className="dark:bg-slate-900">Semua Sample</option>
                {samples.map(s => <option key={s.id} value={s.id} className="dark:bg-slate-900">{s.name}</option>)}
              </select>
            </div>
          </div>

          {cleanupPreview && (
            <div className="bg-white dark:bg-slate-800/50 border border-rose-200 dark:border-rose-500/20 rounded-xl p-4 mb-6 transition-colors shadow-inner">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 transition-colors">{cleanupPreview.count.toLocaleString()} <span className="text-sm font-medium">records</span></div>
                  <div className="text-xs text-rose-600 dark:text-rose-500 mt-1 transition-colors">
                    {cleanupPreview.oldestDate
                      ? `Oldest: ${new Date(cleanupPreview.oldestDate).toLocaleDateString('id-ID')}`
                      : 'No records found'
                    }
                  </div>
                </div>
                <div className="text-xs font-bold text-rose-500 dark:text-rose-600 uppercase tracking-widest">akan dihapus</div>
              </div>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={handlePreviewCleanup}
              disabled={!cleanupDate || isPreviewing}
              className="px-6 py-2.5 border border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 rounded-xl text-sm font-bold hover:bg-rose-50 dark:hover:bg-rose-900/20 flex items-center gap-2 disabled:opacity-50 transition-all"
            >
              {isPreviewing ? <div className="animate-spin w-4 h-4 border-2 border-rose-600 dark:border-rose-400 rounded-full border-t-transparent" /> : <Search size={16} />}
              Preview
            </button>
            <button
              onClick={handleDeleteRecords}
              disabled={!cleanupPreview || cleanupPreview.count === 0 || isDeleting}
              className="flex-1 bg-rose-600 dark:bg-rose-500 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-rose-700 dark:hover:bg-rose-400 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-rose-200/20 dark:shadow-rose-900/40"
            >
              {isDeleting ? <div className="animate-spin w-4 h-4 border-2 border-white rounded-full border-t-transparent" /> : <Trash2 size={16} />}
              Delete Records Permanently
            </button>
          </div>
        </div>
      </div>


    </div>
  );
};