/**
 * CoatingBehaviorView — Coating Behavior scatter-plot analysis.
 *
 * Displays two interactive scatter-plot diagrams:
 * 1. Coating Behavior (SM vs AM) — with normal-coating zone overlay
 * 2. Liquid Phase vs Silica Ratio (LP vs SM) — with LP reference bands
 *
 * Supports three comparison modes:
 * - Single: One sample, one period
 * - Compare Sample: Multiple samples, same period
 * - Compare Period: One sample, multiple periods
 *
 * Based on LafargeHolcim Reference Guide for Process Performance Engineers.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    RefreshCw, Calendar, ChevronRight, SplitSquareHorizontal,
    Plus, X, Clock, Layers
} from 'lucide-react';
import type { EChartsOption } from 'echarts';
import { Chart } from '../ui/Chart';
import { api } from '../../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter } from '../../types';
import { usePermissions } from '../../services/permissions';
import { useAuthStore } from '../../stores/authStore';

// ─── Coating Zone Constants (LafargeHolcim Standard) ──────────────────────────

const COATING_ZONES = {
    normal: { smMin: 2.2, smMax: 2.8, amMin: 1.3, amMax: 1.9 },
    center: { sm: 2.5, am: 1.6 },
};

const LP_BANDS = {
    low: 23,
    high: 27,
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface DataPoint {
    timestamp: string;
    sm: number;
    am: number;
    lp: number;
}

type CompareMode = 'single' | 'compare-sample' | 'compare-period';
type DatePreset = 'today' | 'yesterday' | '3days' | '7days' | 'month' | 'custom';

interface PeriodSlot {
    id: string;
    label: string;
    preset: DatePreset;
    startDate: string;
    endDate: string;
    color: string;
}

// ─── Series Color Palette ─────────────────────────────────────────────────────

const SERIES_COLORS = [
    '#3b82f6', // blue
    '#f59e0b', // amber
    '#10b981', // emerald
    '#f43f5e', // rose
    '#8b5cf6', // violet
    '#06b6d4', // cyan
    '#ec4899', // pink
    '#84cc16', // lime
];

// ─── Helper: compute date range from preset ───────────────────────────────────

function getDateRangeFromPreset(preset: DatePreset, customStart?: string, customEnd?: string): { start: Date; end: Date } {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    switch (preset) {
        case 'today':
            return { start: today, end: tomorrow };
        case 'yesterday': {
            const yd = new Date(today);
            yd.setDate(yd.getDate() - 1);
            return { start: yd, end: today };
        }
        case '3days': {
            const d = new Date(today);
            d.setDate(d.getDate() - 3);
            return { start: d, end: tomorrow };
        }
        case '7days': {
            const d = new Date(today);
            d.setDate(d.getDate() - 7);
            return { start: d, end: tomorrow };
        }
        case 'month': {
            const d = new Date(today);
            d.setDate(d.getDate() - 30);
            return { start: d, end: tomorrow };
        }
        case 'custom': {
            const s = customStart ? new Date(customStart) : today;
            s.setHours(0, 0, 0, 0);
            const e = customEnd ? new Date(customEnd) : tomorrow;
            e.setHours(23, 59, 59, 999);
            return { start: s, end: e };
        }
        default:
            return { start: today, end: tomorrow };
    }
}

const PRESET_LABELS: Record<DatePreset, string> = {
    today: 'Hari Ini',
    yesterday: 'Kemarin',
    '3days': '3 Hari',
    '7days': '7 Hari',
    month: '30 Hari',
    custom: 'Custom',
};

// ─── Helper: generate unique ID ───────────────────────────────────────────────
let _idCounter = 0;
function uniqueId() {
    return `ps-${++_idCounter}-${Date.now()}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export const CoatingBehaviorView: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [dataLoading, setDataLoading] = useState(false);

    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);

    // ─ Metadata ─
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);

    // ─ Hierarchy Selection ─
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');

    // ─ Compare Mode ─
    const [compareMode, setCompareMode] = useState<CompareMode>('single');

    // ─ Single / Compare-Sample: selected sample IDs ─
    const [selectedSampleIds, setSelectedSampleIds] = useState<string[]>([]);

    // ─ Single mode: date range ─
    const [datePreset, setDatePreset] = useState<DatePreset>('7days');
    const [customStartDate, setCustomStartDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

    // ─ Compare-Period: period slots ─
    const [periodSlots, setPeriodSlots] = useState<PeriodSlot[]>([
        { id: uniqueId(), label: 'Hari Ini', preset: 'today', startDate: '', endDate: '', color: SERIES_COLORS[0] },
        { id: uniqueId(), label: 'Kemarin', preset: 'yesterday', startDate: '', endDate: '', color: SERIES_COLORS[1] },
    ]);

    // ─ Chart Data ─
    // Record<seriesKey, DataPoint[]>
    // seriesKey = sampleId (compare-sample/single) or periodSlotId (compare-period)
    const [chartData, setChartData] = useState<Record<string, DataPoint[]>>({});

    // ─── Fetch Metadata ───────────────────────────────────────────────────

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
            api.parameters.getAll(),
        ]);

        if (p) {
            const accessiblePlants = p.filter(plant => permissions.canAccessScope('plants', plant.id));
            setPlants(accessiblePlants);
            if (accessiblePlants.length > 0) setSelectedPlantId(accessiblePlants[0].id);
        }
        if (u) setUnits(u);
        if (su) setSubUnits(su);
        if (s) setSamples(s);
        if (pm) setParameters(pm);
        setLoading(false);
    };

    // ─── Cascade Selection ────────────────────────────────────────────────

    useEffect(() => {
        if (selectedPlantId && units.length > 0) {
            const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
                setSelectedUnitId(plantUnits[0].id);
            }
            if (compareMode !== 'compare-sample') {
                setSelectedSampleIds([]);
                setChartData({});
            }
        }
    }, [selectedPlantId, units]);

    useEffect(() => {
        if (selectedUnitId && subUnits.length > 0) {
            const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
                setSelectedSubUnitId(unitSubUnits[0].id);
            }
            if (compareMode !== 'compare-sample') {
                setSelectedSampleIds([]);
                setChartData({});
            }
        }
    }, [selectedUnitId, subUnits]);

    useEffect(() => {
        if (selectedSubUnitId && samples.length > 0 && compareMode !== 'compare-sample') {
            const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (subUnitSamples.length > 0) {
                const currentIsValid = selectedSampleIds.length > 0 &&
                    subUnitSamples.some(s => s.id === selectedSampleIds[0]);
                if (!currentIsValid) {
                    setSelectedSampleIds([subUnitSamples[0].id]);
                    setChartData({});
                }
            } else {
                setSelectedSampleIds([]);
                setChartData({});
            }
        }
    }, [selectedSubUnitId, samples, compareMode]);

    // ─── Auto-fetch when selection changes ────────────────────────────────

    useEffect(() => {
        if (selectedSampleIds.length > 0) {
            fetchData();
        }
    }, [selectedSampleIds, datePreset, customStartDate, customEndDate, periodSlots, compareMode]);

    // ─── Available samples for current sub-unit ───────────────────────────

    const availableSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);

    // ─── Sample label helper ──────────────────────────────────────────────

    const getSampleLabel = useCallback((sampleId: string) => {
        const sample = samples.find(s => s.id === sampleId);
        if (!sample) return 'Unknown';
        const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
        if (!subUnit) return sample.name;
        const unit = units.find(u => u.id === subUnit.unit_id);
        if (!unit) return sample.name;
        const plant = plants.find(p => p.id === unit.plant_id);
        return plant ? `${plant.name} - ${sample.name}` : sample.name;
    }, [samples, subUnits, units, plants]);

    // ─── Extract SM, AM, LP from records ──────────────────────────────────

    const extractDataPoints = (records: any[]): DataPoint[] => {
        return records
            .map(r => {
                const values = { ...r.values, ...r.production_values };
                const sm = values['SM'] as number | undefined;
                const am = values['AM'] as number | undefined;
                const lp = values['LP'] as number | undefined;

                if (sm == null || am == null) return null;

                return {
                    timestamp: r.scheduled_time || r.created_at || '',
                    sm,
                    am,
                    lp: lp ?? 0,
                };
            })
            .filter((p): p is DataPoint => p !== null && !isNaN(p.sm) && !isNaN(p.am));
    };

    // ─── Fetch Data ───────────────────────────────────────────────────────

    const fetchData = async () => {
        if (selectedSampleIds.length === 0) return;
        setDataLoading(true);

        try {
            const newData: Record<string, DataPoint[]> = {};

            if (compareMode === 'compare-period') {
                // Fetch the same sample for each period slot
                const sampleId = selectedSampleIds[0];
                await Promise.all(
                    periodSlots.map(async (slot) => {
                        const { start, end } = getDateRangeFromPreset(slot.preset, slot.startDate, slot.endDate);
                        const raw = await api.records.getRawByDateRange(sampleId, start, end);
                        newData[slot.id] = extractDataPoints(raw);
                    })
                );
            } else {
                // Single or compare-sample: fetch each sample for the same date range
                const { start, end } = getDateRangeFromPreset(datePreset, customStartDate, customEndDate);
                await Promise.all(
                    selectedSampleIds.map(async (sampleId) => {
                        const raw = await api.records.getRawByDateRange(sampleId, start, end);
                        newData[sampleId] = extractDataPoints(raw);
                    })
                );
            }

            setChartData(newData);
        } catch (err) {
            console.error('Error fetching coating behavior data', err);
        } finally {
            setDataLoading(false);
        }
    };

    // ─── Compare-Sample helpers ───────────────────────────────────────────

    const [currentSampleToAdd, setCurrentSampleToAdd] = useState<string>('');

    useEffect(() => {
        if (compareMode === 'compare-sample' && availableSamples.length > 0) {
            const notYetSelected = availableSamples.find(s => !selectedSampleIds.includes(s.id));
            setCurrentSampleToAdd(notYetSelected?.id || availableSamples[0]?.id || '');
        }
    }, [availableSamples, selectedSampleIds, compareMode]);

    const addSampleToComparison = () => {
        if (currentSampleToAdd && !selectedSampleIds.includes(currentSampleToAdd)) {
            setSelectedSampleIds([...selectedSampleIds, currentSampleToAdd]);
            const remaining = availableSamples.filter(s => !selectedSampleIds.includes(s.id) && s.id !== currentSampleToAdd);
            setCurrentSampleToAdd(remaining[0]?.id || '');
        }
    };

    const removeSampleFromComparison = (sampleId: string) => {
        setSelectedSampleIds(selectedSampleIds.filter(id => id !== sampleId));
    };

    // ─── Compare-Period helpers ───────────────────────────────────────────

    const addPeriodSlot = () => {
        const usedPresets = new Set(periodSlots.map(s => s.preset));
        const nextPreset: DatePreset = (['3days', '7days', 'month', 'custom'] as DatePreset[])
            .find(p => !usedPresets.has(p)) || 'custom';
        const colorIndex = periodSlots.length % SERIES_COLORS.length;

        setPeriodSlots([
            ...periodSlots,
            {
                id: uniqueId(),
                label: PRESET_LABELS[nextPreset],
                preset: nextPreset,
                startDate: customStartDate,
                endDate: customEndDate,
                color: SERIES_COLORS[colorIndex],
            },
        ]);
    };

    const removePeriodSlot = (id: string) => {
        setPeriodSlots(periodSlots.filter(s => s.id !== id));
    };

    const updatePeriodSlot = (id: string, updates: Partial<PeriodSlot>) => {
        setPeriodSlots(periodSlots.map(s => {
            if (s.id !== id) return s;
            const updated = { ...s, ...updates };
            if (updates.preset && updates.preset !== 'custom') {
                updated.label = PRESET_LABELS[updates.preset];
            }
            return updated;
        }));
    };

    // ─── Series info for charts ───────────────────────────────────────────

    const seriesInfoList = useMemo(() => {
        if (compareMode === 'compare-period') {
            return periodSlots.map((slot, i) => ({
                key: slot.id,
                label: slot.label,
                color: slot.color,
                data: chartData[slot.id] || [],
            }));
        } else {
            return selectedSampleIds.map((sid, i) => ({
                key: sid,
                label: getSampleLabel(sid),
                color: SERIES_COLORS[i % SERIES_COLORS.length],
                data: chartData[sid] || [],
            }));
        }
    }, [chartData, compareMode, periodSlots, selectedSampleIds, getSampleLabel]);

    // ─── Statistics ───────────────────────────────────────────────────────

    const statsPerSeries = useMemo(() => {
        return seriesInfoList.map(s => {
            const pts = s.data;
            const n = pts.length;
            if (n === 0) return { ...s, count: 0, avgSm: 0, avgAm: 0, avgLp: 0, inZone: 0, pctInZone: 0 };

            const avgSm = pts.reduce((a, p) => a + p.sm, 0) / n;
            const avgAm = pts.reduce((a, p) => a + p.am, 0) / n;
            const avgLp = pts.reduce((a, p) => a + p.lp, 0) / n;
            const inZone = pts.filter(p =>
                p.sm >= COATING_ZONES.normal.smMin && p.sm <= COATING_ZONES.normal.smMax &&
                p.am >= COATING_ZONES.normal.amMin && p.am <= COATING_ZONES.normal.amMax
            ).length;

            return { ...s, count: n, avgSm, avgAm, avgLp, inZone, pctInZone: (inZone / n) * 100 };
        });
    }, [seriesInfoList]);

    // ─── Chart: Coating Behavior (SM vs AM) ───────────────────────────────

    const coatingChartOption = useMemo<EChartsOption>(() => {
        const series: any[] = [];

        // Data series
        seriesInfoList.forEach((s) => {
            series.push({
                name: s.label,
                type: 'scatter',
                data: s.data.map(p => [p.sm, p.am, p.timestamp]),
                symbolSize: 10,
                itemStyle: {
                    color: s.color,
                    borderColor: 'rgba(255,255,255,0.6)',
                    borderWidth: 1,
                },
                emphasis: {
                    itemStyle: { borderColor: '#fff', borderWidth: 2, shadowBlur: 10, shadowColor: s.color },
                },
            });

            // Average marker
            if (s.data.length > 0) {
                const avgSm = s.data.reduce((a, p) => a + p.sm, 0) / s.data.length;
                const avgAm = s.data.reduce((a, p) => a + p.am, 0) / s.data.length;
                series.push({
                    name: `${s.label} (avg)`,
                    type: 'scatter',
                    data: [[avgSm, avgAm]],
                    symbolSize: 18,
                    symbol: 'diamond',
                    itemStyle: {
                        color: s.color,
                        borderColor: '#fff',
                        borderWidth: 2.5,
                    },
                    z: 10,
                });
            }
        });

        return {
            backgroundColor: 'transparent',
            title: {
                text: 'Coating Behaviour',
                subtext: 'SM (Silica Ratio) vs AM (Alumina Ratio)',
                left: 'center',
                top: 8,
                textStyle: { fontSize: 16, fontWeight: 'bold' },
                subtextStyle: { fontSize: 11 },
            },
            tooltip: {
                trigger: 'item',
                formatter: (params: any) => {
                    if (!params.data || params.seriesName === '_zone') return '';
                    
                    const sm = params.data[0];
                    const am = params.data[1];
                    const timestamp = params.data[2];
                    
                    let timeStr = '';
                    if (timestamp) {
                        try {
                            const d = new Date(timestamp);
                            timeStr = `<br/><span style="font-size: 11px; color: #64748b; font-weight: 500;">Tgl: ${d.toLocaleDateString('id-ID')} | Jam: ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>`;
                        } catch (e) {}
                    }
                    return `<b>${params.seriesName}</b><br/>SM: ${sm?.toFixed(3) || ''}<br/>AM: ${am?.toFixed(3) || ''}${timeStr}`;
                },
            },
            legend: {
                bottom: 5,
                type: 'scroll',
                textStyle: { fontSize: 11 },
                data: seriesInfoList.map(s => s.label),
            },
            grid: {
                left: 60,
                right: 40,
                top: 80,
                bottom: 75,
            },
            toolbox: {
                right: 15,
                top: 10,
                feature: {
                    dataZoom: {
                        title: { zoom: 'Zoom Area', back: 'Reset Zoom' }
                    },
                    restore: { title: 'Reset' }
                }
            },
            dataZoom: [
                {
                    type: 'inside',
                    xAxisIndex: 0,
                    filterMode: 'empty',
                },
                {
                    type: 'inside',
                    yAxisIndex: 0,
                    filterMode: 'empty',
                }
            ],
            xAxis: {
                name: 'SM (Silica Ratio)',
                nameLocation: 'middle',
                nameGap: 30,
                min: 1.5,
                max: 3.5,
                splitLine: { lineStyle: { type: 'dashed', opacity: 0.3 } },
            },
            yAxis: {
                name: 'AM (Alumina Ratio)',
                nameLocation: 'middle',
                nameGap: 40,
                min: 1.0,
                max: 2.0,
                splitLine: { lineStyle: { type: 'dashed', opacity: 0.3 } },
            },
            series: [
                // Normal zone overlay series (custom elliptical shape)
                {
                    name: '_zone',
                    type: 'custom',
                    renderItem: (params: any, api: any) => {
                        const center = api.coord([2.5, 1.6]);
                        const pRight = api.coord([2.8, 1.6]);
                        const pTop = api.coord([2.5, 1.9]);
                        const rx = Math.abs(pRight[0] - center[0]);
                        const ry = Math.abs(pTop[1] - center[1]);
                        return {
                            type: 'group',
                            children: [
                                {
                                    type: 'ellipse',
                                    shape: {
                                        cx: center[0],
                                        cy: center[1],
                                        rx: rx,
                                        ry: ry,
                                    },
                                    style: {
                                        fill: 'rgba(132, 204, 22, 0.25)', // light green/lime fill
                                        stroke: '#ef4444', // red outline
                                        lineWidth: 2,
                                    },
                                },
                                {
                                    type: 'text',
                                    style: {
                                        x: center[0],
                                        y: center[1],
                                        text: 'NORMAL\nCOATING',
                                        textAlign: 'center',
                                        textVerticalAlign: 'middle',
                                        font: 'bold 12px sans-serif',
                                        fill: '#15803d',
                                    },
                                },
                            ],
                        };
                    },
                    data: [[2.5, 1.6]],
                    z: 2,
                    clip: true,
                    markPoint: {
                        symbol: 'rect',
                        symbolSize: 0,
                        label: {
                            show: true,
                            fontSize: 9,
                            color: '#94a3b8',
                            lineHeight: 13,
                        },
                        data: [
                            {
                                coord: [1.8, 1.8],
                                label: { formatter: 'Thick coating\nClinker ball\nSinter ring', position: 'inside' },
                            },
                            {
                                coord: [3.1, 1.8],
                                label: { formatter: 'Very thin coating\nDusty clinker', position: 'inside' },
                            },
                            {
                                coord: [1.8, 1.25],
                                label: { formatter: 'Thin coating\nRefractories\nattack', position: 'inside' },
                            },
                            {
                                coord: [3.1, 1.25],
                                label: { formatter: 'Thin coating', position: 'inside' },
                            },
                        ],
                    },
                },
                // Reference lines at zone boundaries and center axes
                {
                    name: '_smMinRef',
                    type: 'line',
                    data: [],
                    markLine: {
                        silent: true,
                        symbol: 'none',
                        lineStyle: { type: 'dashed', width: 1 },
                        label: { show: false },
                        data: [
                            // Subtle boundary lines
                            {
                                xAxis: COATING_ZONES.normal.smMin,
                                lineStyle: { color: 'rgba(16, 185, 129, 0.2)', type: 'dashed', width: 1 }
                            },
                            {
                                xAxis: COATING_ZONES.normal.smMax,
                                lineStyle: { color: 'rgba(16, 185, 129, 0.2)', type: 'dashed', width: 1 }
                            },
                            {
                                yAxis: COATING_ZONES.normal.amMin,
                                lineStyle: { color: 'rgba(16, 185, 129, 0.2)', type: 'dashed', width: 1 }
                            },
                            {
                                yAxis: COATING_ZONES.normal.amMax,
                                lineStyle: { color: 'rgba(16, 185, 129, 0.2)', type: 'dashed', width: 1 }
                            },
                            // Solid center lines
                            {
                                xAxis: 2.5,
                                lineStyle: { color: 'rgba(74, 85, 104, 0.45)', type: 'solid', width: 1.5 }
                            },
                            {
                                yAxis: 1.6,
                                lineStyle: { color: 'rgba(74, 85, 104, 0.45)', type: 'solid', width: 1.5 }
                            }
                        ],
                    },
                },
                ...series,
            ],
        };
    }, [seriesInfoList]);

    // ─── Chart: Liquid Phase vs SM ────────────────────────────────────────

    const lpChartOption = useMemo<EChartsOption>(() => {
        const series: any[] = [];

        seriesInfoList.forEach((s) => {
            const lpData = s.data.filter(p => p.lp > 0);
            series.push({
                name: s.label,
                type: 'scatter',
                data: lpData.map(p => [p.sm, p.lp, p.timestamp]),
                symbolSize: 10,
                itemStyle: {
                    color: s.color,
                    borderColor: 'rgba(255,255,255,0.6)',
                    borderWidth: 1,
                },
                emphasis: {
                    itemStyle: { borderColor: '#fff', borderWidth: 2, shadowBlur: 10, shadowColor: s.color },
                },
            });
        });

        return {
            backgroundColor: 'transparent',
            title: {
                text: 'Liquid Phase vs Silica Ratio',
                subtext: 'LP (%) vs SM — Guide: 23–27% normal range',
                left: 'center',
                top: 8,
                textStyle: { fontSize: 16, fontWeight: 'bold' },
                subtextStyle: { fontSize: 11 },
            },
            tooltip: {
                trigger: 'item',
                formatter: (params: any) => {
                    if (!params.data) return '';
                    const sm = params.data[0];
                    const lp = params.data[1];
                    const timestamp = params.data[2];
                    
                    let timeStr = '';
                    if (timestamp) {
                        try {
                            const d = new Date(timestamp);
                            timeStr = `<br/><span style="font-size: 11px; color: #64748b; font-weight: 500;">Tgl: ${d.toLocaleDateString('id-ID')} | Jam: ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>`;
                        } catch (e) {}
                    }
                    return `<b>${params.seriesName}</b><br/>SM: ${sm?.toFixed(3) || ''}<br/>LP: ${lp?.toFixed(2) || ''}%${timeStr}`;
                },
            },
            legend: {
                bottom: 5,
                type: 'scroll',
                textStyle: { fontSize: 11 },
                data: seriesInfoList.map(s => s.label),
            },
            grid: {
                left: 60,
                right: 40,
                top: 80,
                bottom: 75,
            },
            toolbox: {
                right: 15,
                top: 10,
                feature: {
                    dataZoom: {
                        title: { zoom: 'Zoom Area', back: 'Reset Zoom' }
                    },
                    restore: { title: 'Reset' }
                }
            },
            dataZoom: [
                {
                    type: 'inside',
                    xAxisIndex: 0,
                    filterMode: 'empty',
                },
                {
                    type: 'inside',
                    yAxisIndex: 0,
                    filterMode: 'empty',
                }
            ],
            xAxis: {
                name: 'Silica Ratio (SM)',
                nameLocation: 'middle',
                nameGap: 30,
                min: 2,
                max: 2.7,
                splitLine: { lineStyle: { type: 'dashed', opacity: 0.3 } },
            },
            yAxis: {
                name: 'Liquid Phase (%)',
                nameLocation: 'middle',
                nameGap: 40,
                min: 22,
                max: 29,
                splitLine: { lineStyle: { type: 'dashed', opacity: 0.3 } },
            },
            series: [
                // Normal LP band overlay
                {
                    name: '_lpZone',
                    type: 'scatter',
                    data: [],
                    markArea: {
                        silent: true,
                        itemStyle: {
                            color: 'rgba(59, 130, 246, 0.08)',
                            borderColor: 'rgba(59, 130, 246, 0.3)',
                            borderWidth: 1,
                            borderType: 'dashed',
                        },
                        label: {
                            show: true,
                            position: 'insideRight',
                            formatter: 'Normal Range\n23–27%',
                            fontSize: 10,
                            color: 'rgba(59, 130, 246, 0.6)',
                        },
                        data: [
                            [
                                { xAxis: 2, yAxis: LP_BANDS.low },
                                { xAxis: 3, yAxis: LP_BANDS.high },
                            ],
                        ],
                    },
                    markLine: {
                        silent: true,
                        symbol: 'none',
                        lineStyle: { type: 'dashed', width: 1 },
                        label: {
                            position: 'start',
                            fontSize: 9,
                        },
                        data: [
                            {
                                yAxis: LP_BANDS.low,
                                lineStyle: { color: 'rgba(245, 158, 11, 0.5)' },
                                label: { formatter: '< 23% Low LP', color: '#f59e0b' },
                            },
                            {
                                yAxis: LP_BANDS.high,
                                lineStyle: { color: 'rgba(239, 68, 68, 0.5)' },
                                label: { formatter: '> 27% High LP', color: '#ef4444' },
                            },
                        ],
                    },
                },
                ...series,
            ],
        };
    }, [seriesInfoList]);

    // ─── Compare Mode selector UI label ───────────────────────────────────

    const compareModeLabels: Record<CompareMode, string> = {
        'single': 'Single',
        'compare-sample': 'Komparasi Sampel',
        'compare-period': 'Komparasi Periode',
    };

    const cycleCompareMode = () => {
        const modes: CompareMode[] = ['single', 'compare-sample', 'compare-period'];
        const idx = modes.indexOf(compareMode);
        const next = modes[(idx + 1) % modes.length];

        // Reset state when switching modes
        if (next === 'single' && selectedSampleIds.length > 1) {
            setSelectedSampleIds([selectedSampleIds[0]]);
        }
        setChartData({});
        setCompareMode(next);
    };

    // ─── Render ───────────────────────────────────────────────────────────

    return (
        <div className="flex flex-col h-full gap-6">
            {/* ── Filter Panel ──────────────────────────────────────────── */}
            <div className="qc-analytics-filters bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-3xl border border-white/40 dark:border-slate-800/40 shadow-xl shadow-slate-200/50 dark:shadow-none p-4 flex flex-col gap-4 relative z-20 transition-colors">

                {/* Top Row: Hierarchy + Compare Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap gap-2 items-center">
                        {/* Plant */}
                        <div className="flex items-center gap-1 bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm transition-colors">
                            {plants.length > 0 ? (
                                <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28">
                                    {plants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-800">{p.name}</option>)}
                                </select>
                            ) : <span className="text-xs text-slate-400 dark:text-slate-500">Loading...</span>}
                        </div>
                        <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />

                        {/* Unit */}
                        <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">
                            {units.filter(u => u.plant_id === selectedPlantId).map(u => <option key={u.id} value={u.id} className="dark:bg-slate-800">{u.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />

                        {/* SubUnit */}
                        <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white dark:bg-slate-800 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors">
                            {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id} className="dark:bg-slate-800">{su.name}</option>)}
                        </select>
                        <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />

                        {/* Sample Selection */}
                        <div className="flex items-center gap-2">
                            {compareMode === 'compare-sample' ? (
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

                    {/* Compare Mode Toggle */}
                    <button
                        onClick={cycleCompareMode}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${compareMode !== 'single'
                            ? 'bg-purple-50 dark:bg-purple-900/30 border-purple-200 dark:border-purple-900/40 text-purple-700 dark:text-purple-400'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                    >
                        {compareMode === 'compare-period' ? <Clock size={14} /> : <SplitSquareHorizontal size={14} />}
                        {compareModeLabels[compareMode]}
                    </button>
                </div>

                {/* Compare-Sample: Chips */}
                {compareMode === 'compare-sample' && selectedSampleIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 transition-colors">
                        <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Comparing:</span>
                        {selectedSampleIds.map((sampleId, i) => (
                            <div
                                key={sampleId}
                                className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border animate-in fade-in zoom-in-95 duration-200 transition-colors"
                                style={{
                                    backgroundColor: `${SERIES_COLORS[i % SERIES_COLORS.length]}15`,
                                    borderColor: `${SERIES_COLORS[i % SERIES_COLORS.length]}40`,
                                    color: SERIES_COLORS[i % SERIES_COLORS.length],
                                }}
                            >
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                                <span className="font-medium">{getSampleLabel(sampleId)}</span>
                                <button
                                    onClick={() => removeSampleFromComparison(sampleId)}
                                    className="p-0.5 hover:opacity-70 rounded-full transition-colors"
                                    title="Remove"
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

                {/* Compare-Period: Period Slots */}
                {compareMode === 'compare-period' && (
                    <div className="flex flex-col gap-3 border-t border-slate-100 dark:border-slate-800 pt-3 transition-colors">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Periode Perbandingan:</span>
                            <button
                                onClick={addPeriodSlot}
                                disabled={periodSlots.length >= 5}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-500 dark:bg-teal-600 text-white text-xs font-medium hover:bg-teal-600 dark:hover:bg-teal-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 transition-colors shadow-sm"
                            >
                                <Plus size={12} />
                                Tambah Periode
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {periodSlots.map((slot) => (
                                <div
                                    key={slot.id}
                                    className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-2 rounded-xl border shadow-sm animate-in fade-in zoom-in-95 duration-200 transition-colors"
                                    style={{ borderColor: `${slot.color}50` }}
                                >
                                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: slot.color }} />
                                    <select
                                        value={slot.preset}
                                        onChange={e => updatePeriodSlot(slot.id, { preset: e.target.value as DatePreset })}
                                        className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
                                    >
                                        {Object.entries(PRESET_LABELS).map(([k, v]) => (
                                            <option key={k} value={k} className="dark:bg-slate-800">{v}</option>
                                        ))}
                                    </select>
                                    {slot.preset === 'custom' && (
                                        <div className="flex items-center gap-1 ml-1">
                                            <input
                                                type="date"
                                                value={slot.startDate}
                                                onChange={e => updatePeriodSlot(slot.id, { startDate: e.target.value })}
                                                className="text-[10px] text-slate-600 dark:text-slate-300 bg-transparent outline-none w-24"
                                            />
                                            <span className="text-slate-300 dark:text-slate-600 text-[10px]">—</span>
                                            <input
                                                type="date"
                                                value={slot.endDate}
                                                onChange={e => updatePeriodSlot(slot.id, { endDate: e.target.value })}
                                                className="text-[10px] text-slate-600 dark:text-slate-300 bg-transparent outline-none w-24"
                                            />
                                        </div>
                                    )}
                                    {periodSlots.length > 1 && (
                                        <button
                                            onClick={() => removePeriodSlot(slot.id)}
                                            className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 rounded-full transition-colors"
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Bottom Row: Date filter (for single & compare-sample modes) + Refresh */}
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 transition-colors">
                    {compareMode !== 'compare-period' && (
                        <div className="flex items-center gap-2">
                            <div className="relative group flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shadow-sm transition-colors">
                                <Calendar size={14} className="text-slate-400 dark:text-slate-500" />
                                <select
                                    value={datePreset}
                                    onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                                    className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                                >
                                    <option value="today" className="dark:bg-slate-800">Hari Ini</option>
                                    <option value="yesterday" className="dark:bg-slate-800">Kemarin</option>
                                    <option value="3days" className="dark:bg-slate-800">3 Hari Terakhir</option>
                                    <option value="7days" className="dark:bg-slate-800">7 Hari Terakhir</option>
                                    <option value="month" className="dark:bg-slate-800">30 Hari Terakhir</option>
                                    <option value="custom" className="dark:bg-slate-800">Custom Range</option>
                                </select>
                            </div>

                            {datePreset === 'custom' && (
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
                    )}

                    <button onClick={fetchData} disabled={dataLoading} className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-100 dark:border-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all shadow-sm">
                        <RefreshCw size={16} className={dataLoading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* ── Charts + Statistics ────────────────────────────────────── */}
            <div className="flex-1 overflow-auto pb-8">
                {selectedSampleIds.length === 0 ? (
                    <div className="h-64 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 gap-2">
                        <Layers size={48} className="opacity-20" />
                        <span>Pilih sampel untuk melihat Coating Behavior</span>
                    </div>
                ) : (
                    <div className="flex flex-col gap-6">
                        {/* Charts Grid */}
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                            {/* Coating Behavior Chart */}
                            <div className="qc-analytics-surface bg-white/40 dark:bg-slate-800/40 p-4 rounded-2xl border border-white/60 dark:border-slate-700/60 shadow-sm transition-colors">
                                <Chart option={coatingChartOption} height={450} loading={dataLoading} />
                            </div>

                            {/* Liquid Phase Chart */}
                            <div className="qc-analytics-surface bg-white/40 dark:bg-slate-800/40 p-4 rounded-2xl border border-white/60 dark:border-slate-700/60 shadow-sm transition-colors">
                                <Chart option={lpChartOption} height={450} loading={dataLoading} />
                            </div>
                        </div>

                        {/* Summary Statistics */}
                        {statsPerSeries.some(s => s.count > 0) && (
                            <div className="qc-analytics-surface bg-white/40 dark:bg-slate-800/40 p-4 rounded-2xl border border-white/60 dark:border-slate-700/60 shadow-sm transition-colors">
                                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3 transition-colors">
                                    Ringkasan Statistik
                                </h3>
                                <div className="overflow-x-auto">
                                    <table className="qc-analytics-table w-full text-xs">
                                        <thead>
                                            <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700 transition-colors">
                                                <th className="pb-2 pr-4 font-semibold">Series</th>
                                                <th className="pb-2 pr-4 font-semibold text-right">Data Points</th>
                                                <th className="pb-2 pr-4 font-semibold text-right">Avg SM</th>
                                                <th className="pb-2 pr-4 font-semibold text-right">Avg AM</th>
                                                <th className="pb-2 pr-4 font-semibold text-right">Avg LP</th>
                                                <th className="pb-2 pr-4 font-semibold text-right">In Normal Zone</th>
                                                <th className="pb-2 font-semibold text-right">% Normal</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {statsPerSeries.filter(s => s.count > 0).map(s => (
                                                <tr key={s.key} className="border-b border-slate-50 dark:border-slate-800 last:border-0 transition-colors">
                                                    <td className="py-2 pr-4">
                                                        <div className="flex items-center gap-2">
                                                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                                                            <span className="font-medium text-slate-700 dark:text-slate-200">{s.label}</span>
                                                        </div>
                                                    </td>
                                                    <td className="py-2 pr-4 text-right text-slate-600 dark:text-slate-300">{s.count}</td>
                                                    <td className="py-2 pr-4 text-right font-mono text-slate-600 dark:text-slate-300">{s.avgSm.toFixed(3)}</td>
                                                    <td className="py-2 pr-4 text-right font-mono text-slate-600 dark:text-slate-300">{s.avgAm.toFixed(3)}</td>
                                                    <td className="py-2 pr-4 text-right font-mono text-slate-600 dark:text-slate-300">{s.avgLp.toFixed(2)}%</td>
                                                    <td className="py-2 pr-4 text-right text-slate-600 dark:text-slate-300">{s.inZone} / {s.count}</td>
                                                    <td className="py-2 text-right">
                                                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${s.pctInZone >= 80
                                                                ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                                                                : s.pctInZone >= 50
                                                                    ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                                                                    : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                                                            }`}>
                                                            {s.pctInZone.toFixed(1)}%
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
