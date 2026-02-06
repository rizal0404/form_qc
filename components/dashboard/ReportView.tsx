import React, { useState, useEffect, useMemo } from 'react';
import {
    FileDown, RefreshCw, Filter, Calendar,
    ChevronRight, Factory, Calculator, Table as TableIcon, Briefcase, ArrowUpDown,
    FileSpreadsheet
} from 'lucide-react';
import { api } from '../../services/api';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, Shift, UserProfile, QualityTarget, TimeSettings } from '../../types';
import { MoistureReportTab } from '../reports/MoistureReportTab';
import { QAFClinkerReportTab } from '../reports/QAFClinkerReportTab';
import { HistogramReportTab } from '../reports/HistogramReportTab'; // Still accessible here if needed for legacy routes, though moved to Analysis
import { CementQualityReportTab } from '../reports/CementQualityReportTab';
import { QISIDashboard } from '../reports/QISIDashboard';

// Clinker Export only tracks these parameters (uppercase for matching)
const CLINKER_EXPORT_PARAMS = ['C3S', 'FCAO'];

const isClinkerSample = (
    sample: SampleDefinition | undefined,
    unit: ProductionUnit | undefined,
    subUnit: SubUnit | undefined
): boolean => {
    if (!sample) return false;
    const categoryMatch = sample.category?.toLowerCase().includes('clinker');
    const nameMatch = sample.name?.toLowerCase().includes('clinker') ||
        sample.name?.toUpperCase().includes('CL');
    const unitMatch = unit?.name?.toLowerCase().includes('kiln');
    const subUnitMatch = subUnit?.name?.toLowerCase().includes('kiln');
    return categoryMatch || nameMatch || unitMatch || subUnitMatch;
};

type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';
type AggregationType = 'average' | 'std_dev';
type DateRangeOption = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
type ReportTab = 'tabular' | 'moisture' | 'qafClinker' | 'histogram' | 'cementQuality' | 'qisi';

interface ReportViewProps {
    userProfile: UserProfile | null;
    activeTab: ReportTab;
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    shifts: Shift[];
}

