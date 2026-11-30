import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnalysisRecord, AnalysisParameter, SampleDefinition, Shift, Operator, UserRole, AccessRules } from '../../types';
import { calculateValues } from '../../services/formulaEngine';
import { getQcWriteCategories, isQcParameterWritable, mergeQcParameterValues } from '../../utils/qcParameterWriteScope';
import { api } from '../../services/apiProvider';
import { ChevronLeft, Save, Activity, Check, AlertCircle } from 'lucide-react';
import './mobile.css';

interface Props {
    sample: SampleDefinition;
    record: AnalysisRecord;
    parameters: AnalysisParameter[];
    onSave: (record: AnalysisRecord) => void;
    onCancel: () => void;
    userRole?: UserRole;
    userAccessRules?: AccessRules;
    userFullName?: string;
    shifts: Shift[];
    operators: Operator[];
}

export const MobileAnalysisForm: React.FC<Props> = ({
    sample, record, parameters, onSave, onCancel,
    userRole, userAccessRules, userFullName, shifts, operators
}) => {
    const [qualityValues, setQualityValues] = useState<Record<string, number | string>>({});
    const [productionValues, setProductionValues] = useState<Record<string, number | string>>({});
    const [status, setStatus] = useState<string>('scheduled');
    const [initialRecordStatus, setInitialRecordStatus] = useState<string>('scheduled');
    const [operator, setOperator] = useState('');
    const [shift, setShift] = useState('');
    const [notes, setNotes] = useState('');
    const [activeSection, setActiveSection] = useState<'quality' | 'production' | 'meta'>('quality');
    const [isSaving, setIsSaving] = useState(false);

    const writeCategories = getQcWriteCategories(userRole, userAccessRules);
    const isGuest = userRole === 'guest';
    const isOperatorRole = userRole === 'operator';
    const isInputLocked = isGuest || (status === 'validated');

    // Scroll ref to top on mount
    const formTopRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (formTopRef.current) formTopRef.current.scrollIntoView({ behavior: 'smooth' });

        // Initialize values
        setQualityValues(record.values || {});
        setProductionValues(record.production_values || {});

        let initialStatus = record.status as string;
        if (initialStatus === 'collected' || initialStatus === 'analyzed') {
            initialStatus = 'partial';
        }

        setInitialRecordStatus(initialStatus);
        setStatus(initialStatus);

        let targetOperator = record.operator || '';
        if (isOperatorRole && userFullName && !record.operator) {
            targetOperator = userFullName;
        }
        setOperator(targetOperator);
        setShift(record.shift || '');
        setNotes(record.notes || '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Auto-calculate status logic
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

    // Formula Engine
    useEffect(() => {
        const allManualValues = { ...qualityValues, ...productionValues };
        if (Object.keys(allManualValues).length > 0) {
            const allCalculations = calculateValues(allManualValues, parameters);

            const nextQualityValues = { ...qualityValues };
            const nextProductionValues = { ...productionValues };
            let qualityChanged = false;
            let productionChanged = false;

            parameters.forEach(p => {
                if (p.is_calculated && isQcParameterWritable(writeCategories, p) && allCalculations[p.code] !== undefined) {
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
    }, [qualityValues, productionValues, parameters, writeCategories]);

    const handleInputChange = (code: string, value: string, type: 'quality' | 'production') => {
        if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
            const setter = type === 'quality' ? setQualityValues : setProductionValues;
            setter(prev => ({ ...prev, [code]: value }));
        }
    };

    const handleSave = async () => {
        if (initialRecordStatus === 'validated' && !notes.trim()) {
            alert("Validator reason required in Notes.");
            return;
        }

        setIsSaving(true);

        const finalQualityValues: Record<string, number> = {};
        Object.entries(qualityValues).forEach(([k, v]) => finalQualityValues[k] = parseFloat(v as string) || 0);

        const finalProductionValues: Record<string, number> = {};
        Object.entries(productionValues).forEach(([k, v]) => finalProductionValues[k] = parseFloat(v as string) || 0);

        const updatedRecord = {
            ...record,
            values: mergeQcParameterValues(writeCategories, parameters, record.values, finalQualityValues),
            production_values: mergeQcParameterValues(writeCategories, parameters, record.production_values, finalProductionValues),
            status: status as any,
            shift,
            operator,
            notes,
            collected_time: new Date().toISOString()
        };

        try {
            await onSave(updatedRecord);
        } catch (error) {
            console.error(error);
            alert("Failed to save.");
            setIsSaving(false);
        }
    };

    const manualQualityParams = useMemo(() => parameters.filter(p => (p.parameter_type === 'quality' || !p.parameter_type) && !p.is_calculated), [parameters]);
    const manualProdParams = useMemo(() => parameters.filter(p => p.parameter_type === 'production_input'), [parameters]);
    const calcParams = useMemo(() => parameters.filter(p => p.is_calculated), [parameters]);

    return (
        <div className="animate-fade-in" style={{ background: 'var(--ios-background)', minHeight: '100%' }}>
            {/* Header */}
            <div className="mobile-header" ref={formTopRef} style={{ background: 'var(--ios-surface)', borderBottom: '0.5px solid var(--ios-separator)', position: 'sticky', top: 0, zIndex: 50, marginTop: '-16px' }}> {/* Negative margin to counteract Layout padding if needed, or just let it stack? Layout has padding-top var(safe-area). Main has no padding. Header is sticky. 
            Actually, MobileLayout has padding-top. MobileAnalysisForm is inside Main. 
            If we want the header to be at the VERY top (under status bar), sticky top:0 works relative to scroll container.
            */}
                <button onClick={onCancel} style={{ background: 'none', border: 'none', padding: '8px', marginLeft: '-8px' }}>
                    <ChevronLeft size={28} color="var(--ios-blue)" />
                </button>
                <div style={{ textAlign: 'center' }}>
                    <h2 style={{ fontSize: '17px', fontWeight: 600, margin: 0 }}>{sample.name}</h2>
                    <span style={{ fontSize: '12px', color: 'var(--ios-text-secondary)' }}>
                        {new Date(record.scheduled_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </span>
                </div>
                <button
                    onClick={handleSave}
                    disabled={isSaving || isInputLocked}
                    style={{ background: 'none', border: 'none', color: isInputLocked ? 'var(--ios-text-secondary)' : 'var(--ios-blue)', fontWeight: 600, fontSize: '17px' }}>
                    {isSaving ? '...' : 'Save'}
                </button>
            </div>

            {/* Segmented Control */}
            <div style={{ padding: '16px 20px' }}>
                <div style={{ background: 'var(--ios-surface-secondary)', borderRadius: '9px', padding: '2px', display: 'flex' }}>
                    <button
                        onClick={() => setActiveSection('quality')}
                        style={{
                            flex: 1,
                            border: 'none',
                            background: activeSection === 'quality' ? '#FFFFFF' : 'transparent',
                            borderRadius: '7px',
                            padding: '6px',
                            fontSize: '13px',
                            fontWeight: 600,
                            boxShadow: activeSection === 'quality' ? '0 3px 8px rgba(0,0,0,0.12)' : 'none',
                            transition: 'all 0.2s'
                        }}>
                        Quality
                    </button>
                    {manualProdParams.length > 0 && (
                        <button
                            onClick={() => setActiveSection('production')}
                            style={{
                                flex: 1,
                                border: 'none',
                                background: activeSection === 'production' ? '#FFFFFF' : 'transparent',
                                borderRadius: '7px',
                                padding: '6px',
                                fontSize: '13px',
                                fontWeight: 600,
                                boxShadow: activeSection === 'production' ? '0 3px 8px rgba(0,0,0,0.12)' : 'none',
                                transition: 'all 0.2s'
                            }}>
                            Production
                        </button>
                    )}
                    <button
                        onClick={() => setActiveSection('meta')}
                        style={{
                            flex: 1,
                            border: 'none',
                            background: activeSection === 'meta' ? '#FFFFFF' : 'transparent',
                            borderRadius: '7px',
                            padding: '6px',
                            fontSize: '13px',
                            fontWeight: 600,
                            boxShadow: activeSection === 'meta' ? '0 3px 8px rgba(0,0,0,0.12)' : 'none',
                            transition: 'all 0.2s'
                        }}>
                        Info
                    </button>
                </div>
            </div>

            <div style={{ paddingBottom: '100px' }}>
                {activeSection === 'quality' && (
                    <div className="animate-fade-in">
                        <div className="mobile-list-group">
                            {manualQualityParams.map(param => (
                                <div key={param.id} className="mobile-list-item" style={{ display: 'block' }}>
                                    <label style={{ display: 'block', fontSize: '13px', color: 'var(--ios-text-secondary)', marginBottom: '8px', textTransform: 'uppercase' }}>
                                        {param.name} <span style={{ opacity: 0.5 }}>({param.unit})</span>
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        disabled={isInputLocked || !isQcParameterWritable(writeCategories, param)}
                                        value={qualityValues[param.code] || ''}
                                        onChange={(e) => handleInputChange(param.code, e.target.value, 'quality')}
                                        placeholder="0.00"
                                        style={{
                                            width: '100%',
                                            fontSize: '22px',
                                            fontWeight: 500,
                                            border: 'none',
                                            outline: 'none',
                                            background: 'transparent',
                                            color: 'var(--ios-text-primary)'
                                        }}
                                    />
                                    {/* Inline Validation Warning */}
                                    {qualityValues[param.code] !== undefined && qualityValues[param.code] !== '' && (
                                        (param.min_valid && parseFloat(qualityValues[param.code] as string) < param.min_valid) ||
                                        (param.max_valid && parseFloat(qualityValues[param.code] as string) > param.max_valid)
                                    ) && (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px', color: 'var(--ios-orange)' }}>
                                                <AlertCircle size={12} />
                                                <span style={{ fontSize: '11px', fontWeight: 600 }}>Out of range ({param.min_valid}-{param.max_valid})</span>
                                            </div>
                                        )}
                                </div>
                            ))}
                            {manualQualityParams.length === 0 && (
                                <div className="mobile-list-item">
                                    <span style={{ color: 'var(--ios-text-secondary)' }}>No manual quality parameters.</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeSection === 'production' && (
                    <div className="animate-fade-in">
                        <div className="mobile-list-group">
                            {manualProdParams.map(param => (
                                <div key={param.id} className="mobile-list-item" style={{ display: 'block' }}>
                                    <label style={{ display: 'block', fontSize: '13px', color: 'var(--ios-text-secondary)', marginBottom: '8px', textTransform: 'uppercase' }}>
                                        {param.name} <span style={{ opacity: 0.5 }}>({param.unit})</span>
                                    </label>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        disabled={isInputLocked || !isQcParameterWritable(writeCategories, param)}
                                        value={productionValues[param.code] || ''}
                                        onChange={(e) => handleInputChange(param.code, e.target.value, 'production')}
                                        placeholder="0.00"
                                        style={{
                                            width: '100%',
                                            fontSize: '22px',
                                            fontWeight: 500,
                                            border: 'none',
                                            outline: 'none',
                                            background: 'transparent',
                                            color: 'var(--ios-text-primary)'
                                        }}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {activeSection === 'meta' && (
                    <div className="animate-fade-in">
                        <div className="mobile-h2">Record Details</div>
                        <div className="mobile-list-group">
                            <div className="mobile-list-item">
                                <span className="mobile-body">Status</span>
                                <select
                                    disabled={isGuest}
                                    value={status}
                                    onChange={(e) => setStatus(e.target.value)}
                                    style={{ border: 'none', background: 'transparent', fontSize: '17px', color: 'var(--ios-blue)', textAlign: 'right', outline: 'none' }}
                                >
                                    <option value="scheduled">Scheduled</option>
                                    <option value="partial">Partial</option>
                                    <option value="completed">Completed</option>
                                    <option value="validated">Validated</option>
                                    <option value="revision">Revision</option>
                                    <option value="stopped">Stopped</option>
                                </select>
                            </div>
                            <div className="mobile-list-item">
                                <span className="mobile-body">Operator</span>
                                {isOperatorRole && userFullName ? (
                                    <span className="mobile-body" style={{ color: 'var(--ios-text-secondary)' }}>{operator}</span>
                                ) : (
                                    <select
                                        value={operator}
                                        onChange={(e) => setOperator(e.target.value)}
                                        style={{ border: 'none', background: 'transparent', fontSize: '17px', color: 'var(--ios-blue)', textAlign: 'right', outline: 'none' }}
                                    >
                                        <option value="">Select...</option>
                                        {operators.map(op => <option key={op.id} value={op.name}>{op.name}</option>)}
                                    </select>
                                )}
                            </div>
                            <div className="mobile-list-item">
                                <span className="mobile-body">Shift</span>
                                <select
                                    value={shift}
                                    onChange={(e) => setShift(e.target.value)}
                                    style={{ border: 'none', background: 'transparent', fontSize: '17px', color: 'var(--ios-blue)', textAlign: 'right', outline: 'none' }}
                                >
                                    <option value="">Select...</option>
                                    {shifts.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                                </select>
                            </div>
                        </div>

                        <div className="mobile-h2">Notes</div>
                        <div className="mobile-card" style={{ padding: 0 }}>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Add observations..."
                                style={{ width: '100%', height: '100px', border: 'none', padding: '16px', borderRadius: '12px', resize: 'none', outline: 'none', background: 'transparent', fontSize: '17px' }}
                            />
                        </div>
                    </div>
                )}

                {/* Calculation Results Preview */}
                {calcParams.length > 0 && (
                    <div style={{ padding: '0 20px', marginTop: '24px' }}>
                        <div className="mobile-h2" style={{ margin: '0 0 12px 0' }}>Calculated Results</div>
                        <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '12px' }}>
                            {calcParams.map(param => {
                                const val = param.parameter_type === 'production_calculated' ? productionValues[param.code] : qualityValues[param.code];
                                return (
                                    <div key={param.id} style={{ background: 'var(--ios-surface)', padding: '12px', borderRadius: '12px', minWidth: '100px', boxShadow: 'var(--ios-shadow-sm)' }}>
                                        <div style={{ fontSize: '11px', color: 'var(--ios-text-secondary)', fontWeight: 700, textTransform: 'uppercase', marginBottom: '4px' }}>{param.name}</div>
                                        <div style={{ fontSize: '18px', fontWeight: 600 }}>
                                            {typeof val === 'number' ? val.toFixed(2) : (val || '-')}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
