
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, CorrectionFactor } from '../../types';
import { TrendChart } from '../TrendChart';
import { BoxPlotChart, BoxPlotDataPoint } from '../BoxPlotChart';
import { ComparisonTrendChart, ComparisonTrendSeries } from '../ComparisonTrendChart';
import { Factory, Layers, FlaskConical, Calendar, Settings, X, ChevronDown, ChevronUp, LineChart, BarChart3, Loader2, GitCompare, Plus, Trash2 } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { applyCorrectionFactors, buildCorrectionMap } from '../../utils/applyCorrectionFactors';
import { useToast } from '../Toast';
import { usePermissions } from '../../services/permissions';
import { useAuthStore } from '../../stores/authStore';
import { MultiSelect } from '../ui/MultiSelect';
import { SearchableSelect, SearchableSelectOption } from '../ui/SearchableSelect';

interface Props {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    trendRange: number;
    onTrendRangeChange: (days: number) => void;
}

type TrendsSubTab = 'trend' | 'comparison';
type ComparisonMode = 'same-sample' | 'cross-sample';
type ComparisonAxis = 'primary' | 'secondary';
type ComparisonScope = 'unit' | 'plant' | 'all';

interface ComparisonSeriesConfig {
    id: string;
    sampleId: string;
    parameterCode: string;
    axis: ComparisonAxis;
    color: string;
}

const COMPARISON_SERIES_COLORS = ['#2563eb', '#f97316', '#10b981', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b', '#ef4444'];

let comparisonSeriesCounter = 0;

const createComparisonSeriesId = () => {
    comparisonSeriesCounter += 1;
    return `comparison-series-${comparisonSeriesCounter}`;
};

const getDateRangeBounds = (dateRange: 'today' | 'week' | 'month' | 'custom', customStartDate: string, customEndDate: string) => {
    let startDate = new Date();
    let endDate = new Date();

    if (dateRange === 'custom') {
        startDate = new Date(customStartDate);
        startDate.setHours(0, 0, 0, 0);
        endDate = new Date(customEndDate);
        endDate.setHours(23, 59, 59, 999);
        return { startDate, endDate };
    }

    endDate.setHours(23, 59, 59, 999);
    startDate.setHours(0, 0, 0, 0);

    if (dateRange === 'week') {
        startDate.setDate(startDate.getDate() - 7);
    } else if (dateRange === 'month') {
        startDate.setDate(startDate.getDate() - 30);
    }

    return { startDate, endDate };
};

const getRecordValue = (record: AnalysisRecord, parameterCode: string, correctionMap?: Map<string, CorrectionFactor>) => {
    let qualityValue = record.values?.[parameterCode];
    if (qualityValue !== undefined && qualityValue !== null) {
        if (correctionMap && correctionMap.size > 0 && record.values) {
            const correctedValues = applyCorrectionFactors(record.values, correctionMap);
            return correctedValues[parameterCode];
        }
        return qualityValue;
    }

    const productionValue = record.production_values?.[parameterCode];
    if (productionValue !== undefined && productionValue !== null) return productionValue;

    return null;
};

const formatTrendTimestamp = (scheduledTime: string, dateRange: 'today' | 'week' | 'month' | 'custom') => {
    const date = new Date(scheduledTime);

    if (dateRange === 'today') {
        return date.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Makassar'
        });
    }

    return date.toLocaleString('id-ID', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Makassar'
    });
};

const formatHierarchyLabel = (parts: Array<string | undefined>) => {
    return parts.filter(Boolean).join(' / ');
};

