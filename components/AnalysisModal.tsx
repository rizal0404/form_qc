
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Save, Activity, CheckCircle2, Clock, FlaskConical, AlertCircle, BarChart3, Lock, ShieldCheck, FileEdit, AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { AnalysisRecord, AnalysisParameter, SampleDefinition, Shift, Operator, UserRole, AccessRules, ParameterCategory, DirectionValues, SiloDestination, DustDestination } from '../types';
import { AbnormalityRecord, AnalysisAbnormality } from '../types/abnormality';
import { calculateValues } from '../services/formulaEngine';
import { api } from '../services/api';
import { getShiftForTime, getShiftNameForTime } from '../services/timeUtils';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    record: AnalysisRecord | null;
    sampleDef: SampleDefinition | null;
    parameters: AnalysisParameter[];
    onSave: (record: AnalysisRecord) => void;
    defaultOperator?: string;
    defaultShift?: string;
    onSessionUpdate?: (operator: string, shift: string) => void;
    // RBAC Props
    userRole?: UserRole;
    userFullName?: string;
    userId?: string;
    // ABAC Props for category filtering
    userAccessRules?: AccessRules;
    onNavigate?: (direction: 'up' | 'down' | 'left' | 'right') => void;
}

// Updated ChemicalInput to handle Refs and Events
interface ChemicalInputProps {
    label: string;
    value: string | number;
    onChange: (val: string) => void;
    onKeyDown: (e: React.KeyboardEvent) => void;
    onPaste: (e: React.ClipboardEvent) => void;
    placeholder?: string;
    min?: number;
    max?: number;
    disabled?: boolean;
}

const ChemicalInput = React.forwardRef<HTMLInputElement, ChemicalInputProps>(
    ({ label, value, onChange, onKeyDown, onPaste, placeholder, min, max, disabled }, ref) => {

        // For validation visual cues only
        const numVal = parseFloat(value as string);
        const isInvalid = (min !== undefined && !isNaN(numVal) && numVal < min) || (max !== undefined && !isNaN(numVal) && numVal > max);

        return (
            <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center px-1">
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider transition-colors">{label}</label>
                    {isInvalid && <span className="text-[9px] text-red-500 font-bold bg-red-50 dark:bg-red-900/30 px-1.5 py-0.5 rounded transition-colors">Range: {min}-{max}</span>}
                </div>
                <div className="relative group">
                    <input
                        ref={ref}
                        type="text"
                        inputMode="decimal"
                        disabled={disabled}
                        value={value}
                        onChange={(e) => onChange(e.target.value)}
                        onKeyDown={onKeyDown}
                        onPaste={onPaste}
                        onFocus={(e) => e.target.select()}
                        placeholder={placeholder || "..."}
                        className={`w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold rounded-xl px-4 py-3 text-sm
            focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all duration-200
            placeholder:text-slate-300 dark:placeholder:text-slate-600 disabled:bg-slate-50 dark:disabled:bg-slate-900/50 disabled:text-slate-400 dark:disabled:text-slate-600
            ${isInvalid ? 'border-red-300 dark:border-red-900/50 text-red-600 dark:text-red-400 bg-red-50/50 dark:bg-red-900/10 focus:ring-red-200' : 'text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'}
            `}
                    />
                </div>
            </div>
        );
    });

interface ResultCardProps {
    label: string;
    value: any;
    unit?: string;
    min?: number;
    max?: number;
}

const ResultCard: React.FC<ResultCardProps> = ({ label, value, unit, min, max }) => {
    const numValue = typeof value === 'number' ? value : parseFloat(value);
    const displayVal = !isNaN(numValue) ? numValue.toFixed(2) : (value || '-');

    const getColor = () => {
        if (isNaN(numValue)) return 'text-slate-400 dark:text-slate-500';
        if (min === undefined && max === undefined) return 'text-slate-800 dark:text-slate-100';

        const minOk = min === undefined || numValue >= min;
        const maxOk = max === undefined || numValue <= max;

        if (minOk && maxOk) return 'text-slate-800 dark:text-slate-100'; // Standard color for normal

        let isSevere = false;
        if (!minOk && min !== undefined) {
            const lowerLimit = min - (Math.abs(min) * 0.10);
            if (numValue < lowerLimit) isSevere = true;
        }
        if (!maxOk && max !== undefined) {
            const upperLimit = max + (Math.abs(max) * 0.10);
            if (numValue > upperLimit) isSevere = true;
        }

        return isSevere ? 'text-red-500' : 'text-amber-500';
    };

    const colorClass = getColor();
    const borderClass = (colorClass === 'text-slate-800 dark:text-slate-100')
        ? 'border-slate-100 dark:border-slate-800'
        : colorClass.includes('red')
            ? 'border-red-100 dark:border-red-900/30 bg-red-50/30 dark:bg-red-900/10'
            : 'border-amber-100 dark:border-amber-900/30 bg-amber-50/30 dark:bg-amber-900/10';

    return (
        <div className={`bg-white dark:bg-slate-800 border ${borderClass} rounded-xl p-3 flex flex-col items-center justify-center text-center shadow-sm w-full min-w-[80px] transition-colors`}>
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">{label}</span>
            <span className={`text-xl font-bold font-mono tracking-tight ${colorClass}`}>{displayVal}</span>
            {unit && <span className="text-[9px] text-slate-300 dark:text-slate-600 font-medium">{unit}</span>}
        </div>
    );
};

// Shift helper function is now centralized in timeUtils.ts

