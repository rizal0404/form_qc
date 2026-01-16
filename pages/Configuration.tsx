
import React, { useState, useEffect, useCallback } from 'react';
import {
  Database, ArrowLeft, Factory,
  Settings2, AlertCircle, CheckCircle, FlaskConical, Users, Archive, Library, UserCog, ClipboardList, Container, Droplets, Target, MessageCircle, HardDrive
} from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import {
  Plant, ProductionUnit, SampleDefinition, AnalysisParameter, ParameterTemplate,
  Shift, Operator, SubUnit, SampleCategoryDefinition, ProductType, GoogleSettings, ExportLog, TimeSettings
} from '../types';
import { Organization } from '../components/configuration/Organization';
import { System } from '../components/configuration/System';
import { StructureAndSamples } from '../components/configuration/StructureAndSamples';
import { Parameters } from '../components/configuration/Parameters';
import { ParameterLibrary } from '../components/configuration/Parameter_Library';
import { UserManagement } from '../components/configuration/UserManagement';
import { api } from '../services/api';
import { HourlyReportConfig } from '../components/configuration/HourlyReportConfig';
import { SiloAndDustConfig } from '../components/configuration/SiloAndDustConfig';
import { MoistureConfig } from '../components/configuration/MoistureConfig';
import { QualityTargetsConfig } from '../components/configuration/QualityTargetsConfig';
import { WhatsAppRecipientsConfig } from '../components/configuration/WhatsAppRecipientsConfig';
import { BackupRestore } from '../components/configuration/BackupRestore';