export const TrendsView: React.FC<Props> = ({ plants, units, subUnits, samples, parameters, records, trendRange, onTrendRangeChange }) => {
    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);

    // Filter plants based on user scope
    const accessiblePlants = useMemo(() => {
        return plants.filter(p => permissions.canAccessScope('plants', p.id));
    }, [plants, permissions]);

    const [selectedPlantId, setSelectedPlantId] = useState('');
    const [selectedUnitId, setSelectedUnitId] = useState('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState('');
    const [selectedSampleId, setSelectedSampleId] = useState('');
    const [activeView, setActiveView] = useState<TrendsSubTab>('trend');
    const [comparisonMode, setComparisonMode] = useState<ComparisonMode>('same-sample');
    const [comparisonScope, setComparisonScope] = useState<ComparisonScope>('unit');
    const [chartType, setChartType] = useState<'line' | 'boxplot'>('line');
    const [dayChangeover, setDayChangeover] = useState('00:00');
    const [configOpen, setConfigOpen] = useState(false);
    const [globalConfig, setGlobalConfig] = useState({
        xMode: 'auto' as 'auto' | 'detail'
    });
    // Initialize from props
    const [paramAxisConfig, setParamAxisConfig] = useState<Record<string, { yMode: 'auto' | 'manual', yMin: number, yMax: number }>>({});
    
    // Quality targets for chart limits
    const [qualityTargets, setQualityTargets] = useState<Record<string, { min: number | null, max: number | null }>>({});

    // Date range state - like HistogramReportTab
    const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'custom'>('week');
    const [customStartDate, setCustomStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

    const [recordsBySampleId, setRecordsBySampleId] = useState<Record<string, AnalysisRecord[]>>({});
    const [isLoadingExtended, setIsLoadingExtended] = useState(false);
    const [sameSampleSelectedParams, setSameSampleSelectedParams] = useState<string[]>([]);
    const [sameSampleAxisMap, setSameSampleAxisMap] = useState<Record<string, ComparisonAxis>>({});
    const [crossSampleSeries, setCrossSampleSeries] = useState<ComparisonSeriesConfig[]>([]);

    const { showToast } = useToast();

    // Correction Factors State
    const [correctionFactors, setCorrectionFactors] = useState<CorrectionFactor[]>([]);

    useEffect(() => {
        if (parameters.length > 0) {
            const paramIds = parameters.map(p => p.id);
            api.correctionFactors.getActiveByParameterIds(paramIds)
                .then(setCorrectionFactors)
                .catch(err => console.error('Failed to fetch active correction factors:', err));
        } else {
            setCorrectionFactors([]);
        }
    }, [parameters]);

    const paramIdToCodeMap = useMemo(() => {
        const map: Record<string, string> = {};
        parameters.forEach(p => { map[p.id] = p.code; });
        return map;
    }, [parameters]);

    const correctionMap = useMemo(() => {
        return buildCorrectionMap(correctionFactors, paramIdToCodeMap);
    }, [correctionFactors, paramIdToCodeMap]);

    // Fetch Day Changeover
    useEffect(() => {
        const fetchSettings = async () => {
            try {
                const ts = await api.system.getTimeSettings();
                if (ts?.day_changeover_time) {
                    setDayChangeover(ts.day_changeover_time);
                }
            } catch (error) {
                console.error("Failed to fetch time settings", error);
            }
        };
        fetchSettings();
    }, []);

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

    const comparisonSampleIds = useMemo(() => {
        if (activeView !== 'comparison' || comparisonMode !== 'cross-sample') return [];
        return Array.from(new Set(crossSampleSeries.map(series => series.sampleId).filter(Boolean)));
    }, [activeView, comparisonMode, crossSampleSeries]);

    const trackedSampleIds = useMemo(() => {
        const ids = new Set<string>();
        if (selectedSampleId) ids.add(selectedSampleId);
        comparisonSampleIds.forEach(id => ids.add(id));
        return Array.from(ids);
    }, [selectedSampleId, comparisonSampleIds]);

    // Fetch records for all samples currently involved in trend / comparison view
    useEffect(() => {
        const fetchTrackedRecords = async () => {
            if (trackedSampleIds.length === 0) {
                setRecordsBySampleId({});
                return;
            }

            const { startDate, endDate } = getDateRangeBounds(dateRange, customStartDate, customEndDate);

            setIsLoadingExtended(true);
            try {
                const results = await Promise.allSettled(
                    trackedSampleIds.map(async sampleId => ({
                        sampleId,
                        data: await api.records.getRawByDateRange(sampleId, startDate, endDate)
                    }))
                );

                const nextRecordsBySampleId: Record<string, AnalysisRecord[]> = {};
                let hasError = false;

                results.forEach(result => {
                    if (result.status === 'fulfilled') {
                        nextRecordsBySampleId[result.value.sampleId] = (result.value.data || []).sort(
                            (a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime()
                        );
                    } else {
                        hasError = true;
                    }
                });

                setRecordsBySampleId(nextRecordsBySampleId);
                if (hasError) {
                    showToast('error', 'Some comparison records failed to load');
                }
            } catch (error) {
                console.error('Error fetching extended records:', error);
                showToast('error', 'Failed to load extended date range data');
                setRecordsBySampleId({});
            } finally {
                setIsLoadingExtended(false);
            }
        };

        fetchTrackedRecords();
    }, [trackedSampleIds, dateRange, customStartDate, customEndDate, showToast]);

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



    const updateParameterConfig = async (paramId: string, paramCode: string, updates: { min_valid?: number, max_valid?: number }) => {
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
            updateParameterConfig(param.id, param.code, { min_valid: undefined, max_valid: undefined });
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

    useEffect(() => {
        if (activeView === 'comparison' && activeTab === 'params') {
            setActiveTab('global');
        }
    }, [activeView, activeTab]);

    // Auto-select Plant
    useEffect(() => {
        if (accessiblePlants.length > 0) {
            const isValid = accessiblePlants.some(p => p.id === selectedPlantId);
            if (!isValid) {
                setSelectedPlantId(accessiblePlants[0].id);
            }
        } else if (accessiblePlants.length === 0) {
            setSelectedPlantId('');
        }
    }, [accessiblePlants, selectedPlantId]);

    // Auto-select Unit based on Plant
    useEffect(() => {
        if (selectedPlantId) {
            const availableUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (availableUnits.length > 0) {
                if (!availableUnits.find(u => u.id === selectedUnitId)) {
                    setSelectedUnitId(availableUnits[0].id);
                }
            } else {
                setSelectedUnitId('');
            }
        } else {
            setSelectedUnitId('');
        }
    }, [selectedPlantId, units]);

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

    const sampleParams = useMemo(() => {
        if (!activeSample) return [];
        return parameters
            .filter(p => p.sample_definition_id === activeSample.id)
            .sort((a, b) => a.order_index - b.order_index);
    }, [activeSample, parameters]);

    useEffect(() => {
        const validParamCodes = new Set(sampleParams.map(param => param.code));

        setSameSampleSelectedParams(prev => {
            const filtered = prev.filter(code => validParamCodes.has(code));
            if (filtered.length > 0) return filtered;
            return sampleParams.slice(0, Math.min(3, sampleParams.length)).map(param => param.code);
        });

        setSameSampleAxisMap(prev => {
            const next = { ...prev };
            Object.keys(next).forEach(code => {
                if (!validParamCodes.has(code)) {
                    delete next[code];
                }
            });

            sampleParams.forEach((param, index) => {
                if (!next[param.code]) {
                    next[param.code] = index === 0 ? 'primary' : 'secondary';
                }
            });

            return next;
        });
    }, [sampleParams]);

    useEffect(() => {
        if (comparisonMode !== 'cross-sample') return;
        if (crossSampleSeries.length > 0) return;
        if (!selectedSampleId || sampleParams.length === 0) return;

        setCrossSampleSeries([
            {
                id: createComparisonSeriesId(),
                sampleId: selectedSampleId,
                parameterCode: sampleParams[0].code,
                axis: 'primary',
                color: COMPARISON_SERIES_COLORS[0]
            }
        ]);
    }, [comparisonMode, crossSampleSeries.length, selectedSampleId, sampleParams]);

    useEffect(() => {
        let isMounted = true;
        const fetchTargets = async () => {
            if (sampleParams.length === 0) {
                if (isMounted) setQualityTargets({});
                return;
            }
            try {
                const paramIds = sampleParams.map(p => p.id);
                const targets = await api.qualityTargets.getByParameterIds(paramIds, 'standard');
                if (!isMounted) return;
                
                const targetMap: Record<string, { min: number | null, max: number | null }> = {};
                targets.forEach((t: any) => {
                    const p = sampleParams.find(sp => sp.id === t.parameter_id);
                    if (p) {
                        targetMap[p.code] = {
                            min: t.min_value,
                            max: t.max_value
                        };
                    }
                });
                setQualityTargets(targetMap);
            } catch (error) {
                console.error('Failed to fetch quality targets:', error);
            }
        };
        fetchTargets();
        return () => { isMounted = false; };
    }, [sampleParams]);

    // Calculate filtered records based on date range - must be before conditional return
    // Use extendedRecords representing fetched data for all ranges
    const sampleRecords = useMemo(() => {
        if (!activeSample) return [];

        return (recordsBySampleId[activeSample.id] || []).filter(r => r.sample_definition_id === activeSample.id);
    }, [recordsBySampleId, activeSample?.id]);

    // Calculate boxplot data - must be before conditional return
    const boxPlotData = useMemo(() => {
        if (!activeSample || chartType !== 'boxplot') return {};

        const dataByParam: Record<string, BoxPlotDataPoint[]> = {};
        const [coH, coM] = (dayChangeover || '00:00').split(':').map(Number);

        sampleParams.forEach(param => {
            const valuesByDay: Record<string, number[]> = {};

            sampleRecords.forEach(r => {
                const val = (r.values?.[param.code] !== undefined && r.values?.[param.code] !== null)
                    ? r.values?.[param.code]
                    : (r.production_values?.[param.code]);

                if (typeof val !== 'number') return;

                const t = new Date(r.scheduled_time);
                const adj = new Date(t);
                adj.setHours(adj.getHours() - coH);
                adj.setMinutes(adj.getMinutes() - coM);
                const dayStr = adj.toISOString().split('T')[0];

                if (!valuesByDay[dayStr]) valuesByDay[dayStr] = [];
                valuesByDay[dayStr].push(val);
            });

            const points: BoxPlotDataPoint[] = [];
            Object.entries(valuesByDay).sort((a, b) => a[0].localeCompare(b[0])).forEach(([day, vals]) => {
                const sortedVals = [...vals].sort((a, b) => a - b);
                if (sortedVals.length === 0) return;

                const min = sortedVals[0];
                const max = sortedVals[sortedVals.length - 1];
                const median = sortedVals[Math.floor(sortedVals.length * 0.5)];
                const q1 = sortedVals[Math.floor(sortedVals.length * 0.25)];
                const q3 = sortedVals[Math.floor(sortedVals.length * 0.75)];
                const sum = sortedVals.reduce((a, b) => a + b, 0);
                const avg = sum / sortedVals.length;

                points.push({
                    label: new Date(day).toLocaleDateString('id-ID', { day: 'numeric', month: 'numeric' }),
                    min, q1, median, q3, max, avg,
                    timestamp: new Date(day).getTime()
                });
            });

            dataByParam[param.code] = points;
        });

        return dataByParam;
    }, [sampleRecords, activeSample, chartType, dayChangeover]);

    const parametersBySampleId = useMemo(() => {
        return parameters.reduce<Record<string, AnalysisParameter[]>>((acc, parameter) => {
            if (!acc[parameter.sample_definition_id]) acc[parameter.sample_definition_id] = [];
            acc[parameter.sample_definition_id].push(parameter);
            return acc;
        }, {});
    }, [parameters]);

    const sampleNameById = useMemo(() => {
        return samples.reduce<Record<string, string>>((acc, sample) => {
            acc[sample.id] = sample.name;
            return acc;
        }, {});
    }, [samples]);

    const unitById = useMemo(() => {
        return units.reduce<Record<string, ProductionUnit>>((acc, unit) => {
            acc[unit.id] = unit;
            return acc;
        }, {});
    }, [units]);

    const subUnitById = useMemo(() => {
        return subUnits.reduce<Record<string, SubUnit>>((acc, subUnit) => {
            acc[subUnit.id] = subUnit;
            return acc;
        }, {});
    }, [subUnits]);

    const plantById = useMemo(() => {
        return plants.reduce<Record<string, Plant>>((acc, plant) => {
            acc[plant.id] = plant;
            return acc;
        }, {});
    }, [plants]);

    const parameterLookup = useMemo(() => {
        const lookup: Record<string, AnalysisParameter> = {};
        parameters.forEach(parameter => {
            lookup[`${parameter.sample_definition_id}:${parameter.code}`] = parameter;
        });
        return lookup;
    }, [parameters]);

    const accessibleUnitIds = useMemo(() => {
        return new Set(
            units
                .filter(unit => permissions.canAccessScope('units', unit.id))
                .map(unit => unit.id)
        );
    }, [units, permissions]);

    const accessibleSubUnitIds = useMemo(() => {
        return new Set(
            subUnits
                .filter(subUnit =>
                    permissions.canAccessScope('sub_units', subUnit.id) &&
                    accessibleUnitIds.has(subUnit.unit_id)
                )
                .map(subUnit => subUnit.id)
        );
    }, [subUnits, accessibleUnitIds, permissions]);

    const allAccessibleComparisonSamples = useMemo(() => {
        return samples
            .filter(sample => sample.is_active !== false && accessibleSubUnitIds.has(sample.sub_unit_id))
            .sort((a, b) => {
                const orderA = a.display_order ?? Number.MAX_SAFE_INTEGER;
                const orderB = b.display_order ?? Number.MAX_SAFE_INTEGER;
                if (orderA !== orderB) return orderA - orderB;
                return a.name.localeCompare(b.name);
            });
    }, [samples, accessibleSubUnitIds]);

    const comparisonSampleOptions = useMemo(() => {
        return allAccessibleComparisonSamples.filter(sample => {
            const subUnit = subUnitById[sample.sub_unit_id];
            const unit = subUnit ? unitById[subUnit.unit_id] : undefined;
            const plantId = unit?.plant_id;

            if (comparisonScope === 'unit') {
                return !selectedUnitId || unit?.id === selectedUnitId;
            }

            if (comparisonScope === 'plant') {
                return !selectedPlantId || plantId === selectedPlantId;
            }

            return true;
        });
    }, [allAccessibleComparisonSamples, comparisonScope, selectedPlantId, selectedUnitId, subUnitById, unitById]);

    const comparisonSampleSelectOptions = useMemo<SearchableSelectOption[]>(() => {
        return comparisonSampleOptions.map(sample => {
            const subUnit = subUnitById[sample.sub_unit_id];
            const unit = subUnit ? unitById[subUnit.unit_id] : undefined;
            const plant = unit ? plantById[unit.plant_id] : undefined;

            return {
                value: sample.id,
                label: sample.name,
                description: formatHierarchyLabel([plant?.name, unit?.name, subUnit?.name]),
                searchText: formatHierarchyLabel([sample.name, plant?.name, unit?.name, subUnit?.name])
            };
        });
    }, [comparisonSampleOptions, subUnitById, unitById, plantById]);

    useEffect(() => {
        if (comparisonMode !== 'cross-sample') return;
        if (comparisonSampleOptions.length === 0) {
            setCrossSampleSeries(prev => (prev.length === 0 ? prev : []));
            return;
        }

        setCrossSampleSeries(prev => {
            const next = prev
                .map((series, index) => {
                    const resolvedSampleId = comparisonSampleOptions.some(sample => sample.id === series.sampleId)
                        ? series.sampleId
                        : comparisonSampleOptions[0].id;
                    const resolvedParams = parametersBySampleId[resolvedSampleId] || [];
                    const resolvedParameterCode = resolvedParams.some(param => param.code === series.parameterCode)
                        ? series.parameterCode
                        : (resolvedParams[0]?.code || '');

                    return {
                        ...series,
                        sampleId: resolvedSampleId,
                        parameterCode: resolvedParameterCode,
                        color: series.color || COMPARISON_SERIES_COLORS[index % COMPARISON_SERIES_COLORS.length]
                    };
                })
                .filter(series => Boolean(series.sampleId) && Boolean(series.parameterCode));

            const isSame =
                next.length === prev.length &&
                next.every((series, index) =>
                    series.id === prev[index]?.id &&
                    series.sampleId === prev[index]?.sampleId &&
                    series.parameterCode === prev[index]?.parameterCode &&
                    series.axis === prev[index]?.axis &&
                    series.color === prev[index]?.color
                );

            return isSame ? prev : next;
        });
    }, [comparisonMode, comparisonSampleOptions, parametersBySampleId]);

    if (!activeSample) return <div className="qc-analytics-empty p-8 text-gray-500 dark:text-slate-400 text-center bg-white dark:bg-slate-900/50 rounded-3xl m-6 border border-slate-200 dark:border-slate-800 transition-colors">Please select a sample stream to view trends.</div>;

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

    const addCrossSampleSeries = () => {
        const fallbackSampleId = comparisonSampleOptions[0]?.id || selectedSampleId;
        const fallbackParams = parametersBySampleId[fallbackSampleId] || [];

        if (!fallbackSampleId || fallbackParams.length === 0) return;

        setCrossSampleSeries(prev => [
            ...prev,
            {
                id: createComparisonSeriesId(),
                sampleId: fallbackSampleId,
                parameterCode: fallbackParams[0].code,
                axis: prev.some(series => series.axis === 'primary') ? 'secondary' : 'primary',
                color: COMPARISON_SERIES_COLORS[prev.length % COMPARISON_SERIES_COLORS.length]
            }
        ]);
    };

    const updateCrossSampleSeries = (seriesId: string, updates: Partial<ComparisonSeriesConfig>) => {
        setCrossSampleSeries(prev => prev.map(series => {
            if (series.id !== seriesId) return series;

            const nextSeries = { ...series, ...updates };
            if (updates.sampleId && !updates.parameterCode) {
                const nextParams = parametersBySampleId[updates.sampleId] || [];
                nextSeries.parameterCode = nextParams[0]?.code || '';
            }
            return nextSeries;
        }));
    };

    const removeCrossSampleSeries = (seriesId: string) => {
        setCrossSampleSeries(prev => prev.filter(series => series.id !== seriesId));
    };

    const comparisonSeries: ComparisonTrendSeries[] = (() => {
        if (activeView !== 'comparison') return [];

        if (comparisonMode === 'same-sample') {
            return sameSampleSelectedParams
                .map((parameterCode, index) => {
                    const parameter = sampleParams.find(item => item.code === parameterCode);
                    if (!parameter) return null;

                    return {
                        id: `${activeSample.id}:${parameter.code}`,
                        name: `${activeSample.name} - ${parameter.code}`,
                        unit: parameter.unit,
                        color: COMPARISON_SERIES_COLORS[index % COMPARISON_SERIES_COLORS.length],
                        axis: sameSampleAxisMap[parameter.code] || 'primary',
                        data: sampleRecords
                            .map(record => ({
                                timestamp: new Date(record.scheduled_time).getTime(),
                                value: getRecordValue(record, parameter.code, correctionMap)
                            }))
                            .filter(point => point.value !== null)
                    };
                })
                .filter((series): series is ComparisonTrendSeries => Boolean(series));
        }

        return crossSampleSeries
            .map(series => {
                if (!series.sampleId || !series.parameterCode) return null;

                const parameter = parameterLookup[`${series.sampleId}:${series.parameterCode}`];
                if (!parameter) return null;

                const seriesRecords = recordsBySampleId[series.sampleId] || [];
                const sample = samples.find(item => item.id === series.sampleId);
                const subUnit = sample ? subUnitById[sample.sub_unit_id] : undefined;
                const unit = subUnit ? unitById[subUnit.unit_id] : undefined;
                const plant = unit ? plantById[unit.plant_id] : undefined;
                const sampleLabel = sample
                    ? formatHierarchyLabel([plant?.name, unit?.name, subUnit?.name, sample.name])
                    : (sampleNameById[series.sampleId] || 'Unknown Sample');

                return {
                    id: series.id,
                    name: `${sampleLabel} - ${parameter.code}`,
                    unit: parameter.unit,
                    color: series.color,
                    axis: series.axis,
                    data: seriesRecords
                        .map(record => ({
                            timestamp: new Date(record.scheduled_time).getTime(),
                            value: getRecordValue(record, parameter.code, correctionMap)
                        }))
                        .filter(point => point.value !== null)
                };
            })
            .filter((series): series is ComparisonTrendSeries => Boolean(series));
    })();

    return (
        <div className="qc-analytics-trends p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm m-6 transition-colors">
            <div className="qc-analytics-switcher mb-4 flex items-center">
                <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-1 transition-colors">
                    <button
                        type="button"
                        aria-pressed={activeView === 'trend'}
                        onClick={() => setActiveView('trend')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'trend'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700'
                            }`}
                    >
                        <LineChart size={14} />
                        Trend
                    </button>
                    <button
                        type="button"
                        aria-pressed={activeView === 'comparison'}
                        onClick={() => setActiveView('comparison')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeView === 'comparison'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-700'
                            }`}
                    >
                        <GitCompare size={14} />
                        Komparasi Trend
                    </button>
                </div>
            </div>
            <div className="qc-analytics-filters qc-analytics-trend-filters mb-8 p-4 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-inner transition-colors">
                {/* Location Filters */}
                <div className="qc-analytics-location flex flex-wrap items-start gap-3">
                    <div className="flex flex-col min-w-[120px]">
                        <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Plant</span>
                        <div className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 shadow-sm">
                            <Factory size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                            <select
                                aria-label="Plant"
                                value={selectedPlantId}
                                onChange={e => setSelectedPlantId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer w-full"
                            >
                                {accessiblePlants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-800">{p.name}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-col min-w-[120px]">
                        <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Unit</span>
                        <div className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 shadow-sm">
                            <Layers size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                            <select
                                aria-label="Unit"
                                value={selectedUnitId}
                                onChange={e => setSelectedUnitId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer w-full"
                            >
                                {units.filter(u => u.plant_id === selectedPlantId).map(u => <option key={u.id} value={u.id} className="dark:bg-slate-800">{u.name}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-col min-w-[120px]">
                        <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Sub-Unit</span>
                        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 shadow-sm">
                            <select
                                aria-label="Subunit"
                                value={selectedSubUnitId}
                                onChange={e => setSelectedSubUnitId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none cursor-pointer w-full"
                            >
                                {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id} className="dark:bg-slate-800">{su.name}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-col min-w-[160px]">
                        <span className="qc-analytics-filter-label text-[10px] font-bold text-blue-400 dark:text-blue-500 uppercase tracking-wider ml-1">Sample Stream</span>
                        <div className="flex items-center gap-2 bg-blue-50/50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/30 rounded-lg px-2 py-1.5 shadow-sm">
                            <FlaskConical size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                            <select
                                aria-label="Sampel"
                                value={selectedSampleId}
                                onChange={e => setSelectedSampleId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-blue-700 dark:text-blue-400 outline-none cursor-pointer w-full"
                            >
                                {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => <option key={s.id} value={s.id} className="dark:bg-slate-800 text-blue-400">{s.name}</option>)}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="qc-analytics-parameters flex-1 min-w-[280px]">
                    {activeView === 'trend' ? (
                        <div className="flex flex-col">
                            <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Parameters</span>
                            <MultiSelect
                                options={sampleParams.map(p => ({ value: p.code, label: p.name }))}
                                value={currentVisibleParams}
                                onChange={(selected) => setVisibleParams(prev => ({ ...prev, [activeSample.id]: selected }))}
                                placeholder="Select parameters..."
                                className="w-full"
                            />
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                                <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
                                    <button
                                        onClick={() => setComparisonMode('same-sample')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${comparisonMode === 'same-sample'
                                            ? 'bg-blue-600 text-white shadow-sm'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        Dalam Sampel Sama
                                    </button>
                                    <button
                                        onClick={() => setComparisonMode('cross-sample')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${comparisonMode === 'cross-sample'
                                            ? 'bg-blue-600 text-white shadow-sm'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                                            }`}
                                    >
                                        Antar Sampel
                                    </button>
                                </div>
                                {comparisonMode === 'cross-sample' && (
                                    <button
                                        onClick={addCrossSampleSeries}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold shadow-sm hover:bg-blue-700 transition-colors"
                                    >
                                        <Plus size={14} />
                                        Tambah Seri
                                    </button>
                                )}
                            </div>

                            {comparisonMode === 'same-sample' ? (
                                <div className="space-y-2">
                                    <MultiSelect
                                        options={sampleParams.map(p => ({ value: p.code, label: `${p.name} (${p.code})` }))}
                                        value={sameSampleSelectedParams}
                                        onChange={setSameSampleSelectedParams}
                                        placeholder="Pilih parameter untuk dikomparasikan..."
                                        className="w-full"
                                    />
                                    {sameSampleSelectedParams.length > 0 && (
                                        <div className="flex flex-wrap gap-2">
                                            {sameSampleSelectedParams.map((parameterCode, index) => {
                                                const parameter = sampleParams.find(item => item.code === parameterCode);
                                                if (!parameter) return null;

                                                const axis = sameSampleAxisMap[parameterCode] || 'primary';
                                                return (
                                                    <div
                                                        key={parameterCode}
                                                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm"
                                                    >
                                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COMPARISON_SERIES_COLORS[index % COMPARISON_SERIES_COLORS.length] }} />
                                                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{parameter.code}</span>
                                                        <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md">
                                                            <button
                                                                onClick={() => setSameSampleAxisMap(prev => ({ ...prev, [parameterCode]: 'primary' }))}
                                                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${axis === 'primary' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}
                                                            >
                                                                Y1
                                                            </button>
                                                            <button
                                                                onClick={() => setSameSampleAxisMap(prev => ({ ...prev, [parameterCode]: 'secondary' }))}
                                                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${axis === 'secondary' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}
                                                            >
                                                                Y2
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="grid gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Scope</span>
                                        <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
                                            <button
                                                onClick={() => setComparisonScope('unit')}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${comparisonScope === 'unit'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                                                    }`}
                                            >
                                                Unit Ini
                                            </button>
                                            <button
                                                onClick={() => setComparisonScope('plant')}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${comparisonScope === 'plant'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                                                    }`}
                                            >
                                                Plant Ini
                                            </button>
                                            <button
                                                onClick={() => setComparisonScope('all')}
                                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${comparisonScope === 'all'
                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                                                    }`}
                                            >
                                                Semua Akses
                                            </button>
                                        </div>
                                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                            {comparisonScope === 'unit'
                                                ? 'Pilihan sample dibatasi ke unit aktif.'
                                                : comparisonScope === 'plant'
                                                    ? 'Pilihan sample dibatasi ke plant aktif.'
                                                    : 'Pilihan sample mencakup seluruh plant/unit yang bisa diakses.'}
                                        </span>
                                    </div>

                                    {crossSampleSeries.map((series, index) => {
                                        const seriesParams = (parametersBySampleId[series.sampleId] || []).sort((a, b) => a.order_index - b.order_index);
                                        return (
                                            <div
                                                key={series.id}
                                                className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1.15fr)_120px_44px] gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm"
                                            >
                                                <div className="flex flex-col">
                                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Sample</span>
                                                    <SearchableSelect
                                                        options={comparisonSampleSelectOptions}
                                                        value={series.sampleId}
                                                        onChange={value => updateCrossSampleSeries(series.id, { sampleId: value })}
                                                        placeholder="Pilih sample..."
                                                        searchPlaceholder="Cari sample, unit, sub-unit, atau plant..."
                                                        emptyLabel="Tidak ada sample dalam scope ini"
                                                    />
                                                </div>

                                                <div className="flex flex-col">
                                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Parameter</span>
                                                    <select
                                                        value={series.parameterCode}
                                                        onChange={e => updateCrossSampleSeries(series.id, { parameterCode: e.target.value })}
                                                        className="bg-transparent border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
                                                    >
                                                        {seriesParams.map(param => (
                                                            <option key={param.id} value={param.code} className="dark:bg-slate-800">
                                                                {param.name} ({param.code})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>

                                                <div className="flex flex-col">
                                                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Axis</span>
                                                    <div className="flex bg-slate-100 dark:bg-slate-900 p-0.5 rounded-lg">
                                                        <button
                                                            onClick={() => updateCrossSampleSeries(series.id, { axis: 'primary' })}
                                                            className={`flex-1 px-2 py-1 rounded text-[10px] font-bold transition-colors ${series.axis === 'primary' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}
                                                        >
                                                            Y1
                                                        </button>
                                                        <button
                                                            onClick={() => updateCrossSampleSeries(series.id, { axis: 'secondary' })}
                                                            className={`flex-1 px-2 py-1 rounded text-[10px] font-bold transition-colors ${series.axis === 'secondary' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}
                                                        >
                                                            Y2
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="flex items-end justify-end gap-2">
                                                    <span className="w-3 h-3 rounded-full self-center" style={{ backgroundColor: series.color || COMPARISON_SERIES_COLORS[index % COMPARISON_SERIES_COLORS.length] }} />
                                                    <button
                                                        onClick={() => removeCrossSampleSeries(series.id)}
                                                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                                        title="Hapus seri"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {crossSampleSeries.length === 0 && (
                                        <div className="px-4 py-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-400 dark:text-slate-500 text-center">
                                            Tambahkan seri untuk mulai membandingkan trend antar sampel.
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Date Range & Chart Type Filters */}
                <div className="qc-analytics-period flex items-start gap-3 shrink-0 ml-auto">
                    <div className="flex flex-col">
                        <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Horizon</span>
                        <div className="qc-analytics-range flex items-center gap-2">
                            <div className="relative group flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 shadow-sm transition-colors h-[38px]">
                                <Calendar size={14} className="text-slate-400 dark:text-slate-500" />
                                <select
                                    aria-label="Periode"
                                    value={dateRange}
                                    onChange={(e) => setDateRange(e.target.value as 'today' | 'week' | 'month' | 'custom')}
                                    className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer min-w-[120px]"
                                >
                                    <option value="today" className="dark:bg-slate-800">Hari Ini</option>
                                    <option value="week" className="dark:bg-slate-800">7 Hari Terakhir</option>
                                    <option value="month" className="dark:bg-slate-800">30 Hari Terakhir</option>
                                    <option value="custom" className="dark:bg-slate-800">Rentang Kustom</option>
                                </select>
                            </div>

                            {dateRange === 'custom' && (
                                <div className="qc-analytics-date-range flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 shadow-sm animate-in fade-in slide-in-from-right-4 duration-300 transition-colors h-[38px]">
                                    <input
                                        type="date"
                                        aria-label="Tanggal awal tren"
                                        value={customStartDate}
                                        onChange={e => setCustomStartDate(e.target.value)}
                                        className="text-xs text-slate-600 dark:text-slate-300 bg-transparent outline-none"
                                    />
                                    <span className="text-slate-300 dark:text-slate-600">-</span>
                                    <input
                                        type="date"
                                        aria-label="Tanggal akhir tren"
                                        value={customEndDate}
                                        onChange={e => setCustomEndDate(e.target.value)}
                                        className="text-xs text-slate-600 dark:text-slate-300 bg-transparent outline-none"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {activeView === 'trend' && (
                        <div className="flex flex-col">
                            <span className="qc-analytics-filter-label text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Type</span>
                            <div className="flex bg-white dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm transition-colors h-[38px]">
                                <button
                                    type="button"
                                    aria-pressed={chartType === 'line'}
                                    onClick={() => setChartType('line')}
                                    className={`p-1.5 rounded-lg transition-all ${chartType === 'line'
                                        ? 'bg-blue-600 text-white shadow-md'
                                        : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700'
                                        }`}
                                    title="Line Chart"
                                >
                                    <LineChart size={16} />
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={chartType === 'boxplot'}
                                    onClick={() => setChartType('boxplot')}
                                    className={`p-1.5 rounded-lg transition-all ${chartType === 'boxplot'
                                        ? 'bg-blue-600 text-white shadow-md'
                                        : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700'
                                        }`}
                                    title="Boxplot"
                                >
                                    <BarChart3 size={16} />
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-transparent select-none uppercase tracking-wider">.</span>
                        <button
                            onClick={() => setConfigOpen(true)}
                            className="p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-blue-900/50 hover:bg-blue-50 dark:hover:bg-blue-900/20 shadow-sm transition-all h-[38px]"
                            title="Configuration"
                        >
                            <Settings size={18} />
                        </button>
                    </div>
                </div>
            </div>

            {configOpen && createPortal(
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in transition-all" style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh' }}>
                    <div className="bg-white dark:bg-slate-800 rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700 animate-scale-in relative transition-colors">
                        <div className="p-6 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center bg-slate-50/50 dark:bg-slate-900/30 transition-colors">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-blue-600 dark:bg-blue-700 rounded-xl text-white shadow-lg shadow-blue-200 dark:shadow-none">
                                    <Settings size={20} />
                                </div>
                                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 tracking-tight">Chart Configuration</h3>
                            </div>
                            <button onClick={() => setConfigOpen(false)} className="p-2 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-full transition-colors text-slate-400 dark:text-slate-500">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="flex border-b border-slate-100 dark:border-slate-700 transition-colors">
                            <button
                                onClick={() => setActiveTab('global')}
                                className={`py-3 text-sm font-bold transition-all border-b-2 ${activeView === 'trend' ? 'flex-1' : 'w-full'} ${activeTab === 'global' ? 'border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-900/10' : 'border-transparent text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
                            >
                                Global
                            </button>
                            {activeView === 'trend' && (
                                <button
                                    onClick={() => setActiveTab('params')}
                                    className={`flex-1 py-3 text-sm font-bold transition-all border-b-2 ${activeTab === 'params' ? 'border-blue-600 dark:border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/30 dark:bg-blue-900/10' : 'border-transparent text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
                                >
                                    Parameters
                                </button>
                            )}
                        </div>

                        <div className="p-6 max-h-[70vh] overflow-y-auto">
                            {activeTab === 'global' ? (
                                <div className="space-y-6">
                                    <div className="space-y-3">
                                        <label className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest px-1">X-Axis Labels</label>
                                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl transition-colors">
                                            <button
                                                onClick={() => setGlobalConfig(prev => ({ ...prev, xMode: 'auto' }))}
                                                className={`py-2 text-sm font-bold rounded-lg transition-all ${globalConfig.xMode === 'auto' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-500 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'}`}
                                            >
                                                Auto (Clean)
                                            </button>
                                            <button
                                                onClick={() => setGlobalConfig(prev => ({ ...prev, xMode: 'detail' }))}
                                                className={`py-2 text-sm font-bold rounded-lg transition-all ${globalConfig.xMode === 'detail' ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-500 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'}`}
                                            >
                                                Show Detail
                                            </button>
                                        </div>
                                        <p className="text-[10px] text-slate-400 dark:text-slate-500 px-1">Detail mode will show more time labels along the X-axis.</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest px-1">Configure Parameters</span>
                                        <button
                                            onClick={() => setVisibleParams(prev => ({ ...prev, [activeSample.id]: sampleParams.map(p => p.code) }))}
                                            className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 uppercase transition-colors"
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
                                                <div key={param.id} className={`rounded-2xl border transition-all ${isVisible ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 shadow-sm' : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800 opacity-60'}`}>
                                                    <div className="flex items-center justify-between p-3">
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex flex-col pl-2">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{param.name}</span>
                                                                    {!isVisible && (
                                                                        <span className="text-[8px] font-black bg-slate-100 dark:bg-slate-900 text-slate-400 px-1 rounded uppercase">Hidden</span>
                                                                    )}
                                                                </div>
                                                                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">{param.code}</span>
                                                            </div>
                                                        </div>

                                                        <button
                                                            onClick={() => setEditingParamY(isEditingY ? null : param.code)}
                                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${yConfig.yMode === 'manual' ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 hover:bg-amber-200 dark:hover:bg-amber-900/50' : 'bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                                                        >
                                                            Y: {yConfig.yMode === 'auto' ? 'Auto' : `Manual (${yConfig.yMin}-${yConfig.yMax})`}
                                                            {isEditingY ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                                        </button>
                                                    </div>

                                                    {isEditingY && (isVisible) && (
                                                        <div className="p-4 bg-slate-50/50 dark:bg-slate-900/30 border-t border-slate-100 dark:border-slate-700 space-y-4 animate-slide-down transition-colors">
                                                            <div className="space-y-2">
                                                                <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Y-Axis Scale Mode</label>
                                                                <div className="grid grid-cols-2 gap-2 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors">
                                                                    <button
                                                                        onClick={() => handleModeChange(param, 'auto')}
                                                                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${yConfig.yMode === 'auto' ? 'bg-slate-800 dark:bg-slate-700 text-white shadow-sm' : 'text-slate-500 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                                                                    >
                                                                        Automatic
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleModeChange(param, 'manual')}
                                                                        className={`py-1.5 text-xs font-bold rounded-lg transition-all ${yConfig.yMode === 'manual' ? 'bg-slate-800 dark:bg-slate-700 text-white shadow-sm' : 'text-slate-500 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                                                                    >
                                                                        Manual
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {yConfig.yMode === 'manual' && (
                                                                <div className="grid grid-cols-2 gap-3">
                                                                    <div className="space-y-1">
                                                                        <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Min</label>
                                                                        <input
                                                                            type="number"
                                                                            value={yConfig.yMin}
                                                                            onChange={e => handleLimitChange(param, 'yMin', parseFloat(e.target.value) || 0)}
                                                                            onBlur={() => handleLimitBlur(param)}
                                                                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 outline-none transition-colors"
                                                                        />
                                                                    </div>
                                                                    <div className="space-y-1">
                                                                        <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider ml-1">Max</label>
                                                                        <input
                                                                            type="number"
                                                                            value={yConfig.yMax}
                                                                            onChange={e => handleLimitChange(param, 'yMax', parseFloat(e.target.value) || 100)}
                                                                            onBlur={() => handleLimitBlur(param)}
                                                                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 outline-none transition-colors"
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

                        <div className="p-6 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-700 flex justify-end transition-colors">
                            <button
                                onClick={() => setConfigOpen(false)}
                                className="px-8 py-2.5 bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 rounded-xl font-bold text-sm hover:bg-slate-900 dark:hover:bg-white transition-all shadow-lg active:scale-95"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            <div className={`qc-analytics-chart-grid ${activeView === 'trend' ? 'grid grid-cols-1 md:grid-cols-2' : 'block'} gap-6 relative`}>
                {/* Loading overlay for extended date range fetch */}
                {isLoadingExtended && (
                    <div className="qc-analytics-chart-loading absolute inset-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm z-10 flex items-center justify-center rounded-2xl">
                        <div className="flex flex-col items-center gap-3">
                            <Loader2 size={32} className="text-blue-500 animate-spin" />
                            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Loading data...</span>
                        </div>
                    </div>
                )}
                {activeView === 'comparison' ? (
                    comparisonSeries.length > 0 ? (
                        <ComparisonTrendChart
                            title={comparisonMode === 'same-sample'
                                ? `Komparasi Parameter - ${activeSample.name}`
                                : comparisonScope === 'unit'
                                    ? `Komparasi Antar Sampel - ${selectedUnitId ? units.find(unit => unit.id === selectedUnitId)?.name || 'Unit Aktif' : 'Unit Aktif'}`
                                    : comparisonScope === 'plant'
                                        ? `Komparasi Antar Sampel - ${selectedPlantId ? plants.find(plant => plant.id === selectedPlantId)?.name || 'Plant Aktif' : 'Plant Aktif'}`
                                        : 'Komparasi Antar Sampel - Semua Akses'}
                            series={comparisonSeries}
                            xMode={globalConfig.xMode}
                            height={420}
                        />
                    ) : (
                        <div className="qc-analytics-empty text-center py-14 text-slate-400 dark:text-slate-500 italic border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                            Pilih parameter atau tambahkan seri untuk menampilkan komparasi trend.
                        </div>
                    )
                ) : (
                    <>
                        {sampleParams.filter(p => currentVisibleParams.includes(p.code)).map(param => {
                            if (chartType === 'boxplot') {
                                const bpData = boxPlotData[param.code] || [];
                                return (
                                    <BoxPlotChart
                                        key={param.id}
                                        title={`${param.name} (${param.code})`}
                                        data={bpData}
                                        unit={param.unit}
                                        minValid={param.min_valid ?? undefined}
                                        maxValid={param.max_valid ?? undefined}
                                        color="#2563eb"
                                    />
                                );
                            }

                            const rawDataPoints = sampleRecords.map(record => {
                                const value = getRecordValue(record, param.code, correctionMap);
                                return {
                                    label: formatTrendTimestamp(record.scheduled_time, dateRange),
                                    value,
                                    timestamp: new Date(record.scheduled_time).getTime(),
                                    hasValue: value !== null
                                };
                            });

                            const intervalsMs: number[] = [];
                            for (let i = 1; i < rawDataPoints.length; i++) {
                                intervalsMs.push(rawDataPoints[i].timestamp - rawDataPoints[i - 1].timestamp);
                            }
                            const medianInterval = intervalsMs.length > 0
                                ? intervalsMs.sort((a, b) => a - b)[Math.floor(intervalsMs.length / 2)]
                                : 2 * 60 * 60 * 1000;
                            const gapThreshold = medianInterval * 2.5;

                            const formatDuration = (ms: number): string => {
                                const hours = Math.floor(ms / (1000 * 60 * 60));
                                const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
                                if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
                                if (hours > 0) return `${hours}h`;
                                return `${minutes}m`;
                            };

                            const chartData: { label: string; value: number | null; timestamp: number; isGapMarker?: boolean; gapDuration?: string }[] = [];

                            for (let i = 0; i < rawDataPoints.length; i++) {
                                const current = rawDataPoints[i];

                                if (i > 0) {
                                    const prev = rawDataPoints[i - 1];
                                    const timeDiff = current.timestamp - prev.timestamp;
                                    if (timeDiff > gapThreshold) {
                                        chartData.push({
                                            label: '',
                                            value: null,
                                            timestamp: prev.timestamp + (timeDiff / 2),
                                            isGapMarker: true,
                                            gapDuration: formatDuration(timeDiff)
                                        });
                                    }
                                }

                                if (current.hasValue && current.value !== null) {
                                    chartData.push({
                                        label: current.label,
                                        value: current.value,
                                        timestamp: current.timestamp
                                    });
                                }
                            }

                            return (
                                <TrendChart
                                    key={param.id}
                                    title={`${param.name} (${param.code})`}
                                    unit={param.unit}
                                    data={chartData}
                                    minValid={param.min_valid ?? undefined}
                                    maxValid={param.max_valid ?? undefined}
                                    targetMin={qualityTargets[param.code]?.min}
                                    targetMax={qualityTargets[param.code]?.max}
                                    color="#2563eb"
                                    yMode={paramAxisConfig[param.code]?.yMode || 'auto'}
                                    yMin={paramAxisConfig[param.code]?.yMin || 0}
                                    yMax={paramAxisConfig[param.code]?.yMax || 100}
                                    xMode={globalConfig.xMode}
                                />
                            );
                        })}
                        {sampleParams.length === 0 && <div className="col-span-full text-center py-12 text-slate-400 dark:text-slate-500 italic">No parameters defined for this sample.</div>}
                    </>
                )}
            </div>
        </div>
    );
};
