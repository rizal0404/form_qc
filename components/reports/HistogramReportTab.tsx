
import React, { useState, useEffect, useMemo } from 'react';
import { RefreshCw, Calendar, ChevronRight, Settings, BarChart2, SplitSquareHorizontal, Filter } from 'lucide-react';
import { api } from '../../services/api';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter } from '../../types';
import { HistogramChart } from '../HistogramChart';
import { MultiSelect } from '../ui/MultiSelect';

export const HistogramReportTab: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [dataLoading, setDataLoading] = useState(false);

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

    // Single vs Multi Mode
    const [isCompareMode, setIsCompareMode] = useState(false);
    const [selectedSampleIds, setSelectedSampleIds] = useState<string[]>([]); // For Multi

    // Filter Options
    const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'custom'>('today');
    const [selectedParamCodes, setSelectedParamCodes] = useState<string[]>([]); // New Parameter Filter

    // Custom Date
    const [customStartDate, setCustomStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

    // Chart Data: Record<SampleID, Record<ParamCode, number[]>>
    const [histogramData, setHistogramData] = useState<Record<string, Record<string, number[]>>>({});
    const [targets, setTargets] = useState<Record<string, { min: number | null, max: number | null }>>({});

    // Chart Config
    const [chartConfigs, setChartConfigs] = useState<Record<string, { min?: number, max?: number, auto: boolean }>>({});
    const [openConfigId, setOpenConfigId] = useState<string | null>(null);

    useEffect(() => {
        fetchMetadata();
    }, []);

    const fetchMetadata = async () => {
        setLoading(true);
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
        setLoading(false);
    };

    // Auto-selection logic (Single Select cascades)
    useEffect(() => {
        if (selectedPlantId && units.length > 0) {
            const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
                setSelectedUnitId(plantUnits[0].id);
            }
        }
    }, [selectedPlantId, units]);

    useEffect(() => {
        if (selectedUnitId && subUnits.length > 0) {
            const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
                setSelectedSubUnitId(unitSubUnits[0].id);
            }
        }
    }, [selectedUnitId, subUnits]);

    // Initial Sample Selection
    useEffect(() => {
        if (selectedSubUnitId && samples.length > 0 && selectedSampleIds.length === 0) {
            const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (subUnitSamples.length > 0) {
                setSelectedSampleIds([subUnitSamples[0].id]);
            }
        }
    }, [selectedSubUnitId, samples]);

    // Fetch Data Trigger
    useEffect(() => {
        if (selectedSampleIds.length > 0) {
            if (!isCompareMode && selectedSampleIds.length > 1) {
                // If switching off compare mode, keep only first sample
                setSelectedSampleIds([selectedSampleIds[0]]);
            } else {
                fetchData();
            }
        }
    }, [selectedSampleIds, dateRange, customStartDate, customEndDate, isCompareMode]); // Re-fetch when dependencies change

    // Determine active parameters (union of selected samples' parameters)
    const activeParameters = useMemo(() => {
        if (selectedSampleIds.length === 0) return [];

        // Get all unique parameters for selected samples
        const uniqueParams = new Set<string>();
        selectedSampleIds.forEach(sid => {
            parameters
                .filter(p => p.sample_definition_id === sid)
                .forEach(p => uniqueParams.add(p.code));
        });

        // Return full parameter objects, deduplicated by code, sorted by global order?
        // Just taking the first occurrence from parameter list for metadata (ID, Name, Unit)
        return Array.from(uniqueParams).map(code => {
            return parameters.find(p => p.code === code)!;
        }).sort((a, b) => a.order_index - b.order_index);
    }, [selectedSampleIds, parameters]);

    const filteredParameters = useMemo(() => {
        if (selectedParamCodes.length === 0) return activeParameters;
        return activeParameters.filter(p => selectedParamCodes.includes(p.code));
    }, [activeParameters, selectedParamCodes]);

    const paramOptions = useMemo(() => {
        return activeParameters.map(p => ({ value: p.code, label: p.code }));
    }, [activeParameters]);

    const fetchData = async () => {
        if (selectedSampleIds.length === 0) return;
        setDataLoading(true);

        try {
            // Calculate Date Range
            let startDate = new Date();
            let endDate = new Date();

            if (dateRange === 'custom') {
                startDate = new Date(customStartDate);
                startDate.setHours(0, 0, 0, 0);

                endDate = new Date(customEndDate);
                endDate.setHours(23, 59, 59, 999);
            } else {
                startDate.setHours(0, 0, 0, 0);
                endDate.setDate(endDate.getDate() + 1); // For today/standard logic
                endDate.setHours(0, 0, 0, 0);

                if (dateRange === 'week') {
                    startDate.setDate(startDate.getDate() - 7);
                } else if (dateRange === 'month') {
                    startDate.setDate(startDate.getDate() - 30);
                }
            }

            const newHistogramData: Record<string, Record<string, number[]>> = {};

            // Fetch for all selected samples
            await Promise.all(selectedSampleIds.map(async (sampleId) => {
                const raw = await api.records.getRawByDateRange(sampleId, startDate, endDate);

                const sampleParams = parameters.filter(p => p.sample_definition_id === sampleId);
                const sampleData: Record<string, number[]> = {};

                sampleParams.forEach(p => {
                    const values = raw
                        .map(r => r.values[p.code] ?? r.production_values?.[p.code])
                        .filter(v => typeof v === 'number' && !isNaN(v));
                    sampleData[p.code] = values;
                });

                newHistogramData[sampleId] = sampleData;
            }));

            setHistogramData(newHistogramData);

            // Fetch Targets (Just using first sample's targets for now or union?)
            // Ideally targets are per sample-parameter. The Chart handles targets.
            // We need a map of SampleID -> ParamCode -> Target.
            // But our current Targets state is flat: ParamCode -> Target.
            // Issue: LSF target might be different for Sample A and Sample B.
            // Solution: Fetch targets for ALL relevant parameters and store keyed by ParameterID.
            // Then in render, lookup target by ParameterID (found via SampleID + Code).
            // Refactoring setTargets to be simpler:
            const allRelevantParams = parameters.filter(p => selectedSampleIds.includes(p.sample_definition_id));
            const t = await api.qualityTargets.getByParameterIds(allRelevantParams.map(p => p.id), 'standard');

            // Map: <ParameterID> -> {min, max}
            // But Chart expects target passed in.
            // Let's store target map as Record<ParameterID, Target>
            const targetMap: Record<string, { min: number | null, max: number | null }> = {};
            t.forEach(target => {
                targetMap[target.parameter_id] = { min: target.min_value, max: target.max_value };
            });
            setTargets(targetMap); // Key is ParameterID now!

        } catch (err) {
            console.error("Error fetching histogram data", err);
        } finally {
            setDataLoading(false);
        }
    };

    const updateChartConfig = (paramCode: string, newConfig: Partial<{ min: number, max: number, auto: boolean }>) => {
        setChartConfigs(prev => ({
            ...prev,
            [paramCode]: { ...prev[paramCode], ...newConfig }
        }));
    };

    // Helper to get samples available for selection (depends on Plant/Unit/SubUnit context?)
    // If Compare Mode is ON, maybe allow selecting ANY sample from current SubUnit?
    // User request: "RM 411, KF 41...". These might be in different units.
    // For now let's constrain to current SubUnit to keep UI simple, or flatten list if requested.
    // "Comparative view between... RM 411, KF 41".

    // Let's assume selection is within the currently filtered hierarchy for simplicity first.
    const availableSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId);
    const multiSelectOptions = availableSamples.map(s => ({ value: s.id, label: s.name }));

    return (
        <div className="flex flex-col h-full gap-6">
            {/* Filters */}
            <div className="bg-white/60 backdrop-blur-sm rounded-3xl border border-white/40 shadow-xl shadow-slate-200/50 p-4 flex flex-col gap-4">

                {/* Top Row: Hierarchy & Compare Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap gap-2 items-center">
                        {/* Hierarchy Selectors */}
                        <div className="flex items-center gap-1 bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm">
                            {plants.length > 0 ? (
                                <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-xs font-bold text-slate-700 outline-none w-28">
                                    {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            ) : <span className="text-xs text-slate-400">Loading...</span>}
                        </div>
                        <ChevronRight size={14} className="text-slate-300" />
                        <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm text-xs font-bold text-slate-700 outline-none w-28">
                            {units.filter(u => u.plant_id === selectedPlantId).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300" />
                        <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm text-xs font-bold text-slate-700 outline-none w-28">
                            {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id}>{su.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300" />

                        {/* Sample Selection */}
                        <div className="flex items-center gap-2">
                            {isCompareMode ? (
                                <MultiSelect
                                    options={multiSelectOptions}
                                    value={selectedSampleIds}
                                    onChange={setSelectedSampleIds}
                                    className="w-64"
                                    placeholder="Select samples..."
                                />
                            ) : (
                                <div className="flex items-center gap-1 bg-blue-50 px-2 py-1.5 rounded-lg border border-blue-100 shadow-sm">
                                    <select
                                        value={selectedSampleIds[0] || ''}
                                        onChange={e => setSelectedSampleIds([e.target.value])}
                                        className="bg-transparent text-xs font-bold text-blue-700 outline-none w-32"
                                    >
                                        {availableSamples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Parameter Filter */}
                    <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                        <Filter size={14} className="text-slate-400" />
                        <MultiSelect
                            options={paramOptions}
                            value={selectedParamCodes}
                            onChange={setSelectedParamCodes}
                            className="w-48"
                            placeholder="Filter Parameters..."
                        />
                    </div>

                    {/* Compare Toggle */}
                    <button
                        onClick={() => setIsCompareMode(!isCompareMode)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${isCompareMode
                            ? 'bg-purple-50 border-purple-200 text-purple-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                    >
                        <SplitSquareHorizontal size={14} />
                        {isCompareMode ? 'Compare Mode: ON' : 'Compare Mode: OFF'}
                    </button>
                </div>

                {/* Bottom Row: Date Filter & Refresh */}
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                        <div className="relative group flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-sm">
                            <Calendar size={14} className="text-slate-400" />
                            <select
                                value={dateRange}
                                onChange={(e) => setDateRange(e.target.value as any)}
                                className="bg-transparent text-xs font-medium text-slate-700 outline-none cursor-pointer"
                            >
                                <option value="today">Today</option>
                                <option value="week">Past 7 Days</option>
                                <option value="month">Past 30 Days</option>
                                <option value="custom">Custom Range</option>
                            </select>
                        </div>

                        {dateRange === 'custom' && (
                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-sm animate-in fade-in slide-in-from-right-4 duration-300">
                                <input
                                    type="date"
                                    value={customStartDate}
                                    onChange={e => setCustomStartDate(e.target.value)}
                                    className="text-xs text-slate-600 outline-none"
                                />
                                <span className="text-slate-300">-</span>
                                <input
                                    type="date"
                                    value={customEndDate}
                                    onChange={e => setCustomEndDate(e.target.value)}
                                    className="text-xs text-slate-600 outline-none"
                                />
                            </div>
                        )}
                    </div>

                    <button onClick={fetchData} disabled={dataLoading} className="p-1.5 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 hover:bg-blue-100 transition-all shadow-sm">
                        <RefreshCw size={16} className={dataLoading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* Charts Grid */}
            <div className="flex-1 overflow-auto">
                {selectedSampleIds.length === 0 ? (
                    <div className="h-64 flex flex-col items-center justify-center text-slate-400 gap-2">
                        <BarChart2 size={48} className="opacity-20" />
                        <span>Select a sample to view histogram</span>
                    </div>
                ) : (
                    <div className={`${isCompareMode ? 'flex flex-col gap-8' : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6'} pb-8`}>
                        {filteredParameters.map(paramBase => {
                            // This is the "Base" parameter (e.g. LSF).
                            // In Compare Mode, we show multiple charts for this Parameter (one per sample).
                            const config = chartConfigs[paramBase.code] || { auto: true };

                            return (
                                <div key={paramBase.code} className={`bg-white/40 p-4 rounded-2xl border border-white/60 shadow-sm relative group ${!isCompareMode ? 'h-full' : ''}`}>
                                    <div className="flex items-center justify-between mb-4">
                                        <h3 className="font-bold text-slate-700">{paramBase.name} ({paramBase.code})</h3>

                                        {/* Parameter-Level Settings (affect all charts for this param) */}
                                        <div className="relative">
                                            <button
                                                onClick={() => setOpenConfigId(openConfigId === paramBase.code ? null : paramBase.code)}
                                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded transition-colors"
                                            >
                                                <Settings size={16} />
                                            </button>

                                            {openConfigId === paramBase.code && (
                                                <div className="absolute top-8 right-0 bg-white border border-slate-200 shadow-xl rounded-xl p-4 w-64 z-20 animate-in fade-in zoom-in-95 duration-200">
                                                    <div className="flex flex-col gap-3">
                                                        <h5 className="text-xs font-bold text-slate-700 pb-2 border-b border-slate-100">Axis Settings ({paramBase.code})</h5>
                                                        <label className="flex items-center justify-between text-xs text-slate-600 cursor-pointer">
                                                            <span>Auto Scale</span>
                                                            <input
                                                                type="checkbox"
                                                                checked={config.auto}
                                                                onChange={(e) => updateChartConfig(paramBase.code, { auto: e.target.checked })}
                                                                className="accent-blue-600"
                                                            />
                                                        </label>
                                                        {!config.auto && (
                                                            <div className="grid grid-cols-2 gap-2 mt-1">
                                                                <div>
                                                                    <span className="text-[10px] text-slate-400 block mb-1">Min X</span>
                                                                    <input type="number" value={config.min ?? ''} onChange={(e) => updateChartConfig(paramBase.code, { min: parseFloat(e.target.value) })} className="w-full px-2 py-1 text-xs border border-slate-200 rounded outline-none" />
                                                                </div>
                                                                <div>
                                                                    <span className="text-[10px] text-slate-400 block mb-1">Max X</span>
                                                                    <input type="number" value={config.max ?? ''} onChange={(e) => updateChartConfig(paramBase.code, { max: parseFloat(e.target.value) })} className="w-full px-2 py-1 text-xs border border-slate-200 rounded outline-none" />
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                            {openConfigId === paramBase.code && <div className="fixed inset-0 z-10" onClick={() => setOpenConfigId(null)} />}
                                        </div>
                                    </div>

                                    {/* Comparison Grid for this Parameter */}
                                    <div className={`grid gap-4 ${isCompareMode ? 'grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3' : 'grid-cols-1'}`}>
                                        {selectedSampleIds.map(sampleId => {
                                            // Find specific metadata for this sample's parameter (Unit could vary?)
                                            // Also get data and targets
                                            const sampleParams = parameters.filter(p => p.sample_definition_id === sampleId && p.code === paramBase.code);
                                            if (sampleParams.length === 0) return null; // This sample doesn't have this parameter
                                            const specificParam = sampleParams[0];
                                            const sampleDef = samples.find(s => s.id === sampleId);

                                            const rawData = histogramData[sampleId]?.[specificParam.code] || [];
                                            const target = targets[specificParam.id] || { min: null, max: null };

                                            return (
                                                <div key={sampleId} className="flex-1">
                                                    <HistogramChart
                                                        data={rawData}
                                                        targets={target}
                                                        label={isCompareMode ? `${sampleDef?.name}` : ''}
                                                        unit={specificParam.unit}
                                                        xConfig={config}
                                                    />
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};
