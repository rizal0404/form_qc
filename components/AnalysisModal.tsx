
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { X, Save, Activity, CheckCircle2, Clock, FlaskConical, AlertCircle, BarChart3, Lock, ShieldCheck, FileEdit } from 'lucide-react';
import { AnalysisRecord, AnalysisParameter, SampleDefinition, Shift, Operator, UserRole } from '../types';
import { calculateValues } from '../services/formulaEngine';
import { api } from '../services/api';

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
  // NEW Props for RBAC
  userRole?: UserRole;
  userFullName?: string;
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
      <div className="group">
        <label className="flex justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 ml-1 group-focus-within:text-blue-500 transition-colors">
          <span>{label}</span>
          {isInvalid && <span className="text-red-500 font-normal">Range: {min}-{max}</span>}
        </label>
        <div className="relative">
          <input
            ref={ref}
            type="text" // Changed to text to better handle "0." and custom navigation/paste
            inputMode="decimal"
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onFocus={(e) => e.target.select()} // Auto-select text on focus for rapid data entry
            placeholder={placeholder}
            className={`w-full bg-slate-50 border font-semibold rounded-xl px-4 py-3 
            focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all duration-200
            placeholder:text-slate-300 disabled:opacity-70 disabled:cursor-not-allowed
            ${isInvalid ? 'border-red-300 text-red-600 bg-red-50 focus:ring-red-200' : 'border-slate-200 text-slate-800 hover:border-slate-300'}
            `}
          />
          {value !== '' && !isInvalid && (
            <div className="absolute right-3 top-3.5 text-emerald-500 animate-in fade-in zoom-in duration-200 pointer-events-none">
              <CheckCircle2 size={16} />
            </div>
          )}
           {value !== '' && isInvalid && (
            <div className="absolute right-3 top-3.5 text-red-500 animate-in fade-in zoom-in duration-200 pointer-events-none">
              <AlertCircle size={16} />
            </div>
          )}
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
        if (isNaN(numValue)) return 'text-slate-700';
        if (min === undefined && max === undefined) return 'text-slate-700';

        const minOk = min === undefined || numValue >= min;
        const maxOk = max === undefined || numValue <= max;

        // Green: Inside Range
        if (minOk && maxOk) return 'text-emerald-600';

        // Check Severity for Red/Orange
        let isSevere = false;
        
        // 10% tolerance logic
        if (!minOk && min !== undefined) {
             const lowerLimit = min - (Math.abs(min) * 0.10);
             if (numValue < lowerLimit) isSevere = true;
        }
        if (!maxOk && max !== undefined) {
             const upperLimit = max + (Math.abs(max) * 0.10);
             if (numValue > upperLimit) isSevere = true;
        }

        return isSevere ? 'text-red-600' : 'text-amber-500';
    };

    const colorClass = getColor();

    return (
      <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-3 flex flex-col items-center justify-center text-center hover:shadow-md transition-shadow">
        <span className="text-[10px] font-bold text-slate-400 uppercase mb-1">{label}</span>
        <span className={`text-xl font-bold font-mono tracking-tight ${colorClass}`}>{displayVal}</span>
        {unit && <span className="text-[10px] text-slate-400 mt-1">{unit}</span>}
      </div>
    );
};

// Helper: Determine shift based on time
const getShiftForTime = (date: Date, shifts: Shift[]) => {
  const hour = date.getHours();
  const minute = date.getMinutes();
  const timeVal = hour * 60 + minute;

  return shifts.find(s => {
    if (!s.start_time || !s.end_time) return false;
    const [sH, sM] = s.start_time.split(':').map(Number);
    const [eH, eM] = s.end_time.split(':').map(Number);
    const startVal = sH * 60 + sM;
    const endVal = eH * 60 + eM;

    if (endVal > startVal) {
      return timeVal >= startVal && timeVal < endVal;
    } else {
      return timeVal >= startVal || timeVal < endVal;
    }
  });
};

