import React, { useState } from 'react';
import { Save, History, Settings2, Info, SlidersHorizontal, Sliders, ToggleLeft, ToggleRight, CheckSquare, Square, Plus, Trash2, Edit2, ChevronUp, ChevronDown, FlaskConical } from 'lucide-react';
import { SubUnit, ProductionUnit, SampleDefinition, SampleCategoryDefinition, ProductType } from '../../../types';
import { supabase } from '../../../services/supabaseClient';

interface ConfigDetailProps {
    selectedItem: SubUnit | ProductionUnit | null;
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
    const [activeTab, setActiveTab] = useState('samples'); // Default to samples as requested
    const [newItemName, setNewItemName] = useState('');
    const [editModal, setEditModal] = useState<{ isOpen: boolean; id: string; currentName: string }>({ isOpen: false, id: '', currentName: '' });
    const [deleteData, setDeleteData] = useState<{ id: string } | null>(null);

    // Filter samples for currently selected SubUnit
    const filteredSamples = (type === 'subUnit' && selectedItem)
        ? samples.filter(s => s.sub_unit_id === selectedItem.id).sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
        : [];

    const handleAddSample = async () => {
        if (!selectedItem || type !== 'subUnit' || !newItemName) return;

        try {
            const { data: newSample, error } = await supabase.from('sample_definitions').insert({
                sub_unit_id: selectedItem.id,
                name: newItemName,
                category: sampleCategories[0]?.name || 'RawMaterial',
                schedule_interval_hours: 1,
                is_active: true
            }).select().single();

            if (error) throw error;

            if (newSample) {
                setSamples(prev => [...prev, newSample]);
                showMessage('success', 'Sample added successfully');
            }
            setNewItemName('');
        } catch (error: any) {
            showMessage('error', error.message);
        }
    };

    const handleUpdateSample = async (id: string, updates: Partial<SampleDefinition>) => {
        // Optimistic UI update
        setSamples(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));

        try {
            const { error } = await supabase.from('sample_definitions').update(updates).eq('id', id);
            if (error) throw error;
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

        // Optimistic swap
        const newSamples = [...samples];
        // This is complex with global list vs filtered list, simplest is to just swap display_orders and refresh

        const itemOrder = item.display_order || currentIndex + 1;
        const targetOrder = targetItem.display_order || targetIndex + 1;

        try {
            const { error: error1 } = await supabase.from('sample_definitions').update({ display_order: targetOrder }).eq('id', item.id);
            const { error: error2 } = await supabase.from('sample_definitions').update({ display_order: itemOrder }).eq('id', targetItem.id);

            if (error1 || error2) throw error1 || error2;
            onRefresh();
        } catch (error: any) {
            showMessage('error', 'Failed to reorder');
        }
    };

    const confirmEdit = async () => {
        if (!editModal.currentName) return;
        try {
            // Optimistic
            setSamples(prev => prev.map(s => s.id === editModal.id ? { ...s, name: editModal.currentName } : s));

            const { error } = await supabase.from('sample_definitions').update({ name: editModal.currentName }).eq('id', editModal.id);
            if (error) throw error;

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
            // Optimistic
            setSamples(prev => prev.filter(s => s.id !== deleteData.id));

            const { error } = await supabase.from('sample_definitions').delete().eq('id', deleteData.id);
            if (error) throw error;

            showMessage('success', 'Sample deleted');
            setDeleteData(null);
        } catch (error: any) {
            showMessage('error', error.message);
            onRefresh();
        }
    };

    if (!selectedItem) {
        return (
            <div className="w-2/3 bg-surface-light dark:bg-surface-dark rounded-lg border border-border-light dark:border-border-dark shadow-sm flex flex-col items-center justify-center text-slate-400">
                <Settings2 size={48} className="mb-4 opacity-20" />
                <p>Select an item from the hierarchy to configure</p>
            </div>
        );
    }

