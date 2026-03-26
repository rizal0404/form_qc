import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Save, Lock, Unlock, Calendar, Clock, Filter, AlertCircle, ShieldCheck } from 'lucide-react';
import { AnalysisRecord, SampleDefinition, AnalysisParameter, ProductionUnit, SubUnit, Shift } from '../../types';
import { api } from '../../services/apiProvider';
import { calculateValues } from '../../services/formulaEngine';
import { getShiftNameForTime } from '../../services/timeUtils';
import { useToast } from '../Toast';

interface Props {
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    shifts: Shift[];
    getCurrentShiftName: () => string;
    onRecordsChange: (updatedRecords: AnalysisRecord[]) => void;
    externalSubUnitId?: string; // New prop
    isDataEntryActive?: boolean;
    defaultToDaily?: boolean; // NEW: For composite/daily samples
}

export const SpreadsheetView: React.FC<Props> = ({
    units, subUnits, samples, parameters, records, shifts, getCurrentShiftName, onRecordsChange, externalSubUnitId,
    isDataEntryActive = true,
    defaultToDaily = false
}) => {
    // gridData stored as mutable ref for inline editing to avoid full re-renders
    const [editedData, setEditedData] = useState<Record<string, Record<string, string>>>({});

    // Helper function to get local YYYY-MM-DD string (avoids UTC timezone shift)
    const getLocalDateStr = (date: Date): string => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    // Helper function to get local YYYY-MM string
    const getLocalMonthStr = (date: Date): string => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        return `${year}-${month}`;
    };

    const [filterDate, setFilterDate] = useState<string>(() => {
        const now = new Date();
        return defaultToDaily ? getLocalMonthStr(now) : getLocalDateStr(now);
    });
    const [filterShift, setFilterShift] = useState<string>('');
    const [selectedSubUnit, setSelectedSubUnit] = useState<string>('');
    const [filterProductType, setFilterProductType] = useState<string>('All');
    const [filterSample, setFilterSample] = useState<string>('All');
    const [isEditMode, setIsEditMode] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // State for abnormality descriptions keyed by record ID
    const [abnormalityDescsByRecordId, setAbnormalityDescsByRecordId] = useState<Record<string, string>>({});

    // Strict Mode State
    const [isStrictMode, setIsStrictMode] = useState<boolean>(() => {
        const stored = localStorage.getItem('spreadsheet_strict_mode');
        return stored !== null ? stored === 'true' : true;
    });

    useEffect(() => {
        localStorage.setItem('spreadsheet_strict_mode', isStrictMode.toString());
    }, [isStrictMode]);

    // Toast notifications
    const { showToast } = useToast();

    // Initialize default shift
    useEffect(() => {
        if (shifts.length > 0 && !filterShift) {
            const current = getCurrentShiftName();
            const match = shifts.find(s => s.name === current) || shifts[0];
            setFilterShift(match.id);
        }
    }, [shifts]);

    // Sync with external selection (Sidebar)
    useEffect(() => {
        if (externalSubUnitId) {
            setSelectedSubUnit(externalSubUnitId);
            setFilterProductType('All'); // Reset filter on unit change
            setFilterSample('All');      // Reset sample filter
        }
    }, [externalSubUnitId]);

    // Initial SubUnit Selection (Fallback if no external selection)
    useEffect(() => {
        if (subUnits.length > 0 && !selectedSubUnit) {
            // If external provided, it would be handled above.
            // If not (e.g. init), pick first valid
            const validSubUnit = subUnits.find(su => samples.some(s => s.sub_unit_id === su.id));
            if (validSubUnit) setSelectedSubUnit(validSubUnit.id);
        }
    }, [subUnits, samples]);

    // Fetch abnormality descriptions for all records
    useEffect(() => {
        const fetchAbnormalityDescs = async () => {
            const recordsWithIds = records.filter(r => r.id);
            if (recordsWithIds.length === 0) {
                setAbnormalityDescsByRecordId({});
                return;
            }

            const descMap: Record<string, string> = {};

            // Fetch abnormalities for each record
            await Promise.all(
                recordsWithIds.map(async (record) => {
                    try {
                        const abnormalities = await api.abnormality.getAnalysisAbnormalities(record.id);
                        if (abnormalities.length > 0) {
                            // Combine all abnormal_desc values, separated by '; '
                            const descs = abnormalities
                                .map(a => a.abnormality?.abnormal_desc)
                                .filter(Boolean)
                                .join('; ');
                            if (descs) {
                                descMap[record.id] = descs;
                            }
                        }
                    } catch (error) {
                        console.error(`Failed to fetch abnormalities for record ${record.id}:`, error);
                    }
                })
            );

            setAbnormalityDescsByRecordId(descMap);
        };

        fetchAbnormalityDescs();
    }, [records]);

    // Force exit edit mode if data entry is disabled
    useEffect(() => {
        if (!isDataEntryActive) {
            setIsEditMode(false);
        }
    }, [isDataEntryActive]);


    // Determine if we should show Product Type Filter & Available Samples
    const { showProductFilter, availableProductTypes, availableSamples } = useMemo(() => {
        if (!selectedSubUnit) return { showProductFilter: false, availableProductTypes: [], availableSamples: [] };

        let relevantSamples = samples.filter(s => s.sub_unit_id === selectedSubUnit && s.is_active !== false);
        const cementSamples = relevantSamples.filter(s => s.category?.toLowerCase() === 'cement');

        const showProductFilter = cementSamples.length > 0;
        let availableProductTypes: string[] = [];

        if (showProductFilter) {
            const types = Array.from(new Set(cementSamples.map(s => s.product_type).filter(Boolean))) as string[];
            availableProductTypes = ['All', ...types.sort()];
        }

        // Available Samples for Dropdown (dependent on product filter)
        if (filterProductType !== 'All') {
            relevantSamples = relevantSamples.filter(s => s.product_type === filterProductType);
        }

        return {
            showProductFilter,
            availableProductTypes,
            availableSamples: relevantSamples
        };

    }, [selectedSubUnit, samples, filterProductType]); // Re-calc samples when product type changes


    // Generate dataset for the grid
    const { gridData, colHeaders, colConfig, rowMetadata } = useMemo(() => {
        if (!selectedSubUnit) return { gridData: [], colHeaders: [], colConfig: [], rowMetadata: [] };

        // For shift-based (hourly) mode, require shift selection
        if (!defaultToDaily && !filterShift) return { gridData: [], colHeaders: [], colConfig: [], rowMetadata: [] };

        // 1. Get Samples based on SubUnit, Product Type, AND Sample Filter
        let subunitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnit && s.is_active !== false);

        if (filterProductType !== 'All') {
            subunitSamples = subunitSamples.filter(s => s.product_type === filterProductType);
        }

        if (filterSample !== 'All') {
            subunitSamples = subunitSamples.filter(s => s.id === filterSample);
        }

        if (subunitSamples.length === 0) return { gridData: [], colHeaders: [], colConfig: [], rowMetadata: [] };

        // 2. Generate Time Slots
        const slots: Date[] = [];

        if (defaultToDaily) {
            // DAILY MODE: Slots for every day in the selected month
            // filterDate is expected to be "YYYY-MM"
            const [year, month] = filterDate.split('-').map(Number);
            const daysInMonth = new Date(year, month, 0).getDate();

            for (let d = 1; d <= daysInMonth; d++) {
                slots.push(new Date(year, month - 1, d, 0, 0, 0));
            }
        } else {
            // HOURLY MODE: Shift-based slots
            const activeShift = shifts.find(s => s.id === filterShift);
            if (!activeShift || !activeShift.start_time || !activeShift.end_time) {
                return { gridData: [], colHeaders: [], colConfig: [], rowMetadata: [] };
            }

            const interval = subunitSamples[0]?.schedule_interval_hours || 1;
            const startTimeStr = subunitSamples[0]?.schedule_start_time || '00:00';
            const [schedStartH] = startTimeStr.split(':').map(Number);

            const [startH, startM] = activeShift.start_time.split(':').map(Number);
            const [endH, endM] = activeShift.end_time.split(':').map(Number);

            const shiftStart = new Date(filterDate);
            shiftStart.setHours(startH, startM, 0, 0);

            const shiftEnd = new Date(filterDate);
            if (endH < startH || (endH === startH && endM < startM)) {
                shiftEnd.setDate(shiftEnd.getDate() + 1);
            }
            shiftEnd.setHours(endH, endM, 0, 0);

            let currentSlot = new Date(shiftStart);
            const targetRemainder = schedStartH % interval;
            let slotHour = currentSlot.getHours();

            while (slotHour % interval !== targetRemainder) {
                slotHour++;
            }

            if (slotHour < startH) {
                while (slotHour < startH) {
                    slotHour += interval;
                }
            }

            currentSlot.setHours(slotHour, 0, 0, 0);

            while (currentSlot.getTime() < shiftEnd.getTime()) {
                slots.push(new Date(currentSlot));
                currentSlot.setHours(currentSlot.getHours() + interval);
            }
        }

        // 3. Build Columns Configuration
        // 3. Build Columns Configuration
        const headers = defaultToDaily ? ['Date', 'Time'] : ['Time'];
        const columns: any[] = [];

        if (defaultToDaily) {
            columns.push({
                data: 'dateFormatted',
                readOnly: true,
                width: 100,
                className: 'htCenter htMiddle font-bold bg-slate-50 dark:bg-slate-900'
            });
        }

        columns.push({
            data: 'time',
            readOnly: true,
            width: 80,
            className: 'htCenter htMiddle font-bold bg-slate-50 dark:bg-slate-900'
        });

        interface GridRow {
            time: string;
            timeObj: Date;
            [key: string]: any;
        }

        const rows: GridRow[] = slots.map(slot => ({
            dateFormatted: slot.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }),
            time: slot.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }),
            timeObj: slot,
        }));

        subunitSamples.forEach(sample => {
            const sampleParams = parameters
                .filter(p => p.sample_definition_id === sample.id)
                .filter(p => p.is_visible_in_spreadsheet !== false) // Hide parameters with visibility set to false
                .sort((a, b) =>
                    (a.spreadsheetview_order ?? a.order_index) -
                    (b.spreadsheetview_order ?? b.order_index)
                );

            sampleParams.forEach(param => {
                // Simplified Header Logic:
                // If a specific sample is filtered, just show Param Name.
                // Otherwise, show Sample + Param Name to avoid ambiguity.
                const headerName = filterSample !== 'All' ? param.name : `${sample.name}\n${param.name}`;
                headers.push(headerName);

                const isCalculated = param.is_calculated;

                columns.push({
                    data: `${sample.id}_${param.code}`,
                    type: 'numeric',
                    numericFormat: { pattern: '0.00' },
                    allowInvalid: true,
                    readOnly: isCalculated, // Read-only if calculated
                    className: isCalculated ? 'htCenter htMiddle font-bold bg-amber-50 dark:bg-amber-900/20 text-slate-600 dark:text-slate-400' : undefined,
                    validator: (value: any, callback: any) => {
                        if (value === null || value === '' || value === undefined) {
                            callback(true);
                            return;
                        }
                        const num = parseFloat(value);
                        if (isNaN(num)) {
                            callback(false);
                            return;
                        }
                        const minOk = param.min_valid === undefined || num >= param.min_valid;
                        const maxOk = param.max_valid === undefined || num <= param.max_valid;
                        callback(minOk && maxOk);
                    },
                    renderer: function (instance: any, td: any, row: any, col: any, prop: any, value: any, cellProperties: any) {
                        textRenderer.apply(this, arguments as any);

                        if (value !== null && value !== undefined && value !== '') {
                            const num = parseFloat(value);
                            if (!isNaN(num)) {
                                const minOk = param.min_valid === undefined || num >= param.min_valid;
                                const maxOk = param.max_valid === undefined || num <= param.max_valid;
                                if (!minOk || !maxOk) {
                                    td.style.color = 'red';
                                    td.style.fontWeight = 'bold';
                                    td.style.backgroundColor = '#FEF2F2';
                                    if (document.documentElement.classList.contains('dark')) {
                                        td.style.backgroundColor = '#450a0a';
                                        td.style.color = '#f87171';
                                    }
                                } else if (isCalculated) {
                                    td.style.backgroundColor = '#FFFBEB';
                                    td.style.color = '#475569';
                                    if (document.documentElement.classList.contains('dark')) {
                                        td.style.backgroundColor = 'rgba(120, 53, 15, 0.2)';
                                        td.style.color = '#94a3b8';
                                    }
                                }
                            }
                        } else if (isCalculated) {
                            td.style.backgroundColor = '#FFFBEB';
                            if (document.documentElement.classList.contains('dark')) {
                                td.style.backgroundColor = 'rgba(120, 53, 15, 0.2)';
                            }
                        }
                        return td;
                    }
                });
            });

            headers.push(filterSample !== 'All' ? 'Notes' : `${sample.name}\nNotes`);
            columns.push({
                data: `${sample.id}_NOTES`,
                width: 150
            });
        });

        rows.forEach(row => {
            subunitSamples.forEach(sample => {
                let record: AnalysisRecord | undefined;

                if (defaultToDaily) {
                    // DAILY MODE: Match by sample and date (using local date from row)
                    record = records.find(r => {
                        if (r.sample_definition_id !== sample.id) return false;
                        const rDateStr = getLocalDateStr(new Date(r.scheduled_time));
                        const rowDateStr = getLocalDateStr(row.timeObj);
                        return rDateStr === rowDateStr;
                    });
                } else {
                    // HOURLY MODE: Match by sample and time window (10 min tolerance)
                    record = records.find(r => {
                        return r.sample_definition_id === sample.id &&
                            Math.abs(new Date(r.scheduled_time).getTime() - row.timeObj.getTime()) < 10 * 60 * 1000;
                    });
                }

                if (record) {
                    if (record.values) {
                        Object.entries(record.values).forEach(([code, val]) => {
                            row[`${sample.id}_${code}`] = val;
                        });
                    }
                    if (record.production_values) {
                        Object.entries(record.production_values).forEach(([code, val]) => {
                            row[`${sample.id}_${code}`] = val;
                        });
                    }
                    // Display abnormality descriptions in Notes column (prioritize over legacy notes)
                    const abnormalityDesc = abnormalityDescsByRecordId[record.id];
                    if (abnormalityDesc) {
                        row[`${sample.id}_NOTES`] = abnormalityDesc;
                    } else if (record.notes) {
                        row[`${sample.id}_NOTES`] = record.notes;
                    }
                    row[`${sample.id}_RECORD_ID`] = record.id;
                    row[`${sample.id}_STATUS`] = record.status;
                    // Store full record reference for field preservation during save
                    row[`${sample.id}_EXISTING_RECORD`] = record;
                }
            });
        });

        return { gridData: rows, colHeaders: headers, colConfig: columns, rowMetadata: slots };

    }, [selectedSubUnit, filterShift, filterDate, samples, parameters, records, shifts, filterProductType, filterSample, defaultToDaily, abnormalityDescsByRecordId]);

    // Handle cell value change + trigger formula recalculation for the row
    const handleCellChange = useCallback((rowKey: string, fieldKey: string, rawValue: string, sampleId: string) => {
        setEditedData(prev => {
            const rowEdits = { ...(prev[rowKey] || {}), [fieldKey]: rawValue };

            // Recalculate in the same sample
            let subunitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnit && s.is_active !== false);
            if (filterProductType !== 'All') subunitSamples = subunitSamples.filter(s => s.product_type === filterProductType);
            if (filterSample !== 'All') subunitSamples = subunitSamples.filter(s => s.id === filterSample);

            const sample = subunitSamples.find(s => s.id === sampleId);
            if (sample) {
                const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);
                const calculatedParams = sampleParams.filter(p => p.is_calculated);
                if (calculatedParams.length > 0) {
                    const context: Record<string, number> = {};
                    sampleParams.forEach(p => {
                        const val = rowEdits[`${sample.id}_${p.code}`] ?? '';
                        const num = parseFloat(val);
                        if (!isNaN(num)) context[p.code] = num;
                    });
                    const results = calculateValues(context, sampleParams);
                    calculatedParams.forEach(p => {
                        const newVal = results[p.code];
                        rowEdits[`${sample.id}_${p.code}`] = newVal !== undefined && newVal !== null ? newVal.toFixed(2) : '';
                    });
                }
            }

            return { ...prev, [rowKey]: rowEdits };
        });
    }, [samples, parameters, selectedSubUnit, filterProductType, filterSample]);

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const activeShift = shifts.find(s => s.id === filterShift);
            const shiftName = activeShift?.name || 'Morning';

            const updates: Promise<any>[] = [];

            // Identical strict filtering for saving to ensure consistency
            let subunitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnit && s.is_active !== false);
            if (filterProductType !== 'All') subunitSamples = subunitSamples.filter(s => s.product_type === filterProductType);
            if (filterSample !== 'All') subunitSamples = subunitSamples.filter(s => s.id === filterSample);

            // Strict Mode Validation Check
            if (isStrictMode) {
                const invalidCells: string[] = [];
                gridData.forEach((row: any) => {
                    const rowEdits = editedData[row.timeObj.toISOString()] || {};
                    subunitSamples.forEach(sample => {
                        const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);
                        sampleParams.forEach(p => {
                            const key = `${sample.id}_${p.code}`;
                            const val = rowEdits[key] ?? row[key];
                            if (val !== undefined && val !== null && val !== '') {
                                const num = parseFloat(val);
                                if (!isNaN(num)) {
                                    if ((p.min_valid !== undefined && num < p.min_valid) ||
                                        (p.max_valid !== undefined && num > p.max_valid)) {
                                        invalidCells.push(`${sample.name} - ${p.name}: ${val}`);
                                    }
                                }
                            }
                        });
                    });
                });

                if (invalidCells.length > 0) {
                    const displayedErrors = invalidCells.slice(0, 5);
                    const moreCount = invalidCells.length - 5;
                    const errorMsg = `Strict Mode: Found ${invalidCells.length} invalid values:\n${displayedErrors.join('\n')}${moreCount > 0 ? `\n...and ${moreCount} more` : ''}`;
                    showToast('error', 'Validation failed. Please correct red cells.');
                    alert(errorMsg);
                    setIsSaving(false);
                    return;
                }
            }

            // Iterate rows and samples to extract data
            gridData.forEach((row: any) => {
                const rowEdits = editedData[row.timeObj.toISOString()] || {};
                const timeObj = row.timeObj as Date;

                subunitSamples.forEach(sample => {
                    const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);

                    // Collect values — merge original row data with user edits
                    const values: Record<string, number> = {};
                    const productionValues: Record<string, number> = {};
                    let hasValues = false;

                    sampleParams.forEach(p => {
                        const key = `${sample.id}_${p.code}`;
                        const val = rowEdits[key] !== undefined ? rowEdits[key] : row[key];
                        if (val !== undefined && val !== null && val !== '') {
                            const parsedVal = parseFloat(val);
                            if (!isNaN(parsedVal)) {
                                if (p.parameter_type === 'production_input' || p.parameter_type === 'production_calculated') {
                                    productionValues[p.code] = parsedVal;
                                } else {
                                    values[p.code] = parsedVal;
                                }
                                hasValues = true;
                            }
                        }
                    });

                    const notesKey = `${sample.id}_NOTES`;
                    const notes = rowEdits[notesKey] ?? row[notesKey] ?? '';
                    const existingId = row[`${sample.id}_RECORD_ID`];
                    const existingStatus = row[`${sample.id}_STATUS`];
                    const existingRecord = row[`${sample.id}_EXISTING_RECORD`] as AnalysisRecord | undefined;

                    if (hasValues || (existingId && (hasValues || notes))) {
                        let status = 'completed';
                        if (existingStatus === 'validated') status = 'validated';
                        else if (existingStatus === 'revision') status = 'revision';

                        const recordPayload: any = {
                            sample_definition_id: sample.id,
                            scheduled_time: timeObj.toISOString(),
                            status: status,
                            shift: getShiftNameForTime(timeObj, shifts) || shiftName,
                            values: values,
                            production_values: productionValues,
                            notes: notes,
                            collected_time: new Date().toISOString(),
                            ...(existingRecord && {
                                direction_values: existingRecord.direction_values,
                                operator: existingRecord.operator,
                                entered_by: existingRecord.entered_by,
                                validated_by: existingRecord.validated_by,
                                validation_status: existingRecord.validation_status,
                                validation_notes: existingRecord.validation_notes,
                                validated_at: existingRecord.validated_at
                            })
                        };

                        if (existingId) recordPayload.id = existingId;
                        updates.push(api.records.save(recordPayload));
                    }
                });
            });

            await Promise.all(updates);
            setEditedData({});
            onRecordsChange([]); // Signal parent to refetch
            setIsEditMode(false);
            showToast('success', `${updates.length} records saved successfully!`);

        } catch (error) {
            console.error("Save failed", error);
            showToast('error', 'Failed to save data. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="space-y-4 animate-fade-in-up">
            {/* Toolbar */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 flex flex-col md:flex-row gap-4 items-center justify-between sticky top-0 z-20 transition-colors">
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">

                    {/* Date/Shift Filter */}
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors">
                        <Calendar size={16} className="text-slate-400 dark:text-slate-500" />
                        <input
                            type={defaultToDaily ? "month" : "date"}
                            value={filterDate}
                            onChange={(e) => setFilterDate(e.target.value)}
                            className="bg-transparent text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none"
                        />
                    </div>
                    {/* Shift Filter - Only show for hourly mode, not daily */}
                    {!defaultToDaily && (
                        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors">
                            <Clock size={16} className="text-slate-400 dark:text-slate-500" />
                            <select
                                value={filterShift}
                                onChange={(e) => setFilterShift(e.target.value)}
                                className="bg-transparent text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer min-w-[100px]"
                            >
                                {shifts.map(s => <option key={s.id} value={s.id} className="dark:bg-slate-800">{s.name} Shift</option>)}
                            </select>
                        </div>
                    )}

                    {/* Product Type Filter (Conditional) */}
                    {showProductFilter && (
                        <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-900/30 animate-fade-in transition-colors">
                            <Filter size={16} className="text-amber-500" />
                            <select
                                value={filterProductType}
                                onChange={(e) => setFilterProductType(e.target.value)}
                                className="bg-transparent text-sm font-bold text-amber-800 dark:text-amber-300 outline-none cursor-pointer min-w-[80px]"
                            >
                                {availableProductTypes.map(type => (
                                    <option key={type} value={type} className="dark:bg-slate-800">{type}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* SubUnit Selector */}
                    <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-2 hidden sm:block" />
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">Unit:</span>
                        <select
                            value={selectedSubUnit}
                            onChange={(e) => setSelectedSubUnit(e.target.value)}
                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-bold rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors"
                        >
                            {subUnits.map(su => (
                                <option key={su.id} value={su.id} className="dark:bg-slate-800">{su.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Sample Name Filter */}
                    <div className="flex items-center gap-2 ml-2">
                        <select
                            value={filterSample}
                            onChange={(e) => setFilterSample(e.target.value)}
                            className={`bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-bold rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500/20 transition-colors ${availableSamples.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                            disabled={availableSamples.length === 0}
                        >
                            <option value="All" className="dark:bg-slate-800">All Samples</option>
                            {availableSamples.map(sample => (
                                <option key={sample.id} value={sample.id} className="dark:bg-slate-800">{sample.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Strict Mode Toggle */}
                    <button
                        onClick={() => setIsStrictMode(!isStrictMode)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all ${isStrictMode
                            ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-900/30 text-blue-700 dark:text-blue-400'
                            : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                            }`}
                        title={isStrictMode ? "Strict Mode: Prevents saving out-of-range values" : "Warning Mode: Allows saving out-of-range values"}
                    >
                        <ShieldCheck size={16} className={isStrictMode ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'} />
                        <span className="text-xs font-bold uppercase hidden xl:inline">{isStrictMode ? 'Strict' : 'Warning'}</span>
                        <div className={`w-8 h-4 rounded-full relative transition-colors ${isStrictMode ? 'bg-blue-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                            <div className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform ${isStrictMode ? 'translate-x-4' : 'translate-x-0'}`} />
                        </div>
                    </button>

                </div>

                <div className="flex items-center gap-3">
                    {!isDataEntryActive ? (
                        <div className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-xl font-semibold border border-red-200 cursor-not-allowed items-center">
                            <Lock size={16} />
                            <span>Data Entry Disabled</span>
                        </div>
                    ) : (
                        !isEditMode ? (
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    className="flex items-center gap-2 px-5 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-xl font-bold shadow-md hover:bg-blue-700 dark:hover:bg-blue-600 hover:shadow-lg transition-all disabled:opacity-70 disabled:cursor-wait"
                                >
                                    <Save size={16} />
                                    <span>{isSaving ? 'Saving...' : 'Save Data'}</span>
                                </button>
                                <button
                                    onClick={() => setIsEditMode(true)}
                                    className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl font-semibold hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                                >
                                    <Lock size={16} />
                                    <span>Read Only</span>
                                </button>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-amber-500 animate-pulse mr-2 flex items-center gap-1">
                                    <Unlock size={12} /> Editing Mode
                                </span>
                                <button
                                    onClick={() => setIsEditMode(false)}
                                    className="px-4 py-2 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    className="flex items-center gap-2 px-6 py-2 bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-900 rounded-xl font-bold shadow-lg hover:shadow-xl hover:scale-105 transition-all disabled:opacity-70 disabled:cursor-wait"
                                >
                                    <Save size={18} />
                                    <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                                </button>
                            </div>
                        )
                    )}
                </div>
            </div>

            {/* Spreadsheet Grid */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden relative transition-colors">
                {gridData.length === 0 ? (
                    <div className="p-12 text-center text-slate-400 dark:text-slate-500">
                        <AlertCircle size={48} className="mx-auto mb-4 opacity-50" />
                        <p>No data available for the selected configuration.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-xs">
                            <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
                                <tr>
                                    <th className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-r border-slate-200 dark:border-slate-700 w-6">#</th>
                                    {colHeaders.map((header, i) => (
                                        <th key={i} className="px-2 py-2 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-r border-slate-200 dark:border-slate-700 min-w-[80px] whitespace-pre-line">
                                            {header}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {gridData.map((row: any, rowIdx: number) => {
                                    const rowKey = row.timeObj.toISOString();
                                    const rowEdits = editedData[rowKey] || {};
                                    const hasExistingData = Object.keys(row).some(k => k.endsWith('_RECORD_ID') && row[k]);
                                    const isRowEditable = isEditMode || !hasExistingData;

                                    return (
                                        <tr key={rowIdx} className={`${rowIdx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-800/30'} hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors`}>
                                            <td className="px-2 py-1.5 text-center text-slate-400 dark:text-slate-600 border-r border-slate-100 dark:border-slate-800 font-mono">{rowIdx + 1}</td>
                                            {colConfig.map((col: any, colIdx: number) => {
                                                const isCalc = col.readOnly === true;
                                                const rawVal = rowEdits[col.data] !== undefined ? rowEdits[col.data] : (row[col.data] ?? '');
                                                const numVal = typeof rawVal === 'number' ? rawVal : parseFloat(rawVal);

                                                // Determine cell validity color
                                                const paramCode = col.data?.split('_').slice(1).join('_');
                                                const sampleId = col.data?.split('_')[0];
                                                const param = parameters.find(p => p.sample_definition_id === sampleId && p.code === paramCode);
                                                const isInvalid = param && !isNaN(numVal) && rawVal !== '' &&
                                                    ((param.min_valid !== undefined && numVal < param.min_valid) ||
                                                        (param.max_valid !== undefined && numVal > param.max_valid));

                                                const cellBg = isCalc
                                                    ? 'bg-amber-50 dark:bg-amber-900/15'
                                                    : isInvalid
                                                        ? 'bg-red-50 dark:bg-red-900/20'
                                                        : '';
                                                const cellText = isCalc
                                                    ? 'text-slate-500 dark:text-slate-400'
                                                    : isInvalid
                                                        ? 'text-red-600 dark:text-red-400 font-bold'
                                                        : 'text-slate-700 dark:text-slate-200';

                                                const isEditable = isRowEditable && !isCalc && col.data !== 'time' && col.data !== 'dateFormatted';
                                                const isTimeCol = col.data === 'time' || col.data === 'dateFormatted';

                                                return (
                                                    <td key={colIdx} className={`border-r border-slate-100 dark:border-slate-800 ${cellBg} transition-colors`}>
                                                        {isTimeCol ? (
                                                            <span className="block px-2 py-1.5 font-mono font-bold text-slate-600 dark:text-slate-300 text-center">{rawVal || '-'}</span>
                                                        ) : isEditable ? (
                                                            <input
                                                                type="number"
                                                                step="any"
                                                                value={rawVal}
                                                                onChange={e => handleCellChange(rowKey, col.data, e.target.value, sampleId)}
                                                                className={`w-full min-w-[72px] px-2 py-1.5 bg-transparent outline-none text-center font-mono ${cellText} placeholder-slate-300 focus:bg-blue-50 dark:focus:bg-blue-900/20 transition-colors`}
                                                                placeholder="-"
                                                            />
                                                        ) : col.data?.endsWith('_NOTES') && isRowEditable ? (
                                                            <input
                                                                type="text"
                                                                value={rowEdits[col.data] ?? (row[col.data] ?? '')}
                                                                onChange={e => setEditedData(prev => ({ ...prev, [rowKey]: { ...(prev[rowKey] || {}), [col.data]: e.target.value } }))}
                                                                className="w-full min-w-[120px] px-2 py-1.5 bg-transparent outline-none text-slate-600 dark:text-slate-300 focus:bg-blue-50 dark:focus:bg-blue-900/20 transition-colors"
                                                                placeholder="notes..."
                                                            />
                                                        ) : (
                                                            <span className={`block px-2 py-1.5 text-center font-mono ${cellText}`}>
                                                                {rawVal !== '' && rawVal !== undefined && rawVal !== null ? (typeof rawVal === 'number' ? rawVal.toFixed(2) : rawVal) : <span className="text-slate-200 dark:text-slate-700">-</span>}
                                                            </span>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};
