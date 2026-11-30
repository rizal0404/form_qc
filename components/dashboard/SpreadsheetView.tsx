import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DataEditor, {
    GridCellKind,
    getDefaultTheme,
    type EditableGridCell,
    type GridCell,
    type GridColumn,
    type Item,
    type Theme
} from '@glideapps/glide-data-grid';
import { Save, Lock, Unlock, Calendar, Clock, Filter, AlertCircle, ShieldCheck } from 'lucide-react';
import { AnalysisRecord, SampleDefinition, AnalysisParameter, ProductionUnit, SubUnit, Shift, CorrectionFactor, UserProfile } from '../../types';
import { api } from '../../services/apiProvider';
import { calculateValues } from '../../services/formulaEngine';
import { getShiftNameForTime } from '../../services/timeUtils';
import { applyCorrectionFactors, buildCorrectionMap } from '../../utils/applyCorrectionFactors';
import { isOutsideParameterBounds } from '../../utils/parameterBounds';
import { getQcWriteCategories, isQcParameterWritable, mergeQcParameterValues } from '../../utils/qcParameterWriteScope';
import { useToast } from '../Toast';
import '@glideapps/glide-data-grid/dist/index.css';
import 'react-responsive-carousel/lib/styles/carousel.min.css';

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
    headerControls?: React.ReactNode;
    userProfile?: UserProfile | null;
}

interface SpreadsheetColumnConfig {
    data: string;
    readOnly?: boolean;
    width?: number;
    className?: string;
    type?: string;
    numericFormat?: { pattern: string };
    allowInvalid?: boolean;
    validator?: (value: any, callback: any) => void;
    renderer?: (...args: any[]) => any;
}

interface CellMeta {
    col: SpreadsheetColumnConfig;
    row: any;
    rowKey: string;
    rawValue: string | number;
    displayValue: string;
    isCalc: boolean;
    isInvalid: boolean;
    isEditable: boolean;
    isTimeCol: boolean;
    isNotesCol: boolean;
    sampleId?: string;
}