export const AnalysisModal: React.FC<Props> = ({
    isOpen, onClose, record, sampleDef, parameters, onSave,
    defaultOperator, defaultShift, onSessionUpdate, userRole, userFullName, userId, userAccessRules,
    onNavigate
}) => {
    const [qualityValues, setQualityValues] = useState<Record<string, number | string | null>>({});
    const [productionValues, setProductionValues] = useState<Record<string, number | string | null>>({});

    const [status, setStatus] = useState<string>('scheduled');
    const [initialRecordStatus, setInitialRecordStatus] = useState<string>('scheduled');
    const [operator, setOperator] = useState('');
    const [shift, setShift] = useState('');
    const [notes, setNotes] = useState('');
    const [animate, setAnimate] = useState(false);

    const [shifts, setShifts] = useState<Shift[]>([]);
    const [operators, setOperators] = useState<Operator[]>([]);

    // Direction values state (silo/dust routing)
    const [directionValues, setDirectionValues] = useState<DirectionValues>({});
    const [siloOptions, setSiloOptions] = useState<SiloDestination[]>([]);
    const [dustOptions, setDustOptions] = useState<DustDestination[]>([]);

    // Abnormality selection state
    const [selectedAbnormalities, setSelectedAbnormalities] = useState<AbnormalityRecord[]>([]);
    const [kategoriList, setKategoriList] = useState<string[]>([]);
    const [subKategoriList, setSubKategoriList] = useState<string[]>([]);
    const [abnormalDescList, setAbnormalDescList] = useState<AbnormalityRecord[]>([]);
    const [selectedKategori, setSelectedKategori] = useState<string>('');
    const [selectedSubKategori, setSelectedSubKategori] = useState<string>('');
    const [selectedAbnormalDesc, setSelectedAbnormalDesc] = useState<string>('');

    // State for inline "Add New" at each level
    const [isAddingKategori, setIsAddingKategori] = useState(false);
    const [isAddingSubKategori, setIsAddingSubKategori] = useState(false);
    const [isAddingDesc, setIsAddingDesc] = useState(false);
    const [newKategoriInput, setNewKategoriInput] = useState('');
    const [newSubKategoriInput, setNewSubKategoriInput] = useState('');
    const [newDescInput, setNewDescInput] = useState('');
    const [isSavingNewAbnormality, setIsSavingNewAbnormality] = useState(false);

    // Strict Mode State
    const [isStrictMode, setIsStrictMode] = useState<boolean>(() => {
        const stored = localStorage.getItem('analysis_strict_mode');
        return stored !== null ? stored === 'true' : true;
    });

    useEffect(() => {
        localStorage.setItem('analysis_strict_mode', isStrictMode.toString());
    }, [isStrictMode]);

    const isGuest = userRole === 'guest';
    const isOperatorRole = userRole === 'operator';
    const isAnalyst = userRole === 'analyst';
    const isInputLocked = isGuest || (status === 'validated');

    // ABAC: Get analyst's allowed categories
    const allowedCategories = userAccessRules?.allowed_categories || [];

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
    const productionInputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        if (isOpen) {
            setTimeout(() => setAnimate(true), 10);
            const fetchOrgData = async () => {
                const [sData, oData] = await Promise.all([
                    api.org.getShifts(),
                    api.org.getActiveOperators()
                ]);
                if (sData) setShifts(sData);
                if (oData) setOperators(oData);
            };
            fetchOrgData();

            // Fetch silo/dust options based on sample category
            const fetchDirectionOptions = async () => {
                try {
                    const category = sampleDef?.category?.toLowerCase() || '';
                    if (category.includes('cement')) {
                        const silos = await api.silo.getSiloDestinations('cement');
                        setSiloOptions(silos);
                    } else if (category.includes('rawmeal')) {
                        const silos = await api.silo.getSiloDestinations('rawmeal');
                        setSiloOptions(silos);
                    } else if (category.includes('clinker')) {
                        const dusts = await api.silo.getDustDestinations();
                        setDustOptions(dusts);
                    }
                } catch (e) {
                    console.error('Failed to fetch direction options:', e);
                }
            };
            fetchDirectionOptions();
        } else {
            setAnimate(false);
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && record) {
            setQualityValues(record.values || {});
            setProductionValues(record.production_values || {});

            let initialStatus = record.status as string;
            if (initialStatus === 'collected' || initialStatus === 'analyzed') {
                initialStatus = 'partial';
            }

            setInitialRecordStatus(initialStatus);
            setStatus(initialStatus);

            let targetOperator = record.operator || defaultOperator || '';
            if (isOperatorRole && userFullName) {
                if (!record.operator) {
                    targetOperator = userFullName;
                }
            }
            setOperator(targetOperator);
            setShift(record.shift || defaultShift || '');
            setNotes(record.notes || '');
            setDirectionValues(record.direction_values || {});

            // Fetch existing abnormalities for this record
            api.abnormality.getAnalysisAbnormalities(record.id).then(abnorms => {
                setSelectedAbnormalities(abnorms.map(a => a.abnormality!).filter(Boolean));
            }).catch(console.error);
        }
    }, [isOpen, record, defaultOperator, defaultShift, isOperatorRole, userFullName]);

    // Fetch kategori list when modal opens (based on sample category)
    useEffect(() => {
        if (isOpen && sampleDef) {
            const sampleCategory = sampleDef.category || '';
            api.abnormality.getKategoriList(sampleCategory).then(setKategoriList).catch(console.error);
            // Reset selections
            setSelectedKategori('');
            setSelectedSubKategori('');
            setSelectedAbnormalDesc('');
            setSubKategoriList([]);
            setAbnormalDescList([]);
        }
    }, [isOpen, sampleDef]);

    // Fetch sub-kategori list when kategori changes
    useEffect(() => {
        if (selectedKategori && sampleDef) {
            const sampleCategory = sampleDef.category || '';
            api.abnormality.getSubKategoriList(sampleCategory, selectedKategori).then(setSubKategoriList).catch(console.error);
            setSelectedSubKategori('');
            setSelectedAbnormalDesc('');
            setAbnormalDescList([]);
        } else {
            setSubKategoriList([]);
        }
    }, [selectedKategori, sampleDef]);

    // Fetch abnormal descriptions when sub-kategori changes
    useEffect(() => {
        if (selectedKategori && selectedSubKategori && sampleDef) {
            const sampleCategory = sampleDef.category || '';
            api.abnormality.getAbnormalDescList(sampleCategory, selectedKategori, selectedSubKategori).then(setAbnormalDescList).catch(console.error);
            setSelectedAbnormalDesc('');
        } else {
            setAbnormalDescList([]);
        }
    }, [selectedSubKategori, selectedKategori, sampleDef]);

    useEffect(() => {
        if (isOpen && record && !record.shift && !shift && !defaultShift && shifts.length > 0) {
            const match = getShiftForTime(new Date(record.scheduled_time), shifts);
            if (match) {
                setShift(match.name);
            }
        }
    }, [isOpen, record, shifts, defaultShift, shift]);

    useEffect(() => {
        if (isGuest || status === 'stopped' || status === 'validated') return;

        const manualQualityParams = parameters.filter(p => p.parameter_type === 'quality' && !p.is_calculated);
        if (manualQualityParams.length === 0) return;

        const hasAnyValue = manualQualityParams.some(p => qualityValues[p.code] !== undefined && qualityValues[p.code] !== '');

        if (!hasAnyValue) {
            if (status !== 'scheduled' && status !== 'revision') setStatus('scheduled');
            return;
        }

        const allFilled = manualQualityParams.every(p => qualityValues[p.code] !== undefined && qualityValues[p.code] !== '');
        const allValid = manualQualityParams.every(p => {
            const valStr = qualityValues[p.code];
            if (valStr === undefined || valStr === '') return false;
            const val = parseFloat(valStr as string);
            if (isNaN(val)) return false;
            const minOk = p.min_valid === undefined || p.min_valid === null || val >= p.min_valid;
            const maxOk = p.max_valid === undefined || p.max_valid === null || val <= p.max_valid;
            return minOk && maxOk;
        });

        if (allFilled && allValid) {
            if (status !== 'completed' && status !== 'revision') setStatus('completed');
        } else {
            if (status !== 'partial' && status !== 'revision') setStatus('partial');
        }
    }, [qualityValues, parameters, status, isGuest]);

    useEffect(() => {
        const allManualValues = { ...qualityValues, ...productionValues };
        if (Object.keys(allManualValues).length > 0) {
            const allCalculations = calculateValues(allManualValues, parameters);

            const nextQualityValues = { ...qualityValues };
            const nextProductionValues = { ...productionValues };
            let qualityChanged = false;
            let productionChanged = false;

            parameters.forEach(p => {
                if (p.is_calculated && allCalculations[p.code] !== undefined) {
                    const calculatedValue = allCalculations[p.code];
                    if (p.parameter_type === 'production_calculated') {
                        if (nextProductionValues[p.code] !== calculatedValue) {
                            nextProductionValues[p.code] = calculatedValue;
                            productionChanged = true;
                        }
                    } else {
                        if (nextQualityValues[p.code] !== calculatedValue) {
                            nextQualityValues[p.code] = calculatedValue;
                            qualityChanged = true;
                        }
                    }
                }
            });

            if (qualityChanged) setQualityValues(nextQualityValues);
            if (productionChanged) setProductionValues(nextProductionValues);
        }
    }, [qualityValues, productionValues, parameters]);

    if (!isOpen && !animate) return null;
    if (!record || !sampleDef) return null;

    const handleInputChange = (code: string, value: string, type: 'quality' | 'production') => {
        if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
            const setter = type === 'quality' ? setQualityValues : setProductionValues;
            setter(prev => ({ ...prev, [code]: value }));
        }
    };

    const manualQualityParams = useMemo(() => parameters.filter(p => (p.parameter_type === 'quality' || !p.parameter_type) && !p.is_calculated), [parameters]);
    const manualProdParams = useMemo(() => parameters.filter(p => p.parameter_type === 'production_input'), [parameters]);
    const calcQualityParams = useMemo(() => parameters.filter(p => (p.parameter_type === 'quality' || !p.parameter_type) && p.is_calculated), [parameters]);
    const calcProdParams = useMemo(() => parameters.filter(p => p.parameter_type === 'production_calculated'), [parameters]);

    // Category detection for direction inputs
    const category = sampleDef?.category?.toLowerCase() || '';
    const isCementCategory = category.includes('cement');
    const isRawmealCategory = category.includes('rawmeal');
    const isClinkerCategory = category.includes('clinker');

    // ABAC: Check if analyst can edit a specific parameter based on category
    const canAnalystEditParam = (param: AnalysisParameter) => {
        if (!isAnalyst) return true; // Non-analysts not restricted by category

        // If no categories assigned to analyst, allow all access (backwards compatibility)
        if (allowedCategories.length === 0) return true;

        // Map parameter properties to category
        // - Calculated params -> 'Calculated' category
        // - production_input -> 'Production' category  
        // - Otherwise check explicit category or allow by default
        let paramCategory = param.category;
        if (!paramCategory) {
            if (param.is_calculated) paramCategory = 'Calculated';
            else if (param.parameter_type === 'production_input') paramCategory = 'Production';
            else paramCategory = 'Manual'; // Default to Manual for quality inputs
        }

        return allowedCategories.includes(paramCategory);
    };

    const handleInputKeyDown = (e: React.KeyboardEvent, index: number, refArray: React.MutableRefObject<(HTMLInputElement | null)[]>) => {
        if (['ArrowRight', 'ArrowDown', 'Enter'].includes(e.key)) {
            e.preventDefault();
            const nextInput = refArray.current[index + 1];
            if (nextInput) nextInput.focus();
        } else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            const prevInput = refArray.current[index - 1];
            if (prevInput) prevInput.focus();
        }
    };

    const handleInputPaste = (e: React.ClipboardEvent, startIndex: number, params: AnalysisParameter[], setter: React.Dispatch<React.SetStateAction<Record<string, string | number | null>>>) => {
        e.preventDefault();
        const clipboardData = e.clipboardData.getData('text/plain');
        if (!clipboardData) return;

        const values = clipboardData.split(/[\t\n]+/).map(v => v.trim().replace(',', '.')).filter(v => v !== '' && !isNaN(parseFloat(v)));

        if (values.length === 0) return;

        setter(prev => {
            const newState = { ...prev };
            values.forEach((val, i) => {
                const targetIndex = startIndex + i;
                if (targetIndex < params.length) {
                    const param = params[targetIndex];
                    newState[param.code] = val;
                }
            });
            return newState;
        });
    };

    const handleSave = () => {
        if (initialRecordStatus === 'validated' && !notes.trim()) {
            alert("Because this record was previously validated, you must provide a reason in the 'Notes' field for any changes.");
            return;
        }
        if (status === 'revision' && !notes.trim()) {
            alert("Please provide a reason for the revision in the 'Notes' field.");
            return;
        }

        // Strict Mode Validation
        if (isStrictMode) {
            const invalidParams: string[] = [];

            // Check Quality Values
            parameters.filter(p => p.parameter_type === 'quality' && !p.is_calculated).forEach(p => {
                const val = qualityValues[p.code];
                if (val !== undefined && val !== null && val !== '') {
                    const numVal = parseFloat(val as string);
                    if (!isNaN(numVal)) {
                        if ((p.min_valid !== undefined && numVal < p.min_valid) ||
                            (p.max_valid !== undefined && numVal > p.max_valid)) {
                            invalidParams.push(`${p.name} (${val})`);
                        }
                    }
                }
            });

            // Check Production Values
            parameters.filter(p => p.parameter_type === 'production_input').forEach(p => {
                const val = productionValues[p.code];
                if (val !== undefined && val !== null && val !== '') {
                    const numVal = parseFloat(val as string);
                    if (!isNaN(numVal)) {
                        if ((p.min_valid !== undefined && numVal < p.min_valid) ||
                            (p.max_valid !== undefined && numVal > p.max_valid)) {
                            invalidParams.push(`${p.name} (${val})`);
                        }
                    }
                }
            });

            if (invalidParams.length > 0) {
                alert(`Cannot save in Strict Mode. The following parameters are out of range:\n\n${invalidParams.join('\n')}\n\nPlease correct them or switch to Warning Only mode.`);
                return;
            }
        }

        setAnimate(false);

        const finalQualityValues: Record<string, number | null> = {};
        Object.entries(qualityValues).forEach(([k, v]) => {
            if (v === '' || v === null || v === undefined) {
                finalQualityValues[k] = null;
            } else {
                const parsed = parseFloat(v as string);
                finalQualityValues[k] = isFinite(parsed) ? parsed : null;
            }
        });

        const finalProductionValues: Record<string, number | null> = {};
        Object.entries(productionValues).forEach(([k, v]) => {
            if (v === '' || v === null || v === undefined) {
                finalProductionValues[k] = null;
            } else {
                const parsed = parseFloat(v as string);
                finalProductionValues[k] = isFinite(parsed) ? parsed : null;
            }
        });

        if (onSessionUpdate && (operator !== defaultOperator || shift !== defaultShift)) {
            onSessionUpdate(operator, shift);
        }

        setTimeout(() => {
            // Auto-calculate shift from scheduled_time for consistency
            const calculatedShift = getShiftNameForTime(new Date(record.scheduled_time), shifts);
            const finalShift = calculatedShift || shift; // Fallback to manual selection if no match

            onSave({
                ...record,
                values: finalQualityValues,
                production_values: finalProductionValues,
                direction_values: directionValues,
                status: status as any,
                shift: finalShift,
                operator,
                notes,
                collected_time: new Date().toISOString()
            });

            // Save selected abnormalities
            const abnormalityIds = selectedAbnormalities.map(a => a.id);
            api.abnormality.saveAnalysisAbnormalities(record.id, abnormalityIds).catch(console.error);

            onClose();
        }, 300);
    };

    const handleClose = () => {
        setAnimate(false);
        setTimeout(onClose, 300);
    }

    // Handler for saving new Kategori - only update local state, no DB record yet
    const handleSaveNewKategori = () => {
        if (!newKategoriInput.trim()) return;
        const newKat = newKategoriInput.trim();
        // Add to local kategori list if not exists
        if (!kategoriList.includes(newKat)) {
            setKategoriList([...kategoriList, newKat]);
        }
        // Auto-select the new kategori
        setSelectedKategori(newKat);
        setIsAddingKategori(false);
        setNewKategoriInput('');
        // Clear downstream selections
        setSelectedSubKategori('');
        setSubKategoriList([]);
        setSelectedAbnormalDesc('');
        setAbnormalDescList([]);
    };

    // Handler for saving new Sub-Kategori - only update local state, no DB record yet
    const handleSaveNewSubKategori = () => {
        if (!newSubKategoriInput.trim()) return;
        const newSubKat = newSubKategoriInput.trim();
        // Add to local sub-kategori list if not exists
        if (!subKategoriList.includes(newSubKat)) {
            setSubKategoriList([...subKategoriList, newSubKat]);
        }
        // Auto-select the new sub-kategori
        setSelectedSubKategori(newSubKat);
        setIsAddingSubKategori(false);
        setNewSubKategoriInput('');
        // Clear downstream selections
        setSelectedAbnormalDesc('');
        setAbnormalDescList([]);
    };

    // Handler for saving new Deskripsi - THIS is where we create the DB record
    const handleSaveNewDesc = async () => {
        if (!newDescInput.trim() || !selectedKategori || !selectedSubKategori || !sampleDef) return;
        setIsSavingNewAbnormality(true);
        try {
            const newRecord = await api.abnormality.createAbnormalityRecord({
                sample_category: sampleDef.category || 'All',
                kategori: selectedKategori,
                sub_kategori: selectedSubKategori,
                abnormal_desc: newDescInput.trim(),
                is_active: true,
                display_order: 999
            });
            // Refresh desc list
            const updatedList = await api.abnormality.getAbnormalDescList(sampleDef.category || '', selectedKategori, selectedSubKategori);
            setAbnormalDescList(updatedList);
            // Add to selected abnormalities
            setSelectedAbnormalities([...selectedAbnormalities, newRecord]);
            // Reset state
            setIsAddingDesc(false);
            setNewDescInput('');
            setSelectedKategori('');
            setSelectedSubKategori('');
            setSelectedAbnormalDesc('');
        } catch (err) {
            console.error('Failed to create new desc:', err);
            alert('Gagal menyimpan deskripsi baru');
        } finally {
            setIsSavingNewAbnormality(false);
        }
    };

    // Cancel handlers for each level
    const handleCancelAddKategori = () => {
        setIsAddingKategori(false);
        setNewKategoriInput('');
    };
    const handleCancelAddSubKategori = () => {
        setIsAddingSubKategori(false);
        setNewSubKategoriInput('');
    };
    const handleCancelAddDesc = () => {
        setIsAddingDesc(false);
        setNewDescInput('');
    };

    const renderOperatorInput = () => {
        if (isOperatorRole && userFullName) {
            return (
                <input disabled className="w-full bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 rounded-lg px-3 py-2.5 text-sm font-medium cursor-not-allowed transition-colors" value={operator} />
            );
        }
        return (
            <select disabled={isInputLocked} value={operator} onChange={(e) => setOperator(e.target.value)} className={`w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 text-sm font-medium outline-none ${!operator && 'border-amber-300 bg-amber-50 dark:bg-amber-900/20'} disabled:bg-slate-50 dark:disabled:bg-slate-900/50 disabled:text-slate-500 dark:disabled:text-slate-500 hover:border-blue-400 dark:hover:border-blue-500 transition-colors`}>
                <option value="" className="dark:bg-slate-900">Select Operator</option>
                {operators.map(op => <option key={op.id} value={op.name} className="dark:bg-slate-900">{op.name}</option>)}
                {operator && !operators.find(o => o.name === operator) && <option value={operator} className="dark:bg-slate-900">{operator}</option>}
            </select>
        );
    };

    // Keyboard Navigation Listener
    useEffect(() => {
        if (!isOpen || !onNavigate) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            // Ignore if focus is in an input/textarea/select
            const target = e.target as HTMLElement;
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) && !e.ctrlKey && !e.altKey) return;

            switch (e.key) {
                case 'ArrowUp':
                    e.preventDefault();
                    onNavigate('up');
                    break;
                case 'ArrowDown':
                    e.preventDefault();
                    onNavigate('down');
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    onNavigate('left');
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    onNavigate('right');
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onNavigate]);

    // Render Navigation Arrows
    const NavArrow = ({ direction, icon, onClick, styleClass }: { direction: string, icon: React.ReactNode, onClick: () => void, styleClass: string }) => (
        <button
            onClick={(e) => { e.stopPropagation(); onClick(); }}
            className={`absolute z-50 p-2 rounded-full bg-white/10 dark:bg-black/20 backdrop-blur-sm border border-white/20 dark:border-white/10 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-white dark:hover:bg-slate-800 hover:border-blue-200 dark:hover:border-blue-500/50 shadow-sm hover:shadow-lg transition-all duration-200 opacity-20 hover:opacity-100 ${styleClass}`}
            title={`Navigate ${direction}`}
        >
            {icon}
        </button>
    );

    return (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-0 md:p-4 transition-colors duration-500 font-sans ${animate ? 'bg-slate-900/60 backdrop-blur-sm' : 'bg-transparent pointer-events-none'}`}>

            <div className={`relative bg-white dark:bg-slate-900 w-full max-w-6xl h-full md:h-[85vh] rounded-none md:rounded-[2rem] shadow-2xl flex flex-col md:flex-row overflow-y-auto md:overflow-hidden transform transition-all duration-500 ${animate ? 'scale-100 opacity-100 translate-y-0' : 'scale-95 opacity-0 translate-y-8'}`}>

                {/* Navigation Controls */}
                {onNavigate && (
                    <>
                        <NavArrow direction="Up" icon={<span className="text-xl font-bold">↑</span>} onClick={() => onNavigate('up')} styleClass="top-4 left-1/2 -translate-x-1/2" />
                        <NavArrow direction="Down" icon={<span className="text-xl font-bold">↓</span>} onClick={() => onNavigate('down')} styleClass="bottom-4 left-1/2 -translate-x-1/2" />
                        <NavArrow direction="Left" icon={<span className="text-xl font-bold">←</span>} onClick={() => onNavigate('left')} styleClass="left-4 top-1/2 -translate-y-1/2" />
                        <NavArrow direction="Right" icon={<span className="text-xl font-bold">→</span>} onClick={() => onNavigate('right')} styleClass="right-4 top-1/2 -translate-y-1/2" />
                    </>
                )}

                {/* Left Sidebar (Meta & Actions) - 320px Fixed (Desktop) / Full Width (Mobile) */}
                <div className="w-full md:w-[320px] flex-shrink-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 flex flex-col z-10 shadow-[4px_0_24px_rgba(0,0,0,0.02)] order-2 md:order-1 transition-colors">

                    {/* Header - Desktop Only */}
                    <div className="hidden md:block p-8 pb-6">
                        <h2 className="text-2xl font-black text-slate-800 dark:text-slate-100 leading-none tracking-tight mb-2 transition-colors">{sampleDef.name}</h2>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs uppercase tracking-wider transition-colors">{sampleDef.category}</span>
                    </div>

                    <div className="px-8 space-y-6 md:overflow-y-auto flex-1 pb-6 scrollbar-hide pt-8 md:pt-0">
                        {/* Time Card */}
                        <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/50 flex items-center gap-4 transition-colors">
                            <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm flex items-center justify-center transition-colors"><Clock size={20} /></div>
                            <div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider mb-0.5 transition-colors">Scheduled Time</div>
                                <div className="text-slate-800 dark:text-slate-100 font-bold text-sm tracking-tight transition-colors">{new Date(record.scheduled_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}</div>
                                <div className="text-xs text-slate-400 dark:text-slate-500 font-medium transition-colors">{new Date(record.scheduled_time).toLocaleDateString()}</div>
                            </div>
                        </div>

                        {/* Validation Mode Toggle */}
                        <div className={`p-3 rounded-xl border-2 flex items-center justify-between cursor-pointer transition-all ${isStrictMode ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-900/50' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'}`} onClick={() => setIsStrictMode(!isStrictMode)}>
                            <div className="flex flex-col">
                                <span className={`text-[10px] font-bold uppercase tracking-wider ${isStrictMode ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}`}>Validation Mode</span>
                                <span className={`text-xs font-bold ${isStrictMode ? 'text-blue-700 dark:text-blue-300' : 'text-slate-600 dark:text-slate-400'}`}>{isStrictMode ? 'Strict Constraint' : 'Warning Only'}</span>
                            </div>
                            <div className={`relative w-10 h-6 rounded-full transition-colors ${isStrictMode ? 'bg-blue-500 dark:bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'}`}>
                                <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white dark:bg-slate-300 shadow-sm transition-transform ${isStrictMode ? 'translate-x-4' : 'translate-x-0'}`} />
                            </div>
                        </div>

                        {/* Status */}
                        <div className="space-y-2">
                            <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1 transition-colors">Status</label>
                            <div className="relative">
                                <select
                                    disabled={isGuest}
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value)}
                                    className={`w-full appearance-none bg-white dark:bg-slate-800 border-2 text-slate-700 dark:text-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-blue-500/10 outline-none transition-all cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 disabled:bg-slate-50 dark:disabled:bg-slate-900/50 disabled:text-slate-400 dark:disabled:text-slate-600
                                ${status === 'validated' ? 'border-emerald-500/50 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-400' : 'border-slate-200 dark:border-slate-700'}
                            `}
                                >
                                    <option value="scheduled" className="dark:bg-slate-900">Scheduled</option>
                                    <option value="partial" className="dark:bg-slate-900">Partial</option>
                                    <option value="completed" className="dark:bg-slate-900">Completed</option>
                                    <option value="validated" className="dark:bg-slate-900">Validated</option>
                                    <option value="revision" className="dark:bg-slate-900">Revision</option>
                                    <option value="stopped" className="dark:bg-slate-900">Plant Stop</option>
                                </select>
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 dark:text-slate-500"><Activity size={14} /></div>
                            </div>
                        </div>

                        {/* Shift & Operator */}
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1 transition-colors">Shift</label>
                                <select disabled={isInputLocked} value={shift} onChange={(e) => setShift(e.target.value)} className={`w-full bg-slate-50 dark:bg-slate-800/50 border-0 dark:border dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 transition-all`}>
                                    <option value="" className="dark:bg-slate-900">Select Shift</option>
                                    {shifts.map(s => <option key={s.id} value={s.name} className="dark:bg-slate-900">{s.name}</option>)}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1 transition-colors">Operator</label>
                                {renderOperatorInput()}
                            </div>
                        </div>

                        {/* Direction Inputs - Silo for Cement/Rawmeal */}
                        {(isCementCategory || isRawmealCategory) && siloOptions.length > 0 && (
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-blue-500 dark:text-blue-400 uppercase tracking-widest pl-1 flex items-center gap-1.5 transition-colors">
                                    <span className="w-3.5 h-3.5 rounded bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-[9px] transition-colors">↗</span>
                                    Arah Pengisian Silo
                                </label>
                                <select
                                    disabled={isInputLocked}
                                    value={directionValues.silo_destination || ''}
                                    onChange={(e) => setDirectionValues({ ...directionValues, silo_destination: e.target.value })}
                                    className="w-full bg-white dark:bg-slate-800 border-2 border-blue-100 dark:border-blue-900/30 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 dark:focus:border-blue-700 transition-all"
                                >
                                    <option value="" className="dark:bg-slate-900">Pilih Silo...</option>
                                    {siloOptions.map(s => <option key={s.id} value={s.name} className="dark:bg-slate-900">{s.name}</option>)}
                                </select>
                            </div>
                        )}

                        {isClinkerCategory && dustOptions.length > 0 && (
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-orange-500 dark:text-orange-400 uppercase tracking-widest pl-1 flex items-center gap-1.5 transition-colors">
                                    <span className="w-3.5 h-3.5 rounded bg-orange-100 dark:bg-orange-900/40 flex items-center justify-center text-[9px] transition-colors">↗</span>
                                    Arah CKD/EP Dust
                                </label>
                                <select
                                    disabled={isInputLocked}
                                    value={directionValues.dust_destination || ''}
                                    onChange={(e) => setDirectionValues({ ...directionValues, dust_destination: e.target.value })}
                                    className="w-full bg-white dark:bg-slate-800 border-2 border-orange-100 dark:border-orange-900/30 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-300 dark:focus:border-orange-700 transition-all"
                                >
                                    <option value="" className="dark:bg-slate-900">Pilih Tujuan...</option>
                                    {dustOptions.map(d => <option key={d.id} value={d.name} className="dark:bg-slate-900">{d.name}</option>)}
                                </select>
                            </div>
                        )}

                        {/* Abnormality Selection */}
                        <div className="space-y-3 p-3 bg-amber-50/50 dark:bg-amber-900/10 rounded-xl border border-amber-200/50 dark:border-amber-900/30">
                            <label className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest pl-1 flex items-center gap-1.5 transition-colors">
                                <AlertTriangle size={12} />
                                Abnormalitas
                            </label>

                            {/* Cascading Dropdowns with Inline Add */}
                            <div className="space-y-2">
                                {/* Kategori Dropdown or Add New */}
                                {isAddingKategori ? (
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={newKategoriInput}
                                            onChange={(e) => setNewKategoriInput(e.target.value)}
                                            placeholder="Nama Kategori Baru..."
                                            className="flex-1 bg-white dark:bg-slate-800 border border-amber-400 dark:border-amber-600 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20"
                                            autoFocus
                                        />
                                        <button type="button" disabled={isSavingNewAbnormality || !newKategoriInput.trim()} onClick={handleSaveNewKategori} className="px-2 py-1 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold">✓</button>
                                        <button type="button" onClick={handleCancelAddKategori} className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold">✕</button>
                                    </div>
                                ) : (
                                    <div className="flex gap-2">
                                        <select
                                            disabled={isInputLocked}
                                            value={selectedKategori}
                                            onChange={(e) => setSelectedKategori(e.target.value)}
                                            className="flex-1 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                                        >
                                            <option value="" className="dark:bg-slate-900">Pilih Kategori...</option>
                                            {kategoriList.map(k => <option key={k} value={k} className="dark:bg-slate-900">{k}</option>)}
                                        </select>
                                        {!isInputLocked && (
                                            <button type="button" onClick={() => setIsAddingKategori(true)} className="px-2 py-1 bg-amber-100 dark:bg-amber-900/30 hover:bg-amber-200 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-bold" title="Tambah Kategori Baru">+</button>
                                        )}
                                    </div>
                                )}

                                {/* Sub-Kategori Dropdown or Add New */}
                                {selectedKategori && (
                                    isAddingSubKategori ? (
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={newSubKategoriInput}
                                                onChange={(e) => setNewSubKategoriInput(e.target.value)}
                                                placeholder="Nama Sub-Kategori Baru..."
                                                className="flex-1 bg-white dark:bg-slate-800 border border-amber-400 dark:border-amber-600 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20"
                                                autoFocus
                                            />
                                            <button type="button" disabled={isSavingNewAbnormality || !newSubKategoriInput.trim()} onClick={handleSaveNewSubKategori} className="px-2 py-1 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold">✓</button>
                                            <button type="button" onClick={handleCancelAddSubKategori} className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold">✕</button>
                                        </div>
                                    ) : (
                                        <div className="flex gap-2">
                                            <select
                                                disabled={isInputLocked}
                                                value={selectedSubKategori}
                                                onChange={(e) => setSelectedSubKategori(e.target.value)}
                                                className="flex-1 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                                            >
                                                <option value="" className="dark:bg-slate-900">Pilih Sub-Kategori...</option>
                                                {subKategoriList.map(s => <option key={s} value={s} className="dark:bg-slate-900">{s}</option>)}
                                            </select>
                                            {!isInputLocked && (
                                                <button type="button" onClick={() => setIsAddingSubKategori(true)} className="px-2 py-1 bg-amber-100 dark:bg-amber-900/30 hover:bg-amber-200 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-bold" title="Tambah Sub-Kategori Baru">+</button>
                                            )}
                                        </div>
                                    )
                                )}

                                {/* Deskripsi Dropdown or Add New */}
                                {selectedSubKategori && (
                                    isAddingDesc ? (
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={newDescInput}
                                                onChange={(e) => setNewDescInput(e.target.value)}
                                                placeholder="Deskripsi Abnormalitas Baru..."
                                                className="flex-1 bg-white dark:bg-slate-800 border border-amber-400 dark:border-amber-600 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20"
                                                autoFocus
                                            />
                                            <button type="button" disabled={isSavingNewAbnormality || !newDescInput.trim()} onClick={handleSaveNewDesc} className="px-2 py-1 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold">✓</button>
                                            <button type="button" onClick={handleCancelAddDesc} className="px-2 py-1 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold">✕</button>
                                        </div>
                                    ) : (
                                        <div className="flex gap-2">
                                            <select
                                                disabled={isInputLocked}
                                                value={selectedAbnormalDesc}
                                                onChange={(e) => setSelectedAbnormalDesc(e.target.value)}
                                                className="flex-1 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                                            >
                                                <option value="" className="dark:bg-slate-900">Pilih Deskripsi...</option>
                                                {abnormalDescList.map(a => <option key={a.id} value={a.id} className="dark:bg-slate-900">{a.abnormal_desc}</option>)}
                                            </select>
                                            {!isInputLocked && (
                                                <button type="button" onClick={() => setIsAddingDesc(true)} className="px-2 py-1 bg-amber-100 dark:bg-amber-900/30 hover:bg-amber-200 text-amber-700 dark:text-amber-300 rounded-lg text-xs font-bold" title="Tambah Deskripsi Baru">+</button>
                                            )}
                                        </div>
                                    )
                                )}
                            </div>

                            {/* Simpan Abnormalitas Button - Prominent red button */}
                            {selectedSubKategori && selectedAbnormalDesc && !isInputLocked && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const abnorm = abnormalDescList.find(a => a.id === selectedAbnormalDesc);
                                        if (abnorm && !selectedAbnormalities.find(s => s.id === abnorm.id)) {
                                            setSelectedAbnormalities([...selectedAbnormalities, abnorm]);
                                        }
                                        setSelectedKategori('');
                                        setSelectedSubKategori('');
                                        setSelectedAbnormalDesc('');
                                    }}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-500 hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors shadow-sm"
                                >
                                    <Plus size={14} />
                                    Simpan Abnormalitas
                                </button>
                            )}

                            {/* Selected Abnormalities List */}
                            {selectedAbnormalities.length > 0 && (
                                <div className="space-y-1.5 mt-2">
                                    {selectedAbnormalities.map((abnorm) => (
                                        <div key={abnorm.id} className="flex items-center justify-between bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-amber-200/50 dark:border-amber-900/30">
                                            <div className="flex-1 min-w-0">
                                                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-medium truncate">{abnorm.kategori} / {abnorm.sub_kategori}</div>
                                                <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{abnorm.abnormal_desc}</div>
                                            </div>
                                            {!isInputLocked && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedAbnormalities(selectedAbnormalities.filter(s => s.id !== abnorm.id))}
                                                    className="ml-2 p-1 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Notes - Only shown if NOT selecting abnormality (for revision/validated records) */}
                        {(!selectedKategori || !selectedSubKategori) && (status === 'revision' || initialRecordStatus === 'validated') && (
                            <div className="space-y-1.5">
                                <label className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1 flex justify-between transition-colors">
                                    Notes
                                    <span className="text-red-500 dark:text-red-400 text-[9px] transition-colors">* Required</span>
                                </label>
                                <textarea disabled={isInputLocked && status !== 'revision'} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800/50 border-0 dark:border dark:border-slate-700 rounded-xl p-3 text-sm text-slate-600 dark:text-slate-300 focus:ring-2 focus:ring-blue-500/20 outline-none resize-none h-24 placeholder:text-slate-400 dark:placeholder:text-slate-600 font-medium transition-colors" placeholder="Add observations..."></textarea>
                            </div>
                        )}
                    </div>

                    {/* Bottom Actions */}
                    <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors">
                        <button onClick={handleSave} className={`w-full py-3.5 rounded-xl text-white font-bold shadow-lg shadow-blue-900/10 hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2 mb-3 bg-[#0F172A] dark:bg-blue-600 dark:hover:bg-blue-500`}>
                            <Save size={18} />
                            <span>Save Record</span>
                        </button>
                        <button onClick={handleClose} className="w-full py-3 rounded-xl text-slate-500 dark:text-slate-400 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-xs uppercase tracking-wider">Cancel</button>
                    </div>
                </div>

                {/* Right Content Area - Flexible */}
                <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900 relative order-1 md:order-2 transition-colors">
                    <button onClick={handleClose} className="absolute top-4 right-4 md:top-6 md:right-8 z-20 w-8 h-8 rounded-full bg-slate-50 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-900/30 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 flex items-center justify-center transition-colors"><X size={18} /></button>

                    {/* Mobile Header */}
                    <div className="md:hidden pt-8 px-8 pb-2">
                        <h2 className="text-3xl font-black text-slate-800 dark:text-slate-100 leading-none tracking-tight mb-2 transition-colors">{sampleDef.name}</h2>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold text-xs uppercase tracking-wider transition-colors">{sampleDef.category}</span>
                    </div>

                    {/* Inputs Scrollable Area */}
                    <div className="flex-1 md:overflow-y-auto px-6 py-6 md:px-8 md:py-8 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 hover:scrollbar-thumb-slate-300 dark:hover:scrollbar-thumb-slate-600 transition-colors">

                        {/* Quality Inputs */}
                        <div className="mb-8">
                            <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 mb-6 flex items-center gap-3 uppercase tracking-widest transition-colors">
                                <FlaskConical size={18} className="text-blue-500 dark:text-blue-400" /> Quality Analysis
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {manualQualityParams.map((param, index) => (
                                    <ChemicalInput key={param.id} ref={(el: HTMLInputElement | null) => { inputRefs.current[index] = el }} label={`${param.name} (${param.unit})`} value={qualityValues[param.code] ?? ''} onChange={(v: string) => handleInputChange(param.code, v, 'quality')} onKeyDown={(e) => handleInputKeyDown(e, index, inputRefs)} onPaste={(e) => handleInputPaste(e, index, manualQualityParams, setQualityValues)} placeholder="..." min={param.min_valid} max={param.max_valid} disabled={isInputLocked || status === 'stopped' || !canAnalystEditParam(param)} />
                                ))}
                            </div>
                        </div>

                        {/* Production Inputs */}
                        {manualProdParams.length > 0 && (
                            <div className="mt-8 mb-8 pt-8 border-t border-dashed border-slate-100 dark:border-slate-800 transition-colors">
                                <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 mb-6 flex items-center gap-3 uppercase tracking-widest transition-colors">
                                    <BarChart3 size={18} className="text-emerald-500 dark:text-emerald-400" /> Production Data
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                    {manualProdParams.map((param, index) => (
                                        <ChemicalInput
                                            key={param.id}
                                            ref={(el: HTMLInputElement | null) => { productionInputRefs.current[index] = el }}
                                            label={`${param.name} (${param.unit})`}
                                            value={productionValues[param.code] ?? ''}
                                            onChange={(v: string) => handleInputChange(param.code, v, 'production')}
                                            onKeyDown={(e) => handleInputKeyDown(e, index, productionInputRefs)}
                                            onPaste={(e) => handleInputPaste(e, index, manualProdParams, setProductionValues)}
                                            placeholder="..."
                                            min={param.min_valid}
                                            max={param.max_valid}
                                            disabled={isInputLocked || status === 'stopped' || !canAnalystEditParam(param)}
                                        />
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Bottom Calculations - Fixed at bottom of right panel */}
                    {(calcQualityParams.length > 0 || calcProdParams.length > 0) && (
                        <div className="flex-shrink-0 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 p-6 transition-colors">
                            <div className="flex items-center gap-2 mb-4 text-slate-400 dark:text-slate-500 font-bold text-[10px] uppercase tracking-widest transition-colors">
                                <Activity size={14} /> Calculated Results
                            </div>

                            <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700">
                                {calcQualityParams.map(param => (
                                    <div key={param.id} className="w-28 flex-shrink-0">
                                        <ResultCard label={param.name} value={qualityValues[param.code]} unit={param.unit} min={param.min_valid} max={param.max_valid} />
                                    </div>
                                ))}
                                {calcProdParams.map(param => (
                                    <div key={param.id} className="w-28 flex-shrink-0">
                                        <ResultCard label={param.name} value={productionValues[param.code]} unit={param.unit} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

            </div>
        </div >
    );
};
