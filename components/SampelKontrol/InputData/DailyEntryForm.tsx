import React, { useState, useEffect, useRef } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type {
    ControlSampleType,
    ControlSampleParameter,
    ControlSampleRecord,
    ControlSampleTrueValue,
    ControlSampleRecordInput
} from '../../../types';
import { Save, RefreshCw, Clipboard, Calendar, User, Info, AlertCircle, CheckCircle2, ChevronRight, FlaskConical } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
    operators?: { id: string; name: string }[];
}

// Sub-component for individual parameter inputs
const ParameterInput = React.forwardRef<HTMLInputElement, {
    label: string,
    code: string,
    unit: string,
    value: string | number,
    onChange: (val: string) => void,
    onKeyDown: (e: React.KeyboardEvent) => void,
    onPaste: (e: React.ClipboardEvent) => void,
    placeholder?: string,
    referenceValue?: number | null
}>(({ label, code, unit, value, onChange, onKeyDown, onPaste, placeholder, referenceValue }, ref) => {
    return (
        <div className="flex flex-col gap-1.5 group">
            <div className="flex justify-between items-center px-1">
                <label className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest transition-colors group-hover:text-blue-500">
                    {code} <span className="text-[9px] font-medium lowercase opacity-60">({unit})</span>
                </label>
                {referenceValue !== undefined && referenceValue !== null && (
                    <span className="text-[9px] font-bold text-amber-500/80 bg-amber-500/5 px-1.5 py-0.5 rounded transition-all group-hover:bg-amber-500/10">
                        Ref: {referenceValue}
                    </span>
                )}
            </div>
            <div className="relative">
                <input
                    ref={ref}
                    type="text"
                    inputMode="decimal"
                    value={String(value ?? '')}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={onKeyDown}
                    onPaste={onPaste}
                    onFocus={(e) => e.target.select()}
                    placeholder={placeholder || "0.00"}
                    className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 font-mono font-bold rounded-xl px-4 py-3 text-sm
                        focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 transition-all duration-200
                        placeholder:text-slate-300 dark:placeholder:text-slate-600 text-slate-700 dark:text-slate-200"
                />
            </div>
        </div>
    );
});

