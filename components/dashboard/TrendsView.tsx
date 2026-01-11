
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord } from '../../types';
import { TrendChart } from '../TrendChart';
import { Layers, FlaskConical, Calendar, Settings, X, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../Toast';

interface Props {
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    trendRange: number;
    onTrendRangeChange: (days: number) => void;
}

export const TrendsView: React.FC<Props> = ({ units, subUnits, samples, parameters, records, trendRange, onTrendRangeChange }) => {
    const [selectedUnitId, setSelectedUnitId] = useState('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState('');
    const [selectedSampleId, setSelectedSampleId] = useState('');
    const [configOpen, setConfigOpen] = useState(false);
    const [globalConfig, setGlobalConfig] = useState({
        xMode: 'auto' as 'auto' | 'detail'
    });
    // Initialize from props
    const [paramAxisConfig, setParamAxisConfig] = useState<Record<string, { yMode: 'auto' | 'manual', yMin: number, yMax: number }>>({});

    // Date range state - like HistogramReportTab
    const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'custom'>('week');
    const [customStartDate, setCustomStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

    const { showToast } = useToast();

    // Sync dateRange with trendRange prop and vice versa
    useEffect(() => {
        if (dateRange === 'today') {
            onTrendRangeChange(1);
        } else if (dateRange === 'week') {
            onTrendRangeChange(7);
        } else if (dateRange === 'month') {
            onTrendRangeChange(30);
        }
        // For 'custom', we don't change trendRange as the parent may not support custom dates
    }, [dateRange]);

    // Sync paramAxisConfig with parameters prop (DB source of truth)
    // Reset fully when sample changes to avoid stale config from previous sample
    useEffect(() => {
        if (!selectedSampleId) return;

        // Only process parameters for the currently selected sample
        const sampleParameters = parameters.filter(p => p.sample_definition_id === selectedSampleId);
        const config: Record<string, { yMode: 'auto' | 'manual', yMin: number, yMax: number }> = {};

        sampleParameters.forEach(p => {
            const hasManualLimits = p.min_valid !== null && p.min_valid !== undefined && p.max_valid !== null && p.max_valid !== undefined;
            config[p.code] = {
                yMode: hasManualLimits ? 'manual' : 'auto',
                yMin: p.min_valid ?? 0,
                yMax: p.max_valid ?? 100
            };
        });

        // Reset fully instead of merging to avoid stale config
        setParamAxisConfig(config);
    }, [parameters, selectedSampleId]);



    const updateParameterConfig = async (paramId: string, paramCode: string, updates: { min_valid?: number | null, max_valid?: number | null }) => {
        try {
            await api.parameters.update(paramId, updates);
            showToast('success', 'Parameter configuration saved');
            // We don't need to manually update state here because the parent should refetch parameters, 
            // OR we rely on the optimistic local state update we already did.
            // Ideally parent refetches, but for now local state is enough for UI response.
        } catch (error) {
            console.error('Failed to update parameter config:', error);
            showToast('error', 'Failed to save configuration');
        }
    };

    const handleModeChange = (param: AnalysisParameter, mode: 'auto' | 'manual') => {
        const currentConfig = paramAxisConfig[param.code];
        setParamAxisConfig(prev => ({ ...prev, [param.code]: { ...currentConfig, yMode: mode } }));

        if (mode === 'auto') {
            updateParameterConfig(param.id, param.code, { min_valid: null, max_valid: null });
        } else {
            // When switching to manual, default to current 0-100 or existing values
            // We effectively implicitly save the current input values (or defaults) to DB
            updateParameterConfig(param.id, param.code, {
                min_valid: currentConfig.yMin,
                max_valid: currentConfig.yMax
            });
        }
    };

    const handleLimitChange = (param: AnalysisParameter, field: 'yMin' | 'yMax', value: number) => {
        // Update local state immediately for UI responsiveness
        setParamAxisConfig(prev => ({
            ...prev,
            [param.code]: {
                ...prev[param.code],
                [field]: value
            }
        }));
    };

    const handleLimitBlur = (param: AnalysisParameter) => {
        const config = paramAxisConfig[param.code];
        if (config.yMode === 'manual') {
            updateParameterConfig(param.id, param.code, {
                min_valid: config.yMin,
                max_valid: config.yMax
            });
        }
    };

    const [visibleParams, setVisibleParams] = useState<Record<string, string[]>>({});
    const [activeTab, setActiveTab] = useState<'global' | 'params'>('global');
    const [editingParamY, setEditingParamY] = useState<string | null>(null);

    // Auto-select Unit
    useEffect(() => {
        if (units.length > 0) {
            const isValid = units.some(u => u.id === selectedUnitId);
            if (!isValid) {
                setSelectedUnitId(units[0].id);
            }
        } else if (units.length === 0) {
            setSelectedUnitId('');
        }
    }, [units, selectedUnitId]);

    // Auto-select SubUnit based on Unit
    useEffect(() => {
        if (selectedUnitId) {
            const availableSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (availableSubUnits.length > 0) {
                if (!availableSubUnits.find(su => su.id === selectedSubUnitId)) {
                    setSelectedSubUnitId(availableSubUnits[0].id);
                }
            } else {
                setSelectedSubUnitId('');
            }
        } else {
            setSelectedSubUnitId('');
        }
    }, [selectedUnitId, subUnits]);

    // Auto-select Sample based on SubUnit
    useEffect(() => {
        if (selectedSubUnitId) {
            const availableSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (availableSamples.length > 0) {
                if (!availableSamples.find(s => s.id === selectedSampleId)) {
                    setSelectedSampleId(availableSamples[0].id);
                }
            } else {
                setSelectedSampleId('');
            }
        } else {
            setSelectedSampleId('');
        }
    }, [selectedSubUnitId, samples]);

    const activeSample = samples.find(s => s.id === selectedSampleId);

    // Calculate filtered records based on date range - must be before conditional return
    const sampleRecords = useMemo(() => {
        if (!activeSample) return [];

        // Calculate date range boundaries
        let startDate = new Date();
        let endDate = new Date();

        if (dateRange === 'custom') {
            startDate = new Date(customStartDate);
            startDate.setHours(0, 0, 0, 0);

            endDate = new Date(customEndDate);
            endDate.setHours(23, 59, 59, 999);
        } else {
            endDate.setHours(23, 59, 59, 999);
            startDate.setHours(0, 0, 0, 0);

            if (dateRange === 'today') {
                // Today only
            } else if (dateRange === 'week') {
                startDate.setDate(startDate.getDate() - 7);
            } else if (dateRange === 'month') {
                startDate.setDate(startDate.getDate() - 30);
            }
        }

        return records
            .filter(r => {
                if (r.sample_definition_id !== activeSample.id) return false;
                const recordTime = new Date(r.scheduled_time).getTime();
                return recordTime >= startDate.getTime() && recordTime <= endDate.getTime();
            })
            .sort((a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime());
    }, [records, activeSample?.id, dateRange, customStartDate, customEndDate]);

    if (!activeSample) return <div className="p-8 text-gray-500 text-center bg-white rounded-3xl m-6 border border-slate-200">Please select a sample stream to view trends.</div>;

    const sampleParams = parameters
        .filter(p => p.sample_definition_id === activeSample.id)
        .sort((a, b) => a.order_index - b.order_index);

    const currentVisibleParams = visibleParams[activeSample.id] || sampleParams.map(p => p.code);

    const toggleParamVisibility = (paramCode: string) => {
        setVisibleParams(prev => {
            const current = prev[activeSample.id] || sampleParams.map(p => p.code);
            const next = current.includes(paramCode)
                ? current.filter(c => c !== paramCode)
                : [...current, paramCode];
            return { ...prev, [activeSample.id]: next };
        });
    };

    return (
        <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-sm m-6 animate-fade-in-up">
            <div className="mb-8 flex flex-wrap items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 shadow-inner">

                {/* Unit Filter */}
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-white border border-slate-200 rounded-lg text-slate-400 shadow-sm"><Layers size={16} /></div>
                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Unit</span>
                        <select
                            value={selectedUnitId}
                            onChange={e => setSelectedUnitId(e.target.value)}
                            className="bg-transparent font-bold text-slate-700 outline-none border-b border-transparent hover:border-slate-300 transition-colors py-1 cursor-pointer min-w-[120px]"
                        >
                            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                    </div>
                    <div className="h-8 w-px bg-slate-200 mx-2" />
                </div>

                {/* SubUnit Filter */}
                <div className="flex items-center gap-2">
                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Sub-Unit</span>
                        <select
                            value={selectedSubUnitId}
                            onChange={e => setSelectedSubUnitId(e.target.value)}
                            className="bg-transparent font-bold text-slate-700 outline-none border-b border-transparent hover:border-slate-300 transition-colors py-1 cursor-pointer min-w-[140px]"
                        >
                            {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id}>{su.name}</option>)}
                        </select>
                    </div>
                    <div className="h-8 w-px bg-slate-200 mx-2" />
                </div>

                {/* Sample Filter */}
                <div className="flex items-center gap-2 flex-1">
                    <div className="p-2 bg-blue-100 border border-blue-200 rounded-lg text-blue-600 shadow-sm"><FlaskConical size={16} /></div>
                    <div className="flex flex-col w-full">
                        <span className="text-[10px] font-bold text-blue-400 uppercase tracking-wider ml-1">Sample Stream</span>
                        <select
                            value={selectedSampleId}
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="bg-transparent font-bold text-blue-700 outline-none border-b border-transparent hover:border-blue-300 transition-colors py-1 cursor-pointer w-full"
                        >
                            {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>
                </div>

                {/* Date Range Filter - Dropdown Style */}
                <div className="flex items-center gap-3 ml-auto pl-4 border-l border-slate-200">
                    <div className="flex items-center gap-2">
                        <div className="relative group flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm">
                            <Calendar size={14} className="text-slate-400" />
                            <select
                                value={dateRange}
                                onChange={(e) => setDateRange(e.target.value as 'today' | 'week' | 'month' | 'custom')}
                                className="bg-transparent text-xs font-medium text-slate-700 outline-none cursor-pointer min-w-[120px]"
                            >
                                <option value="today">Hari Ini</option>
                                <option value="week">7 Hari Terakhir</option>
                                <option value="month">30 Hari Terakhir</option>
                                <option value="custom">Rentang Kustom</option>
                            </select>
                        </div>

                        {dateRange === 'custom' && (
                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm animate-in fade-in slide-in-from-right-4 duration-300">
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

                    <button
                        onClick={() => setConfigOpen(true)}
                        className="p-2.5 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50 transition-all shadow-sm"
                        title="Configuration"
                    >
                        <Settings size={18} />
                    </button>
                </div>

            </div>

            {configOpen && createPortal(
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in" style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh' }}>
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 animate-scale-in relative">
                        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-blue-600 rounded-xl text-white shadow-lg shadow-blue-200">
                                    <Settings size={20} />
                                </div>
                                <h3 className="text-lg font-bold text-slate-800 tracking-tight">Chart Configuration</h3>
                            </div>
                            <button onClick={() => setConfigOpen(false)} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex border-b border-slate-100">
                            <button
                                onClick={() => setActiveTab('global')}
                                className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${activeTab === 'global' ? 'border-blue-600 text-blue-600 bg-blue-50/30' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                            >
                                Global
                            </button>
                            <button
                                onClick={() => setActiveTab('params')}
                                className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${activeTab === 'params' ? 'border-blue-600 text-blue-600 bg-blue-50/30' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                            >
                                Parameters
                            </button>
                        </div>

                        <div className="p-6 max-h-[70vh] overflow-y-auto">
                            {activeTab === 'global' ? (
                                <div className="space-y-6">
                                    <div className="space-y-3">
                                        <label className="text-xs font-bold text-slate-400 uppercase tracking-widest px-1">X-Axis Labels</label>
                                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                                            <button
                                                onClick={() => setGlobalConfig(prev => ({ ...prev, xMode: 'auto' }))}
                                                className={`py-2 text-sm font-bold rounded-lg transition-all ${globalConfig.xMode === 'auto' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200/50'}`}
                                            >
                                                Auto (Clean)
                                            </button>
                                            <button
                                                onClick={() => setGlobalConfig(prev => ({ ...prev, xMode: 'detail' }))}
                                                className={`py-2 text-sm font-bold rounded-lg transition-all ${globalConfig.xMode === 'detail' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200/50'}`}
                                            >
                                                Show Detail
                                            </button>
                                        </div>
                                        <p className="text-[10px] text-slate-400 px-1">Detail mode will show more time labels along the X-axis.</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest px-1">Configure Parameters</span>
                                        <button
                                            onClick={() => setVisibleParams(prev => ({ ...prev, [activeSample.id]: sampleParams.map(p => p.code) }))}
                                            className="text-[10px] font-bold text-blue-600 hover:text-blue-700 uppercase"
                                        >
                                            Reset All
                                        </button>
                                    </div>
                                    <div className="grid gap-3">
                                        {sampleParams.map(param => {
                                            const isVisible = currentVisibleParams.includes(param.code);
                                            const yConfig = paramAxisConfig[param.code] || { yMode: 'auto', yMin: 0, yMax: 100 };
                                            const isEditingY = editingParamY === param.code;

                                            return (
                                                <div key={param.id} className={`rounded-2xl border transition-all ${isVisible ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-50 border-slate-100 opacity-60'}`}>
                                                    <div className="flex items-center justify-between p-3">
                                                        <div className="flex items-center gap-3">
                                                            <button
                                                                onClick={() => toggleParamVisibility(param.code)}
                                                                className={`w-5 h-5 rounded-md flex items-center justify-center transition-all ${isVisible ? 'bg-blue-600 text-white' : 'bg-slate-200 text-transparent'}`}
                                                            >
                                                                <Check size={12} strokeWidth={4} />
                                                            </button>
                                                            <div className="flex flex-col">
                                                                <span className="text-sm font-bold text-slate-700">{param.name}</span>
                                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{param.code}</span>
                                                            </div>
                                                        </div>

                                                        <button
                                                            onClick={() => setEditingParamY(isEditingY ? null : param.code)}
                                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${yConfig.yMode === 'manual' ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                                                        >
                                                            Y: {yConfig.yMode === 'auto' ? 'Auto' : `Manual (${yConfig.yMin}-${yConfig.yMax})`}
                                                            {isEditingY ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                                        </button>
                                                    </div>

                                                    {isEditingY && (isVisible) && (
                                                        <div className="p-4 bg-slate-50/50 border-t border-slate-100 space-y-4 animate-slide-down">
                                                            <div className="space-y-2">
                                                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Y-Axis Scale Mode</label>
                                                                <div className="grid grid-cols-2 gap-2 p-1 bg-white border border-slate-200 rounded-xl">
                                                                    <button
                                                                        onClick={() => handleModeChange(param, 'auto')}
                                                                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${yConfig.yMode === 'auto' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}`}
                                                                    >
                                                                        Automatic
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleModeChange(param, 'manual')}
                                                                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${yConfig.yMode === 'manual' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100'}`}
                                                                    >
                                                                        Manual
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {yConfig.yMode === 'manual' && (
                                                                <div className="grid grid-cols-2 gap-3">
                                                                    <div className="space-y-1">
                                                                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Min</label>
                                                                        <input
                                                                            type="number"
                                                                            value={yConfig.yMin}
                                                                            onChange={e => handleLimitChange(param, 'yMin', parseFloat(e.target.value) || 0)}
                                                                            onBlur={() => handleLimitBlur(param)}
                                                                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 outline-none"
                                                                        />
                                                                    </div>
                                                                    <div className="space-y-1">
                                                                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Max</label>
                                                                        <input
                                                                            type="number"
                                                                            value={yConfig.yMax}
                                                                            onChange={e => handleLimitChange(param, 'yMax', parseFloat(e.target.value) || 100)}
                                                                            onBlur={() => handleLimitBlur(param)}
                                                                            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 outline-none"
                                                                        />
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end">
                            <button
                                onClick={() => setConfigOpen(false)}
                                className="px-8 py-2.5 bg-slate-800 text-white rounded-xl font-bold text-sm hover:bg-slate-900 transition-all shadow-lg active:scale-95"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {sampleParams.filter(p => currentVisibleParams.includes(p.code)).map(param => {
                    const chartData = sampleRecords
                        .filter(r => {
                            // Check both values and production_values
                            const hasQualityValue = r.values && r.values[param.code] !== undefined && r.values[param.code] !== null;
                            const hasProductionValue = r.production_values && r.production_values[param.code] !== undefined && r.production_values[param.code] !== null;
                            return hasQualityValue || hasProductionValue;
                        })
                        .map(r => {
                            // Get value from either values or production_values
                            const value = (r.values && r.values[param.code] !== undefined && r.values[param.code] !== null)
                                ? r.values[param.code]
                                : (r.production_values && r.production_values[param.code]);
                            return {
                                label: dateRange !== 'today'
                                    ? new Date(r.scheduled_time).toLocaleString('id-ID', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' })
                                    : new Date(r.scheduled_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' }),
                                value: value as number,
                                timestamp: new Date(r.scheduled_time).getTime()
                            };
                        });


                    return (
                        <TrendChart
                            key={param.id}
                            title={`${param.name} (${param.code})`}
                            unit={param.unit}
                            data={chartData}
                            minValid={param.min_valid}
                            maxValid={param.max_valid}
                            color="#0f172a"
                            yMode={paramAxisConfig[param.code]?.yMode || 'auto'}
                            yMin={paramAxisConfig[param.code]?.yMin || 0}
                            yMax={paramAxisConfig[param.code]?.yMax || 100}
                            xMode={globalConfig.xMode}
                        />
                    );
                })}
                {sampleParams.length === 0 && <div className="col-span-full text-center py-12 text-slate-400 italic">No parameters defined for this sample.</div>}
            </div>
        </div>
    );
};
