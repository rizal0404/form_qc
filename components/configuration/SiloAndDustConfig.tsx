import React, { useState, useEffect } from 'react';
import { Container, Droplets, Plus, Trash2, Edit2, X, Check } from 'lucide-react';
import { api } from '../../services/api';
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
        return <div className="text-gray-400 flex items-center gap-2"><div className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full"></div> Loading...</div>;
    }

    const cementSilos = silos.filter(s => s.silo_type === 'cement');
    const rawmealSilos = silos.filter(s => s.silo_type === 'rawmeal');

    return (
        <div className="space-y-8">
            {/* Silo Destinations Section */}
            <div>
                <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                    <Container className="text-blue-600" /> Silo Destinations
                </h2>
                <p className="text-sm text-gray-500 mb-4">Manage silo destinations for cement and rawmeal routing.</p>

                {/* Add New Silo */}
                <div className="bg-gray-50 border rounded-lg p-4 mb-4">
                    <div className="flex gap-3 items-end">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-gray-500 mb-1">Silo Name</label>
                            <input
                                className="w-full border rounded px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20"
                                placeholder="e.g., Silo Semen 1"
                                value={newSilo.name}
                                onChange={e => setNewSilo({ ...newSilo, name: e.target.value })}
                            />
                        </div>
                        <div className="w-40">
                            <label className="block text-xs font-bold text-gray-500 mb-1">Type</label>
                            <select
                                className="w-full border rounded px-3 py-2 text-sm outline-none"
                                value={newSilo.silo_type}
                                onChange={e => setNewSilo({ ...newSilo, silo_type: e.target.value as 'cement' | 'rawmeal' })}
                            >
                                <option value="cement">Cement</option>
                                <option value="rawmeal">Rawmeal</option>
                            </select>
                        </div>
                        <button onClick={handleAddSilo} className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700 flex items-center gap-1">
                            <Plus size={16} /> Add
                        </button>
                    </div>
                </div>

                {/* Silo Tables */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Cement Silos */}
                    <div className="bg-white border rounded-lg overflow-hidden">
                        <div className="bg-amber-50 border-b px-4 py-2 font-bold text-amber-800 text-sm">Cement Silos</div>
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b">
                                <tr>
                                    <th className="p-3 text-left">Name</th>
                                    <th className="p-3 text-left">Status</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {cementSilos.map(silo => (
                                    <tr key={silo.id} className="hover:bg-gray-50 group">
                                        <td className="p-3 font-medium">{silo.name}</td>
                                        <td className="p-3">
                                            <button
                                                onClick={() => toggleActive('silo', silo.id, silo.is_active !== false)}
                                                className={`text-xs px-2 py-1 rounded-full border ${silo.is_active !== false ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-100 border-gray-200 text-gray-500'}`}
                                            >
                                                {silo.is_active !== false ? 'Active' : 'Inactive'}
                                            </button>
                                        </td>
                                        <td className="p-3 text-right">
                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={() => setEditModal({ isOpen: true, type: 'silo', data: { ...silo } })} className="text-gray-400 hover:text-blue-500"><Edit2 size={16} /></button>
                                                <button onClick={() => setDeleteData({ type: 'silo', id: silo.id })} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {cementSilos.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 italic">No cement silos defined</td></tr>}
                            </tbody>
                        </table>
                    </div>

                    {/* Rawmeal Silos */}
                    <div className="bg-white border rounded-lg overflow-hidden">
                        <div className="bg-emerald-50 border-b px-4 py-2 font-bold text-emerald-800 text-sm">Rawmeal / Kilnfeed Silos</div>
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b">
                                <tr>
                                    <th className="p-3 text-left">Name</th>
                                    <th className="p-3 text-left">Status</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rawmealSilos.map(silo => (
                                    <tr key={silo.id} className="hover:bg-gray-50 group">
                                        <td className="p-3 font-medium">{silo.name}</td>
                                        <td className="p-3">
                                            <button
                                                onClick={() => toggleActive('silo', silo.id, silo.is_active !== false)}
                                                className={`text-xs px-2 py-1 rounded-full border ${silo.is_active !== false ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-100 border-gray-200 text-gray-500'}`}
                                            >
                                                {silo.is_active !== false ? 'Active' : 'Inactive'}
                                            </button>
                                        </td>
                                        <td className="p-3 text-right">
                                            <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={() => setEditModal({ isOpen: true, type: 'silo', data: { ...silo } })} className="text-gray-400 hover:text-blue-500"><Edit2 size={16} /></button>
                                                <button onClick={() => setDeleteData({ type: 'silo', id: silo.id })} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {rawmealSilos.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 italic">No rawmeal silos defined</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Dust Destinations Section */}
            <div>
                <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                    <Droplets className="text-orange-600" /> Dust Destinations (CKD/EP)
                </h2>
                <p className="text-sm text-gray-500 mb-4">Manage destinations for CKD/EP Dust routing from kiln samples.</p>

                {/* Add New Dust */}
                <div className="bg-gray-50 border rounded-lg p-4 mb-4">
                    <div className="flex gap-3 items-end">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-gray-500 mb-1">Destination Name</label>
                            <input
                                className="w-full border rounded px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/20"
                                placeholder="e.g., Kiln, Cement Mill, Silo"
                                value={newDust.name}
                                onChange={e => setNewDust({ name: e.target.value })}
                            />
                        </div>
                        <button onClick={handleAddDust} className="bg-orange-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-orange-700 flex items-center gap-1">
                            <Plus size={16} /> Add
                        </button>
                    </div>
                </div>

                {/* Dust Table */}
                <div className="bg-white border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b">
                            <tr>
                                <th className="p-3 text-left">Name</th>
                                <th className="p-3 text-left">Status</th>
                                <th className="p-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {dusts.map(dust => (
                                <tr key={dust.id} className="hover:bg-gray-50 group">
                                    <td className="p-3 font-medium">{dust.name}</td>
                                    <td className="p-3">
                                        <button
                                            onClick={() => toggleActive('dust', dust.id, dust.is_active !== false)}
                                            className={`text-xs px-2 py-1 rounded-full border ${dust.is_active !== false ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-100 border-gray-200 text-gray-500'}`}
                                        >
                                            {dust.is_active !== false ? 'Active' : 'Inactive'}
                                        </button>
                                    </td>
                                    <td className="p-3 text-right">
                                        <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button onClick={() => setEditModal({ isOpen: true, type: 'dust', data: { ...dust } })} className="text-gray-400 hover:text-blue-500"><Edit2 size={16} /></button>
                                            <button onClick={() => setDeleteData({ type: 'dust', id: dust.id })} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {dusts.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-400 italic">No dust destinations defined</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            {deleteData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <h3 className="text-lg font-bold text-red-600 mb-2">Confirm Deletion</h3>
                        <p className="text-gray-600 text-sm mb-6">Are you sure you want to delete this item? This action cannot be undone.</p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setDeleteData(null)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button>
                            <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-md text-sm font-medium">Delete</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Modal */}
            {editModal.isOpen && editModal.data && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-gray-800">Edit {editModal.type === 'silo' ? 'Silo' : 'Dust Destination'}</h3>
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })}><X size={18} className="text-gray-400 hover:text-gray-600" /></button>
                        </div>

                        <div className="space-y-4 mb-6">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1">Name</label>
                                <input
                                    className="w-full border p-2 rounded outline-none focus:ring-1 focus:ring-blue-500"
                                    value={editModal.data.name}
                                    onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, name: e.target.value } })}
                                    autoFocus
                                />
                            </div>
                            {editModal.type === 'silo' && (
                                <div>
                                    <label className="block text-xs font-bold text-gray-500 mb-1">Silo Type</label>
                                    <select
                                        className="w-full border p-2 rounded outline-none focus:ring-1 focus:ring-blue-500"
                                        value={editModal.data.silo_type}
                                        onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, silo_type: e.target.value } })}
                                    >
                                        <option value="cement">Cement</option>
                                        <option value="rawmeal">Rawmeal</option>
                                    </select>
                                </div>
                            )}
                        </div>

                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button>
                            <button onClick={handleSaveEdit} className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-sm font-medium flex items-center gap-1">
                                <Check size={16} /> Save
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
