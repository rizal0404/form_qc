import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleParameter, ControlSampleType } from '../../../types';
import { ListFilter, Plus, Trash2, Edit3, Check, X, RefreshCw, AlertTriangle, Cpu, FlaskConical, ChevronRight, ChevronUp, ChevronDown } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

const COMMON_PARAMETERS = [
    { code: 'SiO2', name: 'SiO2', unit: '%', is_calculated: false },
    { code: 'Al2O3', name: 'Al2O3', unit: '%', is_calculated: false },
    { code: 'Fe2O3', name: 'Fe2O3', unit: '%', is_calculated: false },
    { code: 'CaO', name: 'CaO', unit: '%', is_calculated: false },
    { code: 'MgO', name: 'MgO', unit: '%', is_calculated: false },
    { code: 'K2O', name: 'K2O', unit: '%', is_calculated: false },
    { code: 'Na2O', name: 'Na2O', unit: '%', is_calculated: false },
    { code: 'SO3', name: 'SO3', unit: '%', is_calculated: false },
    { code: 'Cl', name: 'Cl', unit: '%', is_calculated: false },
    { code: 'LOI', name: 'LOI', unit: '%', is_calculated: false },
    { code: 'SUM', name: 'SUM', unit: '%', is_calculated: false },
    { code: 'LSF', name: 'LSF', unit: '', is_calculated: true, formula: '(CaO * 100) / (2.8 * SiO2 + 1.18 * Al2O3 + 0.65 * Fe2O3)' },
    { code: 'SM', name: 'SM', unit: '', is_calculated: true, formula: 'SiO2 / (Al2O3 + Fe2O3)' },
    { code: 'AM', name: 'AM', unit: '', is_calculated: true, formula: 'Al2O3 / Fe2O3' },
    { code: 'FCaO', name: 'Free CaO', unit: '%', is_calculated: false },
];

