import React, { useState } from 'react';
import { LayoutGrid, Table as TableIcon, Settings, LogOut, Activity, Database, Server, ChevronDown, ChevronRight, Droplets, Package, FileSpreadsheet, Keyboard, Factory, Layers, TrendingUp, BarChart2, GitCompare, ClipboardList, Menu, Sun, Moon, Monitor, Search, AlertTriangle, Sparkles, Clock, Calendar } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { UserProfile, Plant, ProductionUnit, SubUnit, SampleDefinition } from '../types';
import { useTheme } from './ThemeProvider';
import { PermissionService } from '../services/permissions';

interface SidebarProps {
  currentHash?: string;
  onNavigate: (hash: string, data?: any) => void;
  children?: React.ReactNode;
  userProfile?: UserProfile | null;
  isOpen?: boolean;
  onClose?: () => void;
  // Metadata for Input Data hierarchy
  plants?: Plant[];
  units?: ProductionUnit[];
  subUnits?: SubUnit[];
  samples?: SampleDefinition[]; // NEW: For filtering by sample_type
  selectedPlantId?: string;
  onPlantSelect?: (plantId: string) => void;
}

const SidebarItem = ({ icon: Icon, label, active, onClick, isSubItem = false, hasSubMenu = false, isExpanded = false, isCollapsed = false }: any) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 group
      ${active
        ? 'bg-blue-600 shadow-lg shadow-blue-900/30 text-white'
        : 'text-slate-300 hover:bg-white/5 hover:text-white'
      } ${isSubItem ? 'px-3 py-1.5' : ''}
      ${isCollapsed ? 'justify-center px-2' : ''}
      `}
    title={isCollapsed ? label : ''}
  >
    {Icon && <Icon size={isSubItem ? 16 : 18} className={`transition-transform duration-300 ${active ? 'scale-110 text-white' : 'group-hover:scale-110 text-slate-400 group-hover:text-blue-300'}`} />}
    {isSubItem && !Icon && <div className={`w-1.5 h-1.5 rounded-full mr-1 transition-colors ${active ? 'bg-white' : 'bg-slate-500 group-hover:bg-blue-400'}`} />}
    {!isCollapsed && (
      <>
        <span className={`font-medium ${isSubItem ? 'text-xs' : 'text-sm'} tracking-wide flex-1 text-left`}>{label}</span>
        {hasSubMenu && (
          <ChevronRight size={14} className={`transition-transform duration-300 ${isExpanded ? 'rotate-90' : ''} ${active ? 'text-white' : 'text-slate-500'}`} />
        )}
      </>
    )}
  </button>
);

export const Sidebar: React.FC<SidebarProps> = ({
  currentHash = '',
  onNavigate,
  children,
  userProfile,
  isOpen = false,
  onClose,
  plants = [],
  units = [],
  subUnits = [],
  samples = [],
  selectedPlantId,
  onPlantSelect
}) => {
  const { theme, setTheme } = useTheme();
  const [isInputDataHourlyExpanded, setIsInputDataHourlyExpanded] = useState(false);
  const [isInputDataDailyExpanded, setIsInputDataDailyExpanded] = useState(false);
  const [isAnalysisExpanded, setIsAnalysisExpanded] = useState(false);
  const [expandedPlantId, setExpandedPlantId] = useState<string | null>(null);
  const [expandedPlantIdDaily, setExpandedPlantIdDaily] = useState<string | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false); // Default expanded on desktop

  // Permission service for granular access control
  const permissions = new PermissionService(userProfile ?? null);

  // Effect to handle responsive default behavior
  // Note: mobile visibility is handled by parent `isOpen` prop
  // This state largely affects desktop "mini" sidebar mode
  React.useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        // Mobile: Reset to expanded internally so when it slides in, it looks full
        setIsCollapsed(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const toggleInputDataHourly = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setTimeout(() => setIsInputDataHourlyExpanded(true), 150);
      return;
    }
    if (currentHash !== '#input-hourly') {
      onNavigate('#input-hourly');
    }
    setIsInputDataHourlyExpanded(!isInputDataHourlyExpanded);
  };

  const toggleInputDataDaily = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setTimeout(() => setIsInputDataDailyExpanded(true), 150);
      return;
    }
    if (currentHash !== '#input-daily') {
      onNavigate('#input-daily');
    }
    setIsInputDataDailyExpanded(!isInputDataDailyExpanded);
  };

  const toggleAnalysis = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setTimeout(() => setIsAnalysisExpanded(true), 150);
      return;
    }
    if (!currentHash.startsWith('#analysis')) {
      onNavigate('#analysis/trends');
    }
    setIsAnalysisExpanded(!isAnalysisExpanded);
  };

  const handleSubUnitClick = (subUnitId: string, sampleType: 'hourly' | 'composite') => {
    const hash = sampleType === 'hourly' ? '#input-hourly' : '#input-daily';
    onNavigate(hash, { targetSubUnitId: subUnitId });
    if (window.innerWidth < 768) {
      onClose?.();
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-sm transition-opacity"
          onClick={onClose}
        />
      )}

      <aside className={`
        fixed inset-y-0 left-0 z-50 bg-[#0F172A] border-r border-white/5 font-sans shadow-2xl
        flex flex-col h-full transform transition-all duration-300 ease-in-out
        md:relative md:translate-x-0
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        ${isCollapsed ? 'w-20' : 'w-64'}
      `}>
        {/* Header / Logo */}
        <div className={`px-6 pt-6 pb-6 bg-gradient-to-b from-blue-900/10 to-transparent flex items-center ${isCollapsed ? 'justify-center flex-col gap-4' : 'justify-between'}`}>
          <div className={`flex items-center gap-3 ${isCollapsed ? 'hidden' : ''}`}>
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-transform hover:scale-105 border border-blue-400/30">
              <Activity size={18} className="text-white" />
            </div>
            <div className="flex flex-col">
              <h1 className="text-lg font-bold text-white tracking-tight -mb-1">
                CemLab <span className="text-blue-400 font-light">QC</span>
              </h1>
              <span className="text-[9px] text-slate-400 font-medium tracking-wide">v2.1 Analytics</span>
            </div>
          </div>

          {/* Hamburger - Visible in both states on desktop */}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={`text-slate-400 hover:text-white transition-colors p-1 rounded-md hover:bg-white/5 hidden md:block ${isCollapsed ? 'mb-2' : ''}`}
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isCollapsed ? (
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-lg">
                <Activity size={18} className="text-white" />
              </div>
            ) : (
              <Menu size={20} />
            )}
          </button>
        </div>

        {/* Navigation - Visible to all, but items restricted */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto scrollbar-hide overflow-x-hidden">
          {permissions.canView('dashboard') && !isCollapsed && (
            <div className="px-4 mb-2 mt-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] animate-in fade-in duration-300">Platform</div>
          )}
          {permissions.canView('dashboard') && isCollapsed && (
            <div className="h-4" />
          )}

          {permissions.canView('dashboard') && (
            <SidebarItem
              icon={LayoutGrid}
              label="Dashboard"
              active={currentHash === '' || currentHash === '#dashboard'}
              onClick={() => onNavigate('#dashboard')}
              isCollapsed={isCollapsed}
            />
          )}

          {/* Input Data Hourly - For operators */}
          {permissions.canView('input_data_hourly') && (
            <div>
              <SidebarItem
                icon={Clock}
                label="Input Data Hourly"
                active={currentHash === '#input-hourly'}
                onClick={toggleInputDataHourly}
                hasSubMenu={true}
                isExpanded={isInputDataHourlyExpanded}
                isCollapsed={isCollapsed}
              />

              <div className={`overflow-hidden transition-all duration-300 ease-in-out ${isInputDataHourlyExpanded && !isCollapsed ? 'max-h-[800px] opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
                <div className="ml-4 pl-4 border-l border-white/10 space-y-2 py-1">
                  {plants.length === 0 && <span className="text-xs text-slate-500 px-2 italic">No plants available</span>}
                  {plants.map(plant => {
                    const plantUnits = units.filter(u => u.plant_id === plant.id);
                    if (plantUnits.length === 0) return null;
                    const isPlantExpanded = expandedPlantId === plant.id;

                    return (
                      <div key={plant.id}>
                        <button
                          onClick={() => {
                            setExpandedPlantId(isPlantExpanded ? null : plant.id);
                            if (onPlantSelect) onPlantSelect(plant.id);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-bold rounded-lg transition-colors text-left ${plant.id === selectedPlantId ? 'text-blue-400 bg-blue-500/10' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
                        >
                          <div className="flex items-center gap-2">
                            <Factory size={12} className={plant.id === selectedPlantId ? 'text-blue-400' : ''} />
                            <span>{plant.name}</span>
                          </div>
                          <ChevronDown size={12} className={`transition-transform ${isPlantExpanded ? 'rotate-180' : ''}`} />
                        </button>

                        {isPlantExpanded && (
                          <div className="mt-1 ml-3 space-y-2 animate-in fade-in slide-in-from-left-2 duration-200">
                            {plantUnits.map(unit => {
                              const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
                              return (
                                <div key={unit.id} className="space-y-0.5">
                                  <div className="px-2 text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1.5 pt-1">
                                    <Layers size={10} />
                                    {unit.name}
                                  </div>
                                  {unitSubUnits.map(su => (
                                    <button
                                      key={su.id}
                                      onClick={() => handleSubUnitClick(su.id, 'hourly')}
                                      className="w-full text-left px-3 py-1.5 text-xs text-slate-400 hover:text-blue-300 hover:bg-white/5 rounded-lg transition-colors flex items-center gap-2"
                                    >
                                      <div className="w-1 h-1 rounded-full bg-slate-600" />
                                      {su.name}
                                    </button>
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Input Data Daily - For analysts */}
          {permissions.canView('input_data_daily') && (() => {
            // Filter samples to only include composite type
            const compositeSamples = samples.filter(s => s.sample_type === 'composite' && s.is_active !== false);

            // Get sub-units that have composite samples
            const subUnitsWithComposite = subUnits.filter(su =>
              compositeSamples.some(s => s.sub_unit_id === su.id)
            );

            // Get units that have sub-units with composite samples
            const unitsWithComposite = units.filter(u =>
              subUnitsWithComposite.some(su => su.unit_id === u.id)
            );

            // Get plants that have units with composite samples
            const plantsWithComposite = plants.filter(p =>
              unitsWithComposite.some(u => u.plant_id === p.id)
            );

            if (plantsWithComposite.length === 0) return null;

            return (
              <div>
                <SidebarItem
                  icon={Calendar}
                  label="Input Data Daily"
                  active={currentHash === '#input-daily'}
                  onClick={toggleInputDataDaily}
                  hasSubMenu={true}
                  isExpanded={isInputDataDailyExpanded}
                  isCollapsed={isCollapsed}
                />

                <div className={`overflow-hidden transition-all duration-300 ease-in-out ${isInputDataDailyExpanded && !isCollapsed ? 'max-h-[800px] opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
                  <div className="ml-4 pl-4 border-l border-white/10 space-y-2 py-1">
                    {plantsWithComposite.map(plant => {
                      const plantUnits = unitsWithComposite.filter(u => u.plant_id === plant.id);
                      if (plantUnits.length === 0) return null;
                      const isPlantExpanded = expandedPlantIdDaily === plant.id;

                      return (
                        <div key={plant.id}>
                          <button
                            onClick={() => {
                              setExpandedPlantIdDaily(isPlantExpanded ? null : plant.id);
                              if (onPlantSelect) onPlantSelect(plant.id);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-bold rounded-lg transition-colors text-left ${plant.id === selectedPlantId ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
                          >
                            <div className="flex items-center gap-2">
                              <Factory size={12} className={plant.id === selectedPlantId ? 'text-emerald-400' : ''} />
                              <span>{plant.name}</span>
                            </div>
                            <ChevronDown size={12} className={`transition-transform ${isPlantExpanded ? 'rotate-180' : ''}`} />
                          </button>

                          {isPlantExpanded && (
                            <div className="mt-1 ml-3 space-y-2 animate-in fade-in slide-in-from-left-2 duration-200">
                              {plantUnits.map(unit => {
                                const unitSubUnits = subUnitsWithComposite.filter(su => su.unit_id === unit.id);
                                if (unitSubUnits.length === 0) return null;

                                return (
                                  <div key={unit.id} className="space-y-0.5">
                                    <div className="px-2 text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1.5 pt-1">
                                      <Layers size={10} />
                                      {unit.name}
                                    </div>
                                    {unitSubUnits.map(su => {
                                      // Get composite samples for this sub-unit
                                      const suCompositeSamples = compositeSamples.filter(s => s.sub_unit_id === su.id);

                                      return (
                                        <div key={su.id}>
                                          <button
                                            onClick={() => handleSubUnitClick(su.id, 'composite')}
                                            className="w-full text-left px-3 py-1.5 text-xs text-slate-400 hover:text-emerald-300 hover:bg-white/5 rounded-lg transition-colors flex items-center gap-2"
                                          >
                                            <div className="w-1 h-1 rounded-full bg-slate-600" />
                                            {su.name}
                                            <span className="text-[9px] text-slate-600">({suCompositeSamples.length})</span>
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Expandable Analysis Menu - Based on permissions */}
          {permissions.canView('analysis') && (
            <div>
              <SidebarItem
                icon={Activity}
                label="Analysis"
                active={currentHash.startsWith('#analysis')}
                onClick={toggleAnalysis}
                hasSubMenu={true}
                isExpanded={isAnalysisExpanded}
                isCollapsed={isCollapsed}
              />
              <div className={`overflow-hidden transition-all duration-300 ease-in-out ${(isAnalysisExpanded || currentHash.startsWith('#analysis')) && !isCollapsed ? 'max-h-80 opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
                <div className="flex flex-col gap-0.5 ml-4 pl-4 border-l border-white/10">
                  {permissions.canAccessAnalysis('trends') && (
                    <SidebarItem
                      icon={TrendingUp}
                      label="Trends"
                      active={currentHash === '#analysis/trends' || currentHash === '#analysis'}
                      onClick={() => onNavigate('#analysis/trends')}
                      isSubItem={true}
                    />
                  )}
                  {permissions.canAccessAnalysis('histogram') && (
                    <SidebarItem
                      icon={BarChart2}
                      label="Histogram"
                      active={currentHash === '#analysis/histogram'}
                      onClick={() => onNavigate('#analysis/histogram')}
                      isSubItem={true}
                    />
                  )}
                  {permissions.canAccessAnalysis('lab_comparison') && (
                    <SidebarItem
                      icon={GitCompare}
                      label="Komparasi QA-QC"
                      active={currentHash === '#analysis/lab-comparison'}
                      onClick={() => onNavigate('#analysis/lab-comparison')}
                      isSubItem={true}
                    />
                  )}
                  {permissions.canAccessAnalysis('executive_summary') && (
                    <SidebarItem
                      icon={ClipboardList}
                      label="Executive Summary"
                      active={currentHash === '#analysis/executive-summary'}
                      onClick={() => onNavigate('#analysis/executive-summary')}
                      isSubItem={true}
                    />
                  )}
                  {permissions.canAccessAnalysis('browser_sampel') && (
                    <SidebarItem
                      icon={Search}
                      label="Browser Sampel"
                      active={currentHash === '#analysis/browser-sampel'}
                      onClick={() => onNavigate('#analysis/browser-sampel')}
                      isSubItem={true}
                    />
                  )}
                  {permissions.canAccessAnalysis('abnormality') && (
                    <SidebarItem
                      icon={AlertTriangle}
                      label="Abnormalitas"
                      active={currentHash === '#analysis/abnormality'}
                      onClick={() => onNavigate('#analysis/abnormality')}
                      isSubItem={true}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Report Menu with Subitems */}
          {!isCollapsed && (
            <div className="mt-2 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] px-4 mb-2 pt-2 border-t border-white/5 animate-in fade-in duration-300">
              Reports & Tools
            </div>
          )}
          {isCollapsed && <div className="h-4 border-t border-white/5 mt-2" />}

          <div className="mb-1">
            <button
              onClick={() => {
                if (isCollapsed) {
                  setIsCollapsed(false);
                  return;
                }
                if (currentHash.startsWith('#report')) {
                  onNavigate('#report/tabular');
                } else {
                  onNavigate('#report/tabular');
                }
              }}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 group
                  ${currentHash.startsWith('#report')
                  ? 'bg-blue-600 shadow-lg shadow-blue-900/30 text-white'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }
                ${isCollapsed ? 'justify-center px-2' : ''}
                `}
              title="Reports"
            >
              <TableIcon size={18} className={`transition-transform duration-300 ${currentHash.startsWith('#report') ? 'scale-110 text-white' : 'group-hover:scale-110 text-slate-400 group-hover:text-blue-300'}`} />
              {!isCollapsed && (
                <>
                  <span className="font-medium text-sm tracking-wide flex-1 text-left">Report</span>
                  <ChevronDown size={14} className={`transition-transform duration-300 ${currentHash.startsWith('#report') ? 'rotate-180 text-white' : 'text-slate-500'}`} />
                </>
              )}
            </button>

            {/* Submenu */}
            <div className={`overflow-hidden transition-all duration-300 ease-in-out ${currentHash.startsWith('#report') && !isCollapsed ? 'max-h-80 opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
              <div className="flex flex-col gap-0.5 ml-4 pl-4 border-l border-white/10">
                {permissions.canAccessReport('tabular') && (
                  <SidebarItem
                    label="Tabular Report"
                    active={currentHash === '#report' || currentHash === '#report/tabular'}
                    onClick={() => onNavigate('#report/tabular')}
                    isSubItem={true}
                  />
                )}
                {permissions.canAccessReport('cement_quality') && (
                  <SidebarItem
                    label="Mutu Semen"
                    active={currentHash === '#report/cement-quality'}
                    onClick={() => onNavigate('#report/cement-quality')}
                    isSubItem={true}
                  />
                )}
                {permissions.canAccessReport('moisture') && (
                  <SidebarItem
                    label="Moisture Report"
                    active={currentHash === '#report/moisture'}
                    onClick={() => onNavigate('#report/moisture')}
                    isSubItem={true}
                  />
                )}
                {permissions.canAccessReport('clinker_qaf') && (
                  <SidebarItem
                    label="QAF Clinker"
                    active={currentHash === '#report/clinker-qaf'}
                    onClick={() => onNavigate('#report/clinker-qaf')}
                    isSubItem={true}
                  />
                )}
                {permissions.canAccessReport('qisi') && (
                  <SidebarItem
                    label="QISI Dashboard"
                    active={currentHash === '#report/QISI'}
                    onClick={() => onNavigate('#report/QISI')}
                    isSubItem={true}
                  />
                )}
              </div>
            </div>
          </div>

          {permissions.canView('configuration') && (
            <SidebarItem
              icon={Settings}
              label="Configuration"
              active={currentHash === '#config'}
              onClick={() => onNavigate('#config')}
              isCollapsed={isCollapsed}
            />
          )}

          {permissions.canView('data_qa') && (
            <SidebarItem
              icon={Database}
              label="Data QA"
              active={currentHash === '#data-qa'}
              onClick={() => onNavigate('#data-qa')}
              isCollapsed={isCollapsed}
            />
          )}

          {permissions.canView('offline_input') && (
            <SidebarItem
              icon={FileSpreadsheet}
              label="Offline Input"
              active={currentHash === '#offline-entry'}
              onClick={() => onNavigate('#offline-entry')}
              isCollapsed={isCollapsed}
            />
          )}

          {permissions.canView('sampel_kontrol') && (
            <SidebarItem
              icon={Droplets}
              label="Sampel Kontrol"
              active={currentHash === '#sampel-kontrol'}
              onClick={() => onNavigate('#sampel-kontrol')}
              isCollapsed={isCollapsed}
            />
          )}
        </nav>


        {/* Footer / Status / Theme Switcher */}
        <div className="mt-auto border-t border-white/10 pt-4 pb-4 bg-[#0B1120]/50">
          {/* Theme Switcher */}
          <div className={`px-4 mb-4 flex items-center justify-center ${isCollapsed ? 'flex-col gap-2' : 'gap-1'} bg-white/5 mx-3 py-1.5 rounded-xl border border-white/5`}>
            <button
              onClick={() => setTheme('light')}
              className={`p-1.5 rounded-lg transition-all ${theme === 'light' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
              title="Light Mode"
            >
              <Sun size={14} />
            </button>
            <button
              onClick={() => setTheme('dark')}
              className={`p-1.5 rounded-lg transition-all ${theme === 'dark' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
              title="Dark Mode"
            >
              <Moon size={14} />
            </button>
            <button
              onClick={() => setTheme('system')}
              className={`p-1.5 rounded-lg transition-all ${theme === 'system' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
              title="System Default"
            >
              <Monitor size={14} />
            </button>
            {!isCollapsed && <span className="text-[10px] ml-2 text-slate-500 font-bold uppercase tracking-wider">{theme}</span>}
          </div>

          <div className={`px-6 flex justify-between items-center text-[10px] font-bold text-slate-500 uppercase tracking-widest ${isCollapsed ? 'flex-col gap-2' : ''}`}>
            {!isCollapsed && (
              <div className="flex gap-4">
                <a href="/privacy.html" className="hover:text-slate-300 transition-colors">Privacy</a>
                <a href="/terms.html" className="hover:text-slate-300 transition-colors">Terms</a>
              </div>
            )}
            <span className="opacity-50 text-[9px]">V2.1</span>
          </div>
        </div>
      </aside>
    </>
  );
};