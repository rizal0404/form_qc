import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Save, MessageCircle, Power, Phone, Users, X, AlertTriangle, Factory } from 'lucide-react';
import { api } from '../../services/api';
import { HourlyReportRecipient } from '../../services/api/hourlyReport';
import { Plant } from '../../types';

interface WhatsAppRecipientsConfigProps {
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const WhatsAppRecipientsConfig: React.FC<WhatsAppRecipientsConfigProps> = ({
    showMessage
}) => {
    const [recipients, setRecipients] = useState<HourlyReportRecipient[]>([]);
    const [plants, setPlants] = useState<Plant[]>([]);
    const [loading, setLoading] = useState(false);

    // New recipient form
    const [newPhone, setNewPhone] = useState('');
    const [newDescription, setNewDescription] = useState('');
    const [newPlantIds, setNewPlantIds] = useState<string[]>([]); // Empty = All Plants

    // Delete confirmation modal
    const [deleteConfirm, setDeleteConfirm] = useState<{ id: number; phone: string } | null>(null);

    useEffect(() => {
        fetchRecipients();
        fetchPlants();
    }, []);

    const fetchRecipients = async () => {
        try {
            setLoading(true);
            const data = await api.reports.getRecipients();
            setRecipients(data || []);
        } catch (error) {
            console.error(error);
            showMessage('error', 'Gagal memuat daftar penerima');
        } finally {
            setLoading(false);
        }
    };

    const fetchPlants = async () => {
        try {
            const data = await api.plants.getAll();
            setPlants(data || []);
        } catch (error) {
            console.error(error);
        }
    };

    const handleAddRecipient = async () => {
        if (!newPhone.trim()) {
            showMessage('error', 'Nomor HP/Group ID wajib diisi');
            return;
        }

        // Basic validation - allow 0-9, @, ., letters, and hyphen for group JIDs
        const cleanPhone = newPhone.trim().replace(/[^0-9@.a-z\-]/gi, '');
        if (!cleanPhone) {
            showMessage('error', 'Format nomor tidak valid');
            return;
        }

        try {
            setLoading(true);
            const plantIdsToSave = newPlantIds.length > 0 ? newPlantIds : undefined;
            const newRecipient = await api.reports.addRecipient(cleanPhone, newDescription.trim() || undefined, plantIdsToSave);
            setRecipients([newRecipient, ...recipients]);
            setNewPhone('');
            setNewDescription('');
            setNewPlantIds([]);
            showMessage('success', 'Penerima berhasil ditambahkan');
        } catch (error: any) {
            console.error(error);
            showMessage('error', error.message || 'Gagal menambahkan penerima');
        } finally {
            setLoading(false);
        }
    };

    const handleToggleEnabled = async (recipient: HourlyReportRecipient) => {
        try {
            await api.reports.updateRecipient(recipient.id, { enabled: !recipient.enabled });
            setRecipients(recipients.map(r =>
                r.id === recipient.id ? { ...r, enabled: !r.enabled } : r
            ));
            showMessage('success', `Penerima ${!recipient.enabled ? 'diaktifkan' : 'dinonaktifkan'}`);
        } catch (error) {
            console.error(error);
            showMessage('error', 'Gagal mengubah status');
        }
    };

    const handleDeleteRecipient = async (id: number) => {
        // Close the modal first
        setDeleteConfirm(null);

        try {
            await api.reports.deleteRecipient(id);
            setRecipients(recipients.filter(r => r.id !== id));
            showMessage('success', 'Penerima berhasil dihapus');
        } catch (error) {
            console.error(error);
            showMessage('error', 'Gagal menghapus penerima');
        }
    };

    const handleUpdateDescription = async (id: number, description: string) => {
        try {
            await api.reports.updateRecipient(id, { description });
            setRecipients(recipients.map(r =>
                r.id === id ? { ...r, description } : r
            ));
        } catch (error) {
            console.error(error);
        }
    };

    // Toggle plant for a recipient
    const handleTogglePlant = async (recipient: HourlyReportRecipient, plantId: string) => {
        try {
            let currentPlants = recipient.plant_ids || [];
            let newPlants: string[];

            if (currentPlants.includes(plantId)) {
                newPlants = currentPlants.filter(id => id !== plantId);
            } else {
                newPlants = [...currentPlants, plantId];
            }

            // If newPlants is empty, it effectively means "All" in UI logic if we treat null/empty as all.
            // But usually specific selection means specific.
            // If the user wants "All", they should probably clear all selections.
            // Let's assume if it becomes empty, we send empty array (which API/DB treats as All).
            // Wait, migration comment says: 'NULL or empty means ALL plants.'

            await api.reports.updateRecipient(recipient.id, { plant_ids: newPlants });
            setRecipients(recipients.map(r =>
                r.id === recipient.id ? { ...r, plant_ids: newPlants } : r
            ));
        } catch (error) {
            console.error(error);
            showMessage('error', 'Gagal update plant');
        }
    };

    // Toggle "All Plants" (clear selection)
    const handleClearPlants = async (recipient: HourlyReportRecipient) => {
        try {
            await api.reports.updateRecipient(recipient.id, { plant_ids: [] });
            setRecipients(recipients.map(r =>
                r.id === recipient.id ? { ...r, plant_ids: [] } : r
            ));
        } catch (error) {
            console.error(error);
            showMessage('error', 'Gagal update plant');
        }
    }

    const isGroupId = (phone: string) => phone.includes('@g.us');

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center gap-3 pb-4 border-b">
                <div className="p-2 bg-green-100 rounded-lg">
                    <MessageCircle className="text-green-600" size={24} />
                </div>
                <div>
                    <h2 className="text-lg font-bold text-gray-800">Penerima Laporan WhatsApp</h2>
                    <p className="text-xs text-gray-500">Kelola nomor HP dan Group ID untuk kirim laporan otomatis</p>
                </div>
            </div>

            {/* Add New Recipient */}
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                <h3 className="text-sm font-bold text-gray-700 mb-3">Tambah Penerima Baru</h3>
                <div className="grid grid-cols-12 gap-3">
                    <div className="col-span-12 md:col-span-4">
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                            Nomor HP / Group ID
                        </label>
                        <input
                            type="text"
                            value={newPhone}
                            onChange={(e) => setNewPhone(e.target.value)}
                            placeholder="62812xxxxxxx atau 120363xxxxx@g.us"
                            className="w-full text-sm border border-gray-300 rounded-lg p-2 focus:border-green-500 focus:ring-1 focus:ring-green-500 outline-none"
                        />
                        <p className="text-[10px] text-gray-400 mt-1">
                            HP: tanpa +, misal 6281234567890. Group: xxx@g.us
                        </p>
                    </div>
                    <div className="col-span-12 md:col-span-4">
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                            Keterangan
                        </label>
                        <input
                            type="text"
                            value={newDescription}
                            onChange={(e) => setNewDescription(e.target.value)}
                            placeholder="Nama / deskripsi"
                            className="w-full text-sm border border-gray-300 rounded-lg p-2 focus:border-green-500 focus:ring-1 focus:ring-green-500 outline-none"
                        />
                    </div>
                    <div className="col-span-12 md:col-span-4">
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                            Plant (Kosong = Semua)
                        </label>
                        <div className="flex flex-wrap gap-1">
                            {plants.map(p => (
                                <button
                                    key={p.id}
                                    onClick={() => {
                                        if (newPlantIds.includes(p.id)) {
                                            setNewPlantIds(newPlantIds.filter(id => id !== p.id));
                                        } else {
                                            setNewPlantIds([...newPlantIds, p.id]);
                                        }
                                    }}
                                    className={`text-xs px-2 py-1 rounded-md border transition-colors ${newPlantIds.includes(p.id)
                                        ? 'bg-blue-100 text-blue-700 border-blue-200'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                                        }`}
                                >
                                    {p.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="col-span-12 mt-2">
                        <button
                            onClick={handleAddRecipient}
                            disabled={loading || !newPhone.trim()}
                            className="w-full py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 font-medium text-sm"
                        >
                            <Plus size={16} />
                            Tambah Penerima
                        </button>
                    </div>
                </div>
            </div>

            {/* Recipients List */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 bg-gray-50 border-b flex justify-between items-center">
                    <span className="text-sm font-bold text-gray-700">
                        Daftar Penerima ({recipients.length})
                    </span>
                    <span className="text-xs text-gray-400">
                        {recipients.filter(r => r.enabled).length} aktif
                    </span>
                </div>

                {loading && recipients.length === 0 ? (
                    <div className="p-8 text-center text-gray-400">
                        <div className="animate-spin w-6 h-6 border-2 border-gray-400 border-t-transparent rounded-full mx-auto mb-2"></div>
                        Memuat...
                    </div>
                ) : recipients.length === 0 ? (
                    <div className="p-8 text-center text-gray-400">
                        <MessageCircle size={32} className="mx-auto mb-2 opacity-50" />
                        <p>Belum ada penerima yang terdaftar</p>
                        <p className="text-xs mt-1">Tambahkan nomor HP atau Group ID di atas</p>
                    </div>
                ) : (
                    <div className="divide-y">
                        {recipients.map(recipient => {
                            const hasPlants = recipient.plant_ids && recipient.plant_ids.length > 0;

                            return (
                                <div
                                    key={recipient.id}
                                    className={`flex flex-col md:flex-row md:items-center gap-4 p-4 hover:bg-gray-50 transition-colors ${!recipient.enabled ? 'opacity-50 bg-gray-50' : ''}`}
                                >
                                    {/* Icon */}
                                    <div className="flex items-center gap-3 flex-1 min-w-0">
                                        <div className={`p-2 rounded-lg shrink-0 ${isGroupId(recipient.phone_e164)
                                            ? 'bg-purple-100 text-purple-600'
                                            : 'bg-green-100 text-green-600'
                                            }`}>
                                            {isGroupId(recipient.phone_e164)
                                                ? <Users size={18} />
                                                : <Phone size={18} />
                                            }
                                        </div>

                                        {/* Info */}
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-mono text-sm font-medium text-gray-800">
                                                    {recipient.phone_e164}
                                                </span>
                                                {isGroupId(recipient.phone_e164) && (
                                                    <span className="text-[9px] bg-purple-100 text-purple-600 px-1.5 py-0.5 rounded uppercase font-bold">
                                                        Group
                                                    </span>
                                                )}
                                            </div>
                                            <input
                                                type="text"
                                                value={recipient.description || ''}
                                                onChange={(e) => {
                                                    setRecipients(recipients.map(r =>
                                                        r.id === recipient.id ? { ...r, description: e.target.value } : r
                                                    ));
                                                }}
                                                onBlur={(e) => handleUpdateDescription(recipient.id, e.target.value)}
                                                placeholder="Tambah keterangan..."
                                                className="text-xs text-gray-500 bg-transparent border-0 p-0 w-full focus:outline-none focus:ring-0 placeholder:text-gray-300"
                                            />
                                        </div>
                                    </div>

                                    {/* Plant Selection */}
                                    <div className="flex flex-col gap-1 w-full md:w-auto md:min-w-[200px]">
                                        <span className="text-[10px] text-gray-400 uppercase font-bold flex items-center gap-1">
                                            <Factory size={10} />
                                            Target Plant
                                        </span>
                                        <div className="flex flex-wrap gap-1">
                                            <button
                                                onClick={() => handleClearPlants(recipient)}
                                                className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${!hasPlants
                                                    ? 'bg-slate-600 text-white border-slate-600'
                                                    : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'
                                                    }`}
                                            >
                                                Semua
                                            </button>
                                            {plants.map(p => {
                                                const isSelected = recipient.plant_ids?.includes(p.id);
                                                return (
                                                    <button
                                                        key={p.id}
                                                        onClick={() => handleTogglePlant(recipient, p.id)}
                                                        className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${isSelected
                                                            ? 'bg-blue-100 text-blue-700 border-blue-200'
                                                            : 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50'
                                                            }`}
                                                    >
                                                        {p.name}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2 relative z-10 self-end md:self-center">
                                        <button
                                            type="button"
                                            onClick={() => handleToggleEnabled(recipient)}
                                            className={`p-2 rounded-lg transition-colors cursor-pointer ${recipient.enabled
                                                ? 'bg-green-100 text-green-600 hover:bg-green-200'
                                                : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                                                }`}
                                            title={recipient.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                                        >
                                            <Power size={16} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeleteConfirm({ id: recipient.id, phone: recipient.phone_e164 })}
                                            className="p-2 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition-colors cursor-pointer"
                                            title="Hapus"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Info */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-700">
                <strong>Format:</strong>
                <ul className="list-disc ml-5 mt-1 text-xs space-y-1">
                    <li><strong>Nomor HP:</strong> Gunakan format E.164 tanpa tanda +, contoh: <code className="bg-blue-100 px-1 rounded">6281234567890</code></li>
                    <li><strong>Group ID:</strong> Gunakan format WA Group ID, contoh: <code className="bg-blue-100 px-1 rounded">120363xxxxxx@g.us</code></li>
                </ul>
            </div>

            {/* Delete Confirmation Modal */}
            {deleteConfirm && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 animate-in fade-in zoom-in duration-200">
                        <div className="flex items-center gap-3 mb-4">
                            <div className="p-2 bg-red-100 rounded-full">
                                <AlertTriangle className="text-red-600" size={24} />
                            </div>
                            <h3 className="text-lg font-bold text-gray-800">Hapus Penerima</h3>
                        </div>
                        <p className="text-gray-600 mb-2">Yakin ingin menghapus penerima ini?</p>
                        <p className="text-sm font-mono bg-gray-100 px-2 py-1 rounded mb-6 break-all">
                            {deleteConfirm.phone}
                        </p>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => setDeleteConfirm(null)}
                                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={() => handleDeleteRecipient(deleteConfirm.id)}
                                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                            >
                                Hapus
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
