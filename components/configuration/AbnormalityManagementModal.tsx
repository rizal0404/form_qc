import React, { useState, useEffect, useMemo } from 'react';
import { X, Plus, Edit2, Trash2, Save, Search, Filter, ChevronDown, AlertTriangle, Check } from 'lucide-react';
import { AbnormalityRecord } from '../../types/abnormality';
import { api } from '../../services/api';

interface Props {
    isOpen: boolean;
    onClose: () => void;
}

const SAMPLE_CATEGORIES = ['Rawmeal', 'Clinker', 'Cement', 'All'];

export const AbnormalityManagementModal: React.FC<Props> = ({ isOpen, onClose }) => {
    const [records, setRecords] = useState<AbnormalityRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Filters
    const [filterCategory, setFilterCategory] = useState<string>('');
    const [filterKategori, setFilterKategori] = useState<string>('');
    const [searchTerm, setSearchTerm] = useState('');

    // Edit mode
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editData, setEditData] = useState<Partial<AbnormalityRecord>>({});

    // New record mode
    const [isAdding, setIsAdding] = useState(false);
    const [newRecord, setNewRecord] = useState<Partial<AbnormalityRecord>>({
        sample_category: 'Rawmeal',
        kategori: '',
        sub_kategori: '',
        abnormal_desc: '',
        is_active: true,
        display_order: 0
    });

    // Fetch records when modal opens
    useEffect(() => {
        if (isOpen) {
            fetchRecords();
        }
    }, [isOpen]);

    const fetchRecords = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await api.abnormality.getAbnormalityRecords();
            setRecords(data);
        } catch (err) {
            setError('Failed to load abnormality records');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    // Get unique kategori values for filter
    const uniqueKategori = useMemo(() => {
        const filtered = filterCategory
            ? records.filter(r => r.sample_category === filterCategory)
            : records;
        return [...new Set(filtered.map(r => r.kategori))].sort();
    }, [records, filterCategory]);

    // Filter records
    const filteredRecords = useMemo(() => {
        return records.filter(r => {
            if (filterCategory && r.sample_category !== filterCategory) return false;
            if (filterKategori && r.kategori !== filterKategori) return false;
            if (searchTerm) {
                const search = searchTerm.toLowerCase();
                return (
                    r.kategori.toLowerCase().includes(search) ||
                    r.sub_kategori.toLowerCase().includes(search) ||
                    r.abnormal_desc.toLowerCase().includes(search)
                );
            }
            return true;
        });
    }, [records, filterCategory, filterKategori, searchTerm]);

    // Group by kategori and sub_kategori for display
    const groupedRecords = useMemo(() => {
        const groups: Record<string, Record<string, AbnormalityRecord[]>> = {};
        filteredRecords.forEach(r => {
            const key = `${r.sample_category}|${r.kategori}`;
            if (!groups[key]) groups[key] = {};
            if (!groups[key][r.sub_kategori]) groups[key][r.sub_kategori] = [];
            groups[key][r.sub_kategori].push(r);
        });
        return groups;
    }, [filteredRecords]);

    const handleSaveNew = async () => {
        if (!newRecord.kategori || !newRecord.sub_kategori || !newRecord.abnormal_desc) {
            setError('Please fill in all required fields');
            return;
        }

        try {
            const created = await api.abnormality.createAbnormalityRecord(newRecord as any);
            setRecords([...records, created]);
            setIsAdding(false);
            setNewRecord({
                sample_category: 'Rawmeal',
                kategori: '',
                sub_kategori: '',
                abnormal_desc: '',
                is_active: true,
                display_order: 0
            });
            setError(null);
        } catch (err) {
            setError('Failed to create record');
            console.error(err);
        }
    };

    const handleStartEdit = (record: AbnormalityRecord) => {
        setEditingId(record.id);
        setEditData({ ...record });
    };

    const handleSaveEdit = async () => {
        if (!editingId || !editData.kategori || !editData.sub_kategori || !editData.abnormal_desc) {
            setError('Please fill in all required fields');
            return;
        }

        try {
            const updated = await api.abnormality.updateAbnormalityRecord(editingId, editData);
            setRecords(records.map(r => r.id === editingId ? updated : r));
            setEditingId(null);
            setEditData({});
            setError(null);
        } catch (err) {
            setError('Failed to update record');
            console.error(err);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this abnormality?')) return;

        try {
            await api.abnormality.deleteAbnormalityRecord(id);
            setRecords(records.filter(r => r.id !== id));
        } catch (err) {
            setError('Failed to delete record');
            console.error(err);
        }
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setEditData({});
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white dark:bg-slate-900 w-full max-w-5xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">

                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center">
                            <AlertTriangle className="text-amber-600 dark:text-amber-400" size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Manajemen Abnormalitas</h2>
                            <p className="text-sm text-slate-500 dark:text-slate-400">Kelola master data abnormalitas untuk semua kategori sampel</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Filters */}
                <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-3 items-center">
                    <div className="flex items-center gap-2">
                        <Filter size={16} className="text-slate-400" />
                        <select
                            value={filterCategory}
                            onChange={(e) => { setFilterCategory(e.target.value); setFilterKategori(''); }}
                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-medium"
                        >
                            <option value="">Semua Kategori Sampel</option>
                            {SAMPLE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>

                    <select
                        value={filterKategori}
                        onChange={(e) => setFilterKategori(e.target.value)}
                        className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-medium"
                    >
                        <option value="">Semua Kategori</option>
                        {uniqueKategori.map(k => <option key={k} value={k}>{k}</option>)}
                    </select>

                    <div className="flex-1 min-w-[200px] relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Cari abnormalitas..."
                            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg pl-10 pr-4 py-2 text-sm"
                        />
                    </div>

                    <button
                        onClick={() => setIsAdding(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-lg transition-colors"
                    >
                        <Plus size={16} />
                        Tambah Baru
                    </button>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="mx-4 mt-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 rounded-lg text-red-600 dark:text-red-400 text-sm">
                        {error}
                    </div>
                )}

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-4">
                    {loading ? (
                        <div className="flex items-center justify-center py-12 text-slate-500">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-500"></div>
                            <span className="ml-3">Memuat data...</span>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {/* New Record Form */}
                            {isAdding && (
                                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 rounded-xl space-y-3">
                                    <h3 className="font-bold text-amber-700 dark:text-amber-300">Tambah Abnormalitas Baru</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                                        <select
                                            value={newRecord.sample_category}
                                            onChange={(e) => setNewRecord({ ...newRecord, sample_category: e.target.value })}
                                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                                        >
                                            {SAMPLE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                        </select>
                                        <input
                                            type="text"
                                            value={newRecord.kategori}
                                            onChange={(e) => setNewRecord({ ...newRecord, kategori: e.target.value })}
                                            placeholder="Kategori"
                                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                                        />
                                        <input
                                            type="text"
                                            value={newRecord.sub_kategori}
                                            onChange={(e) => setNewRecord({ ...newRecord, sub_kategori: e.target.value })}
                                            placeholder="Sub-Kategori"
                                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                                        />
                                        <input
                                            type="text"
                                            value={newRecord.abnormal_desc}
                                            onChange={(e) => setNewRecord({ ...newRecord, abnormal_desc: e.target.value })}
                                            placeholder="Deskripsi Abnormalitas"
                                            className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                                        />
                                    </div>
                                    <div className="flex justify-end gap-2">
                                        <button onClick={() => setIsAdding(false)} className="px-4 py-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-sm font-medium">
                                            Batal
                                        </button>
                                        <button onClick={handleSaveNew} className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-bold">
                                            Simpan
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Records Table */}
                            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                                <table className="w-full text-sm">
                                    <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                                        <tr>
                                            <th className="px-4 py-3 text-left font-semibold">Kategori Sampel</th>
                                            <th className="px-4 py-3 text-left font-semibold">Kategori</th>
                                            <th className="px-4 py-3 text-left font-semibold">Sub-Kategori</th>
                                            <th className="px-4 py-3 text-left font-semibold">Deskripsi Abnormalitas</th>
                                            <th className="px-4 py-3 text-center font-semibold w-24">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                        {filteredRecords.map((record) => (
                                            <tr key={record.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                                                {editingId === record.id ? (
                                                    <>
                                                        <td className="px-4 py-2">
                                                            <select
                                                                value={editData.sample_category}
                                                                onChange={(e) => setEditData({ ...editData, sample_category: e.target.value })}
                                                                className="w-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm"
                                                            >
                                                                {SAMPLE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                                            </select>
                                                        </td>
                                                        <td className="px-4 py-2">
                                                            <input
                                                                value={editData.kategori || ''}
                                                                onChange={(e) => setEditData({ ...editData, kategori: e.target.value })}
                                                                className="w-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm"
                                                            />
                                                        </td>
                                                        <td className="px-4 py-2">
                                                            <input
                                                                value={editData.sub_kategori || ''}
                                                                onChange={(e) => setEditData({ ...editData, sub_kategori: e.target.value })}
                                                                className="w-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm"
                                                            />
                                                        </td>
                                                        <td className="px-4 py-2">
                                                            <input
                                                                value={editData.abnormal_desc || ''}
                                                                onChange={(e) => setEditData({ ...editData, abnormal_desc: e.target.value })}
                                                                className="w-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded px-2 py-1 text-sm"
                                                            />
                                                        </td>
                                                        <td className="px-4 py-2">
                                                            <div className="flex justify-center gap-1">
                                                                <button onClick={handleSaveEdit} className="p-1.5 text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded transition-colors">
                                                                    <Check size={16} />
                                                                </button>
                                                                <button onClick={handleCancelEdit} className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors">
                                                                    <X size={16} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </>
                                                ) : (
                                                    <>
                                                        <td className="px-4 py-3">
                                                            <span className={`inline-flex px-2 py-0.5 rounded text-xs font-bold
                                                                ${record.sample_category === 'Rawmeal' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' :
                                                                    record.sample_category === 'Clinker' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300' :
                                                                        record.sample_category === 'Cement' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' :
                                                                            'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'}
                                                            `}>
                                                                {record.sample_category}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-200">{record.kategori}</td>
                                                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{record.sub_kategori}</td>
                                                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{record.abnormal_desc}</td>
                                                        <td className="px-4 py-3">
                                                            <div className="flex justify-center gap-1">
                                                                <button onClick={() => handleStartEdit(record)} className="p-1.5 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded transition-colors">
                                                                    <Edit2 size={14} />
                                                                </button>
                                                                <button onClick={() => handleDelete(record.id)} className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors">
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </>
                                                )}
                                            </tr>
                                        ))}

                                        {filteredRecords.length === 0 && (
                                            <tr>
                                                <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                                                    {searchTerm || filterCategory || filterKategori
                                                        ? 'Tidak ada data yang cocok dengan filter'
                                                        : 'Belum ada data abnormalitas'}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Stats */}
                            <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400 px-2">
                                <span>Menampilkan {filteredRecords.length} dari {records.length} data</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                    <button onClick={onClose} className="px-6 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-lg transition-colors">
                        Tutup
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AbnormalityManagementModal;
