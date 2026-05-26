import React, { useState, useEffect } from 'react';
import { AlertTriangle, Plus, Check, X, HelpCircle } from 'lucide-react';
import { api } from '../services/apiProvider';
import { AbnormalityRecord } from '../types/abnormality';

export interface OutOfTargetParam {
    paramCode: string;       // e.g., "SM"
    paramName: string;       // e.g., "Silica Modulus"
    actualValue: number;     // e.g., 2.11
    minTarget: number | null;
    maxTarget: number | null;
    unit: string;
}

interface Props {
    isOpen: boolean;
    onClose: () => void;
    outOfTargetParams: OutOfTargetParam[];
    sampleCategory: string;
    onConfirm: (abnormality: AbnormalityRecord) => void;
}

export const AbnormalityRequiredPopup: React.FC<Props> = ({
    isOpen,
    onClose,
    outOfTargetParams,
    sampleCategory,
    onConfirm
}) => {
    // Abnormality selection state
    const [kategoriList, setKategoriList] = useState<string[]>([]);
    const [selectedKategori, setSelectedKategori] = useState<string>('');
    const [abnormalDescList, setAbnormalDescList] = useState<AbnormalityRecord[]>([]);
    const [selectedAbnormalDesc, setSelectedAbnormalDesc] = useState<string>('');

    // State for inline "Add New"
    const [isAddingKategori, setIsAddingKategori] = useState(false);
    const [isAddingDesc, setIsAddingDesc] = useState(false);
    const [newKategoriInput, setNewKategoriInput] = useState('');
    const [newDescInput, setNewDescInput] = useState('');
    const [isSavingNewAbnormality, setIsSavingNewAbnormality] = useState(false);

    // Confirmation dialog state
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);

    // Fetch kategori list when modal opens
    useEffect(() => {
        if (isOpen && sampleCategory) {
            api.abnormality.getKategoriList(sampleCategory)
                .then(setKategoriList)
                .catch(console.error);
            setSelectedKategori('');
            setSelectedAbnormalDesc('');
            setAbnormalDescList([]);
            setIsAddingKategori(false);
            setIsAddingDesc(false);
            setShowConfirmDialog(false);
        }
    }, [isOpen, sampleCategory]);

    // Fetch abnormal descriptions when kategori changes
    useEffect(() => {
        if (selectedKategori && sampleCategory) {
            api.abnormality.getAbnormalDescList(sampleCategory, selectedKategori)
                .then(setAbnormalDescList)
                .catch(console.error);
            setSelectedAbnormalDesc('');
        } else {
            setAbnormalDescList([]);
        }
    }, [selectedKategori, sampleCategory]);

    if (!isOpen) return null;

    const handleSaveNewKategori = () => {
        if (!newKategoriInput.trim()) return;
        const newKat = newKategoriInput.trim();
        if (!kategoriList.includes(newKat)) {
            setKategoriList([...kategoriList, newKat]);
        }
        setSelectedKategori(newKat);
        setIsAddingKategori(false);
        setNewKategoriInput('');
        setSelectedAbnormalDesc('');
        setAbnormalDescList([]);
    };

    const handleSaveNewDesc = async () => {
        if (!newDescInput.trim() || !selectedKategori) return;
        setIsSavingNewAbnormality(true);
        try {
            const newRecord = await api.abnormality.createAbnormalityRecord({
                sample_category: sampleCategory || 'All',
                kategori: selectedKategori,
                abnormal_desc: newDescInput.trim(),
                is_active: true,
                display_order: 99
            });
            const updatedList = await api.abnormality.getAbnormalDescList(sampleCategory, selectedKategori);
            setAbnormalDescList(updatedList);
            setIsAddingDesc(false);
            setNewDescInput('');
            setSelectedAbnormalDesc(newRecord.id);
        } catch (e) {
            console.error(e);
        } finally {
            setIsSavingNewAbnormality(false);
        }
    };

    const handleSaveAbnormalityClick = () => {
        if (!selectedAbnormalDesc) return;
        setShowConfirmDialog(true);
    };

    const handleFinalConfirm = () => {
        const abnorm = abnormalDescList.find(a => a.id === selectedAbnormalDesc);
        if (abnorm) {
            onConfirm(abnorm);
        }
        setShowConfirmDialog(false);
    };

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm font-sans">
            <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-red-100 dark:border-slate-700 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
                {/* Modal Header */}
                <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-700 pb-4 mb-4">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center text-amber-500 dark:text-amber-400">
                        <AlertTriangle size={24} />
                    </div>
                    <div>
                        <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                            Kualitas di Luar Target
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Silakan isi penjelasan penyebab abnormalitas kualitas untuk dapat menyimpan data.
                        </p>
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                    {/* Out of Target Parameters Table */}
                    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                                    <th className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300">Parameter</th>
                                    <th className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300 text-center">Nilai Aktual</th>
                                    <th className="px-4 py-3 font-bold text-slate-700 dark:text-slate-300 text-center">Target Kualitas</th>
                                </tr>
                            </thead>
                            <tbody>
                                {outOfTargetParams.map((param) => {
                                    const actualStr = param.actualValue.toFixed(2);
                                    let targetStr = '-';
                                    if (param.minTarget !== null && param.maxTarget !== null) {
                                        targetStr = `${param.minTarget.toFixed(2)} - ${param.maxTarget.toFixed(2)}`;
                                    } else if (param.minTarget !== null) {
                                        targetStr = `≥ ${param.minTarget.toFixed(2)}`;
                                    } else if (param.maxTarget !== null) {
                                        targetStr = `≤ ${param.maxTarget.toFixed(2)}`;
                                    }

                                    return (
                                        <tr key={param.paramCode} className="border-b border-slate-100 dark:border-slate-700/50 last:border-0 hover:bg-slate-50/50 dark:hover:bg-slate-900/10">
                                            <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                                                {param.paramName} ({param.paramCode})
                                            </td>
                                            <td className="px-4 py-3 text-center font-extrabold text-red-500 dark:text-red-400">
                                                {actualStr} {param.unit}
                                            </td>
                                            <td className="px-4 py-3 text-center text-slate-600 dark:text-slate-400">
                                                {targetStr}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Abnormality Cascading Dropdown */}
                    <div className="bg-slate-50 dark:bg-slate-900/30 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                            <HelpCircle size={14} className="text-slate-500" />
                            <span>Pilih Penyebab Abnormalitas</span>
                        </div>

                        {/* Kategori Level */}
                        <div className="space-y-1">
                            <div className="flex justify-between items-center">
                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Kategori</label>
                                {!isAddingKategori ? (
                                    <button
                                        type="button"
                                        onClick={() => setIsAddingKategori(true)}
                                        className="text-[11px] text-amber-500 font-bold hover:underline"
                                    >
                                        + Tambah Kategori
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setIsAddingKategori(false)}
                                        className="text-[11px] text-slate-400 font-bold hover:underline"
                                    >
                                        Batal
                                    </button>
                                )}
                            </div>

                            {isAddingKategori ? (
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={newKategoriInput}
                                        onChange={(e) => setNewKategoriInput(e.target.value)}
                                        placeholder="Kategori Baru..."
                                        className="flex-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                                    />
                                    <button
                                        type="button"
                                        disabled={!newKategoriInput.trim()}
                                        onClick={handleSaveNewKategori}
                                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold transition-all"
                                    >
                                        Simpan
                                    </button>
                                </div>
                            ) : (
                                <select
                                    value={selectedKategori}
                                    onChange={(e) => setSelectedKategori(e.target.value)}
                                    className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm"
                                >
                                    <option value="">-- Pilih Kategori --</option>
                                    {kategoriList.map((kat) => (
                                        <option key={kat} value={kat}>{kat}</option>
                                    ))}
                                </select>
                            )}
                        </div>

                        {/* Deskripsi Level */}
                        {selectedKategori && (
                            <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                                <div className="flex justify-between items-center">
                                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Penyebab / Deskripsi</label>
                                    {!isAddingDesc ? (
                                        <button
                                            type="button"
                                            onClick={() => setIsAddingDesc(true)}
                                            className="text-[11px] text-amber-500 font-bold hover:underline"
                                        >
                                            + Tambah Deskripsi
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setIsAddingDesc(false)}
                                            className="text-[11px] text-slate-400 font-bold hover:underline"
                                        >
                                            Batal
                                        </button>
                                    )}
                                </div>

                                {isAddingDesc ? (
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={newDescInput}
                                            onChange={(e) => setNewDescInput(e.target.value)}
                                            placeholder="Deskripsi Abnormalitas Baru..."
                                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                                        />
                                        <button
                                            type="button"
                                            disabled={isSavingNewAbnormality || !newDescInput.trim()}
                                            onClick={handleSaveNewDesc}
                                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                                        >
                                            {isSavingNewAbnormality ? '...' : 'Simpan'}
                                        </button>
                                    </div>
                                ) : (
                                    <select
                                        value={selectedAbnormalDesc}
                                        onChange={(e) => setSelectedAbnormalDesc(e.target.value)}
                                        className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm"
                                    >
                                        <option value="">-- Pilih Penyebab --</option>
                                        {abnormalDescList.map((a) => (
                                            <option key={a.id} value={a.id}>{a.abnormal_desc}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Modal Footer / Actions */}
                <div className="border-t border-slate-100 dark:border-slate-700 pt-4 mt-4 flex justify-between gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-slate-200 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-extrabold uppercase tracking-wide transition-all"
                    >
                        Batal
                    </button>

                    <button
                        type="button"
                        disabled={!selectedAbnormalDesc}
                        onClick={handleSaveAbnormalityClick}
                        className="px-5 py-2 bg-gradient-to-r from-red-500 to-amber-500 hover:from-red-600 hover:to-amber-600 disabled:from-slate-300 disabled:to-slate-400 text-white font-extrabold rounded-xl text-xs uppercase tracking-wide transition-all shadow-md shadow-red-500/10 flex items-center gap-2"
                    >
                        <Check size={14} />
                        <span>Simpan Abnormalitas</span>
                    </button>
                </div>
            </div>

            {/* Confirmation Dialog Overlay */}
            {showConfirmDialog && (
                <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs font-sans">
                    <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 dark:border-slate-700 animate-in fade-in zoom-in-95 duration-150 text-center">
                        <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/20 flex items-center justify-center text-amber-500 dark:text-amber-400 mx-auto mb-3">
                            <HelpCircle size={24} />
                        </div>
                        <h4 className="text-base font-extrabold text-slate-900 dark:text-white mb-1">
                            Konfirmasi Penyimpanan
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
                            Apakah Anda yakin ingin menyimpan penyebab abnormalitas ini dan menyimpan data kualitas sekarang?
                        </p>
                        <div className="flex gap-3 justify-center">
                            <button
                                type="button"
                                onClick={() => setShowConfirmDialog(false)}
                                className="px-4 py-2 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-extrabold uppercase transition-all"
                            >
                                Kembali
                            </button>
                            <button
                                type="button"
                                onClick={handleFinalConfirm}
                                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl text-xs uppercase transition-all"
                            >
                                Ya, Simpan
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
