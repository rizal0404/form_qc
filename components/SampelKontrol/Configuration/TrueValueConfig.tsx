import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleTrueValue, ControlSampleType, ControlSampleParameter } from '../../../types';
import { Target, Plus, Trash2, Edit3, Check, X, RefreshCw, AlertTriangle, Calendar, Info, FileText } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

export default function TrueValueConfig({ selectedType }: Props) {
    const [trueValues, setTrueValues] = useState<ControlSampleTrueValue[]>([]);
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingValue, setEditingValue] = useState<Partial<ControlSampleTrueValue> | null>(null);
    const [editingFormValues, setEditingFormValues] = useState<Record<string, string>>({});
    const [showForm, setShowForm] = useState(false);
    const inputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
        if (selectedType) {
            loadData();
        } else {
            setTrueValues([]);
            setParameters([]);
        }
    }, [selectedType]);

    const loadData = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const [tvData, paramData] = await Promise.all([
                controlSampleApi.trueValues.getByType(selectedType.id),
                controlSampleApi.parameters.getByType(selectedType.id),
            ]);
            setTrueValues(tvData);
            setParameters(paramData);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat data referensi');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!editingValue || !selectedType) return;
        setLoading(true);
        try {
            if (editingValue.id) {
                // Convert string values back to numbers
                const numericValues: Record<string, number> = {};
                Object.entries(editingFormValues).forEach(([code, val]) => {
                    const num = parseFloat(val as string);
                    if (!isNaN(num)) numericValues[code] = num;
                });

                await controlSampleApi.trueValues.update(editingValue.id, {
                    ...editingValue,
                    values: numericValues,
                });
            } else {
                const numericValues: Record<string, number> = {};
                Object.entries(editingFormValues).forEach(([code, val]) => {
                    const num = parseFloat(val as string);
                    if (!isNaN(num)) numericValues[code] = num;
                });

                await controlSampleApi.trueValues.create({
                    ...editingValue,
                    control_sample_type_id: selectedType.id,
                    values: numericValues,
                } as Omit<ControlSampleTrueValue, 'id' | 'created_at' | 'updated_at'>);
            }
            setShowForm(false);
            setEditingValue(null);
            setEditingFormValues({});
            await loadData();
        } catch (err: any) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus set referensi ini?')) return;
        setLoading(true);
        try {
            await controlSampleApi.trueValues.delete(id);
            await loadData();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Penghapusan gagal');
        } finally {
            setLoading(false);
        }
    };

    const handleValueChange = (code: string, value: string) => {
        if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
            setEditingFormValues(prev => ({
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

        const pasteValues = clipboardData
            .split(/[\t\n\r]+/)
            .map(v => v.trim().replace(',', '.'))
            .filter(v => v !== '');

        if (pasteValues.length === 0) return;

        setEditingFormValues(prev => {
            const next = { ...prev };
            pasteValues.forEach((val, i) => {
                const targetIdx = startIndex + i;
                if (targetIdx < params.length) {
                    const param = params[targetIdx];
                    if (!isNaN(parseFloat(val)) || val === '') {
                        next[param.code] = val;
                    }
                }
            });
            return next;
        });
    };

    if (!selectedType) return null;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
                        <Target size={20} />
                    </div>
                    <div>
                        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">Referensi Nilai Sebenarnya</h2>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{selectedType.name} Tolok Ukur</p>
                    </div>
                </div>

                <div className="flex gap-2">
                    <button
                        onClick={() => {
                            setEditingValue({
                                effective_date: new Date().toISOString().split('T')[0],
                                values: {},
                            });
                            setEditingFormValues({});
                            setShowForm(true);
                        }}
                        className="flex items-center gap-2 px-6 py-3 bg-slate-900 dark:bg-emerald-600 hover:opacity-90 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg"
                    >
                        <Plus size={16} /> Set Referensi Baru
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3 animate-in fade-in zoom-in">
                    <AlertTriangle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            {showForm && (
                <div className="p-8 bg-slate-50/50 dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 rounded-[2.5rem] animate-in slide-in-from-top-4 duration-300">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tanggal Efektif</label>
                            <div className="relative">
                                <input
                                    type="date"
                                    value={editingValue?.effective_date || ''}
                                    onChange={(e) => setEditingValue({ ...editingValue, effective_date: e.target.value })}
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all"
                                />
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none">
                                    <Calendar size={14} />
                                </div>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Tanggal Berakhir <span className="text-[8px] opacity-50">(Opsional)</span></label>
                            <div className="relative">
                                <input
                                    type="date"
                                    value={editingValue?.end_date || ''}
                                    onChange={(e) => setEditingValue({ ...editingValue, end_date: e.target.value || undefined })}
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all"
                                />
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none">
                                    <Calendar size={14} />
                                </div>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Referensi LOI</label>
                            <div className="relative">
                                <input
                                    type="number"
                                    step="0.01"
                                    value={editingValue?.loi_value ?? ''}
                                    onChange={(e) => setEditingValue({ ...editingValue, loi_value: e.target.value ? parseFloat(e.target.value) : undefined })}
                                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-mono font-bold focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all"
                                    placeholder="0.00 %"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="mb-8">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="h-6 w-1 bg-emerald-500 rounded-full"></div>
                            <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Parameter Baseline</h3>
                            <div className="h-[1px] flex-1 bg-slate-100 dark:bg-slate-800"></div>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            {parameters.filter(p => !p.is_calculated).map((param, index) => (
                                <div key={param.id} className="space-y-1.5 group">
                                    <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 group-hover:text-emerald-500 transition-colors">
                                        {param.code}
                                    </label>
                                    <input
                                        ref={(el) => { inputRefs.current[index] = el }}
                                        type="text"
                                        inputMode="decimal"
                                        value={editingFormValues[param.code] ?? ''}
                                        onChange={(e) => handleValueChange(param.code, e.target.value)}
                                        onKeyDown={(e) => handleKeyDown(e, index)}
                                        onPaste={(e) => handlePaste(e, index, parameters.filter(p => !p.is_calculated))}
                                        onFocus={(e) => e.target.select()}
                                        className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl text-sm font-mono font-bold focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all"
                                        placeholder={param.unit || '0.00'}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2 mb-8">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Dokumentasi / Catatan</label>
                        <textarea
                            value={editingValue?.notes || ''}
                            onChange={(e) => setEditingValue({ ...editingValue, notes: e.target.value })}
                            rows={3}
                            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-2xl p-4 text-sm font-medium focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all resize-none"
                            placeholder="Nomor sertifikat, tanggal kalibrasi laboratorium, atau sumber material..."
                        />
                    </div>

                    <div className="flex gap-3 text-xs">
                        <button onClick={handleSave} disabled={loading} className="flex-1 px-4 py-4 bg-emerald-600 text-white rounded-2xl font-black uppercase tracking-widest hover:bg-emerald-500 transition-all flex items-center justify-center gap-2">
                            {loading ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}
                            Sinkronkan Matriks
                        </button>
                        <button onClick={() => { setShowForm(false); setEditingValue(null); }} className="px-6 py-4 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-2xl font-black uppercase tracking-widest hover:bg-slate-300 dark:hover:bg-slate-600 transition-all">
                            Batal
                        </button>
                    </div>
                </div>
            )}

            <div className="space-y-4">
                {loading && !showForm ? (
                    <div className="py-20 flex flex-col items-center justify-center gap-4 opacity-50">
                        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Menanyakan database...</span>
                    </div>
                ) : trueValues.length === 0 ? (
                    <div className="py-24 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-[3rem] flex flex-col items-center justify-center text-center px-12">
                        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-6">
                            <Target size={32} />
                        </div>
                        <h4 className="text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest text-sm mb-2">Belum Ada Set Referensi</h4>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Tambahkan sertifikat nilai sebenarnya pertama Anda untuk memulai pemantauan statistik.</p>
                    </div>
                ) : (
                    trueValues.map((tv) => (
                        <div key={tv.id} className="group relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2.5rem] p-8 hover:shadow-2xl hover:shadow-emerald-500/10 transition-all duration-500">
                            <div className="flex flex-col lg:flex-row justify-between gap-6 mb-8">
                                <div className="flex items-start gap-4">
                                    <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                                        <FileText size={20} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-3 mb-1">
                                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest ${!tv.end_date ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                                                {!tv.end_date ? 'Aktif' : 'Kedaluwarsa'}
                                            </span>
                                            <span className="text-sm font-black text-slate-700 dark:text-slate-100">
                                                {new Date(tv.effective_date).toLocaleDateString(undefined, { dateStyle: 'long' })}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                            <span>Periode: {tv.effective_date} {tv.end_date ? `— ${tv.end_date}` : '(Berjalan)'}</span>
                                            {tv.loi_value && (
                                                <>
                                                    <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                                                    <span className="text-emerald-600 font-black">Kandungan LOI: {tv.loi_value}%</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => {
                                            setEditingValue(tv);
                                            // Convert numeric values to strings for form editing
                                            const formValues: Record<string, string> = {};
                                            Object.entries(tv.values).forEach(([code, val]) => {
                                                formValues[code] = val !== null ? val.toString() : '';
                                            });
                                            setEditingFormValues(formValues);
                                            setShowForm(true);
                                        }}
                                        className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-slate-200 transition-all flex items-center gap-2"
                                    >
                                        <Edit3 size={14} /> Edit Sertifikat
                                    </button>
                                    <button onClick={() => handleDelete(tv.id)} className="px-4 py-2 bg-red-50 text-red-500 font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-red-100 transition-all flex items-center gap-2">
                                        <Trash2 size={14} /> Hapus
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                                {Object.entries(tv.values).map(([code, value]) => (
                                    <div key={code} className="bg-slate-50/50 dark:bg-slate-800/20 border border-slate-100 dark:border-slate-800 p-3 rounded-2xl flex flex-col items-center transition-all group-hover:border-emerald-500/20">
                                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-tighter mb-1">{code}</span>
                                        <span className="text-sm font-mono font-black text-slate-800 dark:text-slate-100">{(value as number)?.toFixed(2)}</span>
                                    </div>
                                ))}
                            </div>

                            {tv.notes && (
                                <div className="mt-6 p-4 bg-slate-50/30 dark:bg-slate-800/10 rounded-2xl border-l-4 border-emerald-500/20 flex gap-3">
                                    <Info size={14} className="text-slate-300 mt-1 shrink-0" />
                                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed italic">
                                        {tv.notes}
                                    </p>
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
