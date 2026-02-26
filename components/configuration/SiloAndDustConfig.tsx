import React, { useState, useEffect } from 'react';
import { Container, Droplets, Plus, Trash2, Edit2, X, Check } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { SiloDestination, DustDestination } from '../../types';

interface Props {
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const SiloAndDustConfig: React.FC<Props> = ({ onRefresh, showMessage }) => {
    const [silos, setSilos] = useState<SiloDestination[]>([]);
    const [dusts, setDusts] = useState<DustDestination[]>([]);
    const [loading, setLoading] = useState(true);

    // New item states
    const [newSilo, setNewSilo] = useState({ name: '', silo_type: 'cement' as 'cement' | 'rawmeal' });
    const [newDust, setNewDust] = useState({ name: '' });

    // Edit modal state
    const [editModal, setEditModal] = useState<{
        isOpen: boolean;
        type: 'silo' | 'dust';
        data: any;
    }>({ isOpen: false, type: 'silo', data: null });

    // Delete confirmation
    const [deleteData, setDeleteData] = useState<{ type: 'silo' | 'dust', id: string } | null>(null);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [siloData, dustData] = await Promise.all([
                api.silo.getAllSiloDestinations(),
                api.silo.getAllDustDestinations()
            ]);
            setSilos(siloData || []);
            setDusts(dustData || []);
        } catch (error: any) {
            showMessage('error', 'Failed to load silo/dust data: ' + error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleAddSilo = async () => {
        if (!newSilo.name) return;
        try {
            const data = await api.silo.createSilo(newSilo);
            setSilos(prev => [...prev, data].sort((a, b) => a.silo_type.localeCompare(b.silo_type) || a.name.localeCompare(b.name)));
            setNewSilo({ name: '', silo_type: 'cement' });
            showMessage('success', 'Silo destination added');
        } catch (error: any) {
            showMessage('error', error.message);
        }
    };

    const handleAddDust = async () => {
        if (!newDust.name) return;
        try {
            const data = await api.silo.createDust(newDust);
            setDusts(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
            setNewDust({ name: '' });
            showMessage('success', 'Dust destination added');
        } catch (error: any) {
            showMessage('error', error.message);
        }
    };

    const confirmDelete = async () => {
        if (!deleteData) return;
        try {
            if (deleteData.type === 'silo') {
                await api.silo.deleteSilo(deleteData.id);
                setSilos(prev => prev.filter(s => s.id !== deleteData.id));
            } else {
                await api.silo.deleteDust(deleteData.id);
                setDusts(prev => prev.filter(d => d.id !== deleteData.id));
            }
            showMessage('success', 'Item deleted');
        } catch (error: any) {
            showMessage('error', error.message);
        }
        setDeleteData(null);
    };

    const handleSaveEdit = async () => {
        const { type, data } = editModal;
        try {
            if (type === 'silo') {
                await api.silo.updateSilo(data.id, { name: data.name, silo_type: data.silo_type, is_active: data.is_active });
                setSilos(prev => prev.map(s => s.id === data.id ? data : s));
            } else {
                await api.silo.updateDust(data.id, { name: data.name, is_active: data.is_active });
                setDusts(prev => prev.map(d => d.id === data.id ? data : d));
            }
            showMessage('success', 'Item updated');
            setEditModal({ ...editModal, isOpen: false });
        } catch (error: any) {
            showMessage('error', error.message);
        }
    };

    const toggleActive = async (type: 'silo' | 'dust', id: string, currentStatus: boolean) => {
        try {
            if (type === 'silo') {
                await api.silo.updateSilo(id, { is_active: !currentStatus });
                setSilos(prev => prev.map(s => s.id === id ? { ...s, is_active: !currentStatus } : s));
            } else {
                await api.silo.updateDust(id, { is_active: !currentStatus });
                setDusts(prev => prev.map(d => d.id === id ? { ...d, is_active: !currentStatus } : d));
            }
        } catch (error: any) {
            showMessage('error', error.message);
        }
    };

    if (loading) {
        return <div className="text-gray-400 dark:text-slate-500 flex items-center gap-2 transition-colors"><div className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full"></div> Loading...</div>;
    }

    const cementSilos = silos.filter(s => s.silo_type === 'cement');
    const rawmealSilos = silos.filter(s => s.silo_type === 'rawmeal');

    return (
        <div className="space-y-8 animate-fade-in-up">
            {/* Silo Destinations Section */}
            <div>
                <h2 className="text-xl font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2 transition-colors">
                    <Container className="text-blue-600 dark:text-blue-400" /> Silo Destinations
                </h2>
                <p className="text-sm text-gray-500 dark:text-slate-500 mb-4 transition-colors">Manage silo destinations for cement and rawmeal routing.</p>

                {/* Add New Silo */}
                <div className="bg-gray-50 dark:bg-slate-800/50 border dark:border-slate-800 rounded-lg p-4 mb-4 transition-colors">
                    <div className="flex gap-3 items-end">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Silo Name</label>
                            <input
                                className="w-full border dark:border-slate-700 rounded px-3 py-2 text-sm outline-none bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 transition-colors"
                                placeholder="e.g., Silo Semen 1"
                                value={newSilo.name}
                                onChange={e => setNewSilo({ ...newSilo, name: e.target.value })}
                            />
                        </div>
                        <div className="w-40">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Type</label>
                            <select
                                className="w-full border dark:border-slate-700 rounded px-3 py-2 text-sm outline-none bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 transition-colors"
                                value={newSilo.silo_type}
                                onChange={e => setNewSilo({ ...newSilo, silo_type: e.target.value as 'cement' | 'rawmeal' })}
                            >
                                <option value="cement">Cement</option>
                                <option value="rawmeal">Rawmeal</option>
                            </select>
                        </div>
                        <button onClick={handleAddSilo} className="bg-blue-600 dark:bg-blue-700 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors flex items-center gap-1 shadow-sm">
                            <Plus size={16} /> Add
                        </button>
                    </div>
                </div>

                {/* Silo Tables */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Cement Silos */}
                    <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-lg overflow-hidden transition-colors shadow-sm">
                        <div className="bg-amber-50 dark:bg-amber-900/20 border-b dark:border-slate-800 px-4 py-2 font-bold text-amber-800 dark:text-amber-400 text-sm transition-colors">Cement Silos</div>
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 dark:bg-slate-800/50 border-b dark:border-slate-800 transition-colors">
                                <tr>
                                    <th className="p-3 text-left text-gray-500 dark:text-slate-400">Name</th>
                                    <th className="p-3 text-left text-gray-500 dark:text-slate-400">Status</th>
                                    <th className="p-3 text-right text-gray-500 dark:text-slate-400">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y dark:divide-slate-800">
                                {cementSilos.map(silo => (
                                    <tr key={silo.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 group transition-colors">
                                        <td className="p-3 font-medium text-gray-700 dark:text-slate-200">{silo.name}</td>
                                        <td className="p-3">
                                            <button
                                                onClick={() => toggleActive('silo', silo.id, silo.is_active !== false)}
                                                className={`text-xs px-2 py-1 rounded-full border transition-colors ${silo.is_active !== false ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-500'}`}
                                            >
                                                {silo.is_active !== false ? 'Active' : 'Inactive'}
                                            </button>
                                        </td>
                                        <td className="p-3 text-right">
                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={() => setEditModal({ isOpen: true, type: 'silo', data: { ...silo } })} className="text-gray-400 dark:text-slate-500 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                                                <button onClick={() => setDeleteData({ type: 'silo', id: silo.id })} className="text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {cementSilos.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 dark:text-slate-600 italic transition-colors">No cement silos defined</td></tr>}
                            </tbody>
                        </table>
                    </div>

                    {/* Rawmeal Silos */}
                    <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-lg overflow-hidden transition-colors shadow-sm">
                        <div className="bg-emerald-50 dark:bg-emerald-900/20 border-b dark:border-slate-800 px-4 py-2 font-bold text-emerald-800 dark:text-emerald-400 text-sm transition-colors">Rawmeal / Kilnfeed Silos</div>
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 dark:bg-slate-800/50 border-b dark:border-slate-800 transition-colors">
                                <tr>
                                    <th className="p-3 text-left text-gray-500 dark:text-slate-400">Name</th>
                                    <th className="p-3 text-left text-gray-500 dark:text-slate-400">Status</th>
                                    <th className="p-3 text-right text-gray-500 dark:text-slate-400">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y dark:divide-slate-800">
                                {rawmealSilos.map(silo => (
                                    <tr key={silo.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 group transition-colors">
                                        <td className="p-3 font-medium text-gray-700 dark:text-slate-200">{silo.name}</td>
                                        <td className="p-3">
                                            <button
                                                onClick={() => toggleActive('silo', silo.id, silo.is_active !== false)}
                                                className={`text-xs px-2 py-1 rounded-full border transition-colors ${silo.is_active !== false ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-500'}`}
                                            >
                                                {silo.is_active !== false ? 'Active' : 'Inactive'}
                                            </button>
                                        </td>
                                        <td className="p-3 text-right">
                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={() => setEditModal({ isOpen: true, type: 'silo', data: { ...silo } })} className="text-gray-400 dark:text-slate-500 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                                                <button onClick={() => setDeleteData({ type: 'silo', id: silo.id })} className="text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {rawmealSilos.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 dark:text-slate-600 italic transition-colors">No rawmeal silos defined</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Dust Destinations Section */}
            <div>
                <h2 className="text-xl font-bold text-gray-800 dark:text-slate-100 mb-4 flex items-center gap-2 transition-colors">
                    <Droplets className="text-orange-600 dark:text-orange-400" /> Dust Destinations (CKD/EP)
                </h2>
                <p className="text-sm text-gray-500 dark:text-slate-500 mb-4 transition-colors">Manage destinations for CKD/EP Dust routing from kiln samples.</p>

                {/* Add New Dust */}
                <div className="bg-gray-50 dark:bg-slate-800/50 border dark:border-slate-800 rounded-lg p-4 mb-4 transition-colors">
                    <div className="flex gap-3 items-end">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Destination Name</label>
                            <input
                                className="w-full border dark:border-slate-700 rounded px-3 py-2 text-sm outline-none bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 transition-colors"
                                placeholder="e.g., Kiln, Cement Mill, Silo"
                                value={newDust.name}
                                onChange={e => setNewDust({ name: e.target.value })}
                            />
                        </div>
                        <button onClick={handleAddDust} className="bg-orange-600 dark:bg-orange-700 text-white px-4 py-2 rounded text-sm font-medium hover:bg-orange-700 dark:hover:bg-orange-600 transition-colors flex items-center gap-1 shadow-sm">
                            <Plus size={16} /> Add
                        </button>
                    </div>
                </div>

                {/* Dust Table */}
                <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-lg overflow-hidden transition-colors shadow-sm">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 dark:bg-slate-800/50 border-b dark:border-slate-800 transition-colors">
                            <tr>
                                <th className="p-3 text-left text-gray-500 dark:text-slate-400">Name</th>
                                <th className="p-3 text-left text-gray-500 dark:text-slate-400">Status</th>
                                <th className="p-3 text-right text-gray-500 dark:text-slate-400">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y dark:divide-slate-800">
                            {dusts.map(dust => (
                                <tr key={dust.id} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 group transition-colors">
                                    <td className="p-3 font-medium text-gray-700 dark:text-slate-200">{dust.name}</td>
                                    <td className="p-3">
                                        <button
                                            onClick={() => toggleActive('dust', dust.id, dust.is_active !== false)}
                                            className={`text-xs px-2 py-1 rounded-full border transition-colors ${dust.is_active !== false ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-slate-800 border-gray-200 dark:border-slate-700 text-gray-500 dark:text-slate-500'}`}
                                        >
                                            {dust.is_active !== false ? 'Active' : 'Inactive'}
                                        </button>
                                    </td>
                                    <td className="p-3 text-right">
                                        <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button onClick={() => setEditModal({ isOpen: true, type: 'dust', data: { ...dust } })} className="text-gray-400 dark:text-slate-500 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={16} /></button>
                                            <button onClick={() => setDeleteData({ type: 'dust', id: dust.id })} className="text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={16} /></button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {dusts.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 dark:text-slate-600 italic transition-colors">No dust destinations defined</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            {deleteData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl p-6 w-full max-w-sm border border-gray-200 dark:border-slate-800 animate-zoom-in transition-all">
                        <h3 className="text-lg font-bold text-red-600 dark:text-red-400 mb-2 transition-colors">Confirm Deletion</h3>
                        <p className="text-gray-600 dark:text-slate-400 text-sm mb-6 transition-colors">Are you sure you want to delete this item? This action cannot be undone.</p>
                        <div className="flex justify-end gap-3 transition-colors">
                            <button onClick={() => setDeleteData(null)} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-md text-sm font-medium transition-colors">Cancel</button>
                            <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 dark:bg-red-700 text-white hover:bg-red-700 dark:hover:bg-red-600 rounded-md text-sm font-medium transition-colors shadow-sm">Delete</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Modal */}
            {editModal.isOpen && editModal.data && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl p-6 w-full max-w-sm border border-gray-200 dark:border-slate-800 animate-zoom-in transition-all">
                        <div className="flex justify-between items-center mb-4 transition-colors">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100">Edit {editModal.type === 'silo' ? 'Silo' : 'Dust Destination'}</h3>
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="p-1 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
                        </div>

                        <div className="space-y-4 mb-6 transition-colors">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Name</label>
                                <input
                                    className="w-full border dark:border-slate-700 p-2 rounded outline-none bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 transition-colors"
                                    value={editModal.data.name}
                                    onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })}
                                    autoFocus
                                />
                            </div>
                            {editModal.type === 'silo' && (
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Silo Type</label>
                                    <select
                                        className="w-full border dark:border-slate-700 p-2 rounded outline-none bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 transition-colors"
                                        value={editModal.data.silo_type}
                                        onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, silo_type: e.target.value } })}
                                    >
                                        <option value="cement">Cement</option>
                                        <option value="rawmeal">Rawmeal</option>
                                    </select>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end gap-3 transition-colors">
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-md text-sm font-medium transition-colors">Cancel</button>
                            <button onClick={handleSaveEdit} className="px-4 py-2 bg-blue-600 dark:bg-blue-700 text-white hover:bg-blue-700 dark:hover:bg-blue-600 rounded-md text-sm font-medium transition-colors flex items-center gap-1 shadow-sm">
                                <Check size={16} /> Save
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
