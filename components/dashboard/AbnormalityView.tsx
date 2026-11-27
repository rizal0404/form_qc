import React, { useState, useEffect } from 'react';
import { AbnormalityDataTable as NotesTable } from '../reports/AbnormalityDataTable';
import { StartStopTable as SSTable } from '../reports/StartStopTable';
import { ControlSampleValidation as CSTable } from '../reports/ControlSampleValidation';
import { AbnormalityPareto as ParetoChart } from '../AbnormalityPareto';
import { AbnormalitySpiderChart as SpiderChart } from '../AbnormalitySpiderChart';
import { SpiderConfigModal } from '../configuration/SpiderConfigModal';
import { AbnormalityManagementModal } from '../configuration/AbnormalityManagementModal';
import { AbnormalityDownloadModal } from './AbnormalityDownloadModal';

import { api } from '../../services/apiProvider';
import {
    NoteAbnormality,
    StartStopData,
    ControlSampleValidation as ICtrlValidation,
    SpiderChartData,
    ParetoDataPoint,
    AbnormalityFilter
} from '../../types/abnormality';
import { Plant, ProductionUnit as Unit, SampleDefinition } from '../../types';
import { RefreshCcw, Settings, AlertCircle, Search, Database, Download } from 'lucide-react';
import { usePermissions } from '../../services/permissions';
import { useAuthStore } from '../../stores/authStore';

