

import React, { useState, useEffect, useMemo } from 'react';
import { 
  FileDown, RefreshCw, Filter, Calendar, 
  ChevronRight, Factory, Calculator, Table as TableIcon
} from 'lucide-react';
import { api } from '../services/api'; // Use API abstraction
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord } from '../types';
import { Sidebar } from '../components/Sidebar';

type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';
type DateRangeOption = 'today' | 'yesterday' | 'week' | 'month';

export const Report: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [animateIn, setAnimateIn] = useState(false);

  // Metadata
  const [plants, setPlants] = useState<Plant[]>([]);
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  
  // Selections
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');
  
  // Filter Options
  const [dateRange, setDateRange] = useState<DateRangeOption>('today');
  const [aggregation, setAggregation] = useState<AggregationMode>('none');
  
  // Data
  const [rawRecords, setRawRecords] = useState<AnalysisRecord[]>([]);

  useEffect(() => {
    setAnimateIn(true);
    fetchMetadata();
  }, []);

  // Cascading Select Effects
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
      setRawRecords([]);
    }
  }, [selectedSampleId, dateRange]);

  const fetchMetadata = async () => {
    const [p, u, su, s, pm] = await Promise.all([
        api.plants.getAll(),
        api.units.getAll(),
        api.subUnits.getAll(),
        api.samples.getAll(),
        api.parameters.getAll()
    ]);
    
    if (p) {
        setPlants(p);
        if (p.length > 0) setSelectedPlantId(p[0].id);
    }
    if (u) setUnits(u);
    if (su) setSubUnits(su);
    if (s) setSamples(s);
    if (pm) setParameters(pm);
  };

  const fetchData = async () => {
    if (!selectedSampleId) return;
    setLoading(true);
    
    // Determine Date Range
    const now = new Date();
    let startDate = new Date();
    
    switch(dateRange) {
        case 'today':
            startDate.setHours(0,0,0,0);
            break;
        case 'yesterday':
            startDate.setDate(startDate.getDate() - 1);
            startDate.setHours(0,0,0,0);
            break;
        case 'week':
            startDate.setDate(startDate.getDate() - 7);
            break;
        case 'month':
            startDate.setMonth(startDate.getMonth() - 1);
            break;
    }

    try {
        const data = await api.records.getByDateRange(selectedSampleId, startDate);
        setRawRecords(data || []);
    } catch (e) {
        console.error(e);
    } finally {
        setLoading(false);
    }
  };

  // --- Processing Logic ---

  const activeParameters = useMemo(() => {
      return parameters
        .filter(p => p.sample_definition_id === selectedSampleId)
        .sort((a,b) => a.order_index - b.order_index);
  }, [selectedSampleId, parameters]);

  const processedData = useMemo(() => {
      if (aggregation === 'none') {
          return rawRecords.map(r => ({
              ...r,
              _timeLabel: new Date(r.scheduled_time).toLocaleString()
          }));
      }

      // Grouping Logic
      const groups: Record<string, AnalysisRecord[]> = {};
      
      rawRecords.forEach(r => {
          const d = new Date(r.scheduled_time);
          let key = '';
          
          if (aggregation === 'hourly') {
              key = `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()} ${d.getHours()}:00`;
          } else if (aggregation === 'daily') {
              key = `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
          } else if (aggregation === 'monthly') {
              key = `${d.getFullYear()}-${d.getMonth()+1}`;
          }
          
          if (!groups[key]) groups[key] = [];
          groups[key].push(r);
      });

      // Aggregating Logic
      return Object.entries(groups).map(([key, groupRecords]) => {
          const avgValues: Record<string, number> = {};
          
          activeParameters.forEach(param => {
              const validValues = groupRecords
                  .map(r => r.values[param.code])
                  .filter(v => typeof v === 'number' && !isNaN(v));
              
              if (validValues.length > 0) {
                  const sum = validValues.reduce((a, b) => a + b, 0);
                  avgValues[param.code] = parseFloat((sum / validValues.length).toFixed(2));
              }
          });

          return {
              id: key,
              sample_definition_id: selectedSampleId,
              scheduled_time: groupRecords[0].scheduled_time, // Approximate
              _timeLabel: key, // For Display
              status: 'aggregated',
              values: avgValues,
              notes: `Aggregated (${groupRecords.length} records)`
          } as any; // Cast to satisfy type
      }).sort((a, b) => new Date(b.scheduled_time).getTime() - new Date(a.scheduled_time).getTime());

  }, [rawRecords, aggregation, activeParameters, selectedSampleId]);

  const statistics = useMemo(() => {
      const stats: Record<string, { min: number, max: number, avg: number, std: number }> = {};
      
      activeParameters.forEach(param => {
          const values = processedData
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
  }, [processedData, activeParameters]);

  const handleExport = () => {
    const headers = ['Time', 'Status', ...activeParameters.map(p => p.name), 'Notes'];
    const rows = processedData.map(r => {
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
      />

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent pointer-events-none" />

        {/* Header */}
        <header className="px-8 py-6 flex items-center justify-between relative z-10">
          <div className="flex items-center gap-4">
             <div>
               <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
                 <span>Analysis</span>
                 <ChevronRight size={14} />
                 <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">Tabular Report</span>
               </div>
               <h2 className="text-2xl font-bold text-slate-800">Quality Data Report</h2>
             </div>
          </div>
        </header>

        {/* Content Area */}
        <div className={`flex-1 overflow-hidden px-8 pb-8 flex flex-col gap-6 transition-all duration-700 ${animateIn ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
            
            {/* Filter Panel */}
            <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/40 shadow-xl shadow-slate-200/50 p-6 flex flex-col gap-4">
                {/* Row 1: Context Selection */}
                <div className="flex flex-wrap gap-4 items-center">
                    <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-sm">
                        <Factory size={16} className="text-slate-400" />
                        <select 
                            value={selectedPlantId} 
                            onChange={e => setSelectedPlantId(e.target.value)}
                            className="bg-transparent text-sm font-bold text-slate-700 outline-none w-32"
                        >
                            {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <ChevronRight size={16} className="text-slate-300" />
                    <select 
                        value={selectedUnitId} 
                        onChange={e => setSelectedUnitId(e.target.value)}
                        className="bg-white px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm font-bold text-slate-700 outline-none w-32"
                    >
                         {units.filter(u => u.plant_id === selectedPlantId).map(u => (
                             <option key={u.id} value={u.id}>{u.name}</option>
                         ))}
                    </select>
                    <ChevronRight size={16} className="text-slate-300" />
                    <select 
                        value={selectedSubUnitId} 
                        onChange={e => setSelectedSubUnitId(e.target.value)}
                        className="bg-white px-3 py-2.5 rounded-xl border border-slate-200 shadow-sm text-sm font-bold text-slate-700 outline-none w-32"
                    >
                         {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (
                             <option key={su.id} value={su.id}>{su.name}</option>
                         ))}
                    </select>
                    <ChevronRight size={16} className="text-slate-300" />
                    <div className="flex items-center gap-2 bg-blue-50 px-3 py-2 rounded-xl border border-blue-100 shadow-sm">
                        <select 
                            value={selectedSampleId} 
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="bg-transparent text-sm font-bold text-blue-700 outline-none w-40"
                        >
                             {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => (
                                 <option key={s.id} value={s.id}>{s.name}</option>
                             ))}
                        </select>
                    </div>
                </div>

                <div className="h-px bg-slate-200/60 w-full" />

                {/* Row 2: Query Controls */}
                <div className="flex flex-wrap justify-between items-center gap-4">
                    <div className="flex gap-3">
                        {/* Date Filter */}
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                                <Calendar size={16} className="text-slate-400 group-focus-within:text-blue-500" />
                            </div>
                            <select 
                                value={dateRange}
                                onChange={(e) => setDateRange(e.target.value as any)}
                                className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[140px]"
                            >
                                <option value="today">Today</option>
                                <option value="yesterday">Yesterday</option>
                                <option value="week">This Week</option>
                                <option value="month">This Month</option>
                            </select>
                        </div>

                        {/* Aggregation Filter */}
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                                <Filter size={16} className="text-slate-400 group-focus-within:text-blue-500" />
                            </div>
                            <select 
                                value={aggregation}
                                onChange={(e) => setAggregation(e.target.value as any)}
                                className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[140px]"
                            >
                                <option value="none">Raw Data</option>
                                <option value="hourly">Hourly Avg</option>
                                <option value="daily">Daily Avg</option>
                                <option value="monthly">Monthly Avg</option>
                            </select>
                        </div>
                    </div>
                    
                    <div className="flex gap-2">
                        <button 
                            onClick={fetchData} 
                            disabled={loading}
                            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-100 transition-all shadow-sm"
                            title="Refresh Data"
                        >
                            <RefreshCw size={18} className={`${loading ? 'animate-spin' : ''}`} />
                        </button>
                        <button 
                            onClick={handleExport}
                            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 hover:shadow-lg hover:shadow-slate-900/20 transition-all shadow-sm"
                        >
                            <FileDown size={18} />
                            <span>Export Excel</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Data & Stats Container */}
            <div className="flex-1 bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden flex flex-col relative">
                {loading && (
                    <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-30 flex items-center justify-center">
                        <div className="flex flex-col items-center gap-3">
                            <RefreshCw size={32} className="text-blue-500 animate-spin" />
                            <span className="text-sm font-medium text-slate-500">Loading Analysis Data...</span>
                        </div>
                    </div>
                )}
                
                <div className="overflow-auto flex-1 scrollbar-hide">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-10 shadow-sm">
                            <tr>
                                <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-slate-100 min-w-[180px]">Time</th>
                                {activeParameters.map(p => (
                                    <th key={p.id} className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 text-right border-b border-slate-100 min-w-[100px]">
                                        {p.name} <span className="text-[9px] text-slate-400">({p.unit})</span>
                                    </th>
                                ))}
                                <th className="p-4 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-slate-100 min-w-[200px]">Notes</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {processedData.length > 0 ? processedData.map((row, idx) => (
                                <tr key={idx} className="hover:bg-blue-50/30 transition-colors group">
                                    <td className="p-4 text-sm font-medium text-slate-700 whitespace-nowrap">
                                        {row._timeLabel}
                                    </td>
                                    {activeParameters.map(p => (
                                        <td key={p.id} className="p-4 text-sm font-mono text-slate-600 text-right group-hover:text-slate-900">
                                            {typeof row.values[p.code] === 'number' 
                                                ? row.values[p.code].toFixed(2) 
                                                : <span className="text-slate-300">-</span>}
                                        </td>
                                    ))}
                                    <td className="p-4 text-sm text-slate-500 max-w-xs truncate">
                                        {row.notes}
                                    </td>
                                </tr>
                            )) : (
                                <tr>
                                    <td colSpan={activeParameters.length + 2} className="p-12 text-center">
                                        <div className="flex flex-col items-center gap-2 text-slate-400">
                                            <TableIcon size={48} className="opacity-20" />
                                            <p>No records found for this period.</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                        {/* Statistics Footer merged into table for alignment */}
                        {processedData.length > 0 && (
                            <tfoot className="bg-slate-900 border-t-2 border-slate-700 z-10 relative">
                                <tr>
                                    <td className="p-4 text-xs font-bold uppercase tracking-widest text-blue-400 bg-slate-900 border-b border-slate-800 flex items-center gap-2">
                                        <Calculator size={14} /> Statistical Summary
                                    </td>
                                    {activeParameters.map(p => (
                                        <td key={p.id} className="bg-slate-900 border-b border-slate-800"></td>
                                    ))}
                                    <td className="bg-slate-900 border-b border-slate-800"></td>
                                </tr>
                                {statRows.map(row => (
                                    <tr key={row.key}>
                                        <td className="px-4 py-3 text-sm font-bold text-slate-400 bg-slate-900 border-b border-slate-800/50">
                                            {row.label}
                                        </td>
                                        {activeParameters.map(p => {
                                            const stats = statistics[p.code];
                                            const val = stats ? stats[row.key as keyof typeof stats] : null;
                                            return (
                                                <td key={p.id} className={`px-4 py-3 text-sm font-mono text-right bg-slate-900 border-b border-slate-800/50 ${row.color}`}>
                                                    {val !== null ? val : '-'}
                                                </td>
                                            );
                                        })}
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