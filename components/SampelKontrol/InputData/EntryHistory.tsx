import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleType, ControlSampleRecord, ControlSampleDateRange, ControlSampleParameter } from '../../../types';
import { Calendar, Trash2, Database, ChevronLeft, ChevronRight, Activity, User, Pencil, X, Save, AlertTriangle } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

interface EditingRecord {
    id: string;
    analyst: string;
    values: Record<string, number | null>;
}

export default function EntryHistory({ selectedType }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [dateRange, setDateRange] = useState<ControlSampleDateRange>(() => {
        const end = new Date();
        const start = new Date();
        start.setMonth(start.getMonth() - 1);
        return {
            startDate: start.toISOString().split('T')[0],
            endDate: end.toISOString().split('T')[0],
        };
    });

    // Edit states
    const [editingRecord, setEditingRecord] = useState<EditingRecord | null>(null);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (selectedType) {
            loadRecords();
        } else {
            setRecords([]);
        }
    }, [selectedType, dateRange]);

    const loadRecords = async () => {
        if (!selectedType) return;
        setLoading(true);
        setError(null);
        try {
            const [data, paramData] = await Promise.all([
                controlSampleApi.records.getByDateRange(selectedType.id, dateRange),
                controlSampleApi.parameters.getByType(selectedType.id)
            ]);
            setRecords(data);
            setParameters(paramData);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal memuat data riwayat');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus catatan ini secara permanen?')) return;
        try {
            await controlSampleApi.records.delete(id);
            await loadRecords();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Penghapusan gagal');
        }
    };

    const handleEdit = (record: ControlSampleRecord) => {
        setEditingRecord({
            id: record.id,
            analyst: record.analyst || '',
            values: { ...record.values }
        });
    };

    const handleCancelEdit = () => {
        setEditingRecord(null);
        setShowConfirmModal(false);
    };

    const handleSaveClick = () => {
        setShowConfirmModal(true);
    };

    const handleConfirmSave = async () => {
        if (!editingRecord) return;
        setSaving(true);
        try {
            await controlSampleApi.records.update(editingRecord.id, {
                analyst: editingRecord.analyst || null,
                values: editingRecord.values
            });
            await loadRecords();
            setEditingRecord(null);
            setShowConfirmModal(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan');
        } finally {
            setSaving(false);
        }
    };

    const handleEditValueChange = (code: string, value: string) => {
        if (!editingRecord) return;
        const numValue = value === '' ? null : parseFloat(value);
        setEditingRecord({
            ...editingRecord,
            values: {
                ...editingRecord.values,
                [code]: numValue
            }
        });
    };

    const handleEditAnalystChange = (value: string) => {
        if (!editingRecord) return;
        setEditingRecord({
            ...editingRecord,
            analyst: value
        });
    };

    const getParameterCodes = (): string[] => {
        if (parameters.length > 0) {
            return parameters.map(p => p.code);
        }
        if (records.length === 0) return [];
        const allCodes = new Set<string>();
        records.forEach(r => Object.keys(r.values).forEach(k => allCodes.add(k)));
        return Array.from(allCodes).sort();
    };

    if (!selectedType) {
        return (
            <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                    <Database size={32} />
                </div>
                <p className="font-medium text-sm">Pilih tipe untuk melihat arsip.</p>
            </div>
        );
    }

    const paramCodes = getParameterCodes();

    return (
        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-all duration-300">
            {/* Toolbar */}
            <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                        <Activity size={16} />
                    </div>
                    <div>
                        <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">Arsip Entri</h3>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">{selectedType.name}</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 p-1.5 rounded-xl border border-slate-100 dark:border-slate-800">
                    <div className="relative">
                        <input
                            type="date"
                            value={dateRange.startDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, startDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                    </div>
                    <span className="text-slate-300 dark:text-slate-600"><ChevronRight size={14} /></span>
                    <div className="relative">
                        <input
                            type="date"
                            value={dateRange.endDate}
                            onChange={(e) => setDateRange(prev => ({ ...prev, endDate: e.target.value }))}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none px-2 py-1 cursor-pointer"
                        />
                    </div>
                    <div className="ml-2 pl-3 border-l border-slate-200 dark:border-slate-700 text-slate-400">
                        <Calendar size={14} />
                    </div>
                </div>
            </div>

            {error && (
                <div className="mx-8 mt-6 p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-2xl flex items-center gap-3">
                    <div className="text-red-500"><Trash2 size={16} /></div>
                    <p className="text-xs font-bold text-red-700 dark:text-red-400">{error}</p>
                </div>
            )}

            <div className="p-0 overflow-x-auto no-scrollbar">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        <div className="text-xs font-bold text-slate-400 uppercase tracking-widest">Menanyakan database...</div>
                    </div>
                ) : records.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-center px-6">
                        <div className="w-12 h-12 bg-slate-50 dark:bg-slate-800/50 rounded-2xl flex items-center justify-center text-slate-200 dark:text-slate-700 mb-4">
                            <ChevronLeft size={24} /><ChevronRight size={24} />
                        </div>
                        <h4 className="text-slate-400 font-bold mb-1">Catatan Tidak Ditemukan</h4>
                        <p className="text-[10px] text-slate-400 uppercase tracking-widest">Coba sesuaikan filter rentang tanggal Anda</p>
                    </div>
                ) : (
                    <table className="w-full">
                        <thead>
                            <tr className="bg-slate-50/50 dark:bg-slate-800/30">
                                <th className="px-8 py-4 text-left">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tanggal Analisis</span>
                                </th>
                                <th className="px-4 py-4 text-left">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Analis</span>
                                </th>
                                {paramCodes.map(code => (
                                    <th key={code} className="px-3 py-4 text-center">
                                        <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 uppercase tracking-tighter bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded-md">{code}</span>
                                    </th>
                                ))}
                                <th className="px-8 py-4 text-right">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Aksi</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                            {records.map(record => (
                                <tr key={record.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                    <td className="px-8 py-5 whitespace-nowrap">
                                        <div className="flex items-center gap-3">
                                            <div className="w-1 h-6 rounded-full bg-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                            <span className="text-sm font-black text-slate-700 dark:text-slate-200 tabular-nums">
                                                {new Date(record.analysis_date).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-5 font-bold text-slate-500 dark:text-slate-400 text-sm">
                                        <div className="flex items-center gap-2">
                                            <User size={12} className="opacity-40" />
                                            {record.analyst || <span className="italic font-normal opacity-50">Tidak Diketahui</span>}
                                        </div>
                                    </td>
                                    {paramCodes.map(code => (
                                        <td key={code} className="px-3 py-5 text-center">
                                            <span className={`text-sm font-mono font-bold ${record.values[code] !== null && record.values[code] !== undefined
                                                ? 'text-slate-700 dark:text-slate-200'
                                                : 'text-slate-300 dark:text-slate-700'
                                                }`}>
                                                {record.values[code] !== null && record.values[code] !== undefined
                                                    ? Number(record.values[code]).toFixed(2)
                                                    : '—'}
                                            </span>
                                        </td>
                                    ))}
                                    <td className="px-8 py-5 text-right">
                                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                            <button
                                                onClick={() => handleEdit(record)}
                                                className="p-2 rounded-lg text-slate-300 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all"
                                                title="Edit Entri"
                                            >
                                                <Pencil size={16} />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(record.id)}
                                                className="p-2 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                                                title="Hapus Entri"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <div className="px-8 py-4 bg-slate-50/50 dark:bg-slate-800/30 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Database size={10} />
                    <span>Total Sinkronisasi: {records.length}</span>
                </div>
            </div>

            {/* Edit Modal */}
            {editingRecord && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden">
                        {/* Modal Header */}
                        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600">
                                    <Pencil size={16} />
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold text-slate-800 dark:text-white">Edit Data Entri</h3>
                                    <p className="text-[10px] font-medium text-slate-400">Ubah nilai parameter dan analis</p>
                                </div>
                            </div>
                            <button
                                onClick={handleCancelEdit}
                                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto max-h-[60vh]">
                            {/* Analyst Field */}
                            <div className="mb-6">
                                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2">
                                    Analis
                                </label>
                                <input
                                    type="text"
                                    value={editingRecord.analyst}
                                    onChange={(e) => handleEditAnalystChange(e.target.value)}
                                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                    placeholder="Nama analis..."
                                />
                            </div>

                            {/* Parameter Values */}
                            <div>
                                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">
                                    Nilai Parameter
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                    {paramCodes.map(code => (
                                        <div key={code} className="relative">
                                            <label className="block text-[10px] font-bold text-slate-400 mb-1.5 uppercase tracking-tight">
                                                {code}
                                            </label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={editingRecord.values[code] ?? ''}
                                                onChange={(e) => handleEditValueChange(code, e.target.value)}
                                                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-center"
                                                placeholder="—"
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3 bg-slate-50/50 dark:bg-slate-800/30">
                            <button
                                onClick={handleCancelEdit}
                                className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
                            >
                                Batal
                            </button>
                            <button
                                onClick={handleSaveClick}
                                className="px-5 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 transition-all flex items-center gap-2"
                            >
                                <Save size={14} />
                                Simpan Perubahan
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirmation Modal */}
            {showConfirmModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
                        {/* Confirmation Header */}
                        <div className="p-6 text-center">
                            <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/20 flex items-center justify-center text-amber-600 mx-auto mb-4">
                                <AlertTriangle size={28} />
                            </div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-2">
                                Konfirmasi Penyimpanan
                            </h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Apakah Anda yakin ingin menyimpan perubahan data ini? Perubahan akan disimpan secara permanen.
                            </p>
                        </div>

                        {/* Confirmation Footer */}
                        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-3 bg-slate-50/50 dark:bg-slate-800/30">
                            <button
                                onClick={() => setShowConfirmModal(false)}
                                disabled={saving}
                                className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all disabled:opacity-50"
                            >
                                Batal
                            </button>
                            <button
                                onClick={handleConfirmSave}
                                disabled={saving}
                                className="px-5 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 transition-all flex items-center gap-2 disabled:opacity-50"
                            >
                                {saving ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                        Menyimpan...
                                    </>
                                ) : (
                                    <>
                                        <Save size={14} />
                                        Ya, Simpan
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
