import React, { useState, useEffect, useCallback } from 'react';
import {
  Plant, ProductionUnit, SampleDefinition, AnalysisParameter, ParameterTemplate,
  Shift, Operator, SubUnit, SampleCategoryDefinition, ProductType, GoogleSettings, ExportLog, TimeSettings
} from '../types';
import { api } from '../services/apiProvider';
import { ConfigHeader } from '../components/configuration/redesign/ConfigHeader';
import { ConfigStats } from '../components/configuration/redesign/ConfigStats';
import { ConfigTree } from '../components/configuration/redesign/ConfigTree';
import { ConfigDetail } from '../components/configuration/redesign/ConfigDetail';
import { ConfigNavigation } from '../components/configuration/redesign/ConfigNavigation';
import { useToast } from '../components/Toast';
import { Breadcrumb } from '../components/layout/Breadcrumb';

// Legacy Module Imports
import { Organization } from '../components/configuration/Organization';
import { System } from '../components/configuration/System';
import { StructureAndSamples } from '../components/configuration/StructureAndSamples';
import { Parameters } from '../components/configuration/Parameters';
import { ParameterLibrary } from '../components/configuration/Parameter_Library';
import { UserManagement } from '../components/configuration/UserManagement';
import { HourlyReportConfig } from '../components/configuration/HourlyReportConfig';
import { SiloAndDustConfig } from '../components/configuration/SiloAndDustConfig';
import { MoistureConfig } from '../components/configuration/MoistureConfig';
import { QualityTargetsConfig } from '../components/configuration/QualityTargetsConfig';
import { CorrectionFactorConfig } from '../components/configuration/CorrectionFactorConfig';
import { WhatsAppRecipientsConfig } from '../components/configuration/WhatsAppRecipientsConfig';
import { BackupRestore } from '../components/configuration/BackupRestore';
import { ShiftCrewConfig } from '../components/configuration/ShiftCrewConfig';

export const Configuration: React.FC<{
  onBack: () => void;
  userProfile?: { id: string };
  onRefreshUserProfile?: () => Promise<void>;
}> = ({ onBack, userProfile, onRefreshUserProfile }) => {
  const [loading, setLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentHash, setCurrentHash] = useState(window.location.hash);
  const [activeTab, setActiveTab] = useState('structure');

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

  // Selection State for Redesign
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<'plant' | 'unit' | 'subUnit' | null>(null);

  const { showToast } = useToast();

  useEffect(() => {
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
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

      const des = await api.system.getDataEntryStatus();
      setDataEntryStatus(des);

      // Check if user is admin from userProfile prop (works in both Supabase and REST mode)
      if (userProfile?.id) {
        try {
          const profile = await api.auth.getUserProfile(userProfile.id);
          setIsAdmin(profile?.role === 'admin');
        } catch {
          setIsAdmin(false);
        }
      }
    } catch (error) {
      console.error("Failed to fetch configuration data:", error);
      showToast('error', 'Could not load configuration data.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Derived Selected Item
  const getSelectedItem = () => {
    if (!selectedId || !selectedType) return null;
    if (selectedType === 'plant') return plants.find(p => p.id === selectedId) || null;
    if (selectedType === 'unit') return units.find(u => u.id === selectedId) || null;
    if (selectedType === 'subUnit') return subUnits.find(su => su.id === selectedId) || null;
    return null;
  };

  const handleNavigate = (hash: string) => {
    window.location.hash = hash;
  };

  // Helper for message compatibility
  const showMessage = (type: 'success' | 'error', text: string) => showToast(type, text);

  const breadcrumbItems = [
    { label: 'Configuration', href: '#/config' },
    { label: activeTab.charAt(0).toUpperCase() + activeTab.slice(1) }
  ];

  return (
    <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
      <ConfigHeader onSearch={(q) => console.log(q)} title={activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} />

      <div className="flex h-full overflow-hidden">
        {/* Configuration Navigation */}
        <ConfigNavigation activeTab={activeTab} onTabChange={setActiveTab} />

        {/* Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 scroll-smooth bg-[#F8FAFC] dark:bg-background-dark">
          <div className="mb-4">
            <Breadcrumb items={breadcrumbItems} />
          </div>
          <div className="page-transition" key={activeTab}>
            {activeTab === 'structure' ? (
              <div className="max-w-[1600px] mx-auto flex flex-col h-full gap-6">
                <ConfigStats plantsCount={plants.length} activeDefinitions={samples.length} />
                <div className="flex-1 flex gap-6 min-h-[600px]">
                  <ConfigTree
                    plants={plants}
                    units={units}
                    subUnits={subUnits}
                    selectedId={selectedId}
                    onSelect={(type, id) => {
                      setSelectedType(type);
                      setSelectedId(id);
                    }}
                  />
                  <ConfigDetail
                    selectedItem={getSelectedItem() as any}
                    type={selectedType}
                    samples={samples}
                    setSamples={setSamples}
                    sampleCategories={sampleCategories}
                    productTypes={productTypes}
                    onRefresh={fetchData}
                    showMessage={showMessage}
                  />
                </div>
              </div>
            ) : (
              // Legacy Modules wrapper
              <div className="bg-white dark:bg-surface-dark rounded-lg shadow-sm border border-border-light dark:border-border-dark p-6 min-h-full">
                {!loading && activeTab === 'samples' && (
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
                    activeTab='samples'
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
                    currentUserProfile={userProfile}
                    onCurrentUserPermissionsUpdate={onRefreshUserProfile}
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
                {!loading && activeTab === 'correction' && (
                  <CorrectionFactorConfig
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
                {!loading && activeTab === 'shift-crew' && (
                  <ShiftCrewConfig
                    plants={plants}
                    shifts={shifts}
                    showMessage={showMessage}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};