export const SpreadsheetView: React.FC<Props> = ({
    units, subUnits, samples, parameters, records, shifts, getCurrentShiftName, onRecordsChange, externalSubUnitId,
    isDataEntryActive = true,
    defaultToDaily = false,
    headerControls, userProfile
}) => {
    const writeCategories = getQcWriteCategories(userProfile?.role, userProfile?.access_rules);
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
        let cancelled = false;

        const fetchAbnormalityDescs = async () => {
            const recordsWithIds = records.filter(r => r.id);
            if (recordsWithIds.length === 0) {
                setAbnormalityDescsByRecordId({});
                return;
            }

            try {
                const descMap = await api.abnormality.getAnalysisAbnormalityDescriptionsMap(
                    recordsWithIds.map(record => record.id)
                );

                if (!cancelled) {
                    setAbnormalityDescsByRecordId(descMap);
                }
            } catch (error) {
                console.error('Failed to fetch abnormality descriptions for spreadsheet view:', error);
                if (!cancelled) {
                    setAbnormalityDescsByRecordId({});
                }
            }
        };

        fetchAbnormalityDescs();

        return () => {
            cancelled = true;
        };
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
        const columns: SpreadsheetColumnConfig[] = [];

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
                    readOnly: isCalculated || !isQcParameterWritable(writeCategories, param),
                    width: 92,
                });
            });

            headers.push(filterSample !== 'All' ? 'Notes' : `${sample.name}\nNotes`);
            columns.push({
                data: `${sample.id}_NOTES`,
                width: 180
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
                        const correctedValues = applyCorrectionFactors(record.values, correctionMap);
                        Object.entries(correctedValues).forEach(([code, val]) => {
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

    }, [selectedSubUnit, filterShift, filterDate, samples, parameters, records, shifts, filterProductType, filterSample, defaultToDaily, abnormalityDescsByRecordId, correctionMap, writeCategories]);

    const normalizeNumericInputValue = useCallback((value: string): string => {
        const trimmedValue = value.trim();
        if (trimmedValue === '') return '';

        const compactValue = trimmedValue.replace(/\s+/g, '');
        const hasDot = compactValue.includes('.');
        const hasComma = compactValue.includes(',');

        if (hasDot && hasComma) {
            return compactValue.lastIndexOf(',') > compactValue.lastIndexOf('.')
                ? compactValue.replace(/\./g, '').replace(',', '.')
                : compactValue.replace(/,/g, '');
        }

        if (hasComma) {
            return compactValue.indexOf(',') === compactValue.lastIndexOf(',')
                ? compactValue.replace(',', '.')
                : compactValue.replace(/,/g, '');
        }

        return compactValue;
    }, []);

    const recalculateSampleEdits = useCallback((
        rowEdits: Record<string, string>,
        currentRow: Record<string, any> | undefined,
        sampleId: string
    ) => {
        const sample = samples.find(item => item.id === sampleId);
        if (!sample) return rowEdits;

        const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);
        const calculatedParams = sampleParams.filter(p => p.is_calculated && isQcParameterWritable(writeCategories, p));
        if (calculatedParams.length === 0) return rowEdits;

        const nextRowEdits = { ...rowEdits };
        const context: Record<string, number> = {};

        sampleParams.forEach(param => {
            const key = `${sample.id}_${param.code}`;
            const value = nextRowEdits[key] !== undefined ? nextRowEdits[key] : (currentRow?.[key] ?? '');
            const numericValue = typeof value === 'number'
                ? value
                : parseFloat(normalizeNumericInputValue(String(value)));

            if (!Number.isNaN(numericValue)) {
                context[param.code] = numericValue;
            }
        });

        const results = calculateValues(context, sampleParams);
        calculatedParams.forEach(param => {
            const newValue = results[param.code];
            nextRowEdits[`${sample.id}_${param.code}`] =
                newValue !== undefined && newValue !== null ? newValue.toFixed(2) : '';
        });

        return nextRowEdits;
    }, [normalizeNumericInputValue, parameters, samples, writeCategories]);

    const applyValueToRowEdits = useCallback((
        rowEdits: Record<string, string>,
        currentRow: Record<string, any> | undefined,
        fieldKey: string,
        rawValue: string,
        sampleId?: string,
        isNotesCol = false
    ) => {
        const normalizedValue = isNotesCol ? rawValue : normalizeNumericInputValue(rawValue);
        const nextRowEdits = { ...rowEdits, [fieldKey]: normalizedValue };

        if (!isNotesCol && sampleId) {
            return recalculateSampleEdits(nextRowEdits, currentRow, sampleId);
        }

        return nextRowEdits;
    }, [normalizeNumericInputValue, recalculateSampleEdits]);

    // Handle cell value change + trigger formula recalculation for the row
    const handleCellChange = useCallback((rowKey: string, fieldKey: string, rawValue: string, sampleId: string) => {
        setEditedData(prev => {
            const currentRow = gridData.find(row => row.timeObj.toISOString() === rowKey);
            const rowEdits = applyValueToRowEdits(prev[rowKey] || {}, currentRow, fieldKey, rawValue, sampleId);
            return { ...prev, [rowKey]: rowEdits };
        });
    }, [applyValueToRowEdits, gridData]);

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const activeShift = shifts.find(s => s.id === filterShift);
            const shiftName = activeShift?.name || 'Morning';

            const operations: Promise<any>[] = [];
            let savedCount = 0;
            let clearedCount = 0;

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
                                if (isOutsideParameterBounds(num, p.min_valid, p.max_valid)) {
                                    invalidCells.push(`${sample.name} - ${p.name}: ${val}`);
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
                    const trimmedNotes = typeof notes === 'string' ? notes.trim() : String(notes ?? '').trim();
                    const existingId = row[`${sample.id}_RECORD_ID`];
                    const existingStatus = row[`${sample.id}_STATUS`];
                    const existingRecord = row[`${sample.id}_EXISTING_RECORD`] as AnalysisRecord | undefined;
                    const sampleFieldPrefix = `${sample.id}_`;
                    const sampleHasEdits = Object.keys(rowEdits).some(key => key === notesKey || key.startsWith(sampleFieldPrefix));
                    const hasPersistableContent = hasValues || trimmedNotes !== '';

                    if (!existingId && !hasPersistableContent) {
                        return;
                    }

                    if (existingId && !sampleHasEdits) {
                        return;
                    }

                    if (existingId && sampleHasEdits && !hasPersistableContent) {
                        let status = 'completed';
                        if (existingStatus === 'validated') status = 'validated';
                        else if (existingStatus === 'revision') status = 'revision';

                        const clearedPayload: any = {
                            id: existingId,
                            sample_definition_id: sample.id,
                            scheduled_time: timeObj.toISOString(),
                            status,
                            shift: getShiftNameForTime(timeObj, shifts) || shiftName,
                            values: mergeQcParameterValues(writeCategories, sampleParams, existingRecord?.values, {}),
                            production_values: mergeQcParameterValues(writeCategories, sampleParams, existingRecord?.production_values, {}),
                            notes: '',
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

                        operations.push(api.records.save(clearedPayload));
                        clearedCount++;
                        return;
                    }

                    if (hasPersistableContent) {
                        let status = 'completed';
                        if (existingStatus === 'validated') status = 'validated';
                        else if (existingStatus === 'revision') status = 'revision';

                        const recordPayload: any = {
                            sample_definition_id: sample.id,
                            scheduled_time: timeObj.toISOString(),
                            status: status,
                            shift: getShiftNameForTime(timeObj, shifts) || shiftName,
                            values: mergeQcParameterValues(writeCategories, sampleParams, existingRecord?.values, values),
                            production_values: mergeQcParameterValues(writeCategories, sampleParams, existingRecord?.production_values, productionValues),
                            notes: trimmedNotes,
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
                        operations.push(api.records.save(recordPayload));
                        savedCount++;
                    }
                });
            });

            if (operations.length === 0) {
                showToast('info', 'No changes to save.');
                setIsSaving(false);
                return;
            }

            await Promise.all(operations);
            setEditedData({});
            onRecordsChange([]); // Signal parent to refetch
            setIsEditMode(false);

            if (savedCount > 0 && clearedCount > 0) {
                showToast('success', `${savedCount} records saved, ${clearedCount} records cleared.`);
            } else if (savedCount > 0) {
                showToast('success', `${savedCount} records saved successfully!`);
            } else {
                showToast('success', `${clearedCount} records cleared successfully!`);
            }

        } catch (error) {
            console.error("Save failed", error);
            showToast('error', 'Failed to save data. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    const parameterLookup = useMemo(() => {
        const lookup = new Map<string, AnalysisParameter>();
        parameters.forEach(param => {
            lookup.set(`${param.sample_definition_id}:${param.code}`, param);
        });
        return lookup;
    }, [parameters]);

    const [isDarkMode, setIsDarkMode] = useState<boolean>(() =>
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    );

    useEffect(() => {
        if (typeof document === 'undefined') return;

        const root = document.documentElement;
        const syncTheme = () => setIsDarkMode(root.classList.contains('dark'));

        syncTheme();

        const observer = new MutationObserver(syncTheme);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });

        return () => observer.disconnect();
    }, []);

    const glideTheme = useMemo<Theme>(() => {
        const base = getDefaultTheme();

        if (isDarkMode) {
            return {
                ...base,
                fontFamily: 'Inter, sans-serif',
                bgHeader: '#0f172a',
                bgHeaderHasFocus: '#111c34',
                bgHeaderHovered: '#172554',
                textHeader: '#cbd5e1',
                textHeaderSelected: '#f8fafc',
                bgCell: '#020617',
                bgCellMedium: '#0f172a',
                textDark: '#e2e8f0',
                textMedium: '#94a3b8',
                textLight: '#64748b',
                borderColor: '#1e293b',
                horizontalBorderColor: '#0f172a',
                headerBottomBorderColor: '#1e293b',
                accentColor: '#3b82f6',
                accentLight: 'rgba(59, 130, 246, 0.18)',
                linkColor: '#60a5fa'
            };
        }

        return {
            ...base,
            fontFamily: 'Inter, sans-serif',
            bgHeader: '#f8fafc',
            bgHeaderHasFocus: '#eff6ff',
            bgHeaderHovered: '#f1f5f9',
            textHeader: '#64748b',
            textHeaderSelected: '#0f172a',
            bgCell: '#ffffff',
            bgCellMedium: '#f8fafc',
            textDark: '#334155',
            textMedium: '#64748b',
            textLight: '#94a3b8',
            borderColor: '#e2e8f0',
            horizontalBorderColor: '#f1f5f9',
            headerBottomBorderColor: '#e2e8f0',
            accentColor: '#2563eb',
            accentLight: 'rgba(37, 99, 235, 0.14)',
            linkColor: '#2563eb'
        };
    }, [isDarkMode]);

    const glideColumns = useMemo<readonly GridColumn[]>(() => {
        return colConfig.map((col, index) => {
            const rawHeader = colHeaders[index] ?? col.data;
            const headerParts = rawHeader.split('\n');
            const hasGroup = headerParts.length > 1;

            return {
                id: col.data,
                title: hasGroup ? headerParts.slice(1).join(' / ') : rawHeader,
                group: hasGroup ? headerParts[0] : undefined,
                width: col.width ?? (col.data.endsWith('_NOTES') ? 180 : col.data === 'dateFormatted' ? 110 : col.data === 'time' ? 90 : 92)
            };
        });
    }, [colConfig, colHeaders]);

    const hasGroupedHeaders = useMemo(() => glideColumns.some(col => col.group !== undefined), [glideColumns]);

    const getCellMeta = useCallback((
        colIndex: number,
        rowIndex: number,
        editedRowsSource: Record<string, Record<string, string>> = editedData
    ): CellMeta | undefined => {
        const row = gridData[rowIndex];
        const col = colConfig[colIndex];

        if (!row || !col) return undefined;

        const rowKey = row.timeObj.toISOString();
        const rowEdits = editedRowsSource[rowKey] || {};
        const rawValue = rowEdits[col.data] !== undefined ? rowEdits[col.data] : (row[col.data] ?? '');
        const displayValue = rawValue === '' || rawValue === undefined || rawValue === null
            ? ''
            : typeof rawValue === 'number'
                ? rawValue.toFixed(2)
                : String(rawValue);
        const isCalc = col.readOnly === true;
        const isTimeCol = col.data === 'time' || col.data === 'dateFormatted';
        const isNotesCol = col.data.endsWith('_NOTES');
        const hasExistingData = Object.keys(row).some(key => key.endsWith('_RECORD_ID') && row[key]);
        const isRowEditable = isEditMode || !hasExistingData;
        const sampleId = col.data.includes('_') ? col.data.split('_')[0] : undefined;
        const paramCode = col.data.includes('_') ? col.data.split('_').slice(1).join('_') : undefined;
        const param = sampleId && paramCode ? parameterLookup.get(`${sampleId}:${paramCode}`) : undefined;
        const numericValue = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue));
        const isInvalid = !isNotesCol && !isTimeCol && param !== undefined && rawValue !== '' &&
            isOutsideParameterBounds(numericValue, param.min_valid, param.max_valid);

        return {
            col,
            row,
            rowKey,
            rawValue,
            displayValue,
            isCalc,
            isInvalid,
            isEditable: isRowEditable && !isCalc && !isTimeCol,
            isTimeCol,
            isNotesCol,
            sampleId
        };
    }, [colConfig, editedData, gridData, isEditMode, parameterLookup]);

    const handleGridPaste = useCallback((target: Item, values: readonly (readonly string[])[]) => {
        if (values.length === 0) return false;

        setEditedData(prev => {
            const nextEditedData = { ...prev };
            let didApplyPaste = false;
            let targetRowIndex = target[1];

            for (const sourceRowRaw of values) {
                const sourceRow = Array.from(sourceRowRaw);
                let destinationRowIndex = targetRowIndex;
                let editableTargets: CellMeta[] = [];

                while (destinationRowIndex < gridData.length) {
                    editableTargets = [];

                    for (
                        let colIndex = target[0];
                        colIndex < colConfig.length && editableTargets.length < sourceRow.length;
                        colIndex++
                    ) {
                        const meta = getCellMeta(colIndex, destinationRowIndex, nextEditedData);
                        if (meta?.isEditable) {
                            editableTargets.push(meta);
                        }
                    }

                    if (editableTargets.length > 0) break;
                    destinationRowIndex++;
                }

                if (destinationRowIndex >= gridData.length || editableTargets.length === 0) {
                    break;
                }

                const currentRow = gridData[destinationRowIndex];
                const rowKey = currentRow.timeObj.toISOString();
                let rowEdits = { ...(nextEditedData[rowKey] || {}) };

                editableTargets.slice(0, sourceRow.length).forEach((meta, index) => {
                    rowEdits = applyValueToRowEdits(
                        rowEdits,
                        currentRow,
                        meta.col.data,
                        sourceRow[index] ?? '',
                        meta.sampleId,
                        meta.isNotesCol
                    );
                });

                nextEditedData[rowKey] = rowEdits;
                didApplyPaste = true;
                targetRowIndex = destinationRowIndex + 1;
            }

            return didApplyPaste ? nextEditedData : prev;
        });

        return false;
    }, [applyValueToRowEdits, colConfig.length, getCellMeta, gridData]);

    const getCellThemeOverride = useCallback((meta: CellMeta): Partial<Theme> | undefined => {
        if (meta.isInvalid) {
            return isDarkMode
                ? { bgCell: 'rgba(127, 29, 29, 0.28)', textDark: '#fca5a5' }
                : { bgCell: '#fef2f2', textDark: '#dc2626' };
        }

        if (meta.isCalc) {
            return isDarkMode
                ? { bgCell: 'rgba(120, 53, 15, 0.22)', textDark: '#cbd5e1' }
                : { bgCell: '#fffbeb', textDark: '#64748b' };
        }

        if (meta.isTimeCol) {
            return isDarkMode
                ? { bgCell: '#0f172a', textDark: '#cbd5e1' }
                : { bgCell: '#f8fafc', textDark: '#475569' };
        }

        return undefined;
    }, [isDarkMode]);

    const getCellContent = useCallback((cell: Item): GridCell => {
        const [colIndex, rowIndex] = cell;
        const meta = getCellMeta(colIndex, rowIndex);

        if (!meta) {
            return {
                kind: GridCellKind.Loading,
                allowOverlay: false
            };
        }

        const themeOverride = getCellThemeOverride(meta);

        if (meta.isTimeCol || meta.isNotesCol) {
            return {
                kind: GridCellKind.Text,
                allowOverlay: true,
                readonly: !meta.isEditable,
                data: meta.displayValue,
                displayData: meta.displayValue || (meta.isTimeCol ? '-' : ''),
                contentAlign: meta.isTimeCol ? 'center' : 'left',
                themeOverride
            };
        }

        const numericValue = meta.rawValue === '' || meta.rawValue === undefined || meta.rawValue === null
            ? undefined
            : Number(meta.rawValue);

        return {
            kind: GridCellKind.Number,
            allowOverlay: true,
            readonly: !meta.isEditable,
            data: Number.isFinite(numericValue) ? numericValue : undefined,
            displayData: meta.displayValue,
            fixedDecimals: 2,
            allowNegative: true,
            thousandSeparator: false,
            contentAlign: 'center',
            themeOverride
        };
    }, [getCellMeta, getCellThemeOverride]);

    const handleGridCellEdited = useCallback((cell: Item, newValue: EditableGridCell) => {
        const meta = getCellMeta(cell[0], cell[1]);
        if (!meta || !meta.isEditable) return;

        if (meta.isNotesCol) {
            const nextValue =
                newValue.kind === GridCellKind.Text ||
                    newValue.kind === GridCellKind.Markdown ||
                    newValue.kind === GridCellKind.Uri
                    ? newValue.data
                    : newValue.kind === GridCellKind.Number
                        ? (newValue.data?.toString() ?? '')
                        : '';

            setEditedData(prev => ({
                ...prev,
                [meta.rowKey]: {
                    ...(prev[meta.rowKey] || {}),
                    [meta.col.data]: nextValue
                }
            }));
            return;
        }

        if (meta.sampleId === undefined) return;

        const nextNumericValue =
            newValue.kind === GridCellKind.Number
                ? (newValue.data?.toString() ?? '')
                : newValue.kind === GridCellKind.Text
                    ? newValue.data
                    : '';

        handleCellChange(meta.rowKey, meta.col.data, nextNumericValue, meta.sampleId);
    }, [getCellMeta, handleCellChange]);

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

                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
                    {headerControls}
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
                    <div className="h-[68vh] min-h-[520px]">
                        <DataEditor
                            width="100%"
                            height="100%"
                            theme={glideTheme}
                            columns={glideColumns}
                            rows={gridData.length}
                            getCellContent={getCellContent}
                            getCellsForSelection={true}
                            onCellEdited={handleGridCellEdited}
                            onPaste={handleGridPaste}
                            rowMarkers="number"
                            rowMarkerStartIndex={1}
                            rangeSelect="multi-rect"
                            columnSelect="multi"
                            rowSelect="single"
                            freezeColumns={defaultToDaily ? 2 : 1}
                            headerHeight={38}
                            groupHeaderHeight={hasGroupedHeaders ? 30 : undefined}
                            rowHeight={36}
                            smoothScrollX
                            smoothScrollY
                        />
                    </div>
                )}
            </div>
        </div>
    );
};