export const AnalysisModal: React.FC<Props> = ({ 
  isOpen, onClose, record, sampleDef, parameters, onSave, 
  defaultOperator, defaultShift, onSessionUpdate, userRole, userFullName 
}) => {
  // State is now split to handle different data types
  const [qualityValues, setQualityValues] = useState<Record<string, number | string>>({});
  const [productionValues, setProductionValues] = useState<Record<string, number | string>>({});

  const [status, setStatus] = useState<string>('scheduled');
  const [initialRecordStatus, setInitialRecordStatus] = useState<string>('scheduled'); // Track original status from DB
  const [operator, setOperator] = useState('');
  const [shift, setShift] = useState('');
  const [notes, setNotes] = useState('');
  const [animate, setAnimate] = useState(false);

  // Org Data
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);

  // RBAC Flags
  const isGuest = userRole === 'guest';
  const isOperatorRole = userRole === 'operator';
  
  // LOGIC: Inputs are locked if status is validated OR if user is guest.
  // HOWEVER: Status dropdown remains active to allow changing FROM validated TO revision.
  const isInputLocked = isGuest || (status === 'validated');
  
  // Refs for keyboard navigation
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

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
    } else {
        setAnimate(false);
    }
  }, [isOpen]);

  // Initialization Effect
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

      // Operator Logic
      let targetOperator = record.operator || defaultOperator || '';
      if (isOperatorRole && userFullName) {
          if (!record.operator) {
            targetOperator = userFullName;
          }
      }
      setOperator(targetOperator);
      setShift(record.shift || defaultShift || '');
      setNotes(record.notes || '');
    }
  }, [isOpen, record, defaultOperator, defaultShift, isOperatorRole, userFullName]);

  // Auto-Assign Shift Effect
  useEffect(() => {
    if (isOpen && record && !record.shift && !shift && !defaultShift && shifts.length > 0) {
        const match = getShiftForTime(new Date(record.scheduled_time), shifts);
        if (match) {
            setShift(match.name);
        }
    }
  }, [isOpen, record, shifts, defaultShift, shift]);

  // --- AUTOMATIC STATUS LOGIC (COMPLETED vs VALIDATED) ---
  useEffect(() => {
      // Don't auto-update if stopped, validated, or guest
      if (isGuest || status === 'stopped' || status === 'validated') return;
      
      const manualQualityParams = parameters.filter(p => p.parameter_type === 'quality' && !p.is_calculated);
      if (manualQualityParams.length === 0) return;

      const hasAnyValue = manualQualityParams.some(p => qualityValues[p.code] !== undefined && qualityValues[p.code] !== '');
      
      if (!hasAnyValue) {
          if (status !== 'scheduled' && status !== 'revision') setStatus('scheduled');
          return;
      }

      const allFilled = manualQualityParams.every(p => qualityValues[p.code] !== undefined && qualityValues[p.code] !== '');
      // Valid check (inside Min/Max)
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
          // AUTO-DETECT: If everything is filled and valid, move to 'completed'
          // We DO NOT auto-move to 'validated'. That is a manual approval step.
          if (status !== 'completed' && status !== 'revision') setStatus('completed');
      } else {
          if (status !== 'partial' && status !== 'revision') setStatus('partial');
      }
  }, [qualityValues, parameters, status, isGuest]);

  // Real-time calculation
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
                } else { // Quality calculated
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

  // --- Keyboard & Paste Logic ---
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

  const handleInputPaste = (e: React.ClipboardEvent, startIndex: number, params: AnalysisParameter[], setter: React.Dispatch<React.SetStateAction<Record<string, string | number>>>) => {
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
    // REVISION VALIDATION LOGIC
    // If record was previously Validated, and we are saving it (either as Revision or any other status)
    // we MUST require a note.
    if (initialRecordStatus === 'validated' && !notes.trim()) {
        alert("Because this record was previously validated, you must provide a reason in the 'Notes' field for any changes.");
        return;
    }

    // If changing status TO revision, notes are required
    if (status === 'revision' && !notes.trim()) {
         alert("Please provide a reason for the revision in the 'Notes' field.");
         return;
    }

    setAnimate(false);
    
    // Parse all to numbers before saving
    const finalQualityValues: Record<string, number> = {};
    Object.entries(qualityValues).forEach(([k, v]) => finalQualityValues[k] = parseFloat(v as string) || 0);

    const finalProductionValues: Record<string, number> = {};
    Object.entries(productionValues).forEach(([k, v]) => finalProductionValues[k] = parseFloat(v as string) || 0);
    
    // Update global session if changed
    if (onSessionUpdate && (operator !== defaultOperator || shift !== defaultShift)) {
        onSessionUpdate(operator, shift);
    }

    setTimeout(() => {
        onSave({
          ...record,
          values: finalQualityValues,
          production_values: finalProductionValues,
          status: status as any,
          shift,
          operator,
          notes,
          collected_time: new Date().toISOString()
        });
        onClose();
    }, 300);
  };

  const handleClose = () => {
      setAnimate(false);
      setTimeout(onClose, 300);
  }

  const renderOperatorInput = () => {
      if (isOperatorRole && userFullName) {
          return (
             <input disabled className="w-full bg-slate-100 border border-slate-200 text-slate-500 rounded-xl px-3 py-2.5 text-sm font-medium cursor-not-allowed" value={operator} />
          );
      }
      return (
        <select disabled={isInputLocked} value={operator} onChange={(e) => setOperator(e.target.value)} className={`w-full border rounded-xl px-3 py-2.5 text-sm font-medium outline-none ${!operator && 'border-amber-300 bg-amber-50'} disabled:bg-slate-100 disabled:text-slate-500`}>
            <option value="">Select</option>
            {operators.map(op => <option key={op.id} value={op.name}>{op.name}</option>)}
            {operator && !operators.find(o => o.name === operator) && <option value={operator}>{operator}</option>}
        </select>
      );
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-colors duration-500 ${animate ? 'bg-slate-900/40 backdrop-blur-sm' : 'bg-transparent pointer-events-none'}`}>
      
      <div className={`bg-white w-full max-w-6xl h-[90vh] md:h-auto md:max-h-[92vh] rounded-3xl shadow-2xl flex flex-col transform transition-all duration-500 cubic-bezier(0.19, 1, 0.22, 1) ${animate ? 'scale-100 opacity-100 translate-y-0' : 'scale-95 opacity-0 translate-y-8'}`}>
        
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
            
            <div className="w-full md:w-1/3 bg-slate-50/80 border-r border-slate-100 p-6 md:p-8 flex flex-col gap-6 overflow-y-auto">
                <div className="flex justify-between items-start">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-800 leading-tight">{sampleDef.name} <br/><span className="text-slate-400 font-medium text-lg">{sampleDef.category}</span></h2>
                        {isGuest && <div className="inline-flex items-center gap-1 mt-2 px-2 py-1 bg-amber-50 border border-amber-200 rounded text-xs font-bold text-amber-600"><Lock size={10} /> Read Only (Guest)</div>}
                        {!isGuest && status === 'validated' && <div className="inline-flex items-center gap-1 mt-2 px-2 py-1 bg-purple-50 border border-purple-200 rounded text-xs font-bold text-purple-600"><Lock size={10} /> Record Locked</div>}
                    </div>
                    <button onClick={handleClose} className="md:hidden p-2 bg-white rounded-full shadow-sm text-slate-400"><X size={20} /></button>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center"><Clock size={20} /></div>
                    <div>
                        <div className="text-xs text-slate-400 font-bold uppercase">Scheduled Time</div>
                        <div className="text-slate-800 font-semibold">{new Date(record.scheduled_time).toLocaleString()}</div>
                    </div>
                </div>
                <div className="space-y-4">
                    <div>
                        <label className="text-xs font-bold text-slate-500 mb-1.5 block">Status</label>
                        {/* Status dropdown is active unless user is Guest. Allows changing FROM validated. */}
                        <select 
                            disabled={isGuest} 
                            value={status} 
                            onChange={(e) => setStatus(e.target.value)} 
                            className={`w-full bg-white border border-slate-200 text-slate-700 rounded-xl px-3 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500/20 outline-none transition-shadow disabled:bg-slate-100 disabled:text-slate-500
                                ${status === 'validated' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : ''}
                                ${status === 'completed' ? 'border-blue-500 ring-2 ring-blue-500/20' : ''}
                                ${status === 'revision' ? 'border-amber-500 ring-2 ring-amber-500/20' : ''}
                            `}
                        >
                            <option value="scheduled">Scheduled</option>
                            <option value="partial">Partially Analyzed</option>
                            <option value="completed">Completed (Wait Approval)</option>
                            <option value="validated">Validated (Final & Locked)</option>
                            <option value="revision">Revision (Edit Mode)</option>
                            <option value="stopped">Plant Stop / No Sample</option>
                        </select>
                        
                        {/* Helper Text based on status */}
                        {status === 'partial' && <p className="text-[10px] text-amber-600 mt-1 ml-1 flex items-center gap-1"><Activity size={10}/> Analysis in progress</p>}
                        {status === 'completed' && <p className="text-[10px] text-blue-600 mt-1 ml-1 flex items-center gap-1"><CheckCircle2 size={10}/> Data complete. Ready for validation.</p>}
                        {status === 'validated' && <p className="text-[10px] text-emerald-600 mt-1 ml-1 flex items-center gap-1"><ShieldCheck size={10}/> Record approved & locked.</p>}
                        {status === 'revision' && <p className="text-[10px] text-amber-600 mt-1 ml-1 flex items-center gap-1"><FileEdit size={10}/> Unlocked for editing. Note required.</p>}

                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-slate-500 mb-1.5 block">Shift</label>
                            <select disabled={isInputLocked} value={shift} onChange={(e) => setShift(e.target.value)} className={`w-full border rounded-xl px-3 py-2.5 text-sm font-medium outline-none ${!shift && 'border-amber-300 bg-amber-50'} disabled:bg-slate-100 disabled:text-slate-500`}>
                                <option value="">Select</option>
                                {shifts.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 mb-1.5 block">Operator</label>
                            {renderOperatorInput()}
                        </div>
                    </div>
                    <div>
                        <label className="text-xs font-bold text-slate-500 mb-1.5 flex justify-between">
                            Notes
                            {(status === 'revision' || initialRecordStatus === 'validated') && <span className="text-red-500 text-[10px] uppercase">* Required for Revision</span>}
                        </label>
                        <textarea disabled={isInputLocked && status !== 'revision'} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl p-3 text-sm text-slate-600 focus:ring-2 focus:ring-blue-500/20 outline-none resize-none h-24 disabled:bg-slate-100" placeholder="Add observations or reason for revision..."></textarea>
                    </div>
                </div>
                <div className="mt-auto pt-4 flex items-center justify-end gap-3">
                    <button onClick={handleClose} className="px-4 py-2 rounded-lg text-slate-500 font-semibold hover:bg-slate-100 transition-colors text-sm">Cancel</button>
                    {!isGuest && (
                      <button onClick={handleSave} className={`px-6 py-2.5 rounded-xl text-white font-semibold shadow-lg hover:shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center gap-2 ${status === 'validated' ? 'bg-emerald-600 shadow-emerald-500/20' : status === 'revision' ? 'bg-amber-600 shadow-amber-500/20' : 'bg-slate-900 shadow-slate-900/20'}`}>
                          <Save size={18} />
                          <span>
                            {status === 'validated' ? 'Confirm Validation' : status === 'revision' ? 'Save Revision' : 'Save Record'}
                          </span>
                      </button>
                    )}
                </div>
            </div>
            <div className="w-full md:w-2/3 p-6 md:p-8 flex flex-col relative overflow-y-auto bg-white">
                <button onClick={handleClose} className="hidden md:flex absolute top-6 right-6 w-8 h-8 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-400 hover:text-slate-600 items-center justify-center transition-colors"><X size={18} /></button>
                
                {/* --- Quality Inputs --- */}
                <div className="mb-6">
                    <h3 className="text-lg font-bold text-slate-800 mb-1 flex items-center gap-2"><FlaskConical size={16} className="text-blue-500"/> Quality Analysis Inputs</h3>
                    {isInputLocked && <p className="text-xs text-amber-500 flex items-center gap-1 mt-1"><Lock size={12}/> Inputs locked because status is Validated. Change status to Revision to edit.</p>}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6 pb-4">
                    {manualQualityParams.map((param, index) => (
                        <ChemicalInput key={param.id} ref={(el: HTMLInputElement | null) => { inputRefs.current[index] = el }} label={`${param.name} (${param.unit})`} value={qualityValues[param.code] ?? ''} onChange={(v: string) => handleInputChange(param.code, v, 'quality')} onKeyDown={(e) => handleInputKeyDown(e, index, inputRefs)} onPaste={(e) => handleInputPaste(e, index, manualQualityParams, setQualityValues)} placeholder={`e.g. 10.0`} min={param.min_valid} max={param.max_valid} disabled={isInputLocked || status === 'stopped'} />
                    ))}
                    {manualQualityParams.length === 0 && <div className="col-span-2 text-center py-10 text-slate-300 italic border border-dashed border-slate-200 rounded-xl">No manual quality inputs configured.</div>}
                </div>

                {/* --- Production Inputs --- */}
                {manualProdParams.length > 0 && (
                  <>
                    <div className="my-6 border-t border-gray-100 pt-6">
                        <h3 className="text-lg font-bold text-slate-800 mb-1 flex items-center gap-2"><BarChart3 size={16} className="text-green-500"/> Production Inputs</h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6 pb-4">
                        {manualProdParams.map((param, index) => (
                            <ChemicalInput key={param.id} label={`${param.name} (${param.unit})`} value={productionValues[param.code] ?? ''} onChange={(v: string) => handleInputChange(param.code, v, 'production')} onKeyDown={() => {}} onPaste={() => {}} placeholder={`e.g. 150`} disabled={isInputLocked || status === 'stopped'} />
                        ))}
                    </div>
                  </>
                )}

            </div>
        </div>

        <div className="flex-shrink-0 bg-slate-50 border-t border-slate-200 p-4 md:px-8 md:py-6 rounded-b-3xl">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-3 text-slate-800 font-bold text-sm"><Activity size={16} className="text-emerald-500" /> Quality Calculations</div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {calcQualityParams.map(param => (
                        <ResultCard key={param.id} label={param.name} value={qualityValues[param.code]} unit={param.unit} min={param.min_valid} max={param.max_valid}/>
                    ))}
                    {calcQualityParams.length === 0 && <span className="text-xs text-gray-400 col-span-full">No calculated parameters configured.</span>}
                    </div>
                </div>
                 {calcProdParams.length > 0 && (
                    <div className="border-t md:border-t-0 md:border-l border-slate-200 pt-6 md:pt-0 md:pl-6">
                        <div className="flex items-center gap-2 mb-3 text-slate-800 font-bold text-sm"><BarChart3 size={16} className="text-teal-500" /> Production Calculations</div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {calcProdParams.map(param => (
                            <ResultCard key={param.id} label={param.name} value={productionValues[param.code]} unit={param.unit}/>
                        ))}
                        </div>
                    </div>
                 )}
             </div>
        </div>

      </div>
    </div>
  );
};
