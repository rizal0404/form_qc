import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleType, Plant, ControlSampleParameter } from '../../../types';
import { Settings, Plus, Trash2, Edit3, Check, X, RefreshCw, AlertTriangle, Database } from 'lucide-react';

interface Props {
    plants: Plant[];
    onSelect?: (type: ControlSampleType | null) => void;
    focusedType?: ControlSampleType | null;
}

const INITIAL_SAMPLE_TYPES = [
    { code: 'RM', name: 'Rawmeal/Kilnfeed', category: 'rawmaterial' },
    { code: 'CLK', name: 'Clinker', category: 'clinker' },
    { code: 'PCC', name: 'Cement PCC', category: 'cement' },
    { code: 'OPC', name: 'Cement OPC', category: 'cement' },
    { code: 'LS', name: 'Limestone', category: 'rawmaterial' },
    { code: 'CL', name: 'Clay', category: 'rawmaterial' },
];

export default function ControlSampleTypeConfig({ plants, onSelect, focusedType }: Props) {
    const [types, setTypes] = useState<ControlSampleType[]>([]);
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingType, setEditingType] = useState<Partial<ControlSampleType> | null>(null);
    const [parametersMap, setParametersMap] = useState<Record<string, ControlSampleParameter[]>>({});
    const [showForm, setShowForm] = useState(false);

    useEffect(() => {
        if (focusedType) {
            setEditingType(focusedType);
            setShowForm(true);
            setSelectedPlantId(focusedType.plant_id);
        } else if (selectedPlantId) {
            loadTypes();
        }
    }, [selectedPlantId, focusedType]);

    const loadTypes = async () => {
        if (!selectedPlantId) return;
        setLoading(true);
        setError(null);
        try {
            const data = await controlSampleApi.types.getByPlant(selectedPlantId);
            setTypes(data);

            // Fetch parameters for each type for the sequence preview
            const paramsPromises = data.map(async (type) => {
                const params = await controlSampleApi.parameters.getByType(type.id);
                return { typeId: type.id, params };
            });

            const paramsResults = await Promise.all(paramsPromises);
            const newMap: Record<string, ControlSampleParameter[]> = {};
            paramsResults.forEach(res => {
                newMap[res.typeId] = res.params;
            });
            setParametersMap(newMap);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat tipe');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!editingType || !selectedPlantId) return;
        setLoading(true);
        try {
            if (editingType.id) {
                await controlSampleApi.types.update(editingType.id, editingType);
            } else {
                await controlSampleApi.types.create({
                    ...editingType,
                    plant_id: selectedPlantId,
                    is_active: true,
                    display_order: types.length,
                } as Omit<ControlSampleType, 'id' | 'created_at' | 'updated_at'>);
            }
            setShowForm(false);
            setEditingType(null);
            await loadTypes();
            if (onSelect && editingType.id) {
                // If we were editing an existing type, notify parent to refresh
                onSelect(editingType as ControlSampleType);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus konfigurasi ini?')) return;
        setLoading(true);
        try {
            await controlSampleApi.types.delete(id);
            await loadTypes();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Penghapusan gagal');
        } finally {
            setLoading(false);
        }
    };

    const handleInitializeDefaults = async () => {
        if (!selectedPlantId) return;
        if (!confirm('Ini akan memuat template standar sampel kontrol. Lanjutkan?')) return;
        setLoading(true);
        try {
            for (let i = 0; i < INITIAL_SAMPLE_TYPES.length; i++) {
                const template = INITIAL_SAMPLE_TYPES[i];
                await controlSampleApi.types.create({
                    plant_id: selectedPlantId,
                    name: template.name,
                    code: template.code,
                    category: template.category,
                    is_active: true,
                    display_order: i,
                });
            }
            await loadTypes();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Inisialisasi gagal');
        } finally {
            setLoading(false);
        }
    };

    const getCategoryStyles = (category?: string) => {
        switch (category) {
            case 'cement': return 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20';
            case 'clinker': return 'bg-orange-500/10 text-orange-600 border-orange-500/20';
            case 'rawmaterial': return 'bg-blue-500/10 text-blue-600 border-blue-500/20';
            default: return 'bg-slate-500/10 text-slate-600 border-slate-500/20';
        }
    };

    const getTranslatedCategory = (category?: string) => {
        switch (category) {
            case 'cement': return 'Semen';
            case 'clinker': return 'Klinker';
            case 'rawmaterial': return 'Bahan Baku';
            default: return category || 'Tipe Lama';
        }
    };

    return (
        <div className="space-y-6">
            {!focusedType && (
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
                            <Settings size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">Konfigurasi Tipe</h2>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Definisi Sampel Induk</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <select
                            value={selectedPlantId}
                            onChange={(e) => setSelectedPlantId(e.target.value)}
                            className="appearance-none bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-4 focus:ring-indigo-500/10 transition-all cursor-pointer min-w-[180px]"
                        >
                            <option value="">Pilih Unit Pabrik</option>
                            {plants.map(p => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>
                    </div>
                </div>
            )}

            {error && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3 animate-in fade-in zoom-in">
                    <AlertTriangle size={18} className="text-red-500" />
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            {selectedPlantId ? (
                <div className="space-y-4">
                    <div className="flex gap-2">
                        <button
                            onClick={() => {
                                setEditingType({ name: '', code: '', category: '' });
                                setShowForm(true);
                            }}
                            className="flex items-center gap-2 px-6 py-3 bg-slate-900 dark:bg-indigo-600 hover:opacity-90 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-slate-900/10 dark:shadow-indigo-900/20"
                        >
                            <Plus size={16} /> Tambah Definisi Baru
                        </button>
                        {types.length === 0 && (
                            <button
                                onClick={handleInitializeDefaults}
                                className="flex items-center gap-2 px-6 py-3 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 rounded-2xl font-black text-xs uppercase tracking-widest transition-all"
                            >
                                <Database size={16} /> Muat Template Standar
                            </button>
                        )}
                    </div>

                    {showForm && (
                        <div className="p-8 bg-slate-50/50 dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 rounded-[2rem] animate-in slide-in-from-top-4 duration-300">
                             {focusedType && (
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
                                        <Settings size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight leading-none mb-1">Informasi Umum</h2>
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{focusedType.name}</p>
                                    </div>
                                </div>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Kode Tipe</label>
                                    <input
                                        type="text"
                                        value={editingType?.code || ''}
                                        onChange={(e) => setEditingType({ ...editingType, code: e.target.value })}
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-mono font-bold focus:ring-4 focus:ring-indigo-500/10 outline-none transition-all"
                                        placeholder="e.g. RM"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nama Sampel</label>
                                    <input
                                        type="text"
                                        value={editingType?.name || ''}
                                        onChange={(e) => setEditingType({ ...editingType, name: e.target.value })}
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-indigo-500/10 outline-none transition-all"
                                        placeholder="e.g. Rawmeal"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Kategori Proses</label>
                                    <select
                                        value={editingType?.category || ''}
                                        onChange={(e) => setEditingType({ ...editingType, category: e.target.value })}
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/50 rounded-xl px-4 py-3 text-sm font-bold focus:ring-4 focus:ring-indigo-500/10 outline-none transition-all"
                                    >
                                        <option value="">Pilih Kategori</option>
                                        <option value="rawmaterial">Bahan Baku</option>
                                        <option value="clinker">Klinker</option>
                                        <option value="cement">Semen</option>
                                    </select>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button
                                    onClick={handleSave}
                                    disabled={loading}
                                    className="flex-1 px-4 py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-500 transition-all flex items-center justify-center gap-2"
                                >
                                    {loading ? <RefreshCw size={16} className="animate-spin" /> : <Check size={16} />}
                                    Simpan Konfigurasi
                                </button>
                                <button
                                    onClick={() => { setShowForm(false); setEditingType(null); }}
                                    className="px-6 py-4 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-300 dark:hover:bg-slate-600 transition-all flex items-center justify-center gap-2"
                                >
                                    <X size={16} /> Batal
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {loading && !showForm ? (
                            <div className="col-span-full py-12 flex flex-col items-center justify-center gap-4 opacity-50">
                                <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Menyinkronkan Definisi...</span>
                            </div>
                        ) : types.length === 0 ? (
                            <div className="col-span-full py-16 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-[2.5rem] flex flex-col items-center justify-center text-center px-8">
                                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-6">
                                    <Database size={32} />
                                </div>
                                <h3 className="text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest text-sm mb-2">Konfigurasi Kosong</h3>
                                <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest">Tidak ada definisi yang ditemukan untuk pabrik ini. Inisialisasi default atau tambah secara manual.</p>
                            </div>
                        ) : !focusedType ? (
                            types.map((type) => (
                                <div
                                    key={type.id}
                                    onClick={() => onSelect?.(type)}
                                    className="group relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-[2rem] p-6 hover:shadow-2xl hover:shadow-indigo-500/10 hover:-translate-y-1 transition-all duration-300 cursor-pointer overflow-hidden"
                                >
                                    <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:scale-110 transition-transform">
                                        <Database size={64} />
                                    </div>

                                    <div className="relative z-10">
                                        <div className="flex justify-between items-start mb-6">
                                            <span className="px-3 py-1 bg-slate-900 text-white rounded-lg font-mono font-black text-xs leading-none">
                                                {type.code}
                                            </span>
                                            <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setEditingType(type);
                                                        setShowForm(true);
                                                    }}
                                                    className="p-2 bg-amber-500/10 text-amber-600 rounded-xl hover:bg-amber-500/20 transition-colors"
                                                >
                                                    <Edit3 size={14} />
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDelete(type.id);
                                                    }}
                                                    className="p-2 bg-red-500/10 text-red-600 rounded-xl hover:bg-red-500/20 transition-colors"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>

                                        <h4 className="text-lg font-black text-slate-800 dark:text-white leading-tight mb-2 uppercase tracking-tight">
                                            {type.name}
                                        </h4>

                                        <span className={`inline-block px-3 py-1 text-[9px] font-black uppercase tracking-widest rounded-lg border ${getCategoryStyles(type.category)}`}>
                                            {getTranslatedCategory(type.category)}
                                        </span>

                                        {/* Parameter Sequence Preview */}
                                        <div className="mt-6">
                                            <div className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                                                <div className="w-1 h-1 rounded-full bg-slate-300"></div>
                                                Urutan Kolom Parameter
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {parametersMap[type.id]?.length ? (
                                                    parametersMap[type.id].map((p) => (
                                                        <span key={p.id} className="text-[8px] font-mono font-bold px-2 py-1 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 rounded-md border border-slate-100 dark:border-slate-800">
                                                            {p.code}
                                                        </span>
                                                    ))
                                                ) : (
                                                    <span className="text-[8px] font-bold text-slate-300 italic">Belum ada parameter</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="absolute bottom-0 left-0 w-full h-1 bg-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                </div>
                            ))
                        ) : null}
                    </div>
                </div>
            ) : (
                <div className="py-20 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-[3rem] flex flex-col items-center justify-center text-center px-12">
                    <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/20 rounded-[2rem] flex items-center justify-center text-indigo-300 dark:text-indigo-800 mb-8 animate-pulse">
                        <Settings size={40} />
                    </div>
                    <h3 className="text-slate-400 font-black uppercase tracking-widest text-sm mb-2">Pilihan Diperlukan</h3>
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-[0.2em]">Pilih unit pabrik untuk memulai konfigurasi data induk</p>
                </div>
            )}
        </div>
    );
}
