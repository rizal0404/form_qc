import React, { useState, useEffect, useMemo } from 'react';
import { Factory, ChevronRight, User, Briefcase, Settings, LogOut, LayoutGrid, Table as TableIcon, Activity, Database, FileSpreadsheet, BarChart2 } from 'lucide-react';
import { t } from '../utils/i18n';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, UserProfile, Shift, AccessRules } from '../types';
import { AnalysisModal } from '../components/AnalysisModal';
import { HourlyReportModal } from '../components/HourlyReportModal';
import { ShiftReportModal } from '../components/ShiftReportModal';
import { api } from '../services/apiProvider';
import { Sidebar } from '../components/Sidebar';
import { useToast } from '../components/Toast';
import { getOrderedSamples, getNavigateSample, getNavigateTimeSlot } from '../services/navigationUtils';

// New Components
import { MainDashboard } from '../components/dashboard/MainDashboard';
import { InputData } from '../components/dashboard/InputData';
import { Analysis } from '../components/dashboard/Analysis';
import { ReportView } from '../components/dashboard/ReportView';
import { SampelKontrolView } from '../components/dashboard/SampelKontrolView';
import { SampleBrowserView } from '../components/dashboard/SampleBrowserView';

// Subcomponents for specific modals/views if needed


interface DashboardProps {
  userProfile: UserProfile | null;
}

