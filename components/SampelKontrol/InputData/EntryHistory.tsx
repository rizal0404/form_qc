import React, { useState, useEffect, useMemo } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleType, ControlSampleRecord, ControlSampleDateRange, ControlSampleParameter, ControlSampleConfig, ControlSampleTrueValue } from '../../../types';
import { Calendar, Trash2, Database, ChevronLeft, ChevronRight, Activity, User, Pencil, X, Save, AlertTriangle } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

interface EditingRecord {
    id: string;
    analyst: string;
    values: Record<string, number | null>;
}

/**
 * Find the true value whose effective period covers the given date.
 * allTrueValues must be sorted by effective_date ascending.
 * Falls back to the most recent true value if no exact period match exists.
 */
function getTrueValueForDate(
    allTrueValues: ControlSampleTrueValue[],
    date: string
): ControlSampleTrueValue | null {
    // First try exact period match
    for (let i = allTrueValues.length - 1; i >= 0; i--) {
        const tv = allTrueValues[i];
        if (tv.effective_date <= date && (!tv.end_date || tv.end_date >= date)) {
            return tv;
        }
    }
    // Fallback: most recent true value whose effective_date <= date
    // (period may have expired but it's the closest reference)
    for (let i = allTrueValues.length - 1; i >= 0; i--) {
        const tv = allTrueValues[i];
        if (tv.effective_date <= date) {
            return tv;
        }
    }
    return null;
}

