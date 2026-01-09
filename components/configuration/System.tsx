

import React, { useState, useEffect } from 'react';
import { Archive, Save, Clock, RefreshCw, Play, Sheet, Link as LinkIcon, CheckCircle, XCircle, AlertTriangle, FileUp, Trash2, Search, CloudOff } from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { api } from '../../services/api';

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
        <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
          <Clock size={20} className="text-cement-600" /> Time & Date Settings
        </h3>
        <div className="bg-white border rounded-lg p-6 max-w-2xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-4">
            <div>
              <label className="block text-sm font-bold text-gray-600 mb-2">Factory Timezone</label>
              <select
                value={localTimeSettings.timezone}
                onChange={(e) => setLocalTimeSettings({ ...localTimeSettings, timezone: e.target.value })}
                className="w-full border border-gray-300 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white"
              >
                {IANA_TIMEZONES.map(tz => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-600 mb-2">Production Day Changeover</label>
              <input
                type="time"
                value={localTimeSettings.day_changeover_time}
                onChange={(e) => setLocalTimeSettings({ ...localTimeSettings, day_changeover_time: e.target.value })}
                className="w-full border border-gray-300 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none text-sm"
              />
            </div>
          </div>
          <p className="text-xs text-gray-500 mb-4">
            The changeover time determines when a production day ends. For example, a time of 23:00 means the new production day starts at 11 PM of the previous calendar day. This is crucial for accurate daily reports.
          </p>
          <div className="flex justify-end">
            <button
              onClick={handleSaveTimeSettings}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm"
            >
              <Save size={16} /> Save Time Settings
            </button>
          </div>
        </div>
      </div>

      {/* Google Sheets Integration */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
          <Sheet size={20} className="text-green-600" /> Google Sheets Integration
        </h3>
        <div className="bg-white border rounded-lg p-6 max-w-2xl space-y-6">
          <div className="flex gap-4 items-start">
            <div className="flex-none w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold ring-4 ring-white">1</div>
            <div className="flex-1">
              <h4 className="font-bold text-gray-800 flex items-center gap-2">Set Google Drive Folder {isFolderIdSaved && <CheckCircle size={16} className="text-green-500" />}</h4>
              <p className="text-xs text-gray-500 mb-2">Specify the folder where monthly reports will be saved.</p>
              <div className="flex gap-2"><input value={folderId} onChange={(e) => setFolderId(e.target.value)} className="w-full border border-gray-300 rounded-lg py-2 px-3 focus:ring-2 focus:ring-blue-500 outline-none font-mono text-sm" placeholder="e.g. 1a2b3c4d5e6f7g8h9i0j" /><button onClick={handleSaveGoogleSettings} className="bg-white border text-gray-600 px-4 rounded-lg hover:bg-gray-50 font-medium text-sm">Save</button></div>
            </div>
          </div>
          <div className={`flex gap-4 items-start transition-opacity ${!isFolderIdSaved ? 'opacity-50' : ''}`}>
            <div className="flex-none w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold ring-4 ring-white">2</div>
            <div className="flex-1">
              <h4 className="font-bold text-gray-800 flex items-center gap-2">Authorize Account {googleSettings?.connected && <CheckCircle size={16} className="text-green-500" />}</h4>
              <p className="text-xs text-gray-500 mb-2">Connect a Google Account to give CemLab permission to write files.</p>
              {googleSettings?.connected ? (<div className="bg-green-50 border border-green-200 rounded-lg p-3 flex justify-between items-center"><span className="text-sm text-green-800 font-medium">Connected as {googleSettings.email}</span><button onClick={handleDisconnectGoogle} className="text-red-600 text-xs font-bold hover:underline">Disconnect</button></div>) : (<button onClick={handleConnectGoogle} disabled={!isFolderIdSaved} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"><LinkIcon size={14} /> Connect Google Account</button>)}
              {!isFolderIdSaved && <p className="text-xs text-amber-700 mt-2 flex items-center gap-1.5"><AlertTriangle size={14} />You must save a Folder ID before you can connect an account.</p>}
            </div>
          </div>
          <div className="border-t pt-4 flex justify-between items-center">
            <div>
              <div className="text-sm font-bold text-gray-600">Overall Status</div>
              {(isFolderIdSaved && googleSettings?.connected) ? (<div className="flex items-center gap-2 text-green-600 text-sm mt-1"><CheckCircle size={16} /> Configuration Complete. Exports are active.</div>) : (<div className="flex items-center gap-2 text-red-600 text-sm mt-1"><XCircle size={16} /> Incomplete. Please finish all steps above.</div>)}
            </div>
          </div>
        </div>
      </div>

      {/* Google Sheets Export History */}
      <div>
        <div className="flex justify-between items-center mb-3"><h3 className="text-lg font-bold text-gray-800 flex items-center gap-2"><FileUp size={20} className="text-green-600" /> Google Sheets Export History</h3><button onClick={onRefresh} className="p-2 border rounded hover:bg-gray-50"><RefreshCw size={16} /></button></div>
        <div className="bg-white border rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b"><tr><th className="p-3">Executed At</th><th className="p-3">Status</th><th className="p-3 text-right">Records Exported</th><th className="p-3">Spreadsheet</th><th className="p-3">Message</th></tr></thead>
            <tbody className="divide-y">
              {exportLogs.map(log => (<tr key={log.id} className="hover:bg-gray-50"><td className="p-3 text-gray-600">{new Date(log.executed_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}</td><td className="p-3"><span className={`px-2 py-1 rounded text-xs font-bold ${log.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{log.status.toUpperCase()}</span></td><td className="p-3 text-right font-mono">{log.records_exported}</td><td className="p-3 text-xs text-gray-500 font-medium">{log.spreadsheet_name}</td><td className="p-3 text-gray-500 text-xs max-w-md truncate">{log.message}</td></tr>))}
              {exportLogs.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-gray-400">No export history found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backup Sync Section (formerly Archiving) */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
          <CloudOff size={20} className="text-cement-600" /> Redundant Backup Storage
        </h3>
        <div className="bg-white border rounded-lg p-6 max-w-2xl">
          <p className="text-sm text-gray-600 mb-4">
            Data disinkronkan secara berkala ke Neon Database sebagai backup redundant.
            Data <strong>TIDAK dihapus</strong> dari Supabase setelah sync - semua data tetap tersedia di Primary Storage.
          </p>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-blue-800">Last Backup Sync</div>
                <div className="text-lg font-mono text-blue-900">
                  {lastBackupSync ? new Date(lastBackupSync).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }) : 'Never synced'}
                </div>
              </div>
              <button
                onClick={handleRunBackupSync}
                disabled={runningSync}
                className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm flex items-center gap-2 hover:bg-blue-700 disabled:opacity-50"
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
          <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <Clock size={20} className="text-cement-600" /> Backup Sync History
          </h3>
          <button onClick={fetchBackupData} className="p-2 border rounded hover:bg-gray-50"><RefreshCw size={16} /></button>
        </div>
        <div className="bg-white border rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b"><tr><th className="p-3">Executed At</th><th className="p-3">Status</th><th className="p-3 text-right">Synced</th><th className="p-3">Message</th></tr></thead>
            <tbody className="divide-y">
              {backupSyncLogs.map(log => (<tr key={log.id} className="hover:bg-gray-50"><td className="p-3 text-gray-600">{new Date(log.executed_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}</td><td><span className={`px-2 py-1 rounded text-xs font-bold ${log.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{log.status.toUpperCase()}</span></td><td className="p-3 text-right font-mono">{log.records_moved}</td><td className="p-3 text-gray-500 text-xs max-w-md truncate">{log.message}</td></tr>))}
              {backupSyncLogs.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-400">No sync history found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Cleanup Section - NEW */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
          <Trash2 size={20} className="text-red-600" /> Data Cleanup
        </h3>
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 max-w-2xl">
          <div className="flex items-start gap-3 mb-4">
            <AlertTriangle size={20} className="text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-red-800 font-medium">Hati-hati: Menghapus data akan menghilangkannya dari Supabase secara permanen.</p>
              <p className="text-xs text-red-700 mt-1">Backup data tetap tersimpan di Neon database untuk recovery.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-bold text-red-800 mb-2">Hapus records sebelum tanggal:</label>
              <input
                type="date"
                value={cleanupDate}
                onChange={(e) => { setCleanupDate(e.target.value); setCleanupPreview(null); }}
                className="w-full border border-red-300 rounded-lg py-2 px-3 focus:ring-2 focus:ring-red-500 outline-none text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-red-800 mb-2">Filter by Sample (opsional):</label>
              <select
                value={cleanupSampleId}
                onChange={(e) => { setCleanupSampleId(e.target.value); setCleanupPreview(null); }}
                className="w-full border border-red-300 rounded-lg py-2 px-3 focus:ring-2 focus:ring-red-500 outline-none text-sm bg-white"
              >
                <option value="">Semua Sample</option>
                {samples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          {cleanupPreview && (
            <div className="bg-white border border-red-200 rounded-lg p-4 mb-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-lg font-bold text-red-800">{cleanupPreview.count.toLocaleString()} records</div>
                  <div className="text-xs text-red-600">
                    {cleanupPreview.oldestDate
                      ? `Oldest: ${new Date(cleanupPreview.oldestDate).toLocaleDateString('id-ID')}`
                      : 'No records found'
                    }
                  </div>
                </div>
                <div className="text-xs text-red-500">akan dihapus</div>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={handlePreviewCleanup}
              disabled={!cleanupDate || isPreviewing}
              className="bg-white border border-red-300 text-red-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-50 flex items-center gap-2 disabled:opacity-50"
            >
              {isPreviewing ? <div className="animate-spin w-4 h-4 border-2 border-red-600 rounded-full border-t-transparent" /> : <Search size={16} />}
              Preview
            </button>
            <button
              onClick={handleDeleteRecords}
              disabled={!cleanupPreview || cleanupPreview.count === 0 || isDeleting}
              className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isDeleting ? <div className="animate-spin w-4 h-4 border-2 border-white rounded-full border-t-transparent" /> : <Trash2 size={16} />}
              Delete Records
            </button>
          </div>
        </div>
      </div>


    </div>
  );
};