export const Dashboard: React.FC<DashboardProps> = ({ userProfile }) => {
  // Application Data State
  const [allPlants, setAllPlants] = useState<Plant[]>([]);
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);

  // UI State
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');

  // Navigation State
  const [currentHash, setCurrentHash] = useState(window.location.hash);
  const [targetSubUnitId, setTargetSubUnitId] = useState<string | null>(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AnalysisRecord | null>(null);
  const [editingSampleDef, setEditingSampleDef] = useState<SampleDefinition | null>(null);
  const [loading, setLoading] = useState(true);

  // Session State
  const [activeSession, setActiveSession] = useState<{ operator: string, shift: string }>({ operator: '', shift: '' });
  const { showToast } = useToast();

  useEffect(() => {
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Initial Data Fetch
  useEffect(() => {
    fetchMetadata();
    const savedOp = localStorage.getItem('cemlab_operator');
    const savedShift = localStorage.getItem('cemlab_shift');
    if (savedOp || savedShift) {
      setActiveSession({ operator: savedOp || '', shift: savedShift || '' });
    }
  }, []);

  useEffect(() => {
    if (userProfile?.role === 'operator') {
      setActiveSession(prev => ({ ...prev, operator: userProfile.full_name }));
    }
  }, [userProfile]);

  useEffect(() => {
    if (shifts.length > 0) {
      const currentShift = getCurrentShiftName();
      if (currentShift) {
        setActiveSession(prev => ({ ...prev, shift: currentShift }));
        localStorage.setItem('cemlab_shift', currentShift);
      }
    }
  }, [shifts]);

  // Plant Filtering
  const plants = useMemo(() => {
    if (!userProfile || userProfile.role === 'admin') return allPlants;
    const access = userProfile.access_rules || {};
    // @ts-ignore
    const explicitRules = access.allowed_plants || access.plants || [];
    if (explicitRules.includes('*')) return allPlants;
    return allPlants.filter(p => explicitRules.includes(p.id));
  }, [allPlants, userProfile]);

  useEffect(() => {
    if (!loading && plants.length > 0) {
      if (!selectedPlantId || !plants.find(p => p.id === selectedPlantId)) {
        setSelectedPlantId(plants[0].id);
      }
    } else if (!loading && plants.length === 0) {
      setSelectedPlantId('');
    }
  }, [plants, selectedPlantId, loading]);

  // Initial Data Fetch
  useEffect(() => {
    fetchMetadata();
    const savedOp = localStorage.getItem('cemlab_operator');
    const savedShift = localStorage.getItem('cemlab_shift');
    if (savedOp || savedShift) {
      setActiveSession({ operator: savedOp || '', shift: savedShift || '' });
    }
  }, []);

  const fetchMetadata = async () => {
    setLoading(true);
    try {
      const [pData, uData, suData, sData, pmData, shData] = await Promise.all([
        api.plants.getAll(),
        api.units.getAll(),
        api.subUnits.getAll(),
        api.samples.getAll(),
        api.parameters.getAll(),
        api.org.getShifts()
      ]);
      if (pData) setAllPlants(pData);
      if (uData) setUnits(uData);
      if (suData) setSubUnits(suData);
      if (sData) setSamples(sData);
      if (pmData) setParameters(pmData);
      if (shData) setShifts(shData);
    } catch (error) {
      console.error('Error fetching metadata:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchRecords = async () => {
    if (!selectedPlantId) return;
    const plantUnitIds = units.filter(u => u.plant_id === selectedPlantId).map(u => u.id);
    const plantSubUnitIds = subUnits.filter(su => plantUnitIds.includes(su.unit_id)).map(su => su.id);

    // Default: fetch all applicable samples for 7 days
    let targetSamples = samples.filter(s => plantSubUnitIds.includes(s.sub_unit_id) && s.is_active !== false);
    let daysToFetch = 7;

    const isDailyInput = viewState.view === 'input' && 'sampleTypeFilter' in viewState && viewState.sampleTypeFilter === 'composite';

    if (isDailyInput) {
      // Daily/Composite Mode: Fetch 90 days to cover recent months
      targetSamples = targetSamples.filter(s => s.sample_type === 'composite');
      daysToFetch = 90;
    } else if (viewState.view === 'input' && 'sampleTypeFilter' in viewState && viewState.sampleTypeFilter === 'hourly') {
      // Hourly Mode: Fetch 7 days of hourly data
      targetSamples = targetSamples.filter(s => !s.sample_type || s.sample_type === 'hourly');
      daysToFetch = 7;
    }

    const plantSampleIds = targetSamples.map(s => s.id);

    if (plantSampleIds.length === 0) {
      setRecords([]);
      return;
    }

    try {
      // If mixed mode (legacy) or other views, we might miss data if we don't fetch enough.
      // But for now, focusing on fixing the specific Input Data Daily issue.
      const data = await api.records.getRecent(plantSampleIds, daysToFetch);
      setRecords(data || []);
    } catch (error) {
      console.error('Error fetching records:', error);
    }
  };

  const handleSlotClick = (record: AnalysisRecord, sampleDef: SampleDefinition) => {
    setEditingRecord(record);
    setEditingSampleDef(sampleDef);
    setIsModalOpen(true);
  };

  const handleUpdateSession = (operator: string, shift: string) => {
    if (userProfile?.role === 'operator') {
      setActiveSession(prev => ({ ...prev, shift }));
      localStorage.setItem('cemlab_shift', shift);
    } else {
      setActiveSession({ operator, shift });
      localStorage.setItem('cemlab_operator', operator);
      localStorage.setItem('cemlab_shift', shift);
    }
  };

  const handleSaveRecord = async (updatedRecord: AnalysisRecord) => {
    if (userProfile?.role === 'guest') {
      showToast('error', 'Guest users cannot save data.');
      return;
    }
    setRecords(prev => {
      const exists = prev.find(r => r.id === updatedRecord.id);
      if (exists) return prev.map(r => r.id === updatedRecord.id ? updatedRecord : r);
      return [updatedRecord, ...prev];
    });
    try {
      const savedData = await api.records.save(updatedRecord);
      if (savedData) setRecords(prev => prev.map(r => r.id === updatedRecord.id ? savedData : r));
      showToast('success', 'Data saved successfully!');
    } catch (e) {
      console.error("Save failed", e);
      showToast('error', 'Failed to save record to database.');
    }
  };

  const getCurrentShiftName = () => {
    if (shifts.length === 0) return '';
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const foundShift = shifts.find(shift => {
      if (!shift.start_time || !shift.end_time) return false;
      const getMinutes = (timeStr: string) => {
        const [h, m] = timeStr.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };
      const start = getMinutes(shift.start_time);
      const end = getMinutes(shift.end_time);
      if (start > end) return currentMinutes >= start || currentMinutes < end;
      return currentMinutes >= start && currentMinutes < end;
    });
    return foundShift ? foundShift.name : '';
  };

  const navigateTo = (hash: string, data?: any) => {
    window.location.hash = hash;
    if (data?.targetSubUnitId) {
      setTargetSubUnitId(data.targetSubUnitId);

      // Also ensure we are on the plant that contains this subunit!
      const subUnit = subUnits.find(su => su.id === data.targetSubUnitId);
      if (subUnit) {
        const unit = units.find(u => u.id === subUnit.unit_id);
        if (unit && unit.plant_id !== selectedPlantId) {
          setSelectedPlantId(unit.plant_id);
        }
      }
    } else {
      setTargetSubUnitId(null);
    }
  };

  const handleNavigate = (direction: 'up' | 'down' | 'left' | 'right') => {
    if (!editingRecord || !editingSampleDef) return;

    let targetSample = editingSampleDef;
    let targetTime = new Date(editingRecord.scheduled_time);

    // 1. Determine Target Sample & Time
    if (direction === 'up' || direction === 'down') {
      const orderedSamples = getOrderedSamples(currentUnits, currentSubUnits, samples);
      const nextSample = getNavigateSample(editingSampleDef, orderedSamples, direction);
      if (nextSample) {
        targetSample = nextSample;
        // Keep the same time, but we might need to snap to the new sample's interval if they differ?
        // For simplicity, we keep the exact same time for now, assuming parallel schedules.
        // Or better yet, find the closest scheduled slot for the new sample.
        // For now, let's just keep the time.
      } else {
        return; // End of list
      }
    } else {
      // Left/Right
      targetTime = getNavigateTimeSlot(editingRecord, editingSampleDef, direction === 'right' ? 'next' : 'prev');
    }

    // 2. Find Existing Record
    const existingRecord = records.find(r =>
      r.sample_definition_id === targetSample.id &&
      new Date(r.scheduled_time).getTime() === targetTime.getTime()
    );

    if (existingRecord) {
      setEditingRecord(existingRecord);
      setEditingSampleDef(targetSample);
    } else {
      // 3. Create Phantom Record
      // Check if active session shift covers this time? 
      // Actually, we should try to determine the shift for the target time.
      const shiftForTime = shifts.find(s => {
        if (!s.start_time || !s.end_time) return false;
        // Simple check - this logic is duplicated in DataEntryView and needs to be robust
        // For now, let's use the current active session shift as fallback or "Unknown"
        return false; // TODO: Better shift detection
      })?.name || activeSession.shift || '';

      const phantomRecord: AnalysisRecord = {
        id: `phantom-${targetSample.id}-${targetTime.getTime()}`,
        sample_definition_id: targetSample.id,
        scheduled_time: targetTime.toISOString(),
        status: 'scheduled',
        shift: shiftForTime,
        values: {},
        production_values: {},
        direction_values: {}
      } as any;

      setEditingRecord(phantomRecord);
      setEditingSampleDef(targetSample);
    }
  };

  // Determine Active View & Props
  const viewState = useMemo(() => {
    if (currentHash === '#input-hourly') return { view: 'input', sampleTypeFilter: 'hourly' as const };
    if (currentHash === '#input-daily') return { view: 'input', sampleTypeFilter: 'composite' as const };
    if (currentHash === '#input') return { view: 'input', sampleTypeFilter: undefined }; // Legacy: no filter
    if (currentHash === '#sampel-kontrol') return { view: 'sampel-kontrol' };
    if (currentHash.startsWith('#analysis')) {
      let tab: 'trends' | 'histogram' | 'lab-comparison' | 'executive-summary' | 'browser-sampel' | 'abnormality' = 'trends';
      if (currentHash.includes('histogram')) tab = 'histogram';
      else if (currentHash.includes('lab-comparison')) tab = 'lab-comparison';
      else if (currentHash.includes('executive-summary')) tab = 'executive-summary';
      else if (currentHash.includes('browser-sampel')) tab = 'browser-sampel';
      else if (currentHash.includes('abnormality')) tab = 'abnormality';
      return { view: 'analysis', tab };
    }
    if (currentHash.startsWith('#report')) {
      let tab = 'tabular';
      if (currentHash.includes('moisture')) tab = 'moisture';
      else if (currentHash.includes('cement-quality')) tab = 'cementQuality';
      else if (currentHash.includes('clinker-qaf')) tab = 'qafClinker';
      else if (currentHash.includes('QISI')) tab = 'qisi';
      return { view: 'report', tab };
    }
    return { view: 'dashboard' };
  }, [currentHash]);

  // Effect to fetch records when view changes or plant changes
  // Moved here to ensure viewState is defined
  useEffect(() => {
    if (selectedPlantId) {
      fetchRecords();
    }
  }, [selectedPlantId, samples, viewState]);

  // Helper filters
  const currentUnits = units.filter(u => u.plant_id === selectedPlantId);
  const currentSubUnits = subUnits.filter(su => currentUnits.some(u => u.id === su.unit_id));

  return (
    <div className="flex h-screen bg-[#F8FAFC] dark:bg-slate-900 font-sans text-slate-800 dark:text-slate-200 overflow-hidden selection:bg-blue-200 transition-colors duration-300">
      <Sidebar
        currentHash={currentHash}
        onNavigate={navigateTo}
        userProfile={userProfile}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        plants={plants}
        units={units}
        subUnits={subUnits}
        samples={samples}
        selectedPlantId={selectedPlantId}
        onPlantSelect={setSelectedPlantId}
      />

      <main className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent dark:from-blue-900/10 dark:to-transparent pointer-events-none" />

        {/* Header Area */}
        <header className="px-8 py-6 flex items-center justify-between relative z-10">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 transition-colors shadow-lg shadow-slate-900/20"
            >
              <Factory size={20} />
            </button>

            {/* Plant Selector (Global) */}
            <div>
              <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
                <span>{t('dashboard.plants')}</span>
                <ChevronRight size={14} />
                <select
                  value={selectedPlantId}
                  onChange={(e) => setSelectedPlantId(e.target.value)}
                  className="text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-md outline-none cursor-pointer font-bold transition-colors"
                >
                  {plants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-800 dark:text-slate-200">{p.name}</option>)}
                  {plants.length === 0 && <option value="" className="dark:bg-slate-800 dark:text-slate-200">{loading ? 'Loading...' : 'No Plants'}</option>}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex bg-white dark:bg-slate-800 rounded-xl p-1 shadow-sm border border-slate-200 dark:border-slate-700 mr-2 items-center px-3 gap-3 transition-colors">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 pr-3">
                <User size={16} className={activeSession.operator ? 'text-emerald-500' : 'text-slate-400'} />
                {activeSession.operator || <span className="italic text-slate-400">{t('dashboard.noOperator')}</span>}
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400">
                <Briefcase size={16} className={activeSession.shift ? 'text-blue-500' : 'text-slate-400'} />
                {activeSession.shift || <span className="italic text-slate-400">{t('dashboard.noShift')}</span>}
              </div>
            </div>

            {/* Role Badge & Logout */}
            {userProfile && (
              <div className="flex items-center gap-2 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 px-3 py-1.5 transition-colors">
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${userProfile.role === 'admin'
                  ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400'
                  : userProfile.role === 'operator'
                    ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                  }`}>
                  {userProfile.role.toUpperCase()}
                </span>
                <button
                  onClick={async () => {
                    try {
                      const { supabase } = await import('../services/supabaseClient');
                      if (supabase) {
                        const { error } = await supabase.auth.signOut();
                        if (error) console.warn("Logout warning:", error.message);
                      }
                    } catch (err) {
                      console.error("Logout failed:", err);
                    } finally {
                      localStorage.clear();
                      window.location.href = '/';
                    }
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                  title="Sign Out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-8 pb-12 relative z-10 scroll-smooth">
          {viewState.view === 'input' ? (
            <InputData
              units={units}
              subUnits={subUnits}
              samples={samples}
              parameters={parameters}
              records={records}
              currentUnits={currentUnits}
              currentSubUnits={currentSubUnits}
              onSlotClick={handleSlotClick}
              getCurrentShiftName={getCurrentShiftName}
              shifts={shifts}
              onRefresh={fetchRecords}
              userRole={userProfile?.role}
              targetSubUnitId={targetSubUnitId}
              plantId={selectedPlantId}
              sampleTypeFilter={'sampleTypeFilter' in viewState ? viewState.sampleTypeFilter : undefined}
            />
          ) : viewState.view === 'analysis' && viewState.tab === 'browser-sampel' ? (
            <SampleBrowserView
              plants={plants}
              units={units}
              subUnits={subUnits}
              samples={samples}
              parameters={parameters}
              shifts={shifts}
              userProfile={userProfile}
            />
          ) : viewState.view === 'analysis' ? (
            <Analysis
              userProfile={userProfile}
              units={currentUnits}
              subUnits={currentSubUnits}
              samples={samples}
              parameters={parameters}
              records={records}
              activeTab={viewState.tab as any}
            />
          ) : viewState.view === 'report' ? (
            <ReportView
              userProfile={userProfile}
              activeTab={viewState.tab as any}
              plants={plants}
              units={units}
              subUnits={subUnits}
              samples={samples}
              parameters={parameters}
              shifts={shifts}
            />
          ) : viewState.view === 'sampel-kontrol' ? (
            <SampelKontrolView
              plants={plants}
              selectedPlantId={selectedPlantId}
              userProfile={userProfile}
            />
          ) : (
            <MainDashboard />
          )}
        </div>
      </main>

      {isModalOpen && (
        <AnalysisModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          record={editingRecord}
          sampleDef={editingSampleDef}
          parameters={editingSampleDef ? parameters.filter(p => p.sample_definition_id === editingSampleDef.id).sort((a, b) => a.order_index - b.order_index) : []}
          onSave={handleSaveRecord}
          defaultOperator={activeSession.operator}
          defaultShift={activeSession.shift}
          onSessionUpdate={handleUpdateSession}
          userRole={userProfile?.role}
          userFullName={userProfile?.full_name}
          userId={userProfile?.id}
          userAccessRules={userProfile?.access_rules as AccessRules}
          onNavigate={handleNavigate}
        />
      )}
    </div>
  );
};
