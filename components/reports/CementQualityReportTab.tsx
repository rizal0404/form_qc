import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, RefreshCw, FileDown, Factory, AlertCircle, TestTube, Settings } from 'lucide-react';
import { api } from '../../services/api';
import { SampleDefinition, AnalysisParameter, AnalysisRecord } from '../../types';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { CementReportConfigModal } from './CementReportConfigModal';

import { FeederConfigItem } from '../../services/api/cementReportConfig';

interface CementReportConfig {
    hiddenParamCodes: string[];
    moistureSampleIds: string[];
    feederConfig?: FeederConfigItem[];
}

export const CementQualityReportTab: React.FC = () => {
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filter State
    const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]); // YYYY-MM-DD
    const [activeSampleId, setActiveSampleId] = useState<string>('');

    // Data State
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [allSamples, setAllSamples] = useState<SampleDefinition[]>([]); // For moisture picker
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [allParameters, setAllParameters] = useState<AnalysisParameter[]>([]); // New: Fetch all for modal
    const [records, setRecords] = useState<any[]>([]);

    // Moisture Data State
    const [moistureRecords, setMoistureRecords] = useState<Record<string, any[]>>({}); // sampleId -> hourly rows

    // Config State
    const [configModalOpen, setConfigModalOpen] = useState(false);
    const [config, setConfig] = useState<CementReportConfig>({
        hiddenParamCodes: [],
        moistureSampleIds: [],
        feederConfig: []
    });

    // Timezone 
    const TIMEZONE = 'Asia/Makassar';

    // Fetch initial metadata (Samples)
    useEffect(() => {
        const fetchMetadata = async () => {
            try {
                setLoading(true);
                const [allSamplesData, units, subUnits] = await Promise.all([
                    api.samples.getAll(),
                    api.units.getAll(),
                    api.subUnits.getAll()
                ]);

                setAllSamples(allSamplesData);

                // Filter for Cement samples.
                // Logic: 
                // 1. Name contains "Cement" or "Semen"
                // 2. Unit or SubUnit name contains "Cement", "Semen", "CM", or "Finish Mill"
                // 3. Category contains "Cement"

                const cementSamples = allSamplesData.filter(s => {
                    if (s.is_active === false) return false;

                    const nameMatch = s.name.toLowerCase().includes('semen') || s.name.toLowerCase().includes('cement');
                    const catMatch = s.category?.toLowerCase().includes('cement') || s.category?.toLowerCase().includes('semen');

                    // Check Unit/SubUnit
                    const subUnit = subUnits.find(su => su.id === s.sub_unit_id);
                    const unit = subUnit ? units.find(u => u.id === subUnit.unit_id) : null;

                    const unitMatch = unit?.name?.toLowerCase().includes('cement') ||
                        unit?.name?.toLowerCase().includes('semen') ||
                        unit?.name?.toLowerCase().includes('finish mill') ||
                        /\bcm\b/.test(unit?.name?.toLowerCase() || '') ||
                        unit?.name?.toLowerCase().includes('tube mill') ||
                        unit?.name?.toLowerCase().includes('vertical mill');

                    const subUnitMatch = subUnit?.name?.toLowerCase().includes('cement') ||
                        subUnit?.name?.toLowerCase().includes('semen');

                    return nameMatch || catMatch || unitMatch || subUnitMatch;
                });

                setSamples(cementSamples);
                if (cementSamples.length > 0) {
                    setActiveSampleId(cementSamples[0].id);
                }
            } catch (err) {
                console.error("Error fetching samples:", err);
                setError("Gagal memuat data sampel.");
            } finally {
                setLoading(false);
            }
        };
        fetchMetadata();
    }, []);

    // Load Config when active sample changes
    useEffect(() => {
        if (!activeSampleId) return;

        const loadConfig = async () => {
            try {
                // Try to get from DB first
                const dbConfig = await api.cementReportConfig.getConfig(activeSampleId);

                if (dbConfig) {
                    setConfig({
                        hiddenParamCodes: dbConfig.hidden_param_codes || [],
                        moistureSampleIds: dbConfig.moisture_sample_ids || [],
                        feederConfig: dbConfig.feeder_config || []
                    });
                } else {
                    // Fallback to defaults
                    setConfig({ hiddenParamCodes: [], moistureSampleIds: [], feederConfig: [] });
                }
            } catch (e) {
                console.error("Error loading config:", e);
                // On error, maybe fallback to local or just init empty
                setConfig({ hiddenParamCodes: [], moistureSampleIds: [], feederConfig: [] });
            }
        };

        loadConfig();
    }, [activeSampleId]);

    // Save Config helper
    const saveConfig = async (newConfig: CementReportConfig) => {
        // Optimistic update
        setConfig(newConfig);

        if (activeSampleId) {
            try {
                await api.cementReportConfig.saveConfig(activeSampleId, {
                    hidden_param_codes: newConfig.hiddenParamCodes,
                    moisture_sample_ids: newConfig.moistureSampleIds,
                    feeder_config: newConfig.feederConfig
                });
            } catch (e) {
                console.error("Failed to save config to DB", e);
            }
        }
    };

    // Fetch Parameters when active sample changes
    useEffect(() => {
        // Fetch ALL parameters once on mount
        const fetchAllParams = async () => {
            const all = await api.parameters.getAll();
            setAllParameters(all);
        };
        fetchAllParams();
    }, []);

    useEffect(() => {
        if (!activeSampleId) return;
        // Filter params for current active sample
        const sampleParams = allParameters
            .filter(p => p.sample_definition_id === activeSampleId)
            .sort((a, b) => a.order_index - b.order_index);
        setParameters(sampleParams);
    }, [activeSampleId, allParameters]);

    // Fetch Data when Date, Sample, or Config (moisture samples) changes
    useEffect(() => {
        if (!activeSampleId || !selectedDate) return;
        // Deep compare or just depend on length/content of feederConfig? 
        // stringify for simplicity
        fetchReportData();
    }, [activeSampleId, selectedDate, JSON.stringify(config.feederConfig)]);

    const processHourlyData = (data: any[]) => {
        const hourlyMap: Record<string, any> = {};

        data.forEach(record => {
            const timeStr = record.scheduled_time || record.id;
            try {
                const recordDate = new Date(timeStr);
                const hourStr = recordDate.toLocaleString('en-US', {
                    hour: 'numeric',
                    hour12: false,
                    timeZone: TIMEZONE
                });
                const hourInt = parseInt(hourStr);
                const hourKey = hourInt === 24 ? 0 : hourInt;
                hourlyMap[hourKey] = record;
            } catch (e) {
                console.warn(`Invalid date format for record ${record.id}`);
            }
        });

        return Array.from({ length: 24 }, (_, i) => hourlyMap[i] || null);
    };

    const fetchReportData = async () => {
        if (!activeSampleId) return;

        try {
            setLoading(true);
            setError(null);

            const startDateTime = new Date(`${selectedDate}T00:00:00`);
            const endDateTime = new Date(`${selectedDate}T23:59:59`);

            // 1. Fetch Main Sample Data
            const data = await api.records.getRawByDateRange(activeSampleId, startDateTime, endDateTime);
            setRecords(processHourlyData(data));

            // 2. Fetch Moisture/Feeder Data
            const moistureDataMap: Record<string, any[]> = {};
            const feederSampleIds = config.feederConfig?.map(f => f.sampleId) || [];
            // Legacy support if needed: ...config.moistureSampleIds 
            const uniqueFeederIds = Array.from(new Set([...feederSampleIds, ...config.moistureSampleIds]));

            await Promise.all(uniqueFeederIds.map(async (moisId) => {
                const moisData = await api.records.getRawByDateRange(moisId, startDateTime, endDateTime);
                moistureDataMap[moisId] = processHourlyData(moisData);
            }));

            setMoistureRecords(moistureDataMap);

        } catch (err) {
            console.error("Error fetching report data:", err);
            setError("Gagal memuat data laporan.");
        } finally {
            setLoading(false);
        }
    };

    const handleRefresh = () => {
        fetchReportData();
    };

    // Calculate Statistics
    const statistics = useMemo(() => {
        const stats: Record<string, { min: number, max: number, avg: number, std: number, count: number }> = {};

        // 1. Quality Parameters Stats
        parameters.forEach(param => {
            if (config.hiddenParamCodes.includes(param.code)) return;

            const values = records
                .filter(r => r !== null)
                .map(r => {
                    const val = r.values[param.code] ?? r.production_values?.[param.code];
                    return typeof val === 'number' ? val : null;
                })
                .filter((v): v is number => v !== null && !isNaN(v));

            if (values.length > 0) {
                stats[param.code] = calcStats(values);
            }
        });

        // 2. Feeder Stats
        config.feederConfig?.forEach(feeder => {
            const rows = moistureRecords[feeder.sampleId] || [];
            feeder.paramCodes.forEach(pCode => {
                const values = rows
                    .filter(r => r !== null)
                    .map(r => {
                        if (!r.values) return null;
                        const val = r.values[pCode];
                        return typeof val === 'number' ? val : null;
                    })
                    .filter((v): v is number => v !== null && !isNaN(v));

                if (values.length > 0) {
                    stats[`feeder_${feeder.sampleId}_${pCode}`] = calcStats(values);
                }
            });
        });

        // Legacy Moisture Stats (if any still in use)
        config.moistureSampleIds.forEach(moisId => {
            // ... (keep if needed, or assume migrated)
        });

        return stats;
    }, [records, parameters, config, moistureRecords]);

    function calcStats(values: number[]) {
        const min = Math.min(...values);
        const max = Math.max(...values);
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = sum / values.length;
        const squareDiffs = values.map(value => Math.pow(value - avg, 2));
        const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / values.length;
        const std = Math.sqrt(avgSquareDiff);
        return { min, max, avg, std, count: values.length };
    }

    const handleExportExcel = async () => {
        if (records.length === 0 && samples.length === 0) return;
        setExporting(true);

        try {
            const workbook = new ExcelJS.Workbook();

            for (const sample of samples) {
                // Load config for this sample to respect visibility & moisture columns
                // Note: User might not have open every tab, so we need to default or try loading localstorage
                // Load config for this sample
                let sampleConfig: CementReportConfig = { hiddenParamCodes: [], moistureSampleIds: [] };
                try {
                    const dbConfig = await api.cementReportConfig.getConfig(sample.id);
                    if (dbConfig) {
                        sampleConfig = {
                            hiddenParamCodes: dbConfig.hidden_param_codes || [],
                            moistureSampleIds: dbConfig.moisture_sample_ids || [],
                            feederConfig: dbConfig.feeder_config || []
                        };
                    }
                } catch (e) {
                    // ...
                }

                const sheet = workbook.addWorksheet(sample.name.substring(0, 30));

                const sampleParams = await api.parameters.getAll().then(all =>
                    all.filter(p => p.sample_definition_id === sample.id)
                        .sort((a, b) => a.order_index - b.order_index)
                );

                const visibleParams = sampleParams.filter(p => !sampleConfig.hiddenParamCodes.includes(p.code));

                // Fetch Data
                const startDateTime = new Date(`${selectedDate}T00:00:00`);
                const endDateTime = new Date(`${selectedDate}T23:59:59`);
                const rawData = await api.records.getRawByDateRange(sample.id, startDateTime, endDateTime);
                const sampleRows = processHourlyData(rawData);

                // Fetch Moisture/Feeder Data for this sample's config
                const moistureCols: { id: string, name: string, rows: any[], paramCode: string }[] = [];

                // Process feederConfig
                const feeders = sampleConfig.feederConfig || [];
                // If legacy moistureSampleIds exists AND feederConfig is empty, maybe fallback? 
                // But for now let's iterate feederConfig

                for (const feeder of feeders) {
                    const mSample = allSamples.find(s => s.id === feeder.sampleId);
                    if (mSample) {
                        const mData = await api.records.getRawByDateRange(feeder.sampleId, startDateTime, endDateTime);
                        const processedRows = processHourlyData(mData);

                        feeder.paramCodes.forEach(pCode => {
                            moistureCols.push({
                                id: feeder.sampleId,
                                name: `${mSample.name} (${pCode})`,
                                rows: processedRows,
                                paramCode: pCode
                            });
                        });
                    }
                }

                // --- Build Sheet ---
                const borderStyle: Partial<ExcelJS.Borders> = {
                    top: { style: 'thin' },
                    left: { style: 'thin' },
                    bottom: { style: 'thin' },
                    right: { style: 'thin' }
                };
                const headerFont = { bold: true, name: 'Calibri', size: 11 };
                const dataFont = { name: 'Calibri', size: 11 };

                // Titles
                const totalCols = 1 + visibleParams.length + moistureCols.length;

                sheet.mergeCells(1, 1, 1, totalCols);
                const titleCell = sheet.getCell(1, 1);
                titleCell.value = `Laporan Mutu Semen - ${sample.name}`;
                titleCell.font = { ...headerFont, size: 14 };
                titleCell.alignment = { horizontal: 'center' };

                sheet.mergeCells(2, 1, 2, totalCols);
                const dateCell = sheet.getCell(2, 1);
                dateCell.value = `Tanggal: ${selectedDate}`;
                dateCell.font = headerFont;
                dateCell.alignment = { horizontal: 'center' };

                // Header Row
                const headerRow = sheet.getRow(4);
                headerRow.getCell(1).value = 'Jam';
                headerRow.getCell(1).border = borderStyle;
                headerRow.getCell(1).font = headerFont;

                let colIdx = 2;
                // Quality Params
                visibleParams.forEach(p => {
                    const cell = headerRow.getCell(colIdx++);
                    cell.value = p.name;
                    cell.border = borderStyle;
                    cell.font = headerFont;
                    cell.alignment = { horizontal: 'center' };
                    sheet.getColumn(colIdx - 1).width = 12;
                });
                // Moisture Params
                moistureCols.forEach(m => {
                    const cell = headerRow.getCell(colIdx++);
                    cell.value = m.name; // Header
                    cell.border = borderStyle;
                    cell.font = { ...headerFont, color: { argb: 'FF0000FF' } }; // Blue hint
                    cell.alignment = { horizontal: 'center' };
                    sheet.getColumn(colIdx - 1).width = 15;
                });

                // Data Rows
                for (let h = 0; h < 24; h++) {
                    const rIdx = 5 + h;
                    const row = sheet.getRow(rIdx);

                    // Time
                    const timeCell = row.getCell(1);
                    timeCell.value = `${String(h).padStart(2, '0')}:00`;
                    timeCell.border = borderStyle;
                    timeCell.alignment = { horizontal: 'center' };

                    colIdx = 2;

                    // Quality Values
                    const record = sampleRows[h];
                    visibleParams.forEach(p => {
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        if (record) {
                            const val = record.values[p.code] ?? record.production_values?.[p.code];
                            if (typeof val === 'number') {
                                cell.value = val;
                                cell.numFmt = '0.00';
                            }
                        }
                    });

                    // Moisture Values
                    moistureCols.forEach(m => {
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const mRecord = m.rows[h];
                        if (mRecord && mRecord.values) {
                            const val = mRecord.values[m.paramCode];
                            if (typeof val === 'number') {
                                cell.value = val;
                                cell.numFmt = '0.00';
                            }
                        }
                    });
                }

                // Stats Footer
                const statsLabels = ['Min', 'Max', 'Average', 'SD'];
                const statsKeys = ['min', 'max', 'avg', 'std'] as const;

                let fRow = 29;
                statsLabels.forEach((label, sIdx) => {
                    const row = sheet.getRow(fRow + sIdx);
                    row.getCell(1).value = label;
                    row.getCell(1).border = borderStyle;
                    row.getCell(1).font = { ...headerFont, italic: true };

                    colIdx = 2;
                    // Quality Stats
                    visibleParams.forEach(p => {
                        // Calc stats on the fly since we aren't using the main state
                        const vals = sampleRows.filter(r => r).map(r => r?.values[p.code] ?? r?.production_values?.[p.code]).filter(v => typeof v === 'number');
                        const stats = vals.length > 0 ? calcStats(vals) : { min: null, max: null, avg: null, std: null };

                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const val = stats[statsKeys[sIdx]];
                        if (val !== null) {
                            cell.value = val;
                            cell.numFmt = '0.00';
                        }
                    });

                    // Moisture Stats
                    moistureCols.forEach(m => {
                        const vals = m.rows.filter(r => r).map(r => r?.values?.[m.paramCode]).filter(v => typeof v === 'number');
                        const stats = vals.length > 0 ? calcStats(vals) : { min: null, max: null, avg: null, std: null };

                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const val = stats[statsKeys[sIdx]];
                        if (val !== null) {
                            cell.value = val;
                            cell.numFmt = '0.00';
                        }
                    });
                });
            }

            const buf = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            saveAs(blob, `Laporan_Mutu_Semen_${selectedDate}.xlsx`);

        } catch (err) {
            console.error("Export failed:", err);
            setError("Gagal melakukan export Excel");
        } finally {
            setExporting(false);
        }
    };

    return (
        <div className="flex flex-col h-full space-y-4">
            {/* Header & Controls */}
            <div className="bg-white/60 backdrop-blur-sm rounded-2xl border border-white/40 shadow-lg shadow-slate-200/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-100 rounded-xl">
                            <TestTube size={20} className="text-emerald-600" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800">Laporan Mutu Semen</h3>
                            <p className="text-xs text-slate-500">Hourly Quality Report (00:00 - 23:00)</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                <Calendar size={14} className="text-slate-400" />
                            </div>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-emerald-500/20 outline-none hover:border-slate-300"
                            />
                        </div>

                        <button
                            onClick={() => setConfigModalOpen(true)}
                            disabled={!activeSampleId}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-all shadow-sm disabled:opacity-50"
                            title="Configure Report"
                        >
                            <Settings size={16} />
                        </button>

                        <button
                            onClick={handleExportExcel}
                            disabled={loading || exporting || samples.length === 0}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition-all shadow-sm disabled:opacity-50"
                        >
                            <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                            <span className="text-xs font-medium">{exporting ? 'Exporting...' : 'Excel'}</span>
                        </button>

                        <button
                            onClick={handleRefresh}
                            disabled={loading || !activeSampleId}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 transition-all shadow-sm disabled:opacity-50"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* Sample Tabs */}
                {samples.length > 0 && (
                    <div className="flex gap-2 mt-6 border-b border-slate-200 overflow-x-auto">
                        {samples.map(sample => (
                            <button
                                key={sample.id}
                                onClick={() => setActiveSampleId(sample.id)}
                                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activeSampleId === sample.id
                                    ? 'border-emerald-500 text-emerald-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                                    }`}
                            >
                                {sample.name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Content */}
            <div className="flex-1 bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden flex flex-col relative">
                {error && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/50">
                        <div className="p-4 bg-red-50 text-red-600 rounded-lg flex items-center gap-2">
                            <AlertCircle size={20} />
                            <span>{error}</span>
                        </div>
                    </div>
                )}

                {loading && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 backdrop-blur-sm">
                        <div className="flex flex-col items-center gap-3">
                            <RefreshCw size={32} className="text-emerald-500 animate-spin" />
                            <span className="text-sm text-slate-500">Loading data...</span>
                        </div>
                    </div>
                )}

                {!loading && samples.length === 0 && (
                    <div className="flex-1 flex items-center justify-center text-slate-400">
                        No Cement samples found.
                    </div>
                )}

                <div className="overflow-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-10 shadow-sm">
                            <tr>
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap border-r border-b border-slate-200 w-20 text-center">Jam</th>

                                {/* Visible Quality Params */}
                                {parameters.map(p => {
                                    if (config.hiddenParamCodes.includes(p.code)) return null;
                                    return (
                                        <th key={p.id} className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap border-r border-b border-slate-200 text-center min-w-[80px]">
                                            {p.name}
                                        </th>
                                    );
                                })}

                                {/* Feeder Params */}
                                {config.feederConfig?.map(feeder => {
                                    const mSample = allSamples.find(s => s.id === feeder.sampleId);
                                    return feeder.paramCodes.map(pCode => (
                                        <th key={`${feeder.sampleId}_${pCode}`} className="px-4 py-3 text-xs font-bold text-blue-600 bg-blue-50/50 uppercase tracking-wider whitespace-nowrap border-r border-b border-blue-100 text-center min-w-[100px]">
                                            {mSample?.name} <span className="text-blue-400">({pCode})</span>
                                        </th>
                                    ));
                                })}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {Array.from({ length: 24 }).map((_, idx) => {
                                const timeLabel = `${String(idx).padStart(2, '0')}:00`;
                                const rowData = records[idx];
                                return (
                                    <tr key={idx} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-4 py-2 text-xs font-medium text-slate-700 text-center border-r border-slate-100 bg-slate-50/50">
                                            {timeLabel}
                                        </td>

                                        {/* Quality Values */}
                                        {parameters.map(p => {
                                            if (config.hiddenParamCodes.includes(p.code)) return null;
                                            const val = rowData?.values[p.code] ?? rowData?.production_values?.[p.code];
                                            return (
                                                <td key={p.id} className="px-4 py-2 text-xs font-mono text-slate-600 text-center border-r border-slate-100">
                                                    {typeof val === 'number' ? val.toFixed(2) : '-'}
                                                </td>
                                            );
                                        })}

                                        {/* Feeder Values */}
                                        {config.feederConfig?.map(feeder => {
                                            const mRow = moistureRecords[feeder.sampleId]?.[idx];
                                            return feeder.paramCodes.map(pCode => (
                                                <td key={`${feeder.sampleId}_${pCode}`} className="px-4 py-2 text-xs font-mono text-blue-600 bg-blue-50/10 text-center border-r border-blue-50">
                                                    {typeof mRow?.values?.[pCode] === 'number' ? mRow.values[pCode].toFixed(2) : '-'}
                                                </td>
                                            ));
                                        })}
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot className="bg-slate-900 border-t-2 border-slate-700 z-10 relative">
                            {/* Stats Rows */}
                            {[
                                { label: 'Min', key: 'min' },
                                { label: 'Max', key: 'max' },
                                { label: 'Average', key: 'avg' },
                                { label: 'SD', key: 'std' }
                            ].map((stat) => (
                                <tr key={stat.key}>
                                    <td className="px-4 py-2 text-xs font-bold text-emerald-400 bg-slate-900 border-r border-slate-800 text-center uppercase tracking-wider">
                                        {stat.label}
                                    </td>

                                    {/* Quality Stats */}
                                    {parameters.map(p => {
                                        if (config.hiddenParamCodes.includes(p.code)) return null;
                                        const val = statistics[p.code]?.[stat.key as 'min' | 'max' | 'avg' | 'std'];
                                        return (
                                            <td key={p.id} className="px-4 py-2 text-xs font-mono text-emerald-100 bg-slate-900 border-r border-slate-800 text-center">
                                                {val !== undefined ? val.toFixed(2) : '-'}
                                            </td>
                                        )
                                    })}

                                    {/* Feeder Stats */}
                                    {config.feederConfig?.map(feeder => {
                                        return feeder.paramCodes.map(pCode => {
                                            const val = statistics[`feeder_${feeder.sampleId}_${pCode}`]?.[stat.key as 'min' | 'max' | 'avg' | 'std'];
                                            return (
                                                <td key={`${feeder.sampleId}_${pCode}`} className="px-4 py-2 text-xs font-mono text-blue-200 bg-slate-800 border-r border-slate-700 text-center">
                                                    {val !== undefined ? val.toFixed(2) : '-'}
                                                </td>
                                            );
                                        });
                                    })}
                                </tr>
                            ))}
                        </tfoot>
                    </table>
                </div>
            </div>

            {/* Config Modal */}
            <CementReportConfigModal
                isOpen={configModalOpen}
                onClose={() => setConfigModalOpen(false)}
                availableParams={parameters} // Params of the ACTIVE sample (for visibility)
                hiddenParamCodes={config.hiddenParamCodes}
                onToggleParam={(code) => {
                    const newHidden = config.hiddenParamCodes.includes(code)
                        ? config.hiddenParamCodes.filter(c => c !== code)
                        : [...config.hiddenParamCodes, code];
                    saveConfig({ ...config, hiddenParamCodes: newHidden });
                }}

                // Feeder Configuration
                availableFeederSamples={allSamples.filter(s => s.id !== activeSampleId)} // Exclude self
                feederConfig={config.feederConfig || []}
                onUpdateFeederConfig={(newFeederConfig) => {
                    saveConfig({ ...config, feederConfig: newFeederConfig });
                }}
                allParameters={allParameters} // Pass ALL params so modal can find params for feeder samples
            />
        </div>
    );
};
