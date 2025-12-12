
import React, { useState, useEffect, useMemo } from 'react';
import { 
  FileDown, RefreshCw, Filter, Calendar, 
  ChevronRight, Factory, Calculator, Table as TableIcon, Briefcase
} from 'lucide-react';
import { api } from '../services/api';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, TimeSettings, Shift, UserProfile } from '../types';
import { Sidebar } from '../components/Sidebar';
import { getAggregationKey } from '../services/timeUtils';

type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';
type DateRangeOption = 'today' | 'yesterday' | 'week' | 'month';

interface ReportProps {
  userProfile: UserProfile | null;
}

export const Report: React.FC<ReportProps> = ({ userProfile }) => {
  const [loading, setLoading] = useState(false);
  const [animateIn, setAnimateIn] = useState(false);

  // Metadata & Settings
  const [allPlants, setAllPlants] = useState<Plant[]>([]); // Store ALL
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [timeSettings, setTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00'});
  
  // Selections
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');
  
  // Filter Options
  const [dateRange, setDateRange] = useState<DateRangeOption>('today');
  const [selectedShift, setSelectedShift] = useState<string>('all');
  const [aggregation, setAggregation] = useState<AggregationMode>('none');
  
  // Data
  const [processedData, setProcessedData] = useState<any[]>([]);

  useEffect(() => {
    setAnimateIn(true);
    fetchMetadata();
  }, []);

  // Reactive Plant Filtering
  const plants = useMemo(() => {
      if (!userProfile || userProfile.role === 'admin') return allPlants;
      
      const rules = userProfile.access_rules?.plants || [];
      if (rules.includes('*')) return allPlants;
      
      return allPlants.filter(p => rules.includes(p.id));
  }, [allPlants, userProfile]);

  // Auto-select Plant
  useEffect(() => {
      if (plants.length > 0) {
          if (!selectedPlantId || !plants.find(p => p.id === selectedPlantId)) {
              setSelectedPlantId(plants[0].id);
          }
      } else if (plants.length === 0) {
          setSelectedPlantId('');
      }
  }, [plants, selectedPlantId]);

  useEffect(() => {
    if (selectedPlantId) {
      const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
      if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
        setSelectedUnitId(plantUnits[0].id);
      } else if (plantUnits.length === 0) {
        setSelectedUnitId('');
      }
    }
  }, [selectedPlantId, units]);

  useEffect(() => {
    if (selectedUnitId) {
      const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
      if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
        setSelectedSubUnitId(unitSubUnits[0].id);
      } else if (unitSubUnits.length === 0) {
        setSelectedSubUnitId('');
      }
    }
  }, [selectedUnitId, subUnits]);
  
  useEffect(() => {
    if (selectedSubUnitId) {
      const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
      if (subUnitSamples.length > 0 && !subUnitSamples.find(s => s.id === selectedSampleId)) {
        setSelectedSampleId(subUnitSamples[0].id);
      } else if (subUnitSamples.length === 0) {
        setSelectedSampleId('');
      }
    }
  }, [selectedSubUnitId, samples]);

  useEffect(() => {
    if (selectedSampleId) {
      fetchData();
    } else {
      setProcessedData([]);
    }
  }, [selectedSampleId, dateRange, timeSettings, aggregation]);

  const fetchMetadata = async () => {
    const [p, u, su, s, pm, ts, sh] = await Promise.all([
        api.plants.getAll(),
        api.units.getAll(),
        api.subUnits.getAll(),
        api.samples.getAll(),
        api.parameters.getAll(),
        api.system.getTimeSettings(),
        api.org.getShifts()
    ]);
    
    if (p) setAllPlants(p);
    if (u) setUnits(u);
    if (su) setSubUnits(su);
    if (s) setSamples(s);
    if (pm) setParameters(pm);
    if (ts) setTimeSettings(ts);
    if (sh) setShifts(sh);
  };

  const fetchData = async () => {
    if (!selectedSampleId) return;
    setLoading(true);
    
    const calculateBoundaries = () => {
        const { day_changeover_time } = timeSettings;
        const [coHours, coMinutes] = day_changeover_time.split(':').map(Number);
        const now = new Date();

        const todayAtChangeover = new Date(now);
        todayAtChangeover.setHours(coHours, coMinutes, 0, 0);
        
        const startOfCurrentProdDay = new Date(todayAtChangeover);
        if (now < todayAtChangeover) {
            startOfCurrentProdDay.setDate(startOfCurrentProdDay.getDate() - 1);
        }

        let startDate: Date;
        let endDate: Date;

        switch(dateRange) {
            case 'today':
                startDate = new Date(startOfCurrentProdDay);
                endDate = new Date(startDate);
                endDate.setDate(endDate.getDate() + 1);
                break;
            case 'yesterday':
                endDate = new Date(startOfCurrentProdDay);
                startDate = new Date(endDate);
                startDate.setDate(startDate.getDate() - 1);
                break;
            case 'week':
                startDate = new Date(startOfCurrentProdDay);
                startDate.setDate(startDate.getDate() - 6);
                endDate = new Date(startOfCurrentProdDay);
                endDate.setDate(endDate.getDate() + 1);
                break;
            case 'month':
                startDate = new Date(startOfCurrentProdDay);
                startDate.setMonth(startDate.getMonth() - 1);
                endDate = new Date(startOfCurrentProdDay);
                endDate.setDate(endDate.getDate() + 1);
                break;
        }
        return { startDate, endDate };
    };

    const { startDate, endDate } = calculateBoundaries();

    try {
        let data = [];
        if (aggregation === 'none') {
            const raw = await api.records.getRawByDateRange(selectedSampleId, startDate, endDate);
            data = raw.map(r => ({ ...r, _timeLabel: new Date(r.scheduled_time).toLocaleString() }));
        } else {
            const [hours] = timeSettings.day_changeover_time.split(':');
            data = await api.records.getAggregatedReport(selectedSampleId, startDate, endDate, aggregation, hours);
             data = data.map(r => ({...r, _timeLabel: r.id.split('T')[0]}));
        }
        setProcessedData(data);
    } catch (e) {
        console.error(e);
        setProcessedData([]);
    } finally {
        setLoading(false);
    }
  };

  const activeParameters = useMemo(() => {
      return parameters
        .filter(p => p.sample_definition_id === selectedSampleId)
        .sort((a,b) => a.order_index - b.order_index);
  }, [selectedSampleId, parameters]);

  const finalData = useMemo(() => {
      // Shift filtering is now done on the client-side after data retrieval
      // This is acceptable as the dataset is now much smaller (either raw for 1 day, or aggregated)
      if (selectedShift === 'all' || aggregation !== 'none') {
          return processedData;
      }
      return processedData.filter(r => r.shift === selectedShift);
  }, [processedData, selectedShift, aggregation]);

  const statistics = useMemo(() => {
      const stats: Record<string, { min: number, max: number, avg: number, std: number }> = {};
      
      activeParameters.forEach(param => {
          const values = finalData
            .map(r => r.values[param.code])
            .filter(v => typeof v === 'number' && !isNaN(v));
          
          if (values.length > 0) {
              const min = Math.min(...values);
              const max = Math.max(...values);
              const sum = values.reduce((a, b) => a + b, 0);
              const avg = sum / values.length;
              
              const squareDiffs = values.map(value => Math.pow(value - avg, 2));
              const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / values.length;
              const std = Math.sqrt(avgSquareDiff);

              stats[param.code] = {
                  min: parseFloat(min.toFixed(2)),
                  max: parseFloat(max.toFixed(2)),
                  avg: parseFloat(avg.toFixed(2)),
                  std: parseFloat(std.toFixed(2))
              };
          }
      });
      return stats;
  }, [finalData, activeParameters]);

  const handleExport = () => {
    const headers = ['Time', 'Status', ...activeParameters.map(p => p.name), 'Notes'];
    const rows = finalData.map(r => {
        const rowData = [
            `"${r._timeLabel}"`,
            r.status,
            ...activeParameters.map(p => r.values[p.code] ?? ''),
            `"${(r.notes || '').replace(/"/g, '""')}"`
        ];
        return rowData.join(',');
    });
    
    const csvContent = "data:text/csv;charset=utf-8," 
        + headers.join(',') + "\n" 
        + rows.join("\n");
        
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Report_${selectedSampleId}_${dateRange}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const statRows = [
    { label: 'Average', key: 'avg', color: 'text-emerald-400' },
    { label: 'Min', key: 'min', color: 'text-slate-300' },
    { label: 'Max', key: 'max', color: 'text-slate-300' },
    { label: 'SD', key: 'std', color: 'text-blue-400' }
  ] as const;

  return (
    <div className="flex h-screen bg-[#F8FAFC] font-sans text-slate-800 overflow-hidden selection:bg-blue-200">
      
      <Sidebar 
        currentHash="#report" 
        onNavigate={(hash) => window.location.hash = hash}
        userProfile={userProfile}
      />

      <main className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent pointer-events-none" />

        <header className="px-8 py-6 flex items-center justify-between relative z-10">
          <div>
            <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1"><span>Analysis</span><ChevronRight size={14} /><span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">Tabular Report</span></div>
            <h2 className="text-2xl font-bold text-slate-800">Quality Data Report</h2>
          </div>
        </header>

        <div className={`flex-1 overflow-hidden px-8 pb-8 flex flex-col gap-6 transition-all duration-700 ${animateIn ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
            
            <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/40 shadow-xl shadow-slate-200/50 p-6 flex flex-col gap-4">
                <div className="flex flex-wrap gap-4 items-center">
                    <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-sm"><Factory size={16} className="text-slate-400" />
                        {plants.length > 0 ? (
                            <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-sm font-bold text-slate-700 outline-none w-32">
                                {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        ) : (
                            <span className="text-sm italic text-gray-400 px-2">No Plants Access</span>
                        )}
                    </div>
                    <ChevronRight size={16} className="text-slate-300" />
                    <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm font-bold text-slate-700 outline-none w-32">{units.filter(u => u.plant_id === selectedPlantId).map(u => (<option key={u.id} value={u.id}>{u.name}</option>))}</select>
                    <ChevronRight size={16} className="text-slate-300" />
                    <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm font-bold text-slate-700 outline-none w-32">{subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (<option key={su.id} value={su.id}>{su.name}</option>))}</select>
                    <ChevronRight size={16} className="text-slate-300" />
                    <div className="flex items-center gap-2 bg-blue-50 px-3 py-2 rounded-xl border border-blue-100 shadow-sm"><select value={selectedSampleId} onChange={e => setSelectedSampleId(e.target.value)} className="bg-transparent text-sm font-bold text-blue-700 outline-none w-40">{samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => (<option key={s.id} value={s.id}>{s.name}</option>))}</select></div>
                </div>

                <div className="h-px bg-slate-200/60 w-full" />

                <div className="flex flex-wrap justify-between items-center gap-4">
                    <div className="flex gap-3">
                        <div className="relative group"><div className="absolute inset-y-0 left-3 flex items-center pointer-events-none"><Calendar size={16} className="text-slate-400 group-focus-within:text-blue-500" /></div><select value={dateRange} onChange={(e) => setDateRange(e.target.value as any)} className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[140px]"><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">This Week</option><option value="month">This Month</option></select></div>
                        <div className="relative group"><div className="absolute inset-y-0 left-3 flex items-center pointer-events-none"><Briefcase size={16} className="text-slate-400 group-focus-within:text-blue-500" /></div><select value={selectedShift} onChange={(e) => setSelectedShift(e.target.value as any)} disabled={aggregation !== 'none'} className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[140px] disabled:opacity-50 disabled:bg-slate-50"><option value="all">All Shifts</option>{shifts.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}</select></div>
                        <div className="relative group"><div className="absolute inset-y-0 left-3 flex items-center pointer-events-none"><Filter size={16} className="text-slate-400 group-focus-within:text-blue-500" /></div><select value={aggregation} onChange={(e) => setAggregation(e.target.value as any)} className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[140px]"><option value="none">Raw Data</option><option value="hourly">Hourly Avg</option><option value="daily">Daily Avg</option><option value="monthly">Monthly Avg</option></select></div>
                    </div>
                    
                    <div className="flex gap-2">
                        <button onClick={fetchData} disabled={loading} className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-100 transition-all shadow-sm" title="Refresh Data"><RefreshCw size={18} className={`${loading ? 'animate-spin' : ''}`} /></button>
                        <button onClick={handleExport} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 hover:shadow-lg hover:shadow-slate-900/20 transition-all shadow-sm"><FileDown size={18} /><span>Export Excel</span></button>
                    </div>
                </div>
            </div>

            <div className="flex-1 bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden flex flex-col relative">
                {loading && (<div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-30 flex items-center justify-center"><div className="flex flex-col items-center gap-3"><RefreshCw size={32} className="text-blue-500 animate-spin" /><span className="text-sm font-medium text-slate-500">Loading Analysis Data...</span></div></div>)}
                
                <div className="overflow-auto flex-1 scrollbar-hide">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-10 shadow-sm"><tr><th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-slate-100 min-w-[180px]">Time</th>{activeParameters.map(p => (<th key={p.id} className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 text-right border-b border-slate-100 min-w-[100px]">{p.name} <span className="text-[9px] text-slate-400">({p.unit})</span></th>))}<th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-slate-100 min-w-[200px]">Notes</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {finalData.length > 0 ? finalData.map((row, idx) => (<tr key={idx} className="hover:bg-blue-50/30 transition-colors group"><td className="p-4 text-sm font-medium text-slate-700 whitespace-nowrap">{row._timeLabel}</td>{activeParameters.map(p => (<td key={p.id} className="p-4 text-sm font-mono text-slate-600 text-right group-hover:text-slate-900">{typeof row.values[p.code] === 'number' ? row.values[p.code].toFixed(2) : <span className="text-slate-300">-</span>}</td>))}<td className="p-4 text-sm text-slate-500 max-w-xs truncate">{row.notes}</td></tr>)) : (<tr><td colSpan={activeParameters.length + 3} className="p-12 text-center"><div className="flex flex-col items-center gap-2 text-slate-400"><TableIcon size={48} className="opacity-20" /><p>No records found for this period.</p></div></td></tr>)}
                        </tbody>
                        {finalData.length > 0 && (
                            <tfoot className="bg-slate-900 border-t-2 border-slate-700 z-10 relative">
                                <tr><td className="p-4 text-xs font-bold uppercase tracking-widest text-blue-400 bg-slate-900 border-b border-slate-800 flex items-center gap-2"><Calculator size={14} /> Statistical Summary</td>{activeParameters.map(p => (<td key={p.id} className="bg-slate-900 border-b border-slate-800"></td>))}<td className="bg-slate-900 border-b border-slate-800"></td></tr>
                                {statRows.map(row => (
                                    <tr key={row.key}>
                                        <td className="px-4 py-3 text-sm font-bold text-slate-400 bg-slate-900 border-b border-slate-800/50">{row.label}</td>
                                        {activeParameters.map(p => { const stats = statistics[p.code]; const val = stats ? stats[row.key as keyof typeof stats] : null; return (<td key={p.id} className={`px-4 py-3 text-sm font-mono text-right bg-slate-900 border-b border-slate-800/50 ${row.color}`}>{val !== null ? val : '-'}</td>); })}
                                        <td className="bg-slate-900 border-b border-slate-800/50"></td>
                                    </tr>
                                ))}
                            </tfoot>
                        )}
                    </table>
                </div>
            </div>

        </div>
      </main>
    </div>
  );
};
