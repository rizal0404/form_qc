
import React, { useState, useEffect, useMemo } from 'react';
import { RefreshCw, Calendar, ChevronRight, Settings, BarChart2, SplitSquareHorizontal, Filter, Plus, X } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter } from '../../types';
import { HistogramChart } from '../HistogramChart';
import { MultiSelect } from '../ui/MultiSelect';
import { usePermissions } from '../../services/permissions';
import { useAuthStore } from '../../stores/authStore';

export const HistogramReportTab: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [dataLoading, setDataLoading] = useState(false);

    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);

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
    const [chartConfigs, setChartConfigs] = useState<Record<string, { min?: number, max?: number, auto: boolean, color?: string }>>({});
    const [openConfigId, setOpenConfigId] = useState<string | null>(null);

    const colorOptions = [
        { name: 'Blue', value: '#3b82f6' },
        { name: 'Sky', value: '#0ea5e9' },
        { name: 'Indigo', value: '#6366f1' },
        { name: 'Purple', value: '#a855f7' },
        { name: 'Emerald', value: '#10b981' },
        { name: 'Amber', value: '#f59e0b' },
        { name: 'Rose', value: '#f43f5e' },
        { name: 'Slate', value: '#64748b' }
    ];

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
            const accessiblePlants = p.filter(plant => permissions.canAccessScope('plants', plant.id));
            setPlants(accessiblePlants);
            if (accessiblePlants.length > 0) setSelectedPlantId(accessiblePlants[0].id);
        }
        if (u) setUnits(u);
        if (su) setSubUnits(su);
        if (s) setSamples(s);
        if (pm) {
            setParameters(pm);
        }
        setLoading(false);
    };

    // Auto-selection logic (Single Select cascades)
    // When plant changes, reset unit and conditionally clear sample selection
    useEffect(() => {
        if (selectedPlantId && units.length > 0) {
            const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
                setSelectedUnitId(plantUnits[0].id);
            }
            // Only clear sample selection when NOT in compare mode
            // In compare mode, users navigate to add samples from different plants
            if (!isCompareMode) {
                setSelectedSampleIds([]);
                setHistogramData({});
            }
        }
    }, [selectedPlantId, units, isCompareMode]);

    // When unit changes, reset sub-unit and conditionally clear sample selection
    useEffect(() => {
        if (selectedUnitId && subUnits.length > 0) {
            const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
                setSelectedSubUnitId(unitSubUnits[0].id);
            }
            // Only clear sample selection when NOT in compare mode
            if (!isCompareMode) {
                setSelectedSampleIds([]);
                setHistogramData({});
            }
        }
    }, [selectedUnitId, subUnits, isCompareMode]);

    // Sample Selection - Auto-select first sample when sub-unit changes (non-compare mode only)
    useEffect(() => {
        if (selectedSubUnitId && samples.length > 0) {
            const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);

            // In compare mode, don't auto-change selection - let user pick via MultiSelect
            if (isCompareMode) {
                return;
            }

            if (subUnitSamples.length > 0) {
                // Always update to the first available sample for this sub-unit
                const newSampleId = subUnitSamples[0].id;
                // Only update if the currently selected sample is not in this sub-unit's samples
                const currentSampleIsValid = selectedSampleIds.length > 0 &&
                    subUnitSamples.some(s => s.id === selectedSampleIds[0]);
                if (!currentSampleIsValid) {
                    setSelectedSampleIds([newSampleId]);
                    // Clear cached histogram data for fresh fetch
                    setHistogramData({});
                }
            } else {
                // No samples available for this sub-unit
                setSelectedSampleIds([]);
                setHistogramData({});
            }
        }
    }, [selectedSubUnitId, samples, isCompareMode]);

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
                    const values = raw.map(r => r.values?.[p.code] !== undefined ? r.values[p.code] : r.production_values?.[p.code]).filter(v => v !== null && v !== undefined) as number[];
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

            // Fetch and Merge Chart Configs for selected samples
            if (selectedSampleIds.length > 0) {
                const configs = await Promise.all(selectedSampleIds.map(id => api.cementReportConfig.getConfig(id)));
                const mergedConfigs: Record<string, any> = {};
                configs.forEach(c => {
                    if (c?.chart_configs) {
                        Object.entries(c.chart_configs).forEach(([code, cfg]) => {
                            // Merge strategy: Last one wins or smart merge? 
                            // Using Spread: subsequent samples overwrite previous ones.
                            // This ensures at least we have *some* config.
                            mergedConfigs[code] = { ...(mergedConfigs[code] || {}), ...(cfg || {}) };
                        });
                    }
                });

                // Only update if we found configs, to preserve defaults? 
                // Alternatively, merge with existing state (but state might be stale from previous samples).
                // Better: Start fresh from defaults + loaded.
                setChartConfigs(prev => ({ ...prev, ...mergedConfigs }));

                // Load persisted parameter selection from the FIRST sample
                // This ensures consistency when switching samples
                const primaryConfig = configs[0];
                if (primaryConfig?.parameter_selected) {
                    setSelectedParamCodes(primaryConfig.parameter_selected);
                } else {
                    // Start with ALL active parameters selected if no preference saved
                    // Or keep empty? If empty, `filteredParameters` shows ALL (logic at line 176).
                    // So we can set to empty array.
                    setSelectedParamCodes([]);
                }
            }

        } catch (err) {
            console.error("Error fetching histogram data", err);
        } finally {
            setDataLoading(false);
        }
    };

    const updateChartConfig = async (paramCode: string, newConfig: Partial<{ min: number, max: number, auto: boolean, color: string }>) => {
        // Optimistic update
        setChartConfigs(prev => ({
            ...prev,
            [paramCode]: { ...prev[paramCode], ...newConfig }
        }));

        // Update DB for ALL selected samples
        try {
            await Promise.all(selectedSampleIds.map(async (sampleId) => {
                const currentConf = await api.cementReportConfig.getConfig(sampleId);
                const existingCharts = currentConf?.chart_configs || {};

                // Merge new config for this parameter
                const updatedCharts = {
                    ...existingCharts,
                    [paramCode]: { ...(existingCharts[paramCode] || {}), ...newConfig }
                };

                await api.cementReportConfig.saveConfig(sampleId, {
                    hidden_param_codes: currentConf?.hidden_param_codes || [],
                    moisture_sample_ids: currentConf?.moisture_sample_ids || [],
                    feeder_config: currentConf?.feeder_config,
                    chart_configs: updatedCharts,
                    parameter_selected: currentConf?.parameter_selected // Preserve this!
                });
            }));
        } catch (err) {
            console.error("Failed to save chart config", err);
        }
    };

    const handleParamSelectionChange = async (newCodes: string[]) => {
        setSelectedParamCodes(newCodes);

        // Save selection to DB
        try {
            await Promise.all(selectedSampleIds.map(async (sampleId) => {
                const currentConf = await api.cementReportConfig.getConfig(sampleId);
                await api.cementReportConfig.saveConfig(sampleId, {
                    hidden_param_codes: currentConf?.hidden_param_codes || [],
                    moisture_sample_ids: currentConf?.moisture_sample_ids || [],
                    feeder_config: currentConf?.feeder_config,
                    chart_configs: currentConf?.chart_configs || {},
                    parameter_selected: newCodes
                });
            }));
        } catch (err) {
            console.error("Failed to save param selection", err);
        }
    };

    // Helper to get samples available for selection (current sub-unit only)
    const availableSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);

    // Helper to get full sample label (Plant - Sample Name)
    const getSampleLabel = (sampleId: string) => {
        const sample = samples.find(s => s.id === sampleId);
        if (!sample) return 'Unknown';
        const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
        if (!subUnit) return sample.name;
        const unit = units.find(u => u.id === subUnit.unit_id);
        if (!unit) return sample.name;
        const plant = plants.find(p => p.id === unit.plant_id);
        return plant ? `${plant.name} - ${sample.name}` : sample.name;
    };

    // Current sample for "Add" in compare mode (first available sample in current sub-unit not already selected)
    const [currentSampleToAdd, setCurrentSampleToAdd] = useState<string>('');

    // Update currentSampleToAdd when availableSamples change
    useEffect(() => {
        if (isCompareMode && availableSamples.length > 0) {
            const notYetSelected = availableSamples.find(s => !selectedSampleIds.includes(s.id));
            setCurrentSampleToAdd(notYetSelected?.id || availableSamples[0]?.id || '');
        }
    }, [availableSamples, selectedSampleIds, isCompareMode]);

    // Add sample to comparison
    const addSampleToComparison = () => {
        if (currentSampleToAdd && !selectedSampleIds.includes(currentSampleToAdd)) {
            setSelectedSampleIds([...selectedSampleIds, currentSampleToAdd]);
            // Reset to next available sample
            const remaining = availableSamples.filter(s => !selectedSampleIds.includes(s.id) && s.id !== currentSampleToAdd);
            setCurrentSampleToAdd(remaining[0]?.id || '');
        }
    };

    // Remove sample from comparison
    const removeSampleFromComparison = (sampleId: string) => {
        setSelectedSampleIds(selectedSampleIds.filter(id => id !== sampleId));
    };

    return (
        <div className="flex flex-col h-full gap-6">
            {/* Filters */}
            <div className="qc-analytics-filters bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-3xl border border-white/40 dark:border-slate-800/40 shadow-xl shadow-slate-200/50 dark:shadow-none p-4 flex flex-col gap-4 relative z-20 transition-colors">

                {/* Top Row: Hierarchy & Compare Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap gap-2 items-center">
                        {/* Hierarchy Selectors */}
                        <div className="flex items-center gap-1 bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
                            {plants.length > 0 ? (
                                <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28">
                                    {plants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-800">{p.name}</option>)}
                                </select>
                            ) : <span className="text-xs text-slate-400 dark:text-slate-500">Loading...</span>}
                        </div>
                        <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                        <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">
                            {units.filter(u => u.plant_id === selectedPlantId).map(u => <option key={u.id} value={u.id} className="dark:bg-slate-800">{u.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                        <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">
                            {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id} className="dark:bg-slate-800">{su.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300" />

                        {/* Sample Selection */}
                        <div className="flex items-center gap-2">
                            {isCompareMode ? (
                                /* Compare Mode: Sample dropdown + Add button */
                                <div className="flex items-center gap-2">
                                    <select
                                        value={currentSampleToAdd}
                                        onChange={e => setCurrentSampleToAdd(e.target.value)}
                                        className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-purple-200 dark:border-purple-900/50 shadow-sm text-xs font-bold text-purple-700 dark:text-purple-400 outline-none w-32 transition-colors"
                                    >
                                        {availableSamples.map(s => (
                                            <option key={s.id} value={s.id} disabled={selectedSampleIds.includes(s.id)} className="dark:bg-slate-800">
                                                {s.name} {selectedSampleIds.includes(s.id) ? '✓' : ''}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={addSampleToComparison}
                                        disabled={!currentSampleToAdd || selectedSampleIds.includes(currentSampleToAdd)}
                                        className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-purple-500 dark:bg-purple-600 text-white text-xs font-medium hover:bg-purple-600 dark:hover:bg-purple-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 transition-colors shadow-sm"
                                        title="Add to comparison"
                                    >
                                        <Plus size={14} />
                                        Add
                                    </button>
                                </div>
                            ) : (
                                <div className="flex items-center gap-1 bg-blue-50 dark:bg-blue-900/30 px-2 py-1.5 rounded-lg border border-blue-100 dark:border-blue-900/30 shadow-sm transition-colors">
                                    <select
                                        value={selectedSampleIds[0] || ''}
                                        onChange={e => setSelectedSampleIds([e.target.value])}
                                        className="bg-transparent text-xs font-bold text-blue-700 dark:text-blue-400 outline-none w-32"
                                    >
                                        {availableSamples.map(s => <option key={s.id} value={s.id} className="dark:bg-slate-800">{s.name}</option>)}
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Parameter Filter */}
                    <div className="flex items-center gap-2 border-l border-slate-200 dark:border-slate-800 pl-4 transition-colors">
                        <Filter size={14} className="text-slate-400 dark:text-slate-500" />
                        <MultiSelect
                            options={paramOptions}
                            value={selectedParamCodes}
                            onChange={handleParamSelectionChange}
                            className="w-48"
                            placeholder="Filter Parameters..."
                        />
                    </div>

                    {/* Compare Toggle */}
                    <button
                        onClick={() => setIsCompareMode(!isCompareMode)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${isCompareMode
                            ? 'bg-purple-50 dark:bg-purple-900/30 border-purple-200 dark:border-purple-900/40 text-purple-700 dark:text-purple-400'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        <SplitSquareHorizontal size={14} />
                        {isCompareMode ? 'Compare Mode: ON' : 'Compare Mode: OFF'}
                    </button>
                </div>

                {/* Compare Mode: Selected Samples Chips */}
                {isCompareMode && selectedSampleIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 transition-colors">
                        <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Comparing:</span>
                        {selectedSampleIds.map(sampleId => (
                            <div
                                key={sampleId}
                                className="flex items-center gap-1.5 bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 text-xs px-2.5 py-1 rounded-full border border-purple-100 dark:border-purple-900/40 animate-in fade-in zoom-in-95 duration-200 transition-colors"
                            >
                                <span className="font-medium">{getSampleLabel(sampleId)}</span>
                                <button
                                    onClick={() => removeSampleFromComparison(sampleId)}
                                    className="p-0.5 hover:bg-purple-200 dark:hover:bg-purple-900/50 rounded-full transition-colors"
                                    title="Remove from comparison"
                                >
                                    <X size={12} />
                                </button>
                            </div>
                        ))}
                        {selectedSampleIds.length > 1 && (
                            <button
                                onClick={() => setSelectedSampleIds([])}
                                className="text-[10px] text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 ml-2 transition-colors"
                            >
                                Clear all
                            </button>
                        )}
                    </div>
                )}

                {/* Bottom Row: Date Filter & Refresh */}
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 transition-colors">
                    <div className="flex items-center gap-2">
                        <div className="relative group flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shadow-sm transition-colors">
                            <Calendar size={14} className="text-slate-400 dark:text-slate-500" />
                            <select
                                value={dateRange}
                                onChange={(e) => setDateRange(e.target.value as any)}
                                className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                            >
                                <option value="today" className="dark:bg-slate-800">Today</option>
                                <option value="week" className="dark:bg-slate-800">Past 7 Days</option>
                                <option value="month" className="dark:bg-slate-800">Past 30 Days</option>
                                <option value="custom" className="dark:bg-slate-800">Custom Range</option>
                            </select>
                        </div>

                        {dateRange === 'custom' && (
                            <div className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shadow-sm animate-in fade-in slide-in-from-right-4 duration-300 transition-colors">
                                <input
                                    type="date"
                                    value={customStartDate}
                                    onChange={e => setCustomStartDate(e.target.value)}
                                    className="text-xs text-slate-600 dark:text-slate-300 bg-transparent outline-none"
                                />
                                <span className="text-slate-300 dark:text-slate-600">-</span>
                                <input
                                    type="date"
                                    value={customEndDate}
                                    onChange={e => setCustomEndDate(e.target.value)}
                                    className="text-xs text-slate-600 dark:text-slate-300 bg-transparent outline-none"
                                />
                            </div>
                        )}
                    </div>

                    <button onClick={fetchData} disabled={dataLoading} className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-100 dark:border-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all shadow-sm">
                        <RefreshCw size={16} className={dataLoading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* Charts Grid */}
            <div className="flex-1 overflow-auto transition-colors">
                {selectedSampleIds.length === 0 ? (
                    <div className="h-64 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 gap-2">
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
                                <div key={paramBase.code} className={`qc-analytics-surface bg-white/40 dark:bg-slate-800/40 p-4 rounded-2xl border border-white/60 dark:border-slate-700/60 shadow-sm relative group transition-colors ${!isCompareMode ? 'h-full' : ''}`}>
                                    <div className="flex items-center justify-between mb-4">
                                        <h3 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">{paramBase.name} ({paramBase.code})</h3>

                                        {/* Parameter-Level Settings (affect all charts for this param) */}
                                        <div className="relative">
                                            <button
                                                onClick={() => setOpenConfigId(openConfigId === paramBase.code ? null : paramBase.code)}
                                                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded transition-colors"
                                            >
                                                <Settings size={16} />
                                            </button>

                                            {openConfigId === paramBase.code && (
                                                <div className="absolute top-8 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl rounded-xl p-4 w-64 z-20 animate-in fade-in zoom-in-95 duration-200 transition-colors">
                                                    <div className="flex flex-col gap-3">
                                                        <h5 className="text-xs font-bold text-slate-700 dark:text-slate-200 pb-2 border-b border-slate-100 dark:border-slate-700 transition-colors">Axis Settings ({paramBase.code})</h5>
                                                        <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 cursor-pointer transition-colors">
                                                            <span>Auto Scale</span>
                                                            <input
                                                                type="checkbox"
                                                                checked={config.auto}
                                                                onChange={(e) => updateChartConfig(paramBase.code, { auto: e.target.checked })}
                                                                className="accent-blue-600 dark:accent-blue-500"
                                                            />
                                                        </label>
                                                        {!config.auto && (
                                                            <div className="grid grid-cols-2 gap-2 mt-1">
                                                                <div>
                                                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 block mb-1">Min X</span>
                                                                    <input type="number" value={config.min ?? ''} onChange={(e) => updateChartConfig(paramBase.code, { min: parseFloat(e.target.value) })} className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded outline-none text-slate-700 dark:text-slate-200 transition-colors" />
                                                                </div>
                                                                <div>
                                                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 block mb-1">Max X</span>
                                                                    <input type="number" value={config.max ?? ''} onChange={(e) => updateChartConfig(paramBase.code, { max: parseFloat(e.target.value) })} className="w-full px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded outline-none text-slate-700 dark:text-slate-200 transition-colors" />
                                                                </div>
                                                            </div>
                                                        )}

                                                        <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
                                                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block mb-2">Bar Color</span>
                                                            <div className="flex flex-wrap gap-2">
                                                                {colorOptions.map(color => (
                                                                    <button
                                                                        key={color.value}
                                                                        onClick={() => updateChartConfig(paramBase.code, { color: color.value })}
                                                                        className={`w-6 h-6 rounded-full border-2 transition-all ${config.color === color.value || (!config.color && color.value === '#3b82f6')
                                                                            ? 'border-slate-400 dark:border-slate-500 scale-110'
                                                                            : 'border-transparent hover:scale-105'
                                                                            }`}
                                                                        style={{ backgroundColor: color.value }}
                                                                        title={color.name}
                                                                    />
                                                                ))}
                                                            </div>
                                                        </div>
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
                                                        barColor={config.color}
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
