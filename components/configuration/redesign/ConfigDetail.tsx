import React, { useState } from 'react';
import { Plus, Trash2, Edit2, ChevronUp, ChevronDown, FlaskConical } from 'lucide-react';
import { Plant, SubUnit, ProductionUnit, SampleDefinition, SampleCategoryDefinition, ProductType } from '../../../types';
import { api } from '../../../services/apiProvider';
interface ConfigDetailProps {
    selectedItem: Plant | SubUnit | ProductionUnit | null;
    type: 'plant' | 'unit' | 'subUnit' | null;
    samples: SampleDefinition[];
    setSamples: React.Dispatch<React.SetStateAction<SampleDefinition[]>>;
    sampleCategories: SampleCategoryDefinition[];
    productTypes: ProductType[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const ConfigDetail: React.FC<ConfigDetailProps> = ({
    selectedItem, type, samples, setSamples, sampleCategories, productTypes, onRefresh, showMessage
}) => {
    const [newItemName, setNewItemName] = useState('');
    const [addingSample, setAddingSample] = useState(false);
    const [editModal, setEditModal] = useState<{ isOpen: boolean; id: string; currentName: string }>({ isOpen: false, id: '', currentName: '' });
    const [deleteData, setDeleteData] = useState<{ id: string } | null>(null);

    // Filter samples for currently selected SubUnit
    const filteredSamples = (type === 'subUnit' && selectedItem)
        ? samples.filter(s => s.sub_unit_id === selectedItem.id).sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
        : [];

    const handleAddSample = async () => {
        if (!selectedItem || type !== 'subUnit' || !newItemName.trim() || addingSample) return;

        setAddingSample(true);
        try {
            const newSample = await api.samples.create({
                sub_unit_id: selectedItem.id,
                name: newItemName.trim(),
                category: sampleCategories[0]?.name || 'RawMaterial',
                schedule_interval_hours: 1,
                is_active: true
            });

            if (newSample) {
                setSamples(prev => [...prev, newSample]);
                showMessage('success', 'Sample added successfully');
            }
            setNewItemName('');
        } catch (error: any) {
            showMessage('error', error.message);
        } finally {
            setAddingSample(false);
        }
    };

    const handleUpdateSample = async (id: string, updates: Partial<SampleDefinition>) => {
        // Optimistic UI update
        setSamples(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));

        try {
            await api.samples.update(id, updates);
        } catch (error: any) {
            showMessage('error', `Update failed: ${error.message}`);
            onRefresh(); // Revert
        }
    };

    const handleReorder = async (id: string, direction: 'up' | 'down') => {
        const currentIndex = filteredSamples.findIndex(s => s.id === id);
        if (currentIndex === -1) return;

        const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
        if (targetIndex < 0 || targetIndex >= filteredSamples.length) return;

        const item = filteredSamples[currentIndex];
        const targetItem = filteredSamples[targetIndex];

        const itemOrder = item.display_order || currentIndex + 1;
        const targetOrder = targetItem.display_order || targetIndex + 1;

        try {
            await api.samples.update(item.id, { display_order: targetOrder });
            await api.samples.update(targetItem.id, { display_order: itemOrder });
            onRefresh();
        } catch (error: any) {
            showMessage('error', 'Failed to reorder');
        }
    };

    const confirmEdit = async () => {
        if (!editModal.currentName) return;
        try {
            setSamples(prev => prev.map(s => s.id === editModal.id ? { ...s, name: editModal.currentName } : s));

            await api.samples.update(editModal.id, { name: editModal.currentName });

            showMessage('success', 'Sample renamed');
            setEditModal({ isOpen: false, id: '', currentName: '' });
        } catch (error: any) {
            showMessage('error', error.message);
            onRefresh();
        }
    };

    const confirmDelete = async () => {
        if (!deleteData) return;
        try {
            setSamples(prev => prev.filter(s => s.id !== deleteData.id));

            await api.samples.delete(deleteData.id);

            showMessage('success', 'Sample deleted');
            setDeleteData(null);
        } catch (error: any) {
            showMessage('error', error.message);
            onRefresh();
        }
    };

    return (
        <section className="qc-config-panel qc-config-detail" aria-labelledby="qc-config-detail-title">
            <header className="qc-config-panel-header">
                <h2 id="qc-config-detail-title">{selectedItem?.name ?? "Sample definitions"}</h2>
                {selectedItem && (
                    <p className="qc-config-muted">
                        {type === "subUnit" ? filteredSamples.length + " samples" : type === "unit" ? "Unit" : "Plant"}
                        <span> · </span>
                        <span className="font-mono">CFG-{selectedItem.id.substring(0, 8).toUpperCase()}</span>
                    </p>
                )}
            </header>
            <div className="qc-config-detail-body">
                {type === "subUnit" && selectedItem && (
                    <form className="qc-config-sample-form" onSubmit={event => {
                        event.preventDefault();
                        void handleAddSample();
                    }}>
                        <input
                            aria-label="New sample name"
                            placeholder="New sample name"
                            value={newItemName}
                            onChange={event => setNewItemName(event.target.value)}
                        />
                        <button type="submit" disabled={addingSample || !newItemName.trim()} className="qc-config-button qc-config-primary">
                            <Plus size={16} aria-hidden="true" /> {addingSample ? "Adding…" : "Add sample"}
                        </button>
                    </form>
                )}
                {type !== 'subUnit' || !selectedItem ? (
                    <div className="qc-config-empty">
                        Select a sub-unit in the hierarchy to manage samples.
                    </div>
                ) : filteredSamples.length === 0 ? (
                    <div className="qc-config-empty">
                        No samples defined. Add one above.
                    </div>
                ) : (
                    <div className="qc-config-table-scroll" role="region" aria-label="Sample definitions table" tabIndex={0}>
                        <table className="w-full text-sm text-left">
                            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-700">
                                <tr>
                                    <th className="p-4 uppercase text-[10px] tracking-widest">Name</th>
                                    <th className="p-4 uppercase text-[10px] tracking-widest">Category</th>
                                    <th className="p-4 uppercase text-[10px] tracking-widest">Product</th>
                                    <th className="p-4 uppercase text-[10px] tracking-widest text-center">Interval</th>
                                    <th className="p-4 uppercase text-[10px] tracking-widest text-center">Status</th>
                                    <th className="p-4 uppercase text-[10px] tracking-widest text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                {filteredSamples.map((sample, index) => (
                                    <tr key={sample.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors group">
                                        <td className="p-4 font-bold text-slate-700 dark:text-slate-200">
                                            <div className="qc-config-sample-cell">
                                                <div className="flex flex-col gap-0.5">
                                                    <button aria-label={'Move ' + sample.name + ' up'} onClick={() => handleReorder(sample.id, 'up')} disabled={index === 0} className="text-slate-300 hover:text-primary disabled:opacity-0"><ChevronUp size={12} /></button>
                                                    <button aria-label={'Move ' + sample.name + ' down'} onClick={() => handleReorder(sample.id, 'down')} disabled={index === filteredSamples.length - 1} className="text-slate-300 hover:text-primary disabled:opacity-0"><ChevronDown size={12} /></button>
                                                </div>
                                                <FlaskConical size={16} aria-hidden="true" />
                                                <span>{sample.name}</span>
                                                <button onClick={() => setEditModal({ isOpen: true, id: sample.id, currentName: sample.name })} aria-label={"Rename " + sample.name} className="qc-config-icon-button"><Edit2 size={14} /></button>
                                            </div>
                                        </td>
                                        <td className="p-4">
                                            <select
                                                aria-label={"Category for " + sample.name}
                                                value={sample.category}
                                                onChange={(e) => handleUpdateSample(sample.id, { category: e.target.value as any })}
                                                className="bg-transparent border border-transparent hover:border-slate-300 rounded px-1 py-0.5 outline-none focus:border-primary transition-colors text-xs"
                                            >
                                                {sampleCategories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                                            </select>
                                        </td>
                                        <td className="p-4">
                                            {sample.category === 'Cement' ? (
                                                <select
                                                    aria-label={'Product for ' + sample.name}
                                                    value={sample.product_type || ''}
                                                    onChange={(e) => handleUpdateSample(sample.id, { product_type: e.target.value })}
                                                    className="bg-transparent border border-transparent hover:border-slate-300 rounded px-1 py-0.5 outline-none focus:border-primary transition-colors text-xs w-full"
                                                >
                                                    <option value="">-</option>
                                                    {productTypes.map(pt => <option key={pt.id} value={pt.name}>{pt.name}</option>)}
                                                </select>
                                            ) : <span className="text-slate-300">-</span>}
                                        </td>
                                        <td className="p-4 text-center">
                                            <input
                                                type="number"
                                                aria-label={"Interval in hours for " + sample.name}
                                                className="w-12 text-center bg-transparent border border-slate-200 dark:border-slate-700 rounded p-1 text-xs"
                                                value={sample.schedule_interval_hours || 1}
                                                onChange={(e) => handleUpdateSample(sample.id, { schedule_interval_hours: parseInt(e.target.value) })}
                                            />
                                        </td>
                                        <td className="p-4 text-center">
                                            <button
                                                aria-label={'Active status for ' + sample.name}
                                                aria-pressed={sample.is_active}
                                                onClick={() => handleUpdateSample(sample.id, { is_active: !sample.is_active })}
                                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold border transition-all ${sample.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}
                                            >
                                                {sample.is_active ? 'ACTIVE' : 'INACTIVE'}
                                            </button>
                                        </td>
                                        <td className="p-4 text-right">
                                            <button onClick={() => setDeleteData({ id: sample.id })} aria-label={"Delete " + sample.name} className="qc-config-icon-button hover:text-red-500"><Trash2 size={16} /></button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Modals */}
            {/* Edit Modal */}
            {editModal.isOpen && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-lg shadow-xl w-80 border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in duration-200">
                        <h3 className="font-bold mb-4">Rename Sample</h3>
                        <input className="w-full border p-2 rounded mb-4 dark:bg-slate-900 dark:border-slate-700" value={editModal.currentName} onChange={e => setEditModal({ ...editModal, currentName: e.target.value })} autoFocus />
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setEditModal({ isOpen: false, id: '', currentName: '' })} className="px-3 py-1.5 text-slate-500 hover:bg-slate-100 rounded">Cancel</button>
                            <button onClick={confirmEdit} className="px-3 py-1.5 bg-primary text-white rounded hover:bg-teal-600">Save</button>
                        </div>
                    </div>
                </div>
            )}
            {/* Delete Modal */}
            {deleteData && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-lg shadow-xl w-80 border border-slate-200 dark:border-slate-700 animate-in fade-in zoom-in duration-200">
                        <h3 className="font-bold text-red-600 mb-2">Delete Sample?</h3>
                        <p className="text-sm text-slate-500 mb-4">This cannot be undone.</p>
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setDeleteData(null)} className="px-3 py-1.5 text-slate-500 hover:bg-slate-100 rounded">Cancel</button>
                            <button onClick={confirmDelete} className="px-3 py-1.5 bg-red-600 text-white rounded hover:bg-red-700">Delete</button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
};