export default function EntryHistory({ selectedType }: Props) {
    const [records, setRecords] = useState<ControlSampleRecord[]>([]);
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [configs, setConfigs] = useState<ControlSampleConfig[]>([]);
    const [allTrueValues, setAllTrueValues] = useState<ControlSampleTrueValue[]>([]);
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

    // The "primary" true value to display in the Target row (for dateRange.startDate)
    const activeTrueValue = useMemo(() => {
        return getTrueValueForDate(allTrueValues, dateRange.startDate);
    }, [allTrueValues, dateRange.startDate]);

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
            const [data, paramData, configData, tvData] = await Promise.all([
                controlSampleApi.records.getByDateRange(selectedType.id, dateRange),
                controlSampleApi.parameters.getByType(selectedType.id),
                controlSampleApi.config.getByType(selectedType.id),
                controlSampleApi.trueValues.getByDateRange(selectedType.id, dateRange.startDate, dateRange.endDate)
            ]);
            setRecords(data);
            setParameters(paramData);
            setConfigs(configData);
            setAllTrueValues(tvData);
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

    const paramCodes = getParameterCodes();

    const stats = useMemo(() => {
        const result: Record<string, { stdDev: number, mean: number, count: number }> = {};
        paramCodes.forEach(code => {
            const values = records
                .map(r => r.values[code])
                .filter((v): v is number => v !== null && v !== undefined);
            if (values.length > 1) {
                const avg = values.reduce((a, b) => a + b, 0) / values.length;
                const variance = values.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / (values.length - 1);
                result[code] = { stdDev: Math.sqrt(variance), mean: avg, count: values.length };
            }
        });
        return result;
    }, [records, paramCodes]);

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

    const getOutlierStatus = (code: string, value: number | null, recordDate: string) => {
        if (value === null || value === undefined) return 'normal';

        const config = configs.find(c => c.parameter_code === code);
        // Find the true value for this specific record's date
        const matchingTv = getTrueValueForDate(allTrueValues, recordDate);
        const tvVal = matchingTv?.values[code];
        const target = tvVal ?? config?.target_value;

        if (target === undefined) return 'normal';

        // Determine Sigma
        let sigma = 0;
        const multiplier = config?.precision_multiplier ?? 3;

        if (config?.upper_limit !== undefined) {
            // Derive sigma from config's own reference (config.target_value), not period target.
            // This preserves the intended band width even when true value changes per period.
            const sigmaRef = config?.target_value ?? target;
            sigma = Math.abs(config.upper_limit - sigmaRef) / multiplier;
        } else if (config?.lower_limit !== undefined) {
            const sigmaRef = config?.target_value ?? target;
            sigma = Math.abs(sigmaRef - config.lower_limit) / multiplier;
        } else {
            // Fallback to calculated stats
            if (stats[code]) {
                sigma = stats[code].stdDev;
            }
        }

        if (sigma === 0) return 'normal';

        const bias = Math.abs(value - target);

        // Outlier: > Multiplier * Sigma (Standard: 3s)
        if (bias > multiplier * sigma) return 'outlier';

        // Warning: > 2 * Sigma
        if (bias > 2 * sigma) return 'warning';

        return 'normal';
    };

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
                        <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10 shadow-sm">
                            <tr className="bg-slate-50/50 dark:bg-slate-800/30">
                                <th className="px-4 py-3 text-left w-[120px]">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tanggal</span>
                                </th>
                                <th className="px-3 py-3 text-left w-[120px]">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Analis</span>
                                </th>
                                {paramCodes.map(code => (
                                    <th key={code} className="px-2 py-3 text-center min-w-[70px]">
                                        <span className="text-[10px] font-black text-slate-500 dark:text-slate-300 uppercase tracking-tighter bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded flex items-center justify-center gap-1">
                                            {code}
                                            {configs.find(c => c.parameter_code === code)?.upper_limit && (
                                                <span className="w-1 h-1 rounded-full bg-blue-400" title="Limit active"></span>
                                            )}
                                        </span>
                                    </th>
                                ))}
                                <th className="px-4 py-3 text-center w-[80px]">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Aksi</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
                            {/* True Value Row */}
                            {activeTrueValue && (
                                <tr className="bg-emerald-50/40 dark:bg-emerald-900/10 border-b border-emerald-100/50 dark:border-emerald-800/30">
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        <div className="flex items-center gap-2">
                                            <div className="w-1 h-4 rounded-full bg-emerald-500"></div>
                                            <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                                                Target
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-3 py-3">
                                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">REFERENSI</span>
                                    </td>
                                    {paramCodes.map(code => {
                                        const val = activeTrueValue.values[code];
                                        return (
                                            <td key={`tv-${code}`} className="px-2 py-3 text-center border-l border-emerald-100/30 dark:border-emerald-800/20">
                                                <span className="text-xs font-mono font-black text-emerald-700 dark:text-emerald-300">
                                                    {val !== undefined && val !== null ? Number(val).toFixed(2) : '—'}
                                                </span>
                                            </td>
                                        );
                                    })}
                                    <td className="px-4 py-3 text-right">
                                        <div className="text-right">
                                            <span className="text-[9px] font-bold text-emerald-500/50 block">AKTIF</span>
                                            {activeTrueValue.effective_date && (
                                                <span className="text-[8px] text-slate-400 block font-bold leading-none mt-0.5">
                                                    {new Date(activeTrueValue.effective_date).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })}
                                                </span>
                                            )}
                                            {allTrueValues.length > 1 && (
                                                <span className="text-[7px] text-amber-500 block font-bold leading-none mt-1">
                                                    {allTrueValues.length} Periode
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            )}

                            {records.map(record => (
                                <tr key={record.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                    <td className="px-4 py-2 whitespace-nowrap">
                                        <div className="flex items-center gap-2">
                                            <div className="w-1 h-4 rounded-full bg-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                                {new Date(record.analysis_date).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric', year: '2-digit' })}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-3 py-2 font-medium text-slate-500 dark:text-slate-400 text-xs truncate max-w-[120px]">
                                        <div className="flex items-center gap-1.5">
                                            <User size={10} className="opacity-40 shrink-0" />
                                            <span className="truncate">{record.analyst || <span className="italic opacity-50 font-normal">N/A</span>}</span>
                                        </div>
                                    </td>
                                    {paramCodes.map(code => {
                                        const val = record.values[code];
                                        const status = getOutlierStatus(code, val, record.analysis_date);
                                        return (
                                            <td key={code} className={`px-2 py-2 text-center border-l border-transparent relative
                                                ${status === 'outlier' ? 'bg-red-100 dark:bg-red-900/40' : ''}
                                                ${status === 'warning' ? 'bg-amber-100 dark:bg-amber-900/40' : ''}
                                            `}>
                                                <span className={`text-xs font-mono font-bold block ${val !== null && val !== undefined
                                                    ? status === 'outlier'
                                                        ? 'text-red-700 dark:text-red-300'
                                                        : status === 'warning'
                                                            ? 'text-amber-700 dark:text-amber-300'
                                                            : 'text-slate-700 dark:text-slate-200'
                                                    : 'text-slate-300 dark:text-slate-700'
                                                    }`}>
                                                    {val !== null && val !== undefined
                                                        ? Number(val).toFixed(2)
                                                        : '—'}
                                                </span>
                                            </td>
                                        );
                                    })}
                                    <td className="px-4 py-2 text-right">
                                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                            <button
                                                onClick={() => handleEdit(record)}
                                                className="p-1.5 rounded-lg text-slate-300 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all"
                                                title="Edit Entri"
                                            >
                                                <Pencil size={14} />
                                            </button>
                                            <button
                                                onClick={() => handleDelete(record.id)}
                                                className="p-1.5 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                                                title="Hapus Entri"
                                            >
                                                <Trash2 size={14} />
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