export const Configuration: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<'structure' | 'samples' | 'parameters' | 'library' | 'organization' | 'archiving' | 'users' | 'hourly' | 'silo' | 'moisture' | 'targets' | 'whatsapp' | 'backup'>('structure');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Data State
  const [plants, setPlants] = useState<Plant[]>([]);
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [templates, setTemplates] = useState<ParameterTemplate[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [sampleCategories, setSampleCategories] = useState<SampleCategoryDefinition[]>([]);
  const [productTypes, setProductTypes] = useState<ProductType[]>([]);
  const [googleSettings, setGoogleSettings] = useState<GoogleSettings | null>(null);
  const [exportLogs, setExportLogs] = useState<ExportLog[]>([]);
  const [timeSettings, setTimeSettings] = useState<TimeSettings | null>(null);
  const [dataEntryStatus, setDataEntryStatus] = useState<boolean>(true);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        p, u, su, s, pm, t, sh, op, sc, pt, gs, el, ts
      ] = await Promise.all([
        api.plants.getAll(),
        api.units.getAll(),
        api.subUnits.getAll(),
        api.samples.getAll(),
        api.parameters.getAll(),
        api.templates.getAll(),
        api.org.getShifts(),
        api.org.getOperators(),
        api.org.getSampleCategories(),
        api.org.getProductTypes(),
        api.system.getGoogleSettings(),
        api.system.getExportLogs(),
        api.system.getTimeSettings()
      ]);

      setPlants(p || []);
      setUnits(u || []);
      setSubUnits(su || []);
      setSamples(s || []);
      setParameters(pm || []);
      setTemplates(t || []);
      setShifts(sh || []);
      setOperators(op || []);
      setSampleCategories(sc || []);
      setProductTypes(pt || []);
      setGoogleSettings(gs);
      setExportLogs(el || []);
      setTimeSettings(ts);

      // Fetch Data Entry Status separately as it's a simple boolean
      const des = await api.system.getDataEntryStatus();
      setDataEntryStatus(des);

      // Check if user is admin
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('role')
          .eq('id', user.id)
          .single();
        setIsAdmin(profile?.role === 'admin');
      }
    } catch (error) {
      console.error("Failed to fetch configuration data:", error);
      showMessage('error', 'Could not load all configuration data. Ensure you have admin permissions.');
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const TabButton = ({ isActive, onClick, icon: Icon, label }: any) => (
    <button
      onClick={onClick}
      className={`w-full text-left px-4 py-3 rounded-md text-sm font-medium flex items-center gap-3 transition-all ${isActive
        ? 'bg-white dark:bg-slate-800 shadow-sm text-blue-600 dark:text-blue-400 ring-1 ring-gray-200 dark:ring-slate-700'
        : 'text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800'}`}
    >
      <Icon size={18} /> {label}
    </button>
  );

  return (
    <div className="h-screen bg-slate-50 dark:bg-slate-950 p-6 relative flex flex-col overflow-hidden transition-colors">
      <div className="max-w-7xl mx-auto w-full bg-white dark:bg-slate-900 rounded-lg shadow-lg border border-gray-200 dark:border-slate-800 h-full flex flex-col overflow-hidden transition-colors">
        {/* Header */}
        <div className="flex-shrink-0 px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex justify-between items-center bg-gray-50 dark:bg-slate-900/50 rounded-t-lg transition-colors">
          <div className="flex items-center gap-3">
            <button onClick={onBack} className="p-2 hover:bg-gray-200 dark:hover:bg-slate-800 rounded-full text-gray-600 dark:text-slate-400 transition-colors">
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1 className="text-xl font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2 transition-colors">
                <Settings2 className="text-cement-600 dark:text-cement-400" />
                System Configuration
              </h1>
              <p className="text-xs text-gray-500 dark:text-slate-500 transition-colors">Manage Factory Structure and Quality Standards</p>
            </div>
          </div>
          {message && (
            <div className={`px-4 py-2 rounded text-sm flex items-center gap-2 animate-fade-in-up transition-colors ${message.type === 'success' ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'}`}>
              {message.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
              {message.text}
            </div>
          )}
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar Tabs */}
          <div className="w-64 bg-gray-50 dark:bg-slate-900/50 border-r border-gray-200 dark:border-slate-800 p-4 space-y-2 overflow-y-auto flex-shrink-0 transition-colors">
            <div className="px-2 text-xs font-bold text-gray-400 dark:text-slate-600 uppercase mb-1 mt-2">Factory Setup</div>
            <TabButton isActive={activeTab === 'structure'} onClick={() => setActiveTab('structure')} icon={Factory} label="Structure" />
            <TabButton isActive={activeTab === 'samples'} onClick={() => setActiveTab('samples')} icon={FlaskConical} label="Samples" />

            <div className="border-t border-gray-200 dark:border-slate-800 my-2 pt-2"></div>
            <div className="px-2 text-xs font-bold text-gray-400 dark:text-slate-600 uppercase mb-1">Quality Control</div>
            <TabButton isActive={activeTab === 'library'} onClick={() => setActiveTab('library')} icon={Library} label="Parameter Library" />
            <TabButton isActive={activeTab === 'parameters'} onClick={() => setActiveTab('parameters')} icon={Settings2} label="Sample Parameters" />
            <TabButton isActive={activeTab === 'hourly'} onClick={() => setActiveTab('hourly')} icon={ClipboardList} label="Hourly Report" />
            <TabButton isActive={activeTab === 'moisture'} onClick={() => setActiveTab('moisture')} icon={Droplets} label="Moisture Report" />
            <TabButton isActive={activeTab === 'targets'} onClick={() => setActiveTab('targets')} icon={Target} label="Quality Targets" />

            <div className="border-t border-gray-200 dark:border-slate-800 my-2 pt-2"></div>
            <div className="px-2 text-xs font-bold text-gray-400 dark:text-slate-600 uppercase mb-1">General</div>
            <TabButton isActive={activeTab === 'organization'} onClick={() => setActiveTab('organization')} icon={Users} label="Organization" />
            <TabButton isActive={activeTab === 'silo'} onClick={() => setActiveTab('silo')} icon={Container} label="Silo & Dust" />
            <TabButton isActive={activeTab === 'users'} onClick={() => setActiveTab('users')} icon={UserCog} label="User Management" />
            <TabButton isActive={activeTab === 'archiving'} onClick={() => setActiveTab('archiving')} icon={Archive} label="System & Data" />
            <TabButton isActive={activeTab === 'backup'} onClick={() => setActiveTab('backup')} icon={HardDrive} label="Backup & Restore" />
            <TabButton isActive={activeTab === 'whatsapp'} onClick={() => setActiveTab('whatsapp')} icon={MessageCircle} label="WhatsApp" />
          </div>

          {/* Content Area */}
          <div className="flex-1 p-8 overflow-y-auto relative">
            {loading && <div className="text-gray-400 flex items-center gap-2"><div className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full"></div> Loading...</div>}

            {!loading && (activeTab === 'structure' || activeTab === 'samples') && (
              <StructureAndSamples
                plants={plants}
                units={units}
                subUnits={subUnits}
                samples={samples}
                setSamples={setSamples}
                sampleCategories={sampleCategories}
                productTypes={productTypes}
                onRefresh={fetchData}
                showMessage={showMessage}
                activeTab={activeTab === 'structure' ? 'structure' : 'samples'}
              />
            )}

            {!loading && activeTab === 'library' && (
              <ParameterLibrary
                templates={templates}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'parameters' && (
              <Parameters
                plants={plants}
                units={units}
                subUnits={subUnits}
                samples={samples}
                parameters={parameters}
                setParameters={setParameters}
                templates={templates}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'hourly' && (
              <HourlyReportConfig
                plants={plants}
                samples={samples}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'organization' && (
              <Organization
                shifts={shifts}
                operators={operators}
                sampleCategories={sampleCategories}
                setSampleCategories={setSampleCategories}
                productTypes={productTypes}
                setProductTypes={setProductTypes}
                onRefresh={fetchData}
                showMessage={showMessage}
                dataEntryActive={dataEntryStatus}
                onToggleDataEntry={async (status) => {
                  try {
                    await api.system.updateDataEntryStatus(status);
                    setDataEntryStatus(status);
                    showMessage('success', `Data Entry ${status ? 'Activated' : 'Deactivated'}`);
                  } catch (e: any) {
                    showMessage('error', `Failed to update status: ${e.message}`);
                  }
                }}
              />
            )}

            {!loading && activeTab === 'users' && (
              <UserManagement
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'archiving' && (
              <System
                googleSettings={googleSettings}
                exportLogs={exportLogs}
                timeSettings={timeSettings}
                samples={samples}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'silo' && (
              <SiloAndDustConfig
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'moisture' && (
              <MoistureConfig
                samples={samples}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'targets' && (
              <QualityTargetsConfig
                plants={plants}
                units={units}
                subUnits={subUnits}
                samples={samples}
                parameters={parameters}
                onRefresh={fetchData}
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'whatsapp' && (
              <WhatsAppRecipientsConfig
                showMessage={showMessage}
              />
            )}

            {!loading && activeTab === 'backup' && (
              <BackupRestore
                showMessage={showMessage}
                isAdmin={isAdmin}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
