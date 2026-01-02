
import React, { useState, useEffect, useMemo } from 'react';
import { FileDown, RefreshCw, Factory, ChevronRight, User, Briefcase, Layers, Settings, Activity, ClipboardList } from 'lucide-react';
import { t } from '../utils/i18n';
import { AnalysisRecord, Plant, ProductionUnit, SampleDefinition, AnalysisParameter, SubUnit, UserProfile, Shift, AccessRules } from '../types';
import { AnalysisModal } from '../components/AnalysisModal';
import { HourlyReportModal } from '../components/HourlyReportModal';
import { ShiftReportModal } from '../components/ShiftReportModal';
import { api } from '../services/api';
import { Sidebar } from '../components/Sidebar';
import { DataEntryView } from '../components/dashboard/DataEntryView';
import { TrendsView } from '../components/dashboard/TrendsView';
import { useToast } from '../components/Toast';

import { SpreadsheetView } from '../components/dashboard/SpreadsheetView';
import { ViewSelectorModal } from '../components/dashboard/ViewSelectorModal';

interface DashboardProps {
  userProfile: UserProfile | null;
}

export const Dashboard: React.FC<DashboardProps> = ({ userProfile }) => {
  // Application Data State
  const [allPlants, setAllPlants] = useState<Plant[]>([]); // Store ALL plants
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [records, setRecords] = useState<AnalysisRecord[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);

  // UI State
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>(''); // New state for sidebar interactions
  const [viewMode, setViewMode] = useState<'entry' | 'trends'>('entry');
  const [dataEntryMode, setDataEntryMode] = useState<'entry' | 'spreadsheet'>('entry');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isShiftReportModalOpen, setIsShiftReportModalOpen] = useState(false);
  const [isViewSelectorOpen, setIsViewSelectorOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AnalysisRecord | null>(null);
  const [editingSampleDef, setEditingSampleDef] = useState<SampleDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [animateIn, setAnimateIn] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Trend State
  const [trendRange, setTrendRange] = useState<number>(1); // Default 1 day

  // Session State (Sticky Operator/Shift)
  const [activeSession, setActiveSession] = useState<{ operator: string, shift: string }>({ operator: '', shift: '' });

  // Toast notifications
  const { showToast } = useToast();

  // Initial Data Fetch
  useEffect(() => {
    fetchMetadata();
    setAnimateIn(true);

    // Load Sticky Session from LocalStorage
    // For Operators, we override this later with their actual profile name
    const savedOp = localStorage.getItem('cemlab_operator');
    const savedShift = localStorage.getItem('cemlab_shift');
    if (savedOp || savedShift) {
      setActiveSession({ operator: savedOp || '', shift: savedShift || '' });
    }
  }, []);

  // Override sticky operator name if user is an Operator
  useEffect(() => {
    if (userProfile?.role === 'operator') {
      setActiveSession(prev => ({ ...prev, operator: userProfile.full_name }));
    }
  }, [userProfile]);

  // Auto-select shift based on time when shifts are loaded
  useEffect(() => {
    if (shifts.length > 0) {
      const currentShift = getCurrentShiftName();
      if (currentShift) {
        setActiveSession(prev => ({ ...prev, shift: currentShift }));
        // We intentionally don't save to localStorage here to avoid sticky-ing a time-based default
        // unless the user explicitly confirms/changes it. 
        // Actually, for consistency let's update it so it persists on reload if they don't change it.
        localStorage.setItem('cemlab_shift', currentShift);
      }
    }
  }, [shifts]);

  // Reactive Plant Filtering
  // Reactive Plant Filtering
  const plants = useMemo(() => {
    if (!userProfile || userProfile.role === 'admin') return allPlants;

    // Robust check for access rules (handles both 'allowed_plants' and legacy 'plants')
    const access = userProfile.access_rules || {};
    // @ts-ignore - 'plants' might not exist on all types but we check it safely
    const explicitRules = access.allowed_plants || access.plants || [];

    // Check for 'all access' wildcard
    if (explicitRules.includes('*')) return allPlants;

    return allPlants.filter(p => explicitRules.includes(p.id));
  }, [allPlants, userProfile]);

  // Auto-select Plant when list changes
  useEffect(() => {
    if (!loading && plants.length > 0) {
      // If no selection or current selection is not in accessible list, select first available
      if (!selectedPlantId || !plants.find(p => p.id === selectedPlantId)) {
        setSelectedPlantId(plants[0].id);
      }
    } else if (!loading && plants.length === 0) {
      setSelectedPlantId('');
    }
  }, [plants, selectedPlantId, loading]);

  // Fetch Records when Plant changes or periodically
  useEffect(() => {
    if (selectedPlantId) {
      fetchRecords();
    }
  }, [selectedPlantId, samples, trendRange]);

  const fetchMetadata = async () => {
    setLoading(true);
    try {
      // Parallel fetch using the new API layer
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
    const plantSampleIds = samples
      .filter(s => plantSubUnitIds.includes(s.sub_unit_id) && s.is_active !== false) // Filter inactive
      .map(s => s.id);

    if (plantSampleIds.length === 0) {
      setRecords([]);
      return;
    }

    try {
      const data = await api.records.getRecent(plantSampleIds, trendRange); // Get records based on range
      setRecords(data || []);
    } catch (error) {
      console.error('Error fetching records:', error);
    }
  };

  const currentUnits = units.filter(u => u.plant_id === selectedPlantId);
  const currentSubUnits = subUnits.filter(su => currentUnits.some(u => u.id === su.unit_id));

  const handleSlotClick = (record: AnalysisRecord, sampleDef: SampleDefinition) => {
    setEditingRecord(record);
    setEditingSampleDef(sampleDef);
    setIsModalOpen(true);
  };

  const handleUpdateSession = (operator: string, shift: string) => {
    // If user is operator, don't update the sticky operator name (it stays as their name)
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
    // Permission check
    if (userProfile?.role === 'guest') {
      showToast('error', 'Guest users cannot save data.');
      return;
    }

    // Optimistic Update
    setRecords(prev => {
      const exists = prev.find(r => r.id === updatedRecord.id);
      if (exists) {
        return prev.map(r => r.id === updatedRecord.id ? updatedRecord : r);
      }
      return [updatedRecord, ...prev];
    });

    try {
      const savedData = await api.records.save(updatedRecord);
      if (savedData) {
        setRecords(prev => prev.map(r => r.id === updatedRecord.id ? savedData : r));
      }
      showToast('success', 'Data saved successfully!');
    } catch (e) {
      console.error("Save failed", e);
      showToast('error', 'Failed to save record to database.');
      // In a real app, you would revert the optimistic update here
    }
  };

  const handleExport = () => {
    const csvContent = "data:text/csv;charset=utf-8,"
      + "Time,Sample,Status,Values\n"
      + records.map(r => {
        const sampleName = samples.find(s => s.id === r.sample_definition_id)?.name;
        return `${r.scheduled_time},${sampleName},${r.status},"${JSON.stringify(r.values).replace(/"/g, '""')}"`;
      }).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "cemlab_export.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSubUnitSelect = (subUnitId: string) => {
    setSelectedSubUnitId(subUnitId);

    // If in Card view (entry), scroll to it.
    // If in Spreadsheet view, the prop update will handle logic.
    if (dataEntryMode === 'entry' && viewMode === 'entry') {
      const element = document.getElementById(`subunit-${subUnitId}`);
      if (element) {
        const headerOffset = 180;
        const elementPosition = element.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

        const container = document.querySelector('main > div.overflow-y-auto');
        if (container) {
          container.scrollTo({
            top: element.offsetTop - 24,
            behavior: 'smooth'
          });
        }
      }
    }
  };

  const getCurrentShiftName = () => {
    if (shifts.length === 0) return '';

    const now = new Date();
    // Current time in minutes from midnight
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const foundShift = shifts.find(shift => {
      if (!shift.start_time || !shift.end_time) return false;

      // Helper to convert time string (HH:mm or HH:mm:ss) to minutes
      const getMinutes = (timeStr: string) => {
        const [h, m] = timeStr.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
      };

      const start = getMinutes(shift.start_time);
      const end = getMinutes(shift.end_time);

      // Handle shifts that cross midnight (e.g., 23:00 to 07:00)
      if (start > end) {
        return currentMinutes >= start || currentMinutes < end;
      }

      // Normal shifts (e.g., 07:00 to 15:00)
      // Note: We use < end to match standard shift logic (start inclusive, end exclusive)
      // but usually for UI display "current shift" implies we are IN it.
      return currentMinutes >= start && currentMinutes < end;
    });

    return foundShift ? foundShift.name : '';
  };

  const navigateTo = (hash: string) => {
    if (hash === '' || hash === '#') {
      setIsViewSelectorOpen(true);
    }
    window.location.hash = hash;
  };

  const handleModeSelect = (mode: 'entry' | 'spreadsheet') => {
    setDataEntryMode(mode);
    setViewMode('entry'); // Ensure we switch back from Trends view
    setIsViewSelectorOpen(false);
  };

  return (
    <div className="flex h-screen bg-[#F8FAFC] font-sans text-slate-800 overflow-hidden selection:bg-blue-200">

      <Sidebar
        currentHash=""
        onNavigate={navigateTo}
        userProfile={userProfile}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      >
        {plants.length === 0 && !loading && (
          <div className="text-[10px] text-slate-400 px-4 italic py-2">
            {userProfile?.role === 'admin' ? t('dashboard.noPlantsDefined') : t('dashboard.noPlantsAssigned')}
          </div>
        )}
        {plants.map(plant => {
          const isPlantActive = selectedPlantId === plant.id;
          const plantUnits = units.filter(u => u.plant_id === plant.id);

          return (
            <div key={plant.id} className="mb-2">
              <button
                onClick={() => setSelectedPlantId(plant.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 group
                  ${isPlantActive
                    ? 'bg-blue-600 shadow-lg shadow-blue-900/30 text-white border border-blue-500/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
              >
                <div className={`p-1.5 rounded-lg ${isPlantActive ? 'bg-white/20 text-white' : 'bg-white/5 text-slate-400 group-hover:text-blue-300'}`}>
                  <Activity size={16} />
                </div>
                <span className="font-bold text-sm tracking-wide">{plant.name}</span>
              </button>

              {isPlantActive && plantUnits.length > 0 && (
                <div className="mt-2 ml-4 pl-4 border-l border-white/10 space-y-4 animate-in fade-in slide-in-from-left-2 duration-300">
                  {plantUnits.map(unit => {
                    const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
                    return (
                      <div key={unit.id} className="space-y-1">
                        <div className="flex items-center gap-2 px-2 text-slate-400 font-extrabold text-[10px] uppercase tracking-[0.15em]">
                          <Layers size={12} className="opacity-70" />
                          <span>{unit.name}</span>
                        </div>
                        <div className="space-y-0.5">
                          {unitSubUnits.map(subUnit => (
                            <button
                              key={subUnit.id}
                              onClick={() => handleSubUnitSelect(subUnit.id)}
                              className={`w-full flex items-center gap-3 px-4 py-2 rounded-lg transition-all text-sm group ${selectedSubUnitId === subUnit.id ? 'text-blue-300 bg-white/10' : 'text-slate-300/80 hover:text-white hover:bg-white/5'}`}
                            >
                              <div className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${selectedSubUnitId === subUnit.id ? 'bg-blue-400 scale-125' : 'bg-slate-500 group-hover:bg-slate-300'}`} />
                              <span className={`truncate font-medium ${selectedSubUnitId === subUnit.id ? 'translate-x-1' : ''} transition-transform`}>{subUnit.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          );
        })}
      </Sidebar>

      <main className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent pointer-events-none" />

        <header className="px-8 py-6 flex items-center justify-between relative z-10">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 transition-colors shadow-lg shadow-slate-900/20"
            >
              <Factory size={20} />
            </button>

            <div>
              <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
                <span>{t('dashboard.plants')}</span>
                <ChevronRight size={14} />
                <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                  {loading ? t('dashboard.loading') : (plants.find(p => p.id === selectedPlantId)?.name || t('dashboard.selectPlant'))}
                </span>
              </div>
              <h2 className="text-2xl font-bold text-slate-800">{t('dashboard.overview')}</h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex bg-white rounded-xl p-1 shadow-sm border border-slate-200 mr-2 items-center px-3 gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600 border-r border-slate-200 pr-3">
                <User size={16} className={activeSession.operator ? 'text-emerald-500' : 'text-slate-400'} />
                {activeSession.operator || <span className="italic text-slate-400">{t('dashboard.noOperator')}</span>}
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <Briefcase size={16} className={activeSession.shift ? 'text-blue-500' : 'text-slate-400'} />
                {activeSession.shift || <span className="italic text-slate-400">{t('dashboard.noShift')}</span>}
              </div>
              {!activeSession.operator && userProfile?.role !== 'guest' && (
                <span className="text-[10px] text-amber-500 bg-amber-50 px-2 py-1 rounded-full font-bold ml-1 animate-pulse">
                  {t('dashboard.selectInForm')}
                </span>
              )}
            </div>

            <div className="flex bg-white rounded-xl p-1 shadow-sm border border-slate-200">
              <button
                onClick={() => setIsViewSelectorOpen(true)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 ${viewMode === 'entry' ? 'bg-slate-900 text-white shadow-md' : 'text-slate-500 hover:text-slate-800'}`}
              >
                <Settings size={14} className={viewMode === 'entry' ? 'text-blue-400' : 'text-slate-400'} />
                <span>{t('dashboard.dataEntry')}</span>
                {viewMode === 'entry' && <span className="text-[10px] bg-slate-700 px-1.5 rounded ml-1">{dataEntryMode === 'spreadsheet' ? 'GRID' : 'CARD'}</span>}
              </button>
              <button
                onClick={() => setViewMode('trends')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${viewMode === 'trends' ? 'bg-slate-900 text-white shadow-md' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {t('dashboard.trends')}
              </button>
            </div>
            <button onClick={() => fetchRecords()} className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all">
              <RefreshCw size={18} />
            </button>

            {/* Report Button */}
            <button
              onClick={() => setIsReportModalOpen(true)}
              disabled={!selectedPlantId}
              className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:border-blue-300 hover:text-blue-500 transition-all disabled:opacity-50"
              title="Hourly Report"
            >
              <ClipboardList size={18} />
            </button>

            {/* Shift Report Button */}
            <button
              onClick={() => setIsShiftReportModalOpen(true)}
              disabled={!selectedPlantId}
              className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:border-emerald-300 hover:text-emerald-500 transition-all disabled:opacity-50"
              title="Shift Report"
            >
              <FileDown size={18} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-8 pb-12 relative z-10 scroll-smooth">
          <div className={`transition-all duration-700 transform ${animateIn ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0'}`}>

            {plants.length === 0 && !loading && (
              <div className="text-center mt-20 p-10 bg-white/60 backdrop-blur rounded-3xl border border-dashed border-slate-300">
                <h3 className="text-xl font-bold text-slate-700">{t('dashboard.noPlantsAvailable')}</h3>
                <p className="text-slate-500 mt-2 mb-6">
                  {userProfile?.role === 'admin' ? t('dashboard.seedData') : t('dashboard.noAccessContact')}
                </p>
                {userProfile?.role === 'admin' && (
                  <button onClick={() => window.location.hash = '#config'} className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/30">
                    {t('dashboard.goToConfig')}
                  </button>
                )}
              </div>
            )}

            {viewMode === 'trends' ? (
              <TrendsView
                units={currentUnits}
                subUnits={subUnits}
                samples={samples}
                parameters={parameters}
                records={records}
                trendRange={trendRange}
                onTrendRangeChange={setTrendRange}
              />
            ) : (
              dataEntryMode === 'spreadsheet' ? (
                <SpreadsheetView
                  units={currentUnits}
                  subUnits={currentSubUnits} // Pass filtered subUnits
                  samples={samples}
                  parameters={parameters}
                  records={records}
                  shifts={shifts}
                  getCurrentShiftName={getCurrentShiftName}
                  onRecordsChange={() => fetchRecords()}
                  externalSubUnitId={selectedSubUnitId} // Sync selection
                />
              ) : (
                <DataEntryView
                  units={currentUnits}
                  subUnits={subUnits}
                  samples={samples}
                  parameters={parameters}
                  records={records}
                  onSlotClick={handleSlotClick}
                  getCurrentShiftName={getCurrentShiftName}
                  shifts={shifts}
                />
              )
            )}

          </div>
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
        />
      )}

      {isReportModalOpen && (
        <HourlyReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          plantId={selectedPlantId}
        />
      )}

      {isShiftReportModalOpen && (
        <ShiftReportModal
          isOpen={isShiftReportModalOpen}
          onClose={() => setIsShiftReportModalOpen(false)}
          plantId={selectedPlantId}
          shifts={shifts}
        />
      )}

      {/* View Selector Modal */}
      <ViewSelectorModal
        isOpen={isViewSelectorOpen}
        onClose={() => setIsViewSelectorOpen(false)}
        onSelect={handleModeSelect}
        currentMode={dataEntryMode}
      />
    </div>
  );
};