    return (
        <div className="w-2/3 bg-surface-light dark:bg-surface-dark rounded-lg border border-border-light dark:border-border-dark shadow-sm flex flex-col h-full overflow-hidden">
            {/* Detail Header */}
            <div className="px-6 py-4 border-b border-border-light dark:border-border-dark flex justify-between items-center bg-white dark:bg-surface-dark">
                <div className="flex items-start gap-4">
                    <div className="size-12 bg-primary/10 rounded-lg flex items-center justify-center shrink-0 text-primary">
                        <Settings2 size={24} />
                    </div>
                    <div>
                        <div className="flex items-center gap-3">
                            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{selectedItem.name}</h2>
                            {type === 'subUnit' && (
                                <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                                    SUB-UNIT
                                </span>
                            )}
                        </div>
                        <p className="text-slate-500 text-sm mt-0.5">Configuration ID: <span className="font-mono text-slate-700 dark:text-slate-300">CFG-{selectedItem.id.substring(0, 8).toUpperCase()}</span></p>
                    </div>
                </div>
            </div>

            {/* Detail Tabs */}
            <div className="px-6 pt-2 border-b border-border-light dark:border-border-dark overflow-x-auto bg-slate-50/30 dark:bg-surface-dark">
                <div className="flex gap-6">
                    <button
                        onClick={() => setActiveTab('general')}
                        className={`pb-3 border-b-2 font-medium text-sm transition-colors ${activeTab === 'general' ? 'border-primary text-primary font-bold' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        General Settings
                    </button>
                    <button
                        onClick={() => setActiveTab('samples')}
                        className={`pb-3 border-b-2 font-medium text-sm transition-colors ${activeTab === 'samples' ? 'border-primary text-primary font-bold' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        Samples ({filteredSamples.length})
                    </button>
                    <button onClick={() => setActiveTab('devices')} className={`pb-3 border-b-2 font-medium text-sm transition-colors ${activeTab === 'devices' ? 'border-primary text-primary font-bold' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
                        Automation
                    </button>
                </div>
            </div>

            {/* Detail Content */}
            <div className="p-6 flex-1 overflow-y-auto bg-slate-50/20 dark:bg-surface-dark">
                {activeTab === 'general' && (
                    <div className="text-center py-10 text-slate-400">
                        <Info size={32} className="mx-auto mb-2 opacity-50" />
                        <p>General settings for this item.</p>
                        {/* Placeholder for existing form */}
                    </div>
                )}

                {activeTab === 'samples' && (
                    <div className="space-y-6">
                        {/* Add Sample Bar */}
                        <div className="flex gap-2">
                            <input
                                className="border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl flex-1 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                placeholder="New Sample Name..."
                                value={newItemName}
                                onChange={e => setNewItemName(e.target.value)}
                                disabled={type !== 'subUnit'}
                            />
                            <button
                                onClick={handleAddSample}
                                disabled={type !== 'subUnit' || !newItemName}
                                className="bg-primary hover:bg-teal-600 text-white px-5 py-2.5 rounded-xl flex items-center gap-2 disabled:opacity-50 text-sm font-bold whitespace-nowrap transition-all shadow-sm"
                            >
                                <Plus size={16} /> Add Sample
                            </button>
                        </div>

                        {type !== 'subUnit' ? (
                            <div className="text-center p-10 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400">
                                Select a Sub-Unit in the tree to manage samples.
                            </div>
                        ) : filteredSamples.length === 0 ? (
                            <div className="text-center p-10 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400">
                                No samples defined. Add one above.
                            </div>
                        ) : (
                            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-800 shadow-sm">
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
                                                <td className="p-4 font-bold text-slate-700 dark:text-slate-200 flex items-center gap-3">
                                                    <div className="flex flex-col gap-0.5">
                                                        <button onClick={() => handleReorder(sample.id, 'up')} disabled={index === 0} className="text-slate-300 hover:text-primary disabled:opacity-0"><ChevronUp size={12} /></button>
                                                        <button onClick={() => handleReorder(sample.id, 'down')} disabled={index === filteredSamples.length - 1} className="text-slate-300 hover:text-primary disabled:opacity-0"><ChevronDown size={12} /></button>
                                                    </div>
                                                    <FlaskConical size={16} className="text-blue-500" />
                                                    {sample.name}
                                                    <button onClick={() => setEditModal({ isOpen: true, id: sample.id, currentName: sample.name })} className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-primary transition-all"><Edit2 size={14} /></button>
                                                </td>
                                                <td className="p-4">
                                                    <select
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
                                                        className="w-12 text-center bg-transparent border border-slate-200 dark:border-slate-700 rounded p-1 text-xs"
                                                        value={sample.schedule_interval_hours || 1}
                                                        onChange={(e) => handleUpdateSample(sample.id, { schedule_interval_hours: parseInt(e.target.value) })}
                                                    />
                                                </td>
                                                <td className="p-4 text-center">
                                                    <button
                                                        onClick={() => handleUpdateSample(sample.id, { is_active: !sample.is_active })}
                                                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border transition-all ${sample.is_active ? 'bg-green-100 text-green-700 border-green-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}
                                                    >
                                                        {sample.is_active ? 'ACTIVE' : 'INACTIVE'}
                                                    </button>
                                                </td>
                                                <td className="p-4 text-right">
                                                    <button onClick={() => setDeleteData({ id: sample.id })} className="text-slate-300 hover:text-red-500 transition-colors"><Trash2 size={16} /></button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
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
        </div>
    );
};