export const AbnormalityView: React.FC = () => {
    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);

    // Filter State
    const [dateRange, setDateRange] = useState({
        startDate: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // Yesterday
        endDate: new Date().toISOString().split('T')[0]
    });
    const [selectedPlant, setSelectedPlant] = useState<string>('');
    const [selectedUnit, setSelectedUnit] = useState<string>('');
    const [selectedSample, setSelectedSample] = useState<string>('');

    // Master Data State
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<Unit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);

    // Data State
    const [loading, setLoading] = useState(false);
    const [dataFetched, setDataFetched] = useState(false);
    const [notesData, setNotesData] = useState<NoteAbnormality[]>([]);
    const [startStopData, setStartStopData] = useState<StartStopData[]>([]);
    const [controlData, setControlData] = useState<ICtrlValidation[]>([]);
    const [spiderData, setSpiderData] = useState<SpiderChartData | null>(null);
    const [paretoData, setParetoData] = useState<ParetoDataPoint[]>([]);

    // Modal State
    const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
    const [isAbnormalityModalOpen, setIsAbnormalityModalOpen] = useState(false);
    const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);

    // Check if all required filters are filled
    const isFilterComplete = selectedPlant && selectedUnit && selectedSample;

    // Initial Load - only master data (plants)
    useEffect(() => {
        loadMasterData();
    }, []);

    const loadMasterData = async () => {
        try {
            const plantsData = await api.plants.getAll();
            const accessiblePlants = plantsData.filter(plant => permissions.canAccessScope('plants', plant.id));
            setPlants(accessiblePlants);
            // Do NOT auto-select plant
        } catch (error) {
            console.error('Error loading master data:', error);
        }
    };

    // Cascading dropdowns - only fetch options, don't trigger data fetch
    useEffect(() => {
        if (!selectedPlant) {
            setUnits([]);
            setSelectedUnit('');
            return;
        }
        api.units.getByPlant(selectedPlant).then(data => {
            const accessibleUnits = data.filter(u => permissions.canAccessScope('units', u.id));
            setUnits(accessibleUnits);
        });
        setSelectedUnit('');
        setDataFetched(false);
    }, [selectedPlant]);

    useEffect(() => {
        if (!selectedUnit) {
            setSamples([]);
            setSelectedSample('');
            return;
        }
        // Fetch samples directly by unit (skip sub-unit)
        api.samples.getByUnit(selectedUnit).then(setSamples);
        setSelectedSample('');
        setDataFetched(false);
    }, [selectedUnit]);

    useEffect(() => {
        // When sample changes, mark data as not fetched
        setDataFetched(false);
    }, [selectedSample]);

    const fetchData = async () => {
        if (!isFilterComplete) {
            alert('Silakan lengkapi semua filter terlebih dahulu (Plant, Unit, Sub-Unit, dan Sample).');
            return;
        }

        setLoading(true);
        setDataFetched(false);
        try {
            // Format dates with proper time and timezone (UTC+08 / Asia/Makassar)
            const dateFromFormatted = `${dateRange.startDate}T00:00:00+08:00`;
            const dateToFormatted = `${dateRange.endDate}T23:59:59+08:00`;

            const filter: AbnormalityFilter = {
                plantId: selectedPlant,
                unitId: selectedUnit,
                sampleId: selectedSample,
                dateFrom: dateFromFormatted,
                dateTo: dateToFormatted
            };

            // 1. Fetch Notes
            const notes = await api.abnormality.getNotesAbnormalities(filter);
            setNotesData(notes);

            // 2. Fetch Start-Stop Data for selected unit
            let ssDataList: StartStopData[] = [];
            const ss = await api.abnormality.getStartStopData('unit', selectedUnit, filter.dateFrom, filter.dateTo);
            ssDataList.push(ss);
            setStartStopData(ssDataList);

            // 3. Fetch Control Validation
            const ctrl = await api.abnormality.getControlSampleValidation(filter);
            setControlData(ctrl);

            // 4. Prepare Pareto Data with dynamic abnormality categories
            const startStopCount = ssDataList.reduce((acc, curr) => acc + curr.stopCount, 0);
            const outlierCount = ctrl.reduce((acc, curr) => acc + curr.outlierCount, 0);

            // Fetch abnormality counts by kategori from abnormality_records
            const abnormalityCounts = await api.abnormality.getAbnormalityCountsByKategori(
                selectedSample,
                filter.dateFrom,
                filter.dateTo
            );

            // Define colors for different kategori (cycle through if more than available)
            const kategoriColors = ['#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6', '#f97316'];

            // Build raw Pareto data with Start-Stop, Control Outlier, and dynamic abnormality categories
            const rawPareto = [
                { category: 'Start-Stop', categoryCode: 'START_STOP', count: startStopCount, color: '#ef4444' },
                { category: 'Control Outlier', categoryCode: 'CONTROL_OUTLIER', count: outlierCount, color: '#3b82f6' },
                ...abnormalityCounts.map((item, index) => ({
                    category: item.kategori,
                    categoryCode: `ABNORM_${item.kategori.toUpperCase().replace(/\s+/g, '_')}`,
                    count: item.count,
                    color: kategoriColors[index % kategoriColors.length]
                }))
            ].filter(item => item.count > 0) // Only include categories with data
                .sort((a, b) => b.count - a.count);

            const totalCount = rawPareto.reduce((sum, item) => sum + item.count, 0);
            let cumulative = 0;
            const finalPareto = rawPareto.map(item => {
                cumulative += item.count;
                return {
                    ...item,
                    percentage: totalCount > 0 ? (item.count / totalCount) * 100 : 0,
                    cumulativePercentage: totalCount > 0 ? (cumulative / totalCount) * 100 : 0
                };
            });
            setParetoData(finalPareto);

            // 5. Prepare Spider Chart Data - use Sample as target entity
            const targetEntityId = selectedSample;
            const targetEntityType = 'sample';
            const targetEntityName = samples.find(s => s.id === selectedSample)?.name || '';

            const configs = await api.abnormality.getSpiderConfig(targetEntityType, targetEntityId);
            if (configs.length > 0) {
                const points = [];

                // Calculate number of days in the date range
                const msPerDay = 24 * 60 * 60 * 1000;
                const numDays = Math.max(1, Math.ceil((new Date(filter.dateTo).getTime() - new Date(filter.dateFrom).getTime()) / msPerDay));

                for (const cfg of configs) {
                    let val = 0;
                    let displayVal = '0';
                    let normalizedVal = 0;

                    if (cfg.parameterCode === 'START_STOP_PCT') {
                        // Actual stop hours / (target hours per day × number of days) × 100
                        val = ss.totalStopDurationHours;
                        const targetTotal = (cfg.targetPerDay || 2) * numDays; // Default 2 hours/day
                        displayVal = `${val.toFixed(1)} jam`;
                        // Score: 100 - (actual / target × 100). Lower stop = higher score
                        normalizedVal = targetTotal > 0 ? Math.max(0, 100 - (val / targetTotal) * 100) : 100;
                    }
                    else if (cfg.parameterCode === 'START_STOP_FREQ') {
                        // Actual stop count / (target per day × number of days) × 100
                        val = ss.stopCount;
                        const targetTotal = (cfg.targetPerDay || 1) * numDays; // Default 1 stop/day
                        displayVal = `${val}x`;
                        normalizedVal = targetTotal > 0 ? Math.max(0, 100 - (val / targetTotal) * 100) : 100;
                    }
                    else if (cfg.parameterCode === 'OUTLIER_PCT') {
                        const totalRecs = ctrl.reduce((sum, c) => sum + c.totalRecords, 0);
                        const totalOut = ctrl.reduce((sum, c) => sum + c.outlierCount, 0);
                        val = totalRecs > 0 ? (totalOut / totalRecs) * 100 : 0;
                        displayVal = `${val.toFixed(2)}%`;
                        // Lower outlier = higher score
                        const maxOutlier = cfg.targetValue || 5; // Default max 5%
                        normalizedVal = Math.max(0, 100 - (val / maxOutlier) * 100);
                    }
                    else if (cfg.parameterCode === 'QAF') {
                        // Calculate QAF using quality targets
                        const qafParams = cfg.qualityParameters || [];
                        if (qafParams.length > 0) {
                            const qafResult = await api.abnormality.calculateQAF(
                                selectedSample,
                                qafParams,
                                filter.dateFrom,
                                filter.dateTo
                            );
                            val = qafResult.qaf;
                            displayVal = `${val.toFixed(1)}%`;
                            // Higher QAF = better. Score = (actual / minTarget) × 100, capped at 100
                            const minQaf = cfg.minQaf || 90; // Default min 90%
                            // If QAF >= minQaf, score = 100. If QAF = 0, score = 0
                            normalizedVal = (val / minQaf) * 100;
                        } else {
                            displayVal = 'N/A';
                            normalizedVal = 0;
                        }
                    }
                    else if (cfg.parameterCode === 'STDDEV') {
                        // Calculate StdDev for selected parameters
                        const stddevParams = cfg.qualityParameters || [];
                        if (stddevParams.length > 0) {
                            const stddevResult = await api.abnormality.calculateStdDev(
                                selectedSample,
                                stddevParams,
                                filter.dateFrom,
                                filter.dateTo
                            );
                            val = stddevResult.avgStdDev;
                            displayVal = val.toFixed(3);
                            // Lower StdDev = better. 
                            // Formula: Skor = min(100, 100 × (1 - (StdDev_actual - StdDev_max) / StdDev_max))
                            // - actual <= max: score = 100
                            // - actual > max: score decreases linearly
                            // - actual = 2*max: score = 0
                            const maxStdDev = cfg.maxStddev || 2; // Default max 2
                            normalizedVal = Math.min(100, Math.max(0, 100 * (1 - (val - maxStdDev) / maxStdDev)));
                        } else {
                            displayVal = 'N/A';
                            normalizedVal = 0;
                        }
                    }
                    else {
                        displayVal = 'N/A';
                        normalizedVal = 0;
                    }

                    // Clamp to 0-100
                    normalizedVal = Math.max(0, Math.min(100, normalizedVal));

                    points.push({
                        axis: cfg.parameterName,
                        value: val,
                        normalizedValue: normalizedVal,
                        displayValue: displayVal,
                        target: cfg.targetValue
                    });
                }

                setSpiderData({
                    entityId: targetEntityId,
                    entityName: targetEntityName,
                    dataPoints: points
                });
            } else {
                setSpiderData({
                    entityId: targetEntityId,
                    entityName: targetEntityName,
                    dataPoints: []
                });
            }

            setDataFetched(true);
        } catch (error) {
            console.error('Error fetching abnormality data:', error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="qc-analytics-abnormality p-6 space-y-6">
            {/* Filter Bar */}
            <div className="qc-analytics-filters bg-white dark:bg-slate-900 p-4 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-wrap gap-4 items-end">
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Start Date</label>
                    <input
                        type="date"
                        value={dateRange.startDate}
                        onChange={e => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                        className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                    />
                </div>
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">End Date</label>
                    <input
                        type="date"
                        value={dateRange.endDate}
                        onChange={e => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                        className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                    />
                </div>

                <div className="w-px h-10 bg-slate-200 dark:bg-slate-700 mx-2 hidden md:block"></div>

                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Plant <span className="text-red-500">*</span></label>
                    <select
                        value={selectedPlant}
                        onChange={e => setSelectedPlant(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm min-w-[140px]"
                    >
                        <option value="">-- Pilih Plant --</option>
                        {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Unit <span className="text-red-500">*</span></label>
                    <select
                        value={selectedUnit}
                        onChange={e => setSelectedUnit(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm min-w-[140px]"
                        disabled={!selectedPlant}
                    >
                        <option value="">-- Pilih Unit --</option>
                        {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Sampel <span className="text-red-500">*</span></label>
                    <select
                        value={selectedSample}
                        onChange={e => setSelectedSample(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm min-w-[140px]"
                        disabled={!selectedUnit}
                    >
                        <option value="">-- Pilih Sampel --</option>
                        {samples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                </div>

                <div className="ml-auto flex gap-1.5">
                    <button
                        onClick={() => setIsDownloadModalOpen(true)}
                        className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white transition-all shadow-md shadow-emerald-600/10"
                        title="Unduh Laporan Excel Data Abnormalitas"
                    >
                        <Download size={14} />
                        Download
                    </button>
                    <button
                        onClick={() => setIsAbnormalityModalOpen(true)}
                        className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-bold text-xs bg-amber-500 hover:bg-amber-600 text-white transition-all"
                        title="Kelola Master Data Abnormalitas"
                    >
                        <Database size={14} />
                        Master Data
                    </button>
                    <button
                        onClick={fetchData}
                        disabled={!isFilterComplete || loading}
                        className={`qc-analytics-primary flex items-center gap-1.5 px-2.5 py-2 rounded-lg font-bold text-xs transition-all shadow-lg ${isFilterComplete
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
                            : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed shadow-none'
                            }`}
                        title={isFilterComplete ? 'Fetch Data' : 'Lengkapi semua filter terlebih dahulu'}
                    >
                        {loading ? (
                            <RefreshCcw size={14} className="animate-spin" />
                        ) : (
                            <Search size={14} />
                        )}
                        Tampilkan Data
                    </button>
                </div>
            </div>

            {/* Content Area */}
            {!dataFetched ? (
                <div className="qc-analytics-empty bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex flex-col items-center justify-center text-center min-h-[400px]">
                    <AlertCircle size={48} className="text-slate-300 dark:text-slate-600 mb-4" />
                    <h3 className="text-lg font-bold text-slate-500 dark:text-slate-400 mb-2">
                        Pilih Filter untuk Menampilkan Data
                    </h3>
                    <p className="text-sm text-slate-400 dark:text-slate-500 max-w-md">
                        Silakan lengkapi semua filter (Plant, Unit, Sub-Unit, dan Sampel) kemudian klik tombol "Tampilkan Data" untuk melihat analisis abnormalitas.
                    </p>
                </div>
            ) : (
                <>
                    {/* Dashboard Row */}
                    <div className="qc-analytics-chart-grid grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <ParetoChart data={paretoData} loading={loading} />
                        <SpiderChart
                            data={spiderData!}
                            loading={loading}
                            onEditConfig={() => setIsConfigModalOpen(true)}
                        />
                    </div>

                    {/* Details Section */}
                    <div className="space-y-6">
                        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <Settings size={22} className="text-slate-400" />
                            Data Detail
                        </h2>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                            <SSTable data={startStopData} loading={loading} />
                            <CSTable data={controlData} loading={loading} />
                        </div>

                        <NotesTable data={notesData} loading={loading} />
                    </div>
                </>
            )}

            {/* Configuration Modal */}
            {spiderData && (
                <SpiderConfigModal
                    isOpen={isConfigModalOpen}
                    onClose={() => setIsConfigModalOpen(false)}
                    entityType="sample"
                    entityId={spiderData.entityId}
                    entityName={spiderData.entityName}
                    sampleId={selectedSample}
                    onSave={fetchData}
                />
            )}

            {/* Abnormality Management Modal */}
            <AbnormalityManagementModal
                isOpen={isAbnormalityModalOpen}
                onClose={() => setIsAbnormalityModalOpen(false)}
            />

            {/* Abnormality Download Modal */}
            <AbnormalityDownloadModal
                isOpen={isDownloadModalOpen}
                onClose={() => setIsDownloadModalOpen(false)}
                defaultStartDate={dateRange.startDate}
                defaultEndDate={dateRange.endDate}
                defaultPlant={selectedPlant}
                defaultUnit={selectedUnit}
                defaultSample={selectedSample}
            />
        </div>
    );
};