export default function DailyEntryForm({ selectedType, operators = [] }: Props) {
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [activeTrueValue, setActiveTrueValue] = useState<ControlSampleTrueValue | null>(null);
    const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [existingRecord, setExistingRecord] = useState<ControlSampleRecord | null>(null);
    const [values, setValues] = useState<Record<string, string>>({});
    const [analyst, setAnalyst] = useState<string>('');
    const [notes, setNotes] = useState<string>('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        if (selectedType) {
            loadData();
        } else {
            setParameters([]);
            setActiveTrueValue(null);
            resetForm();
        }
    }, [selectedType]);

    useEffect(() => {
        if (selectedType && selectedDate) {
            loadRecordForDate();
        }
    }, [selectedDate, selectedType]);

    const loadData = async () => {
        if (!selectedType) return;
        setLoading(true);
        try {
            const [paramData, trueValueData] = await Promise.all([
                controlSampleApi.parameters.getByType(selectedType.id),
                controlSampleApi.trueValues.getActive(selectedType.id),
            ]);
            setParameters(paramData);
            setActiveTrueValue(trueValueData);
        } catch (err: any) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setLoading(false);
        }
    };

    const loadRecordForDate = async () => {
        if (!selectedType) return;
        try {
            const record = await controlSampleApi.records.getByDate(selectedType.id, selectedDate);
            if (record) {
                setExistingRecord(record);
                // Convert numeric values from DB to strings for the form
                const formValues: Record<string, string> = {};
                Object.entries(record.values || {}).forEach(([code, val]) => {
                    formValues[code] = val !== null ? val.toString() : '';
                });
                setValues(formValues);
                setAnalyst(record.analyst || '');
                setNotes(record.notes || '');
            } else {
                setExistingRecord(null);
                resetForm();
            }
        } catch (err) {
            console.error('Error loading record:', err);
        }
    };

    const resetForm = () => {
        setValues({});
        setAnalyst('');
        setNotes('');
        setExistingRecord(null);
    };

    const handleValueChange = (code: string, value: string) => {
        // Validation for numbers (allow empty, single dot, and negative sign)
        if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
            setValues(prev => ({
                ...prev,
                [code]: value,
            }));
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
        if (['ArrowRight', 'ArrowDown', 'Enter'].includes(e.key)) {
            e.preventDefault();
            const nextInput = inputRefs.current[index + 1];
            if (nextInput) nextInput.focus();
        } else if (['ArrowLeft', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            const prevInput = inputRefs.current[index - 1];
            if (prevInput) prevInput.focus();
        }
    };

    const handlePaste = (e: React.ClipboardEvent, startIndex: number, params: ControlSampleParameter[]) => {
        e.preventDefault();
        const clipboardData = e.clipboardData.getData('text/plain');
        if (!clipboardData) return;

        // Smart parser for Excel/Tabular data
        const pasteValues = clipboardData
            .split(/[\t\n\r]+/)
            .map(v => v.trim().replace(',', '.'))
            .filter(v => v !== '');

        if (pasteValues.length === 0) return;

        setValues(prev => {
            const next = { ...prev };
            pasteValues.forEach((val, i) => {
                const targetIdx = startIndex + i;
                if (targetIdx < params.length) {
                    const param = params[targetIdx];
                    // Clean and normalize value for the form state
                    const cleanVal = val.replace(',', '.');
                    if (!isNaN(parseFloat(cleanVal)) || cleanVal === '') {
                        next[param.code] = cleanVal;
                    }
                }
            });
            return next;
        });
    };

    const handleSubmit = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        setSuccess(null);

        try {
            // Convert string values back to numbers (or null) for API
            const numericValues: Record<string, number | null> = {};
            Object.entries(values).forEach(([code, val]) => {
                const num = parseFloat(val as string);
                numericValues[code] = isNaN(num) ? null : num;
            });

            const recordData: ControlSampleRecordInput = {
                control_sample_type_id: selectedType.id,
                true_value_id: activeTrueValue?.id,
                analysis_date: selectedDate,
                analyst: analyst || undefined,
                values: numericValues,
                notes: notes || undefined,
            };

            await controlSampleApi.records.upsert(recordData);
            setSuccess('Data berhasil disinkronkan!');
            await loadRecordForDate();

            // Auto hide success message
            setTimeout(() => setSuccess(null), 3000);
        } catch (err: any) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setLoading(false);
        }
    };

    const calculateValue = (formula: string): number | null => {
        try {
            let expression = formula;
            for (const [code, value] of Object.entries(values)) {
                if (value !== '') {
                    const num = parseFloat(value as string);
                    if (!isNaN(num)) {
                        expression = expression.replace(new RegExp(`\\b${code}\\b`, 'g'), num.toString());
                    }
                }
            }
            if (/[a-zA-Z]/.test(expression)) return null;
            // eslint-disable-next-line no-eval
            const result = eval(expression);
            return typeof result === 'number' && !isNaN(result) ? Number(result.toFixed(2)) : null;
        } catch {
            return null;
        }
    };

    if (!selectedType) {
        return (
            <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 p-12 text-center shadow-sm">
                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                    <FlaskConical size={32} />
                </div>
                <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 mb-2">Siap untuk Entri</h3>
                <p className="text-slate-500 dark:text-slate-400 max-w-xs mx-auto text-sm">Pilih konfigurasi sampel kontrol untuk memulai entri data laboratorium.</p>
            </div>
        );
    }

    const inputParams = parameters.filter(p => !p.is_calculated);
    const calcParams = parameters.filter(p => p.is_calculated);

    return (
        <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-xl shadow-slate-200/20 dark:shadow-none overflow-hidden transition-all duration-300">
            {/* Header Section */}
            <div className="bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800/50 p-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
                            <Clipboard size={22} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">
                                {selectedType.name}
                            </h2>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{selectedType.code}</span>
                                <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                                <span className="text-[10px] font-bold text-blue-500 uppercase tracking-widest">Formulir Entri</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                        <div className="space-y-1">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Tanggal Analisis</label>
                            <div className="relative">
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2 text-sm font-bold outline-none focus:ring-4 focus:ring-blue-500/10 transition-all cursor-pointer"
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                    <Calendar size={14} />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Analis Laboratorium</label>
                            <div className="relative">
                                {operators.length > 0 ? (
                                    <select
                                        value={analyst}
                                        onChange={(e) => setAnalyst(e.target.value)}
                                        className="appearance-none bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-10 py-2 text-sm font-bold outline-none focus:ring-4 focus:ring-blue-500/10 transition-all cursor-pointer min-w-[200px]"
                                    >
                                        <option value="">Pilih Analis</option>
                                        {operators.map(op => (
                                            <option key={op.id} value={op.name}>{op.name}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        value={analyst}
                                        onChange={(e) => setAnalyst(e.target.value)}
                                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-10 py-2 text-sm font-bold outline-none focus:ring-4 focus:ring-blue-500/10 transition-all min-w-[200px]"
                                        placeholder="Masukkan nama analis"
                                    />
                                )}
                                <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                    <User size={14} />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Notification Area */}
            {(error || success || existingRecord) && (
                <div className="px-8 pt-6">
                    {error && (
                        <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl animate-in fade-in zoom-in duration-300">
                            <AlertCircle size={18} className="text-red-500" />
                            <p className="text-sm font-bold text-red-700 dark:text-red-400">{error}</p>
                        </div>
                    )}
                    {success && (
                        <div className="flex items-center gap-3 p-4 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-900/20 rounded-2xl animate-in fade-in zoom-in duration-300">
                            <CheckCircle2 size={18} className="text-emerald-500" />
                            <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">{success}</p>
                        </div>
                    )}
                    {existingRecord && !success && (
                        <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/20 rounded-2xl">
                            <Info size={18} className="text-amber-500" />
                            <p className="text-sm font-bold text-amber-700 dark:text-amber-400">Memperbarui catatan yang ada untuk {selectedDate}</p>
                        </div>
                    )}
                </div>
            )}

            <div className="p-8">
                {/* Reference Information */}
                {activeTrueValue && (
                    <div className="mb-10 bg-slate-50 dark:bg-slate-800/20 rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
                        <div className="bg-slate-100 dark:bg-slate-800/40 px-6 py-3 flex items-center justify-between border-b border-slate-200/50 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">Referensi Nilai Sebenarnya Utama</span>
                            </div>
                            <span className="text-[10px] font-bold text-slate-400">Efektif Sejak: {new Date(activeTrueValue.effective_date).toLocaleDateString()}</span>
                        </div>
                        <div className="p-4 overflow-x-auto no-scrollbar">
                            <div className="flex gap-4">
                                {inputParams.map(param => (
                                    <div key={param.id} className="min-w-[80px] bg-white dark:bg-slate-900/40 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800/50 text-center shadow-sm">
                                        <div className="text-[9px] font-black text-slate-400 uppercase tracking-tighter mb-1">{param.code}</div>
                                        <div className="text-sm font-mono font-black text-slate-700 dark:text-slate-200">
                                            {activeTrueValue.values[param.code] ?? '-'}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* Primary Data Entry Grid */}
                <div className="mb-12">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="h-6 w-1 bg-blue-500 rounded-full"></div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase tracking-widest">Nilai Oksida Utama</h3>
                        <div className="h-[1px] flex-1 bg-slate-100 dark:bg-slate-800"></div>
                        <span className="text-[10px] font-bold text-slate-400 italic">Mendukung copy-paste Excel</span>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-5">
                        {inputParams.map((param, index) => (
                            <ParameterInput
                                key={param.id}
                                ref={(el) => { inputRefs.current[index] = el }}
                                label={param.name}
                                code={param.code}
                                unit={param.unit}
                                value={values[param.code] ?? ''}
                                onChange={(v) => handleValueChange(param.code, v)}
                                onKeyDown={(e) => handleKeyDown(e, index)}
                                onPaste={(e) => handlePaste(e, index, inputParams)}
                                referenceValue={activeTrueValue?.values[param.code]}
                            />
                        ))}
                    </div>
                </div>

                {/* Computational Results */}
                {calcParams.length > 0 && (
                    <div className="mb-12 pt-8 border-t border-dashed border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="h-6 w-1 bg-purple-500 rounded-full"></div>
                            <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 uppercase tracking-widest">Hasil Perhitungan</h3>
                            <div className="h-[1px] flex-1 bg-slate-100 dark:bg-slate-800"></div>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
                            {calcParams.map(param => {
                                const calcValue = param.formula ? calculateValue(param.formula) : null;
                                return (
                                    <div key={param.id} className="bg-purple-50 dark:bg-purple-900/10 border border-purple-100 dark:border-purple-900/30 p-5 rounded-2xl relative overflow-hidden group">
                                        <div className="absolute top-0 right-0 w-16 h-16 bg-purple-500/5 -mr-4 -mt-4 rounded-full transition-transform group-hover:scale-150"></div>
                                        <div className="text-[10px] font-black text-purple-400 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                                            {param.code}
                                            <ChevronRight size={10} />
                                        </div>
                                        <div className="text-2xl font-mono font-black text-purple-900 dark:text-purple-300 mb-1">
                                            {calcValue !== null ? calcValue.toFixed(2) : '-'}
                                        </div>
                                        <div className="text-[9px] font-bold text-purple-400/60 uppercase">{param.name}</div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Observations & Actions */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-end pt-4">
                    <div className="lg:col-span-2 space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Catatan Observasi</label>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={3}
                            className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-2xl p-4 text-sm text-slate-600 dark:text-slate-300 focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 outline-none resize-none placeholder:text-slate-400 font-medium transition-all"
                            placeholder="Tambahkan observasi laboratorium atau catatan deviasi di sini..."
                        />
                    </div>

                    <div className="flex gap-3">
                        <button
                            onClick={handleSubmit}
                            disabled={loading}
                            className="flex-1 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 text-white font-black py-4 rounded-2xl shadow-xl shadow-slate-900/10 dark:shadow-blue-900/20 transition-all active:scale-[0.98] flex items-center justify-center gap-3"
                        >
                            {loading ? (
                                <RefreshCw size={20} className="animate-spin" />
                            ) : (
                                <Save size={20} />
                            )}
                            <span className="uppercase tracking-widest text-xs">
                                {existingRecord ? 'Sinkronkan Pembaruan' : 'Simpan Aman'}
                            </span>
                        </button>
                        <button
                            onClick={resetForm}
                            className="px-6 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 font-black rounded-2xl transition-all active:scale-[0.98] flex items-center justify-center"
                            title="Reset Formulir"
                        >
                            <RefreshCw size={18} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
