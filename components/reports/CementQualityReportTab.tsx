import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, RefreshCw, FileDown, Factory, AlertCircle, TestTube, Settings } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { SampleDefinition, AnalysisParameter, UserProfile } from '../../types';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { CementReportConfigModal } from './CementReportConfigModal';

import { FeederConfigItem } from '../../services/api/cementReportConfig';

interface CementReportConfig {
    hiddenParamCodes: string[];
    moistureSampleIds: string[];
    feederConfig?: FeederConfigItem[];
}

interface Props {
    userProfile: UserProfile | null;
}

export const CementQualityReportTab: React.FC<Props> = ({ userProfile }) => {
    // Admin-only access check for configuration
    const isAdmin = userProfile?.role === 'admin';
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filter State
    const [viewMode, setViewMode] = useState<'hourly' | 'daily'>('hourly');
    const [showAllHourlyData, setShowAllHourlyData] = useState(false);
    const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]); // YYYY-MM-DD
    const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7)); // YYYY-MM
    const [activeSampleId, setActiveSampleId] = useState<string>('');

    // Data State
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [allSamples, setAllSamples] = useState<SampleDefinition[]>([]); // For moisture picker
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [allParameters, setAllParameters] = useState<AnalysisParameter[]>([]); // New: Fetch all for modal
    const [records, setRecords] = useState<any[]>([]); // Stores either 24 hourly rows or N daily rows

    // Moisture/Feeder Data State
    const [moistureRecords, setMoistureRecords] = useState<Record<string, any[]>>({}); // sampleId -> rows (hourly or daily)

    // Config State
    const [configModalOpen, setConfigModalOpen] = useState(false);
    const [config, setConfig] = useState<CementReportConfig>({
        hiddenParamCodes: [],
        moistureSampleIds: [],
        feederConfig: []
    });

    // Timezone 
    const TIMEZONE = 'Asia/Makassar';
    const isMonthlyHourlyView = viewMode === 'hourly' && showAllHourlyData;

    const getReportDateParts = (dateInput: string | Date) => {
        const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: TIMEZONE,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(date);

        const mappedParts = parts.reduce<Record<string, string>>((acc, part) => {
            if (part.type !== 'literal') {
                acc[part.type] = part.value;
            }
            return acc;
        }, {});

        return {
            year: Number(mappedParts.year),
            month: Number(mappedParts.month),
            day: Number(mappedParts.day),
            hour: Number(mappedParts.hour)
        };
    };

    const formatShortDateLabel = (year: number, month: number, day: number) => {
        return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).slice(-2)}`;
    };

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
                const cementSamples = allSamplesData.filter(s => {
                    if (s.is_active === false) return false;

                    // STRICT FILTER: Only Category "Cement" or "Semen"
                    const catMatch = s.category?.toLowerCase() === 'cement' || s.category?.toLowerCase() === 'semen';

                    return catMatch;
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
                const dbConfig = await api.cementReportConfig.getConfig(activeSampleId);
                if (dbConfig) {
                    setConfig({
                        hiddenParamCodes: dbConfig.hidden_param_codes || [],
                        moistureSampleIds: dbConfig.moisture_sample_ids || [],
                        feederConfig: dbConfig.feeder_config || []
                    });
                } else {
                    setConfig({ hiddenParamCodes: [], moistureSampleIds: [], feederConfig: [] });
                }
            } catch (e) {
                console.error("Error loading config:", e);
                setConfig({ hiddenParamCodes: [], moistureSampleIds: [], feederConfig: [] });
            }
        };

        loadConfig();
    }, [activeSampleId]);

    // Save Config helper
    const saveConfig = async (newConfig: CementReportConfig) => {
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
        const fetchAllParams = async () => {
            const all = await api.parameters.getAll();
            setAllParameters(all);
        };
        fetchAllParams();
    }, []);

    useEffect(() => {
        if (!activeSampleId) return;
        const sampleParams = allParameters
            .filter(p => p.sample_definition_id === activeSampleId)
            .sort((a, b) => a.order_index - b.order_index);
        setParameters(sampleParams);
    }, [activeSampleId, allParameters]);

    // Fetch Data
    useEffect(() => {
        if (!activeSampleId) return;
        if (viewMode === 'hourly' && !selectedDate) return;
        if (viewMode === 'daily' && !selectedMonth) return;

        // Debounce slightly or just run
        fetchReportData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeSampleId, selectedDate, selectedMonth, viewMode, showAllHourlyData, JSON.stringify(config.feederConfig)]);


    const processHourlyData = (data: any[]) => {
        const hourlyMap: Record<string, any> = {};

        data.forEach(record => {
            const timeStr = record.scheduled_time || record.id;
            try {
                const { hour } = getReportDateParts(timeStr);
                const hourKey = hour;
                hourlyMap[hourKey] = record;
            } catch (e) {
                console.warn(`Invalid date format for record ${record.id}`);
            }
        });

        return Array.from({ length: 24 }, (_, i) => hourlyMap[i] || null);
    };

    const processMonthlyHourlyData = (data: any[], year: number, month: number) => {
        const daysInMonth = new Date(year, month, 0).getDate();
        const hourlyMap: Record<string, any> = {};

        data.forEach(record => {
            const timeStr = record.scheduled_time || record.id;
            try {
                const recordParts = getReportDateParts(timeStr);
                if (recordParts.year !== year || recordParts.month !== month) return;
                hourlyMap[`${recordParts.day}-${recordParts.hour}`] = record;
            } catch (e) {
                console.warn(`Invalid date format for record ${record.id}`);
            }
        });

        return Array.from({ length: daysInMonth * 24 }, (_, index) => {
            const day = Math.floor(index / 24) + 1;
            const hour = index % 24;
            return hourlyMap[`${day}-${hour}`] || null;
        });
    };

    const processDailyData = (data: any[], year: number, month: number) => {
        // month is 1-indexed for the 'lastDay' calculation standard in JS: new Date(y, m, 0) -> last day of prev month.
        // We pass 'month' as 1-12. So new Date(year, month, 0) gives last day of 'month'.
        const lastDay = new Date(year, month, 0).getDate();

        // CHANGED: Added counts per parameter to handle missing/excluded values correctly
        const dailyMap: Record<number, {
            sums: Record<string, number>,
            counts: Record<string, number>,
            productionSums: Record<string, number>,
            productionCounts: Record<string, number>
        }> = {};

        data.forEach(record => {
            try {
                // Get Date in Timezone
                // Note: records are in UTC usually.
                const dateObj = new Date(record.scheduled_time);
                // We need date in Report Timezone
                const dateStr = dateObj.toLocaleDateString('en-US', {
                    day: 'numeric',
                    timeZone: TIMEZONE
                });
                const day = parseInt(dateStr);

                if (!dailyMap[day]) {
                    dailyMap[day] = { sums: {}, counts: {}, productionSums: {}, productionCounts: {} };
                }
                const entry = dailyMap[day];

                // Sum Values (Only if > 0)
                if (record.values) {
                    Object.entries(record.values).forEach(([key, val]) => {
                        if (typeof val === 'number' && val > 0) { // STRICT > 0
                            entry.sums[key] = (entry.sums[key] || 0) + val;
                            entry.counts[key] = (entry.counts[key] || 0) + 1;
                        }
                    });
                }
                if (record.production_values) {
                    Object.entries(record.production_values).forEach(([key, val]) => {
                        if (typeof val === 'number' && val > 0) { // STRICT > 0
                            entry.productionSums[key] = (entry.productionSums[key] || 0) + val;
                            entry.productionCounts[key] = (entry.productionCounts[key] || 0) + 1;
                        }
                    });
                }
            } catch (e) { /* ignore */ }
        });

        const dailyRows = [];
        for (let d = 1; d <= lastDay; d++) {
            const dayData = dailyMap[d];
            // Check if we have any data (counts imply existence)
            const hasData = dayData && (Object.keys(dayData.sums).length > 0 || Object.keys(dayData.productionSums).length > 0);

            if (hasData) {
                const avgValues: Record<string, number> = {};
                Object.entries(dayData.sums).forEach(([key, sum]) => {
                    const count = dayData.counts[key] || 0;
                    if (count > 0) {
                        avgValues[key] = sum / count;
                    }
                });
                const avgProdValues: Record<string, number> = {};
                Object.entries(dayData.productionSums).forEach(([key, sum]) => {
                    const count = dayData.productionCounts[key] || 0;
                    if (count > 0) {
                        avgProdValues[key] = sum / count;
                    }
                });

                dailyRows.push({
                    displayLabel: d, // 1, 2, 3...
                    values: avgValues,
                    production_values: avgProdValues,
                    isAggregated: true
                });
            } else {
                dailyRows.push(null);
            }
        }
        return dailyRows;
    }

    const fetchReportData = async () => {
        if (!activeSampleId) return;

        try {
            setLoading(true);
            setError(null);

            let startDateTime: Date;
            let endDateTime: Date;
            let targetYear = 0;
            let targetMonth = 0; // 1-12

            if (viewMode === 'hourly') {
                if (isMonthlyHourlyView) {
                    const [y, m] = selectedDate.split('-').map(Number);
                    targetYear = y;
                    targetMonth = m;
                    startDateTime = new Date(y, m - 1, 1, 0, 0, 0);
                    endDateTime = new Date(y, m, 0, 23, 59, 59);
                } else {
                    startDateTime = new Date(`${selectedDate}T00:00:00`);
                    endDateTime = new Date(`${selectedDate}T23:59:59`);
                }
            } else {
                // Daily
                const [y, m] = selectedMonth.split('-').map(Number);
                targetYear = y;
                targetMonth = m;
                // Start of month: 1st day 00:00
                // Note: JS Date month is 0-indexed
                startDateTime = new Date(y, m - 1, 1, 0, 0, 0);
                // End of month: Last day 23:59
                endDateTime = new Date(y, m, 0, 23, 59, 59);
            }

            // 1. Fetch Main Sample Data
            // Note: getRawByDateRange handles hot/cold storage
            const data = await api.records.getRawByDateRange(activeSampleId, startDateTime, endDateTime);

            if (viewMode === 'hourly') {
                setRecords(isMonthlyHourlyView ? processMonthlyHourlyData(data, targetYear, targetMonth) : processHourlyData(data));
            } else {
                setRecords(processDailyData(data, targetYear, targetMonth));
            }

            // 2. Fetch Moisture/Feeder Data
            const moistureDataMap: Record<string, any[]> = {};
            const feederSampleIds = config.feederConfig?.map(f => f.sampleId) || [];
            const uniqueFeederIds = Array.from(new Set([...feederSampleIds, ...config.moistureSampleIds]));

            await Promise.all(uniqueFeederIds.map(async (moisId) => {
                const moisData = await api.records.getRawByDateRange(moisId, startDateTime, endDateTime);
                if (viewMode === 'hourly') {
                    moistureDataMap[moisId] = isMonthlyHourlyView
                        ? processMonthlyHourlyData(moisData, targetYear, targetMonth)
                        : processHourlyData(moisData);
                } else {
                    moistureDataMap[moisId] = processDailyData(moisData, targetYear, targetMonth);
                }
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
                    const val = r.values?.[param.code] ?? r.production_values?.[param.code];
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
                } catch (e) { }

                const sheet = workbook.addWorksheet(sample.name.substring(0, 30));

                const sampleParams = await api.parameters.getAll().then(all =>
                    all.filter(p => p.sample_definition_id === sample.id)
                        .sort((a, b) => a.order_index - b.order_index)
                );

                const visibleParams = sampleParams.filter(p => !sampleConfig.hiddenParamCodes.includes(p.code));

                // Determine Date Range & Mode
                let startDateTime: Date;
                let endDateTime: Date;
                let targetYear = 0;
                let targetMonth = 0;
                let daysInLoop = 24;
                const fixedColumnCount = viewMode === 'hourly' && isMonthlyHourlyView ? 2 : 1;

                if (viewMode === 'hourly') {
                    if (isMonthlyHourlyView) {
                        const [y, m] = selectedDate.split('-').map(Number);
                        targetYear = y;
                        targetMonth = m;
                        startDateTime = new Date(y, m - 1, 1, 0, 0, 0);
                        endDateTime = new Date(y, m, 0, 23, 59, 59);
                        daysInLoop = endDateTime.getDate() * 24;
                    } else {
                        startDateTime = new Date(`${selectedDate}T00:00:00`);
                        endDateTime = new Date(`${selectedDate}T23:59:59`);
                        daysInLoop = 24;
                    }
                } else {
                    const [y, m] = selectedMonth.split('-').map(Number);
                    targetYear = y;
                    targetMonth = m;
                    startDateTime = new Date(y, m - 1, 1, 0, 0, 0);
                    endDateTime = new Date(y, m, 0, 23, 59, 59);
                    daysInLoop = endDateTime.getDate();
                }

                // Fetch & Process Data
                const rawData = await api.records.getRawByDateRange(sample.id, startDateTime, endDateTime);
                let sampleRows: any[] = [];
                if (viewMode === 'hourly') {
                    sampleRows = isMonthlyHourlyView
                        ? processMonthlyHourlyData(rawData, targetYear, targetMonth)
                        : processHourlyData(rawData);
                } else {
                    sampleRows = processDailyData(rawData, targetYear, targetMonth);
                }

                // Fetch Moisture/Feeder
                const moistureCols: { id: string, name: string, rows: any[], paramCode: string }[] = [];
                const feeders = sampleConfig.feederConfig || [];

                for (const feeder of feeders) {
                    const mSample = allSamples.find(s => s.id === feeder.sampleId);
                    if (mSample) {
                        const mData = await api.records.getRawByDateRange(feeder.sampleId, startDateTime, endDateTime);
                        let processedRows: any[] = [];
                        if (viewMode === 'hourly') {
                            processedRows = isMonthlyHourlyView
                                ? processMonthlyHourlyData(mData, targetYear, targetMonth)
                                : processHourlyData(mData);
                        } else {
                            processedRows = processDailyData(mData, targetYear, targetMonth);
                        }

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
                const totalCols = fixedColumnCount + visibleParams.length + moistureCols.length;
                sheet.mergeCells(1, 1, 1, totalCols);
                const titleCell = sheet.getCell(1, 1);
                titleCell.value = `Laporan Mutu Semen - ${sample.name} (${viewMode === 'daily' ? 'Daily Average' : 'Hourly'})`;
                titleCell.font = { ...headerFont, size: 14 };
                titleCell.alignment = { horizontal: 'center' };

                sheet.mergeCells(2, 1, 2, totalCols);
                const dateCell = sheet.getCell(2, 1);
                dateCell.value = viewMode === 'hourly'
                    ? (isMonthlyHourlyView ? `Bulan: ${String(targetMonth).padStart(2, '0')}/${targetYear}` : `Tanggal: ${selectedDate}`)
                    : `Bulan: ${selectedMonth}`;
                dateCell.font = headerFont;
                dateCell.alignment = { horizontal: 'center' };

                // Header Row
                const headerRow = sheet.getRow(4);
                if (viewMode === 'hourly' && isMonthlyHourlyView) {
                    headerRow.getCell(1).value = 'Tgl';
                    headerRow.getCell(2).value = 'Jam';
                    sheet.getColumn(1).width = 12;
                    sheet.getColumn(2).width = 10;
                } else {
                    headerRow.getCell(1).value = viewMode === 'hourly' ? 'Jam' : 'Tanggal';
                    sheet.getColumn(1).width = 10;
                }
                headerRow.getCell(1).border = borderStyle;
                headerRow.getCell(1).font = headerFont;
                headerRow.getCell(1).alignment = { horizontal: 'center' };
                if (viewMode === 'hourly' && isMonthlyHourlyView) {
                    headerRow.getCell(2).border = borderStyle;
                    headerRow.getCell(2).font = headerFont;
                    headerRow.getCell(2).alignment = { horizontal: 'center' };
                }

                let colIdx = fixedColumnCount + 1;
                visibleParams.forEach(p => {
                    const cell = headerRow.getCell(colIdx++);
                    cell.value = p.name;
                    cell.border = borderStyle;
                    cell.font = headerFont;
                    cell.alignment = { horizontal: 'center' };
                    sheet.getColumn(colIdx - 1).width = 12;
                });
                moistureCols.forEach(m => {
                    const cell = headerRow.getCell(colIdx++);
                    cell.value = m.name;
                    cell.border = borderStyle;
                    cell.font = { ...headerFont, color: { argb: 'FF0000FF' } };
                    cell.alignment = { horizontal: 'center' };
                    sheet.getColumn(colIdx - 1).width = 15;
                });

                // Data Rows
                for (let i = 0; i < daysInLoop; i++) {
                    const rIdx = 5 + i;
                    const row = sheet.getRow(rIdx);

                    // Time/Date Label
                    const dateValueCell = row.getCell(1);
                    const timeCell = row.getCell(fixedColumnCount === 2 ? 2 : 1);
                    if (viewMode === 'hourly') {
                        if (isMonthlyHourlyView) {
                            const day = Math.floor(i / 24) + 1;
                            const hour = i % 24;
                            dateValueCell.value = formatShortDateLabel(targetYear, targetMonth, day);
                            timeCell.value = `${String(hour).padStart(2, '0')}:00`;
                        } else {
                            timeCell.value = `${String(i).padStart(2, '0')}:00`;
                        }
                    } else {
                        // For daily, i=0 corresponds to Day 1
                        timeCell.value = String(i + 1); // 1, 2, 3...
                    }
                    dateValueCell.border = borderStyle;
                    dateValueCell.alignment = { horizontal: 'center' };
                    dateValueCell.font = dataFont;
                    if (fixedColumnCount === 2) {
                        timeCell.border = borderStyle;
                        timeCell.alignment = { horizontal: 'center' };
                        timeCell.font = dataFont;
                    }

                    colIdx = fixedColumnCount + 1;
                    const record = sampleRows[i];

                    // Quality
                    visibleParams.forEach(p => {
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        if (record) {
                            const val = record.values?.[p.code] ?? record.production_values?.[p.code];
                            if (typeof val === 'number') {
                                cell.value = val;
                                cell.numFmt = '0.00';
                            }
                        }
                    });

                    // Moisture
                    moistureCols.forEach(m => {
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const mRecord = m.rows[i];
                        if (mRecord && mRecord.values) {
                            const val = mRecord.values[m.paramCode];
                            if (typeof val === 'number') {
                                cell.value = val;
                                cell.numFmt = '0.00';
                            }
                        }
                    });
                }

                // Stats
                // ... (Use logic similar to render, re-calc stats from sampleRows/moistureCols)
                const statsLabels = ['Min', 'Max', 'Average', 'SD'];
                const statsKeys = ['min', 'max', 'avg', 'std'] as const;

                let fRow = 5 + daysInLoop + 1;
                statsLabels.forEach((label, sIdx) => {
                    const row = sheet.getRow(fRow + sIdx);
                    row.getCell(1).value = label;
                    row.getCell(1).border = borderStyle;
                    row.getCell(1).font = { ...headerFont, italic: true };
                    row.getCell(1).alignment = { horizontal: 'center' };
                    if (fixedColumnCount === 2) {
                        row.getCell(2).border = borderStyle;
                    }

                    colIdx = fixedColumnCount + 1;
                    visibleParams.forEach(p => {
                        const vals = sampleRows.filter(r => r).map(r => r?.values?.[p.code] ?? r?.production_values?.[p.code]).filter(v => typeof v === 'number');
                        const stats = vals.length > 0 ? calcStats(vals) : { min: null, max: null, avg: null, std: null };
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const val = stats[statsKeys[sIdx]];
                        if (val !== null) { cell.value = val; cell.numFmt = '0.00'; }
                    });

                    moistureCols.forEach(m => {
                        const vals = m.rows.filter(r => r).map(r => r?.values?.[m.paramCode]).filter(v => typeof v === 'number');
                        const stats = vals.length > 0 ? calcStats(vals) : { min: null, max: null, avg: null, std: null };
                        const cell = row.getCell(colIdx++);
                        cell.border = borderStyle;
                        cell.alignment = { horizontal: 'center' };
                        const val = stats[statsKeys[sIdx]];
                        if (val !== null) { cell.value = val; cell.numFmt = '0.00'; }
                    });
                });
            }

            const buf = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            const exportDateLabel = viewMode === 'hourly'
                ? (isMonthlyHourlyView ? selectedDate.slice(0, 7) : selectedDate)
                : selectedMonth;
            saveAs(blob, `Laporan_Mutu_Semen_${viewMode}_${exportDateLabel}.xlsx`);

        } catch (err) {
            console.error("Export failed:", err);
            setError("Gagal melakukan export Excel");
        } finally {
            setExporting(false);
        }
    };

    const tableRows = useMemo(() => {
        if (viewMode === 'hourly') {
            const [selectedYear, selectedMonthNumber, selectedDay] = selectedDate.split('-').map(Number);

            if (isMonthlyHourlyView) {
                const daysInMonth = new Date(selectedYear, selectedMonthNumber, 0).getDate();
                return Array.from({ length: daysInMonth * 24 }, (_, index) => {
                    const day = Math.floor(index / 24) + 1;
                    const hour = index % 24;

                    return {
                        key: `${selectedYear}-${selectedMonthNumber}-${day}-${hour}`,
                        rowIndex: index,
                        dateLabel: formatShortDateLabel(selectedYear, selectedMonthNumber, day),
                        timeLabel: `${String(hour).padStart(2, '0')}:00`,
                        rowData: records[index]
                    };
                });
            }

            const singleDateLabel = formatShortDateLabel(selectedYear, selectedMonthNumber, selectedDay);
            return Array.from({ length: 24 }, (_, index) => ({
                key: `${singleDateLabel}-${index}`,
                rowIndex: index,
                dateLabel: singleDateLabel,
                timeLabel: `${String(index).padStart(2, '0')}:00`,
                rowData: records[index]
            }));
        }

        return Array.from({ length: records.length || 31 }, (_, index) => ({
            key: `daily-${index + 1}`,
            rowIndex: index,
            dateLabel: '',
            timeLabel: String(index + 1),
            rowData: records[index]
        }));
    }, [records, selectedDate, showAllHourlyData, viewMode]);

    return (
        <div className="flex-1 flex flex-col min-h-0 space-y-4 w-full h-full">
            {/* Header & Controls */}
            <div className="bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-2xl border border-white/40 dark:border-slate-800/40 shadow-lg shadow-slate-200/50 dark:shadow-none p-4 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl transition-colors">
                            <TestTube size={20} className="text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 dark:text-slate-100 transition-colors">Laporan Mutu Semen</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 transition-colors">
                                {viewMode === 'hourly'
                                    ? (isMonthlyHourlyView ? 'Hourly Quality Report (Semua data bulan terpilih)' : 'Hourly Quality Report (00:00 - 23:00)')
                                    : 'Daily Average Quality Report'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        {viewMode === 'hourly' && (
                            <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm transition-colors cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={showAllHourlyData}
                                    onChange={(e) => setShowAllHourlyData(e.target.checked)}
                                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
                                />
                                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                    Tampilkan semua data
                                </span>
                            </label>
                        )}

                        {/* Toggle Mode */}
                        <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-1 mr-2 shadow-sm transition-colors">
                            <button
                                onClick={() => setViewMode('hourly')}
                                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors ${viewMode === 'hourly' ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                            >
                                Hourly
                            </button>
                            <button
                                onClick={() => setViewMode('daily')}
                                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors ${viewMode === 'daily' ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
                            >
                                Daily
                            </button>
                        </div>

                        {/* Date/Month Picker */}
                        <div className="relative group">
                            <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                <Calendar size={14} className="text-slate-400 dark:text-slate-500" />
                            </div>
                            {viewMode === 'hourly' ? (
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-emerald-500/20 outline-none hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                />
                            ) : (
                                <input
                                    type="month"
                                    value={selectedMonth}
                                    onChange={(e) => setSelectedMonth(e.target.value)}
                                    className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-emerald-500/20 outline-none hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
                                    lang="en-US"
                                />
                            )}
                        </div>

                        {isAdmin && (
                            <button
                                onClick={() => setConfigModalOpen(true)}
                                disabled={!activeSampleId}
                                className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-100 dark:hover:border-blue-900/30 transition-all shadow-sm disabled:opacity-50"
                                title="Configure Report"
                            >
                                <Settings size={16} />
                            </button>
                        )}

                        <button
                            onClick={handleExportExcel}
                            disabled={loading || exporting || samples.length === 0}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 hover:border-emerald-300 dark:hover:border-emerald-800 transition-all shadow-sm disabled:opacity-50"
                        >
                            <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                            <span className="text-xs font-medium">{exporting ? 'Exporting...' : 'Excel'}</span>
                        </button>

                        <button
                            onClick={handleRefresh}
                            disabled={loading || !activeSampleId}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:border-emerald-100 dark:hover:border-emerald-900/30 transition-all shadow-sm disabled:opacity-50"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* Sample Tabs */}
                {samples.length > 0 && (
                    <div className="flex gap-2 mt-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto transition-colors">
                        {samples.map(sample => (
                            <button
                                key={sample.id}
                                onClick={() => setActiveSampleId(sample.id)}
                                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activeSampleId === sample.id
                                    ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                                    }`}
                            >
                                {sample.name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Content */}
            <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden flex flex-col relative transition-colors">
                {error && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm">
                        <div className="p-4 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-lg flex items-center gap-2 border border-red-100 dark:border-red-900/30 transition-colors">
                            <AlertCircle size={20} />
                            <span>{error}</span>
                        </div>
                    </div>
                )}

                {loading && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm transition-colors">
                        <div className="flex flex-col items-center gap-3">
                            <RefreshCw size={32} className="text-emerald-500 dark:text-emerald-400 animate-spin" />
                            <span className="text-sm text-slate-500 dark:text-slate-400 transition-colors">Loading data...</span>
                        </div>
                    </div>
                )}

                {!loading && samples.length === 0 && (
                    <div className="flex-1 flex items-center justify-center text-slate-400 dark:text-slate-600 transition-colors">
                        No Cement samples found.
                    </div>
                )}

                <div className="overflow-auto flex-1 transition-colors">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 shadow-sm transition-colors">
                            <tr>
                                {viewMode === 'hourly' && (
                                    <th className="px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap border-r border-b border-slate-200 dark:border-slate-700 w-20 text-center transition-colors">
                                        Tgl
                                    </th>
                                )}
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap border-r border-b border-slate-200 dark:border-slate-700 w-20 text-center transition-colors">
                                    {viewMode === 'hourly' ? 'Jam' : 'Tanggal'}
                                </th>

                                {/* Visible Quality Params */}
                                {parameters.map(p => {
                                    if (config.hiddenParamCodes.includes(p.code)) return null;
                                    return (
                                        <th key={p.id} className="px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap border-r border-b border-slate-200 dark:border-slate-700 text-center min-w-[80px] transition-colors">
                                            {p.name}
                                        </th>
                                    );
                                })}

                                {/* Feeder Params */}
                                {config.feederConfig?.map(feeder => {
                                    const mSample = allSamples.find(s => s.id === feeder.sampleId);
                                    return feeder.paramCodes.map(pCode => (
                                        <th key={`${feeder.sampleId}_${pCode}`} className="px-4 py-3 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-900/20 uppercase tracking-wider whitespace-nowrap border-r border-b border-blue-100 dark:border-blue-900/30 text-center min-w-[100px] transition-colors">
                                            {mSample?.name} <span className="text-blue-400">({pCode})</span>
                                        </th>
                                    ));
                                })}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 transition-colors">
                            {tableRows.map((row) => {
                                const rowData = row.rowData;
                                return (
                                    <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                                        {viewMode === 'hourly' && (
                                            <td className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 text-center border-r border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 transition-colors">
                                                {row.dateLabel}
                                            </td>
                                        )}
                                        <td className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 text-center border-r border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 transition-colors">
                                            {row.timeLabel}
                                        </td>

                                        {/* Quality Values */}
                                        {parameters.map(p => {
                                            if (config.hiddenParamCodes.includes(p.code)) return null;
                                            const val = rowData?.values?.[p.code] ?? rowData?.production_values?.[p.code];
                                            return (
                                                <td key={p.id} className="px-4 py-2 text-xs font-mono text-slate-600 dark:text-slate-400 text-center border-r border-slate-100 dark:border-slate-800 transition-colors">
                                                    {typeof val === 'number' ? val.toFixed(2) : '-'}
                                                </td>
                                            );
                                        })}

                                        {/* Feeder Values */}
                                        {config.feederConfig?.map(feeder => {
                                            const mRow = moistureRecords[feeder.sampleId]?.[row.rowIndex];
                                            return feeder.paramCodes.map(pCode => (
                                                <td key={`${feeder.sampleId}_${pCode}`} className="px-4 py-2 text-xs font-mono text-blue-600 dark:text-blue-400 bg-blue-50/10 dark:bg-blue-900/10 text-center border-r border-blue-50 dark:border-blue-900/20 transition-colors">
                                                    {typeof mRow?.values?.[pCode] === 'number' ? mRow.values[pCode].toFixed(2) : '-'}
                                                </td>
                                            ));
                                        })}
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot className="bg-slate-900 dark:bg-black/60 border-t-2 border-slate-700 dark:border-slate-800 z-10 relative transition-colors">
                            {/* Stats Rows */}
                            {[
                                { label: 'Min', key: 'min' },
                                { label: 'Max', key: 'max' },
                                { label: 'Average', key: 'avg' },
                                { label: 'SD', key: 'std' }
                            ].map((stat) => (
                                <tr key={stat.key}>
                                    <td colSpan={viewMode === 'hourly' ? 2 : 1} className="px-4 py-2 text-xs font-bold text-emerald-400 dark:text-emerald-500 bg-slate-900 dark:bg-black/40 border-r border-slate-800 dark:border-slate-800 text-center uppercase tracking-wider transition-colors">
                                        {stat.label}
                                    </td>

                                    {/* Quality Stats */}
                                    {parameters.map(p => {
                                        if (config.hiddenParamCodes.includes(p.code)) return null;
                                        const val = statistics[p.code]?.[stat.key as 'min' | 'max' | 'avg' | 'std'];
                                        return (
                                            <td key={p.id} className="px-4 py-2 text-xs font-mono text-emerald-100 dark:text-emerald-400 bg-slate-900 dark:bg-black/20 border-r border-slate-800 dark:border-slate-800 text-center transition-colors">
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
