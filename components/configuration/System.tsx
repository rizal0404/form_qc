

import React, { useState, useEffect } from 'react';
import { Archive, Save, Clock, RefreshCw, Play, Database, Eraser, Sheet, Link as LinkIcon, CheckCircle, XCircle, AlertTriangle, FileUp, Globe } from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { api } from '../../services/api';
import { MOCK_PLANTS, MOCK_UNITS, MOCK_SUB_UNITS, MOCK_SAMPLES, MOCK_PARAMS, MOCK_TEMPLATES, MOCK_SHIFTS, MOCK_OPERATORS } from '../../constants';
import { ArchivingLog, GoogleSettings, ExportLog, TimeSettings } from '../../types';
import { IANA_TIMEZONES } from '../../services/timeUtils';

interface Props {
  googleSettings: GoogleSettings | null;
  exportLogs: ExportLog[];
  timeSettings: TimeSettings | null;
  onRefresh: () => void;
  showMessage: (type: 'success' | 'error', text: string) => void;
}

export const System: React.FC<Props> = ({ googleSettings, exportLogs, timeSettings, onRefresh, showMessage }) => {
  const [retentionDays, setRetentionDays] = useState<number>(30);
  const [archivingLogs, setArchivingLogs] = useState<ArchivingLog[]>([]);
  const [runningArchiver, setRunningArchiver] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [loading, setLoading] = useState(false);

  const [localTimeSettings, setLocalTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00' });

  // Google Settings State
  const [folderId, setFolderId] = useState('');
  const isFolderIdSaved = !!googleSettings?.folderId && googleSettings.folderId.length > 5;

  useEffect(() => {
    fetchArchivingData();
    if (googleSettings) {
      setFolderId(googleSettings.folderId);
    }
    if (timeSettings) {
      setLocalTimeSettings(timeSettings);
    }
  }, [googleSettings, timeSettings]);

  const fetchArchivingData = async () => {
    try {
      const days = await api.system.getRetentionDays();
      setRetentionDays(days);
      const logs = await api.system.getArchivingLogs();
      setArchivingLogs(logs);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveRetention = async () => {
    try {
      await api.system.updateRetentionDays(retentionDays);
      showMessage('success', 'Retention period updated.');
    } catch (e: any) {
      showMessage('error', e.message);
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
      onRefresh(); // Refresh to update saved status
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
    // Set flag to indicate this is a Google Sheets OAuth flow (not login OAuth)
    // App.tsx will check this flag to know whether to capture the token
    sessionStorage.setItem('cemlab_pending_sheets_oauth', 'true');

    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/spreadsheets',
        queryParams: {
          access_type: 'offline',
          prompt: 'consent', // Important to ensure refresh token is always sent
        },
        redirectTo: window.location.origin + window.location.pathname + '#config'
      },
    });
  };

  const handleRunArchiver = async () => {
    setRunningArchiver(true);
    try {
      const result = await api.system.runManualArchiver();
      if (result && result.error) {
        showMessage('error', result.error);
      } else {
        showMessage('success', `Archiver job started. ${result?.message || ''}`);
        setTimeout(fetchArchivingData, 2000);
      }
    } catch (e: any) {
      showMessage('error', `Failed to run archiver: ${e.message}`);
    } finally {
      setRunningArchiver(false);
    }
  };

  const handleSeedData = async () => {
    setSeeding(true);
    try {
      const idMap: Record<string, string> = {};

      const { data: existingTemplates } = await supabase.from('parameter_templates').select('code');
      const existingCodes = new Set(existingTemplates?.map(t => t.code));
      for (const t of MOCK_TEMPLATES) {
        if (!existingCodes.has(t.code)) {
          await supabase.from('parameter_templates').insert({
            name: t.name, code: t.code, unit: t.unit, is_calculated: t.is_calculated, formula: t.formula
          });
        }
      }

      const { data: existingShifts } = await supabase.from('shifts').select('code');
      const existingShiftCodes = new Set(existingShifts?.map(s => s.code));
      for (const sh of MOCK_SHIFTS) {
        if (!existingShiftCodes.has(sh.code)) {
          await supabase.from('shifts').insert({ name: sh.name, code: sh.code, start_time: sh.start_time, end_time: sh.end_time });
        }
      }

      const { data: existingOps } = await supabase.from('operators').select('name');
      const existingOpNames = new Set(existingOps?.map(o => o.name));
      for (const op of MOCK_OPERATORS) {
        if (!existingOpNames.has(op.name)) {
          await supabase.from('operators').insert({ name: op.name, employee_code: op.employee_code, is_active: op.is_active });
        }
      }

      for (const p of MOCK_PLANTS) {
        const { data: existing } = await supabase.from('plants').select('id').eq('name', p.name).maybeSingle();
        if (existing) idMap[p.id] = existing.id;
        else {
          const { data, error } = await supabase.from('plants').insert({ name: p.name }).select().single();
          if (error) throw error;
          idMap[p.id] = data.id;
        }
      }

      for (const u of MOCK_UNITS) {
        const realPlantId = idMap[u.plant_id];
        if (!realPlantId) continue;
        const { data: existing } = await supabase.from('units').select('id').eq('plant_id', realPlantId).eq('name', u.name).maybeSingle();
        if (existing) idMap[u.id] = existing.id;
        else {
          const { data, error } = await supabase.from('units').insert({ plant_id: realPlantId, name: u.name }).select().single();
          if (error) throw error;
          idMap[u.id] = data.id;
        }
      }

      for (const su of MOCK_SUB_UNITS) {
        const realUnitId = idMap[su.unit_id];
        if (!realUnitId) continue;
        const { data: existing } = await supabase.from('sub_units').select('id').eq('unit_id', realUnitId).eq('name', su.name).maybeSingle();
        if (existing) idMap[su.id] = existing.id;
        else {
          const { data, error } = await supabase.from('sub_units').insert({ unit_id: realUnitId, name: su.name }).select().single();
          if (error) throw error;
          idMap[su.id] = data.id;
        }
      }

      for (const s of MOCK_SAMPLES) {
        const realSubUnitId = idMap[s.sub_unit_id];
        if (!realSubUnitId) continue;
        const { data: existing } = await supabase.from('sample_definitions').select('id').eq('sub_unit_id', realSubUnitId).eq('name', s.name).maybeSingle();
        if (existing) idMap[s.id] = existing.id;
        else {
          const { data, error } = await supabase.from('sample_definitions').insert({
            sub_unit_id: realSubUnitId, name: s.name, category: s.category, product_type: s.product_type, schedule_interval_hours: s.schedule_interval_hours, is_active: true
          }).select().single();
          if (error) throw error;
          idMap[s.id] = data.id;
        }
      }

      for (const p of MOCK_PARAMS) {
        const realSampleId = idMap[p.sample_definition_id];
        if (realSampleId) {
          const { count } = await supabase.from('parameters').select('*', { count: 'exact', head: true }).eq('sample_definition_id', realSampleId).eq('code', p.code);
          if (count === 0) {
            await supabase.from('parameters').insert({
              sample_definition_id: realSampleId, name: p.name, code: p.code, unit: p.unit, is_calculated: p.is_calculated, formula: p.formula, order_index: p.order_index, min_valid: p.min_valid, max_valid: p.max_valid, is_displayed_on_card: p.is_displayed_on_card, parameter_type: p.parameter_type
            });
          }
        }
      }
      showMessage('success', 'Database seeded/updated successfully!');
      onRefresh();
    } catch (e: any) {
      showMessage('error', e.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleCleanLibraryDuplicates = async () => {
    setLoading(true);
    try {
      const { data: allTemplates } = await supabase.from('parameter_templates').select('*');
      if (!allTemplates) { setLoading(false); return; }

      const seenCodes = new Set();
      const duplicates: string[] = [];

      for (const t of allTemplates) {
        if (seenCodes.has(t.code)) {
          duplicates.push(t.id);
        } else {
          seenCodes.add(t.code);
        }
      }

      if (duplicates.length > 0) {
        const { error } = await supabase.from('parameter_templates').delete().in('id', duplicates);
        if (error) throw error;
        showMessage('success', `Removed ${duplicates.length} duplicate templates.`);
        onRefresh();
      } else {
        showMessage('success', 'No duplicates found.');
      }
    } catch (e: any) {
      showMessage('error', e.message);
    } finally {
      setLoading(false);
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

      {/* Archiving Section */}
      <div>
        <h3 className="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2"><Archive size={20} className="text-cement-600" /> Data Lifecycle Settings</h3>
        <div className="bg-white border rounded-lg p-6 max-w-2xl">
          <div className="flex items-end gap-4 mb-4">
            <div className="flex-1"><label className="block text-sm font-bold text-gray-600 mb-2">Retention Period (Days)</label><div className="relative"><input type="number" value={retentionDays} onChange={(e) => setRetentionDays(parseInt(e.target.value))} className="w-full border border-gray-300 rounded-lg py-3 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-lg font-mono" /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 text-sm">days</span></div></div>
            <button onClick={handleSaveRetention} className="bg-blue-600 text-white px-6 py-3.5 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center gap-2"><Save size={18} /> Save Settings</button>
          </div>
          <p className="text-sm text-gray-500">Data older than this period in the Hot Storage (Supabase) will be automatically moved to Cold Archive (Neon) to save costs and improve performance.</p>
        </div>
      </div>

      {/* Manual Trigger & Logs */}
      <div>
        <div className="flex justify-between items-center mb-3"><h3 className="text-lg font-bold text-gray-800 flex items-center gap-2"><Clock size={20} className="text-cement-600" /> Archiving Execution History</h3><div className="flex gap-2"><button onClick={fetchArchivingData} className="p-2 border rounded hover:bg-gray-50"><RefreshCw size={16} /></button><button onClick={handleRunArchiver} disabled={runningArchiver} className="bg-cement-800 text-white px-4 py-2 rounded text-sm flex items-center gap-2 hover:bg-cement-900 disabled:opacity-50">{runningArchiver ? <div className="animate-spin w-4 h-4 border-2 border-white rounded-full border-t-transparent" /> : <Play size={16} />} Run Archiver Now</button></div></div>
        <div className="bg-white border rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-gray-50 border-b"><tr><th className="p-3">Executed At</th><th className="p-3">Status</th><th className="p-3 text-right">Moved</th><th className="p-3 text-right">Deleted</th><th className="p-3">Message</th></tr></thead>
            <tbody className="divide-y">
              {archivingLogs.map(log => (<tr key={log.id} className="hover:bg-gray-50"><td className="p-3 text-gray-600">{new Date(log.executed_at).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })}</td><td><span className={`px-2 py-1 rounded text-xs font-bold ${log.status === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{log.status.toUpperCase()}</span></td><td className="p-3 text-right font-mono">{log.records_moved}</td><td className="p-3 text-right font-mono">{log.records_deleted}</td><td className="p-3 text-gray-500 text-xs max-w-md truncate">{log.message}</td></tr>))}
              {archivingLogs.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-gray-400">No archiving history found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="border-t pt-8">
        <h3 className="text-lg font-bold text-gray-800 mb-4 flex items-center gap-2"><Database size={20} className="text-cement-600" /> Data Management</h3>
        <div className="space-y-6 max-w-lg">
          <div className="bg-blue-50 p-6 rounded-lg border border-blue-100"><h3 className="font-bold text-blue-900 mb-2">Initialize Database</h3><p className="text-sm text-blue-700 mb-4">If your database is empty, use this to populate it with a standard Cement Factory template (Semen Tonasa).</p><button onClick={handleSeedData} disabled={seeding} className="bg-blue-600 text-white px-4 py-2 rounded shadow hover:bg-blue-700 disabled:opacity-50 transition-colors">{seeding ? 'Seeding...' : 'Seed Mock Data'}</button></div>
          <div className="bg-amber-50 p-6 rounded-lg border border-amber-100"><h3 className="font-bold text-amber-900 mb-2">Clean Up</h3><p className="text-sm text-amber-700 mb-4">Scan the Parameter Library for duplicates and remove them, keeping only one instance of each code.</p><button onClick={handleCleanLibraryDuplicates} disabled={loading} className="bg-white border border-amber-200 text-amber-800 px-4 py-2 rounded shadow-sm hover:bg-amber-50 flex items-center gap-2"><Eraser size={16} /> Clean Library Duplicates</button></div>
        </div>
      </div>
    </div>
  );
};