export default function ParameterConfig({ selectedType }: Props) {
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingParam, setEditingParam] = useState<Partial<ControlSampleParameter> | null>(null);
    const [showForm, setShowForm] = useState(false);

    useEffect(() => {
        if (selectedType) {
            loadParameters();
        } else {
            setParameters([]);
        }
    }, [selectedType]);

    const loadParameters = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const data = await controlSampleApi.parameters.getByType(selectedType.id);
            setParameters(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat parameter');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!editingParam || !selectedType) return;
        setLoading(true);
        try {
            if (editingParam.id) {
                await controlSampleApi.parameters.update(editingParam.id, editingParam);
            } else {
                await controlSampleApi.parameters.create({
                    ...editingParam,
                    control_sample_type_id: selectedType.id,
                    is_active: true,
                    order_index: parameters.length,
                } as Omit<ControlSampleParameter, 'id' | 'created_at'>);
            }
            setShowForm(false);
            setEditingParam(null);
            await loadParameters();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menyimpan parameter');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus parameter ini?')) return;
        setLoading(true);
        try {
            await controlSampleApi.parameters.delete(id);
            await loadParameters();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Penghapusan gagal');
        } finally {
            setLoading(false);
        }
    };

    const handleMove = async (index: number, direction: 'up' | 'down') => {
        const newIndex = direction === 'up' ? index - 1 : index + 1;
        if (newIndex < 0 || newIndex >= parameters.length) return;

        setLoading(true);
        try {
            const param1 = parameters[index];
            const param2 = parameters[newIndex];

            // Swap order_index
            await Promise.all([
                controlSampleApi.parameters.update(param1.id, { order_index: param2.order_index }),
                controlSampleApi.parameters.update(param2.id, { order_index: param1.order_index })
            ]);

            await loadParameters();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memindahkan parameter');
        } finally {
            setLoading(false);
        }
    };

    const handleInitializeCommon = async () => {
        if (!selectedType) return;
        if (!confirm('Add standard XRF parameter templates? This will not remove existing ones.')) return;
        setLoading(true);
        try {
            const existingCodes = parameters.map(p => p.code);
            const toAdd = COMMON_PARAMETERS
                .filter(p => !existingCodes.includes(p.code))
                .map((p, i) => ({
                    control_sample_type_id: selectedType.id,
                    name: p.name,
                    code: p.code,
                    unit: p.unit,
                    is_calculated: p.is_calculated,
                    formula: p.formula,
                    order_index: parameters.length + i,
                    is_active: true,
                }));

            if (toAdd.length > 0) {
                await controlSampleApi.parameters.bulkCreate(toAdd);
            }
            await loadParameters();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Inisialisasi gagal');
        } finally {
            setLoading(false);
        }
    };

    if (!selectedType) return null;

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
                        <ListFilter size={20} />
                    </div>
                    <div>
                        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">Matriks Parameter</h2>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Definisi {selectedType.name}</p>
                    </div>
                </div>

                <div className="flex gap-2">
                    <button
                        onClick={() => {
                            setEditingParam({ name: '', code: '', unit: '%', is_calculated: false });
                            setShowForm(true);
                        }}
                        className="flex items-center gap-2 px-6 py-3 bg-slate-900 dark:bg-blue-600 hover:opacity-90 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg"
                    >
                        <Plus size={16} /> Parameter Baru
                    </button>
                    <button
                        onClick={handleInitializeCommon}
                        className="flex items-center gap-2 px-6 py-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 rounded-2xl font-black text-xs uppercase tracking-widest transition-all border border-blue-100 dark:border-blue-800/50"
                    >
                        <FlaskConical size={16} /> Muat Template
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3">
                    <AlertTriangle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            {showForm && (
                <div className="p-8 bg-slate-50/50 dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 rounded-[2rem] animate-in slide-in-from-top-4 duration-300">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Simbol</label>
                            <input
                                type="text"
                                value={editingParam?.code || ''}
                                onChange={(e) => setEditingParam({ ...editingParam, code: e.target.value })}
                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-mono font-bold focus:ring-4 focus:ring-blue-500/10 outline-none transition-all"
                                placeholder="SiO2"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nama Lengkap</label>
                            <input
                                type="text"
                                value={editingParam?.name || ''}
                                onChange={(e) => setEditingParam({ ...editingParam, name: e.target.value })}
                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-blue-500/10 outline-none transition-all"
                                placeholder="Silica Dioxide"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Satuan</label>
                            <input
                                type="text"
                                value={editingParam?.unit || ''}
                                onChange={(e) => setEditingParam({ ...editingParam, unit: e.target.value })}
                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-blue-500/10 outline-none transition-all"
                                placeholder="%"
                            />
                        </div>
                        <div className="flex items-center pt-6">
                            <label className="flex items-center gap-3 cursor-pointer group">
                                <div className="relative">
                                    <input
                                        type="checkbox"
                                        checked={editingParam?.is_calculated || false}
                                        onChange={(e) => setEditingParam({ ...editingParam, is_calculated: e.target.checked })}
                                        className="sr-only peer"
                                    />
                                    <div className="w-10 h-6 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:bg-blue-600 transition-all after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full"></div>
                                </div>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest group-hover:text-blue-500 transition-colors">Kalkulasi</span>
                            </label>
                        </div>

                        {editingParam?.is_calculated && (
                            <div className="md:col-span-4 space-y-2">
                                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Rumus Aljabar</label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        value={editingParam?.formula || ''}
                                        onChange={(e) => setEditingParam({ ...editingParam, formula: e.target.value })}
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-mono font-black text-blue-600 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all"
                                        placeholder="e.g. SiO2 / (Al2O3 + Fe2O3)"
                                    />
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300">
                                        <Cpu size={14} />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                    <div className="flex gap-3">
                        <button onClick={handleSave} disabled={loading} className="flex-1 px-4 py-4 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-500 transition-all flex items-center justify-center gap-2">
                            {loading ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}
                            Sinkronkan Matriks
                        </button>
                        <button onClick={() => { setShowForm(false); setEditingParam(null); }} className="px-6 py-4 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-300 dark:hover:bg-slate-600 transition-all">
                            Batal
                        </button>
                    </div>
                </div>
            )}

            <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <table className="w-full">
                    <thead>
                        <tr className="bg-slate-50/50 dark:bg-slate-800/30">
                            <th className="px-8 py-4 text-left border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Urutan</span></th>
                            <th className="px-4 py-4 text-left border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Simbol</span></th>
                            <th className="px-4 py-4 text-left border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nama Parameter</span></th>
                            <th className="px-4 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Satuan</span></th>
                            <th className="px-4 py-4 text-center border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tipe</span></th>
                            <th className="px-8 py-4 text-right border-b border-slate-100 dark:border-slate-800/50"><span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Aksi</span></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                        {parameters.map((param, idx) => (
                            <tr key={param.id} className="group hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors">
                                <td className="px-8 py-4"><span className="text-xs font-black text-slate-300 tabular-nums">#{(idx + 1).toString().padStart(2, '0')}</span></td>
                                <td className="px-4 py-4"><span className="text-sm font-mono font-black text-slate-700 dark:text-slate-200">{param.code}</span></td>
                                <td className="px-4 py-4"><span className="text-sm font-bold text-slate-500 dark:text-slate-400">{param.name}</span></td>
                                <td className="px-4 py-4 text-center"><span className="text-xs font-bold text-slate-400">{param.unit || '—'}</span></td>
                                <td className="px-4 py-4 text-center">
                                    {param.is_calculated ? (
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-purple-50 dark:bg-purple-900/10 text-purple-600 rounded-lg text-[10px] font-black uppercase tracking-tighter border border-purple-100 dark:border-purple-900/20">
                                            <Cpu size={10} /> Dihitung
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 dark:bg-blue-900/10 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-tighter border border-blue-100 dark:border-blue-900/20">
                                            <Check size={10} /> Entri Data
                                        </span>
                                    )}
                                </td>
                                <td className="px-8 py-4 text-right">
                                    <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => handleMove(idx, 'up')}
                                            disabled={idx === 0 || loading}
                                            className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-blue-500 rounded-xl transition-all disabled:opacity-30"
                                            title="Pindahkan ke Atas"
                                        >
                                            <ChevronUp size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleMove(idx, 'down')}
                                            disabled={idx === parameters.length - 1 || loading}
                                            className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-blue-500 rounded-xl transition-all disabled:opacity-30"
                                            title="Pindahkan ke Bawah"
                                        >
                                            <ChevronDown size={14} />
                                        </button>
                                        <button onClick={() => { setEditingParam(param); setShowForm(true); }} className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-blue-500 rounded-xl transition-all" title="Edit Parameter"><Edit3 size={14} /></button>
                                        <button onClick={() => handleDelete(param.id)} className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-red-500 rounded-xl transition-all" title="Hapus Parameter"><Trash2 size={14} /></button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {parameters.length === 0 && !loading && (
                    <div className="py-20 flex flex-col items-center justify-center text-center px-12 opacity-40">
                        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-4">
                            <ListFilter size={32} />
                        </div>
                        <h4 className="text-slate-500 font-black uppercase tracking-widest text-xs mb-1">Matriks Belum Terdefinisi</h4>
                        <p className="text-[9px] font-bold uppercase tracking-widest">Tidak ada definisi parameter yang ditemukan untuk tipe sampel ini</p>
                    </div>
                )}
            </div>
        </div>
    );
}