export const ReportView: React.FC<ReportViewProps> = ({
    userProfile,
    activeTab,
    plants,
    units,
    subUnits,
    samples,
    parameters,
    shifts
}) => {
    const [loading, setLoading] = useState(false);

    // Local state for fetching specific report data (time settings usually global but fetched here in old code)
    // We should ideally pass timeSettings from Dashboard, but to minimize refactor risk let's fetch or default.
    // Actually Dashboard fetches metadata, maybe we can fetch timeSettings there too. 
    // For now, let's fetch it here if not passed, or assume passed. 
    // Let's assume we need to fetch it or use default.
    const [timeSettings, setTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00' });

    // Selections
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');

    // Filter Options
    const [dateRange, setDateRange] = useState<DateRangeOption>('today');
    const [customStartDate, setCustomStartDate] = useState<string>('');
    const [customEndDate, setCustomEndDate] = useState<string>('');
    const [selectedShift, setSelectedShift] = useState<string>('all');
    const [aggregation, setAggregation] = useState<AggregationMode>('none');
    const [aggregationType, setAggregationType] = useState<AggregationType>('average');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [exportingDaily, setExportingDaily] = useState(false);

    // Data
    const [processedData, setProcessedData] = useState<any[]>([]);
    const [qualityTargets, setQualityTargets] = useState<QualityTarget[]>([]);
    const [clinkerExportTargets, setClinkerExportTargets] = useState<QualityTarget[]>([]);

    useEffect(() => {
        // Fetch time settings if needed
        api.system.getTimeSettings().then(ts => {
            if (ts) setTimeSettings(ts);
        });
    }, []);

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
    }, [selectedSampleId, dateRange, timeSettings, aggregation, customStartDate, customEndDate]);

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

            switch (dateRange) {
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
                case 'custom':
                    if (customStartDate && customEndDate) {
                        startDate = new Date(customStartDate);
                        startDate.setHours(coHours, coMinutes, 0, 0);
                        endDate = new Date(customEndDate);
                        endDate.setDate(endDate.getDate() + 1);
                        endDate.setHours(coHours, coMinutes, 0, 0);
                    } else if (customStartDate) {
                        startDate = new Date(customStartDate);
                        startDate.setHours(coHours, coMinutes, 0, 0);
                        endDate = new Date(startDate);
                        endDate.setDate(endDate.getDate() + 1);
                    } else {
                        startDate = new Date(startOfCurrentProdDay);
                        endDate = new Date(startDate);
                        endDate.setDate(endDate.getDate() + 1);
                    }
                    break;
            }
            return { startDate, endDate };
        };

        const { startDate, endDate } = calculateBoundaries();

        try {
            let data = [];
            if (aggregation === 'none') {
                const raw = await api.records.getRawByDateRange(selectedSampleId, startDate, endDate);
                data = raw.map(r => ({ ...r, _timeLabel: new Date(r.scheduled_time).toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' }) }));
            } else {
                const [hours] = timeSettings.day_changeover_time.split(':');
                data = await api.records.getAggregatedReport(selectedSampleId, startDate, endDate, aggregation, hours);
                data = data.map(r => {
                    if (aggregation === 'hourly') {
                        const parts = r.id.split('T');
                        const datePart = parts[0];
                        const hourPart = parts[1] ? parts[1].substring(0, 2) + ':00' : '';
                        return { ...r, _timeLabel: `${datePart} ${hourPart}`.trim() };
                    }
                    return { ...r, _timeLabel: r.id.split('T')[0] };
                });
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
            .sort((a, b) => a.order_index - b.order_index);
    }, [selectedSampleId, parameters]);

    const selectedSample = samples.find(s => s.id === selectedSampleId);
    const selectedUnit = units.find(u => u.id === selectedUnitId);
    const selectedSubUnit = subUnits.find(su => su.id === selectedSubUnitId);
    const isCurrentSampleClinker = isClinkerSample(selectedSample, selectedUnit, selectedSubUnit);

    useEffect(() => {
        const fetchQualityTargets = async () => {
            if (activeParameters.length === 0) {
                setQualityTargets([]);
                setClinkerExportTargets([]);
                return;
            }
            try {
                const paramIds = activeParameters.map(p => p.id);
                const standardTargets = await api.qualityTargets.getByParameterIds(paramIds, 'standard');
                setQualityTargets(standardTargets);

                if (isCurrentSampleClinker) {
                    const clinkerTargets = await api.qualityTargets.getByParameterIds(paramIds, 'clinker_export');
                    setClinkerExportTargets(clinkerTargets);
                } else {
                    setClinkerExportTargets([]);
                }
            } catch (e) {
                console.error('Error fetching quality targets:', e);
                setQualityTargets([]);
                setClinkerExportTargets([]);
            }
        };
        fetchQualityTargets();
    }, [activeParameters, isCurrentSampleClinker]);

    const finalData = useMemo(() => {
        const filterByShift = () => {
            if (selectedShift === 'all' || aggregation !== 'none') return processedData;

            const selectedShiftDef = shifts.find(s => s.name === selectedShift);
            if (!selectedShiftDef || !selectedShiftDef.start_time || !selectedShiftDef.end_time) {
                return processedData.filter(r => r.shift === selectedShift);
            }

            const [startH, startM] = selectedShiftDef.start_time.split(':').map(Number);
            const [endH, endM] = selectedShiftDef.end_time.split(':').map(Number);
            const startMinutes = startH * 60 + (startM || 0);
            const endMinutes = endH * 60 + (endM || 0);

            return processedData.filter(r => {
                if (r.shift && r.shift === selectedShift) return true;
                const recordDate = new Date(r.scheduled_time);
                const recordMinutes = recordDate.getHours() * 60 + recordDate.getMinutes();
                if (endMinutes <= startMinutes) {
                    return recordMinutes >= startMinutes || recordMinutes < endMinutes;
                }
                return recordMinutes >= startMinutes && recordMinutes < endMinutes;
            });
        };

        const data = filterByShift();

        return [...data].sort((a, b) => {
            const timeA = new Date(a.scheduled_time || a.id).getTime();
            const timeB = new Date(b.scheduled_time || b.id).getTime();
            return sortOrder === 'desc' ? timeA - timeB : timeB - timeA;
        });
    }, [processedData, selectedShift, aggregation, sortOrder, shifts]);

    const statistics = useMemo(() => {
        const stats: Record<string, { min: number, max: number, avg: number, std: number }> = {};
        activeParameters.forEach(param => {
            const values = finalData
                .map(r => r.values[param.code] ?? r.production_values?.[param.code])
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

    const qafStats = useMemo(() => {
        const qaf: Record<string, number | null> = {};
        activeParameters.forEach(param => {
            const target = qualityTargets.find(t => t.parameter_id === param.id);
            if (!target || (target.min_value === null && target.max_value === null)) {
                qaf[param.code] = null;
                return;
            }
            const values = finalData
                .map(r => r.values[param.code] ?? r.production_values?.[param.code])
                .filter(v => typeof v === 'number' && !isNaN(v));
            if (values.length === 0) {
                qaf[param.code] = null;
                return;
            }
            const meetingTarget = values.filter(v => {
                const meetsMin = target.min_value === null || v >= target.min_value;
                const meetsMax = target.max_value === null || v <= target.max_value;
                return meetsMin && meetsMax;
            }).length;
            qaf[param.code] = parseFloat(((meetingTarget / values.length) * 100).toFixed(2));
        });
        return qaf;
    }, [finalData, activeParameters, qualityTargets]);

    const qafClinkerExportStats = useMemo(() => {
        if (!isCurrentSampleClinker || clinkerExportTargets.length === 0) return {};
        const qaf: Record<string, number | null> = {};
        activeParameters.forEach(param => {
            const isClinkerParam = CLINKER_EXPORT_PARAMS.some(code =>
                param.code?.toUpperCase() === code || param.name?.toUpperCase() === code
            );
            if (!isClinkerParam) {
                qaf[param.code] = null;
                return;
            }
            const target = clinkerExportTargets.find(t => t.parameter_id === param.id);
            if (!target || (target.min_value === null && target.max_value === null)) {
                qaf[param.code] = null;
                return;
            }
            const values = finalData
                .map(r => r.values[param.code] ?? r.production_values?.[param.code])
                .filter(v => typeof v === 'number' && !isNaN(v));
            if (values.length === 0) {
                qaf[param.code] = null;
                return;
            }
            const meetingTarget = values.filter(v => {
                const meetsMin = target.min_value === null || v >= target.min_value;
                const meetsMax = target.max_value === null || v <= target.max_value;
                return meetsMin && meetsMax;
            }).length;
            qaf[param.code] = parseFloat(((meetingTarget / values.length) * 100).toFixed(2));
        });
        return qaf;
    }, [finalData, activeParameters, clinkerExportTargets, isCurrentSampleClinker]);

    const handleExport = () => {
        const headers = ['Time', 'Status', ...activeParameters.map(p => p.name), 'Notes'];
        const rows = finalData.map(r => {
            const rowData = [
                `"${r._timeLabel}"`,
                r.status,
                ...activeParameters.map(p => r.values[p.code] ?? r.production_values?.[p.code] ?? ''),
                `"${(r.notes || '').replace(/"/g, '""')}"`
            ];
            return rowData.join(',');
        });
        const csvContent = "data:text/csv;charset=utf-8," + headers.join(',') + "\n" + rows.join("\n");
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `Report_${selectedSampleId}_${dateRange}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const canExportDaily = userProfile?.role === 'admin';
    const handleExportDailyReport = async () => {
        if (!canExportDaily || exportingDaily) return;
        setExportingDaily(true);
        try {
            const result = await api.system.exportDailyReport({
                includeToday: dateRange === 'today',
                plantIds: selectedPlantId ? [selectedPlantId] : undefined
            });
            if (result?.success) {
                alert(`✅ ${result.message}`);
            } else {
                alert(`⚠️ ${result?.message || 'Export gagal'}`);
            }
        } catch (error: any) {
            console.error('Export error:', error);
            alert(`❌ Gagal export: ${error.message || 'Unknown error'}`);
        } finally {
            setExportingDaily(false);
        }
    };

    const statRows = useMemo(() => {
        const rows: Array<{ label: string; key: string; color: string; isClinkerExport?: boolean }> = [
            { label: 'Average', key: 'avg', color: 'text-emerald-400' },
            { label: 'Min', key: 'min', color: 'text-slate-300' },
            { label: 'Max', key: 'max', color: 'text-slate-300' },
            { label: 'SD', key: 'std', color: 'text-blue-400' },
            { label: 'QAF (%)', key: 'qaf', color: 'text-amber-400' }
        ];
        if (isCurrentSampleClinker && clinkerExportTargets.length > 0) {
            rows.push({ label: 'QAF Clinker Export (%)', key: 'qaf_clinker', color: 'text-orange-400', isClinkerExport: true });
        }
        return rows;
    }, [isCurrentSampleClinker, clinkerExportTargets]);

    // Tab Content Renderer
    const renderContent = () => {
        switch (activeTab) {
            case 'moisture': return <MoistureReportTab />;
            case 'cementQuality': return <CementQualityReportTab userProfile={userProfile} />;
            case 'qafClinker': return <QAFClinkerReportTab />;
            case 'qisi': return <QISIDashboard />;
            case 'histogram': return <HistogramReportTab />;
            case 'tabular':
            default:
                return (
                    <>
                        <div className="bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-3xl border border-white/40 dark:border-slate-800/60 shadow-xl shadow-slate-200/50 dark:shadow-none p-4 flex flex-row items-center justify-between gap-4 flex-wrap animate-in fade-in slide-in-from-top-2 duration-300 transition-colors">
                            <div className="flex flex-wrap gap-2 items-center">
                                <div className="flex items-center gap-1 bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm transition-colors"><Factory size={14} className="text-slate-400 dark:text-slate-500" />
                                    {plants.length > 0 ? (
                                        <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28">
                                            {plants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-800">{p.name}</option>)}
                                        </select>
                                    ) : (
                                        <span className="text-xs italic text-gray-400 dark:text-slate-500 px-2">No Access</span>
                                    )}
                                </div>
                                <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                                <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">{units.filter(u => u.plant_id === selectedPlantId).map(u => (<option key={u.id} value={u.id} className="dark:bg-slate-800">{u.name}</option>))}</select>
                                <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                                <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">{subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (<option key={su.id} value={su.id} className="dark:bg-slate-800">{su.name}</option>))}</select>
                                <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                                <div className="flex items-center gap-1 bg-blue-50 dark:bg-blue-900/20 px-2 py-1.5 rounded-lg border border-blue-100 dark:border-blue-900/30 shadow-sm transition-colors"><select value={selectedSampleId} onChange={e => setSelectedSampleId(e.target.value)} className="bg-transparent text-xs font-bold text-blue-700 dark:text-blue-400 outline-none w-32">{samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => (<option key={s.id} value={s.id} className="dark:bg-slate-800">{s.name}</option>))}</select></div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex gap-2 flex-wrap items-center">
                                    <div className="relative group">
                                        <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                            <Calendar size={14} className="text-slate-400 dark:text-slate-500 group-focus-within:text-blue-500 transition-colors" />
                                        </div>
                                        <select
                                            value={dateRange}
                                            onChange={(e) => {
                                                const val = e.target.value as DateRangeOption;
                                                setDateRange(val);
                                                if (val !== 'custom') {
                                                    setCustomStartDate('');
                                                    setCustomEndDate('');
                                                }
                                            }}
                                            className="pl-8 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] transition-colors"
                                        >
                                            <option value="today" className="dark:bg-slate-800">Today</option>
                                            <option value="yesterday" className="dark:bg-slate-800">Yesterday</option>
                                            <option value="week" className="dark:bg-slate-800">Week</option>
                                            <option value="month" className="dark:bg-slate-800">Month</option>
                                            <option value="custom" className="dark:bg-slate-800">Custom...</option>
                                        </select>
                                    </div>

                                    {dateRange === 'custom' && (
                                        <div className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded-lg border border-blue-100 dark:border-blue-900/30 animate-in fade-in slide-in-from-left-2 transition-colors">
                                            <input
                                                type="date"
                                                value={customStartDate}
                                                onChange={(e) => setCustomStartDate(e.target.value)}
                                                className="bg-transparent text-xs font-medium text-blue-700 dark:text-blue-400 outline-none w-[110px] cursor-pointer"
                                            />
                                            <span className="text-blue-400 dark:text-blue-600 text-xs">→</span>
                                            <input
                                                type="date"
                                                value={customEndDate}
                                                onChange={(e) => setCustomEndDate(e.target.value)}
                                                min={customStartDate}
                                                className="bg-transparent text-xs font-medium text-blue-700 dark:text-blue-400 outline-none w-[110px] cursor-pointer"
                                                placeholder="Same day"
                                            />
                                        </div>
                                    )}
                                    <div className="relative group"><div className="absolute inset-y-0 left-2 flex items-center pointer-events-none"><Briefcase size={14} className="text-slate-400 dark:text-slate-500 group-focus-within:text-blue-500 transition-colors" /></div><select value={selectedShift} onChange={(e) => setSelectedShift(e.target.value as any)} disabled={aggregation !== 'none'} className="pl-8 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] disabled:opacity-50 disabled:bg-slate-50 dark:disabled:bg-slate-900 transition-colors"><option value="all" className="dark:bg-slate-800">All Shifts</option>{shifts.map(s => <option key={s.id} value={s.name} className="dark:bg-slate-800">{s.name}</option>)}</select></div>
                                    <div className="relative group"><div className="absolute inset-y-0 left-2 flex items-center pointer-events-none"><Filter size={14} className="text-slate-400 dark:text-slate-500 group-focus-within:text-blue-500 transition-colors" /></div><select value={aggregation} onChange={(e) => setAggregation(e.target.value as any)} className="pl-8 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] transition-colors"><option value="none" className="dark:bg-slate-800">Raw</option><option value="hourly" className="dark:bg-slate-800">Hourly</option><option value="daily" className="dark:bg-slate-800">Daily</option><option value="monthly" className="dark:bg-slate-800">Monthly</option></select></div>

                                    {aggregation !== 'none' && (
                                        <div className="relative group animate-in fade-in slide-in-from-left-2 transition-colors">
                                            <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                                <Calculator size={14} className="text-slate-400 dark:text-slate-500 group-focus-within:text-blue-500 transition-colors" />
                                            </div>
                                            <select
                                                value={aggregationType}
                                                onChange={(e) => setAggregationType(e.target.value as AggregationType)}
                                                className="pl-8 pr-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer min-w-[100px] transition-colors"
                                            >
                                                <option value="average" className="dark:bg-slate-800">Average</option>
                                                <option value="std_dev" className="dark:bg-slate-800">Standard Dev</option>
                                            </select>
                                        </div>
                                    )}
                                </div>

                                <div className="flex gap-2">
                                    <button onClick={fetchData} disabled={loading} className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-100 dark:hover:border-blue-900/40 transition-all shadow-sm" title="Refresh"><RefreshCw size={16} className={`${loading ? 'animate-spin' : ''}`} /></button>
                                    <button onClick={handleExport} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 dark:text-slate-900 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-white hover:shadow-lg hover:shadow-slate-900/20 dark:hover:shadow-slate-100/10 transition-all shadow-sm"><FileDown size={14} /><span>Export CSV</span></button>
                                    {canExportDaily && (
                                        <button
                                            onClick={handleExportDailyReport}
                                            disabled={exportingDaily}
                                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600 dark:bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-700 dark:hover:bg-emerald-600 hover:shadow-lg hover:shadow-emerald-600/20 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                                            title="Export laporan harian ke Google Sheets"
                                        >
                                            <FileSpreadsheet size={14} className={exportingDaily ? 'animate-pulse' : ''} />
                                            <span>{exportingDaily ? 'Exporting...' : 'Export Harian'}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden flex flex-col relative mt-4 transition-colors">
                            {loading && (<div className="absolute inset-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm z-30 flex items-center justify-center transition-colors"><div className="flex flex-col items-center gap-3"><RefreshCw size={32} className="text-blue-500 animate-spin" /><span className="text-sm font-medium text-slate-500 dark:text-slate-400">Loading Analysis Data...</span></div></div>)}

                            <div className="overflow-auto flex-1">
                                <table className="w-full text-left border-collapse">
                                    <thead className="bg-slate-50 dark:bg-slate-800/50 sticky top-0 z-10 shadow-sm transition-colors">
                                        <tr>
                                            <th onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')} className="px-2 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors group flex items-center gap-1">
                                                Time <ArrowUpDown size={12} className={`transition-opacity ${sortOrder === 'desc' ? 'opacity-100 text-blue-500' : 'opacity-40 group-hover:opacity-70'}`} />
                                            </th>
                                            {activeParameters.map(p => (
                                                <th key={p.id} className="px-2 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap bg-slate-50 dark:bg-slate-800 text-right border-b border-slate-100 dark:border-slate-700">
                                                    {p.name} <span className="text-[9px] text-slate-400 dark:text-slate-500">({p.unit})</span>
                                                </th>
                                            ))}
                                            <th className="px-2 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">Notes</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {finalData.length > 0 ? finalData.map((row, idx) => (
                                            <tr key={idx} className="hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors group">
                                                <td className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap border-r border-slate-100 dark:border-slate-800">
                                                    {row._timeLabel}
                                                </td>
                                                {activeParameters.map(p => {
                                                    let val;
                                                    if (aggregation !== 'none' && aggregationType === 'std_dev') {
                                                        val = row.std_values?.[p.code] ?? row.values?.[p.code] ?? row.production_values?.[p.code];
                                                        // std_values might be in 'values' if logic wasn't updated to separate, but based on API, it is separate.
                                                        // But wait, getAggregatedReport returns { values: avg, std_values: std }.
                                                        // Fallback to row.values (avg) might be confusing if std is expected but missing.
                                                        // Let's strictly check:
                                                        if (aggregationType === 'std_dev' && row.std_values) {
                                                            val = row.std_values[p.code];
                                                        } else {
                                                            val = row.values[p.code] ?? row.production_values?.[p.code];
                                                        }
                                                    } else {
                                                        val = row.values[p.code] ?? row.production_values?.[p.code];
                                                    }

                                                    return (
                                                        <td key={p.id} className="px-2 py-1 text-xs font-mono text-slate-600 dark:text-slate-400 text-right group-hover:text-slate-900 dark:group-hover:text-slate-100 border-r border-slate-100 dark:border-slate-800">
                                                            {typeof val === 'number' ? val.toFixed(2) : <span className="text-slate-300 dark:text-slate-700">-</span>}
                                                        </td>
                                                    );
                                                })}
                                                <td className="px-2 py-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">{row.notes}</td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan={activeParameters.length + 3} className="p-12 text-center">
                                                    <div className="flex flex-col items-center gap-2 text-slate-400 dark:text-slate-600">
                                                        <TableIcon size={48} className="opacity-20" />
                                                        <p>No records found for this period.</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                    {finalData.length > 0 && (
                                        <tfoot className="bg-slate-900 dark:bg-black/40 border-t-2 border-slate-700 dark:border-slate-800 z-10 relative transition-colors">
                                            <tr>
                                                <td className="px-2 py-2 text-xs font-bold uppercase tracking-widest text-blue-400 dark:text-blue-500 bg-slate-900 dark:bg-black/20 border-b border-slate-800 flex items-center gap-2">
                                                    <Calculator size={14} /> Statistical Summary
                                                </td>
                                                {activeParameters.map(p => (<td key={p.id} className="bg-slate-900 dark:bg-black/20 border-b border-slate-800"></td>))}
                                                <td className="bg-slate-900 dark:bg-black/20 border-b border-slate-800"></td>
                                            </tr>
                                            {statRows.map(row => (
                                                <tr key={row.key}>
                                                    <td className="px-2 py-1 text-xs font-bold text-slate-400 dark:text-slate-500 bg-slate-900 dark:bg-black/20 border-b border-slate-800/50 border-r border-slate-800 dark:border-slate-800">
                                                        {row.label}
                                                    </td>
                                                    {activeParameters.map(p => {
                                                        let val: number | null | undefined;
                                                        if (row.key === 'qaf_clinker') {
                                                            val = qafClinkerExportStats[p.code];
                                                        } else if (row.key === 'qaf') {
                                                            val = qafStats[p.code];
                                                        } else {
                                                            val = statistics[p.code] ? statistics[p.code][row.key as keyof typeof statistics[typeof p.code]] : null;
                                                        }
                                                        return (
                                                            <td key={p.id} className={`px-2 py-1 text-xs font-mono text-right bg-slate-900 dark:bg-black/20 border-b border-slate-800/50 border-r border-slate-800 dark:border-slate-800 ${row.color}`}>
                                                                {val !== null && val !== undefined ? val : '-'}
                                                            </td>
                                                        );
                                                    })}
                                                    <td className="bg-slate-900 dark:bg-black/20 border-b border-slate-800/50"></td>
                                                </tr>
                                            ))}
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                        </div>
                    </>
                );
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 transition-colors">
                        {activeTab === 'tabular' && "Quality Data Report"}
                        {activeTab === 'moisture' && "Laporan Moisture Bahan"}
                        {activeTab === 'cementQuality' && "Laporan Mutu Semen"}
                        {activeTab === 'qafClinker' && "Laporan QAF Clinker"}
                        {activeTab === 'qisi' && "QISI Dashboard"}
                        {activeTab === 'histogram' && "Laporan Histogram Quality"}
                    </h2>
                    <p className="text-slate-500 dark:text-slate-400 text-sm transition-colors">View and export detailed quality reports.</p>
                </div>
                {/* Action buttons could go here */}
            </div>

            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 flex-1 flex flex-col">
                {renderContent()}
            </div>
        </div>
    );
};
