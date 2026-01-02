import React, { useState, useEffect } from 'react';
import { Droplets, Plus, Trash2, ArrowRight, Save, LayoutGrid } from 'lucide-react';
import { api } from '../../services/api';
import { SampleDefinition, MoistureBlockMaterial } from '../../types';

interface Props {
    samples: SampleDefinition[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const MoistureConfig: React.FC<Props> = ({ samples, onRefresh, showMessage }) => {
    const [loading, setLoading] = useState(false);
    const [blockMaterials, setBlockMaterials] = useState<MoistureBlockMaterial[]>([]);

    // Form State
    const [selectedBlockId, setSelectedBlockId] = useState('');
    const [selectedMaterialId, setSelectedMaterialId] = useState('');
    const [displayLabel, setDisplayLabel] = useState('');
    const [displayOrder, setDisplayOrder] = useState<number>(1);
    const [blockDisplayLabel, setBlockDisplayLabel] = useState('');

    // Filter samples by type to make selection easier
    // Assuming 'RawMaterial' category for blocks and materials, but letting user select any
    const sortedSamples = [...samples].sort((a, b) => a.name.localeCompare(b.name));

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        try {
            setLoading(true);
            const data = await api.moisture.getBlockMaterials();
            setBlockMaterials(data);
        } catch (error) {
            console.error('Error fetching moisture config:', error);
            showMessage('error', 'Failed to load moisture configuration');
        } finally {
            setLoading(false);
        }
    };

    const handleAdd = async () => {
        if (!selectedBlockId || !selectedMaterialId || !displayLabel) {
            showMessage('error', 'Please fill in all fields');
            return;
        }

        try {
            await api.moisture.saveBlockMaterial({
                block_sample_id: selectedBlockId,
                material_sample_id: selectedMaterialId,
                display_label: displayLabel,
                display_order: displayOrder,
                block_display_label: blockDisplayLabel || null
            });

            showMessage('success', 'Mapping added successfully');

            // Reset form but keep block selected for faster entry
            setSelectedMaterialId('');
            // Keep display label if adding multiple samples to same column? 
            // Maybe better to clear it to avoid confusion, but user requested merging.
            // If user wants to merge, they type the same label again.
            // setDisplayLabel(''); 
            setDisplayOrder(prev => prev + 1);

            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to save mapping');
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await api.moisture.deleteBlockMaterial(id);
            showMessage('success', 'Mapping deleted');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to delete mapping');
        }
    };

    // Group current mappings by block for display
    const groupedMappings = blockMaterials.reduce<Record<string, { name: string, items: MoistureBlockMaterial[] }>>((acc, curr) => {
        const blockName = samples.find(s => s.id === curr.block_sample_id)?.name || 'Unknown Block';
        // Use custom label if available (prioritize latest added label if multiple exist for same block, 
        // though technically they should be consistent. We take the first non-null one found or just use the sample name)
        const finalBlockName = curr.block_display_label || acc[curr.block_sample_id]?.name || blockName;

        if (!acc[curr.block_sample_id]) {
            acc[curr.block_sample_id] = {
                name: finalBlockName,
                items: []
            };
        } else if (curr.block_display_label) {
            // Update name if we encounter a custom label
            acc[curr.block_sample_id].name = curr.block_display_label;
        }

        acc[curr.block_sample_id].items.push(curr);
        return acc;
    }, {});

    return (
        <div className="space-y-6 animate-fade-in-up">
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-start gap-3">
                <Droplets className="text-blue-500 mt-1" size={20} />
                <div>
                    <h3 className="font-bold text-blue-900">Moisture Report Configuration</h3>
                    <p className="text-sm text-blue-700 mt-1">
                        Configure how materials are grouped into blocks for the Moisture Report.
                        Select a "Block" sample (e.g., RM 411) and assign "Material" samples (e.g., Limestone, Clay) to it.
                        <br />
                        <b>New:</b> You can rename the block header and merge multiple samples into one column (Average) by using the exact same "Display Label".
                    </p>
                </div>
            </div>

            {/* Add New Mapping Form */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2 mb-4 text-slate-800 font-bold">
                    <Plus size={18} />
                    <h3>Add Material to Block</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Block / Section</label>
                        <select
                            value={selectedBlockId}
                            onChange={e => setSelectedBlockId(e.target.value)}
                            className="w-full border p-2 rounded text-sm bg-white focus:ring-2 focus:ring-blue-500/20 outline-none"
                        >
                            <option value="">-- Select Block --</option>
                            {sortedSamples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Block Alias (Optional)</label>
                        <input
                            type="text"
                            value={blockDisplayLabel}
                            onChange={e => setBlockDisplayLabel(e.target.value)}
                            placeholder="e.g. Line 1"
                            className="w-full border p-2 rounded text-sm focus:ring-2 focus:ring-blue-500/20 outline-none"
                            title="Custom name for the block header"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Material Sample</label>
                        <select
                            value={selectedMaterialId}
                            onChange={e => setSelectedMaterialId(e.target.value)}
                            className="w-full border p-2 rounded text-sm bg-white focus:ring-2 focus:ring-blue-500/20 outline-none"
                        >
                            <option value="">-- Select Material --</option>
                            {sortedSamples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Display Label</label>
                        <input
                            type="text"
                            value={displayLabel}
                            onChange={e => setDisplayLabel(e.target.value)}
                            placeholder="e.g. LS, Clay"
                            className="w-full border p-2 rounded text-sm focus:ring-2 focus:ring-blue-500/20 outline-none"
                            title="Same label merges samples (Average)"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Order</label>
                        <input
                            type="number"
                            value={displayOrder}
                            onChange={e => setDisplayOrder(parseInt(e.target.value) || 1)}
                            className="w-full border p-2 rounded text-sm focus:ring-2 focus:ring-blue-500/20 outline-none"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <button
                            onClick={handleAdd}
                            disabled={!selectedBlockId || !selectedMaterialId || !displayLabel}
                            className="w-full bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            <Save size={16} /> Save
                        </button>
                    </div>
                </div>
            </div>

            {/* Grouped List */}
            <div className="grid gap-6">
                {Object.entries(groupedMappings).map(([blockId, group]) => (
                    <div key={blockId} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                        <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <LayoutGrid size={18} className="text-slate-400" />
                                <h4 className="font-bold text-slate-700">{group.name} {group.name !== samples.find(s => s.id === blockId)?.name && <span className="text-xs font-normal text-slate-400">({samples.find(s => s.id === blockId)?.name})</span>}</h4>
                            </div>
                            <span className="text-xs bg-white border px-2 py-0.5 rounded text-slate-500">
                                {group.items.length} samples
                            </span>
                        </div>

                        <div className="divide-y divide-slate-100">
                            {group.items
                                .sort((a, b) => a.display_order - b.display_order)
                                .map(item => {
                                    const materialName = samples.find(s => s.id === item.material_sample_id)?.name || 'Unknown Material';
                                    const isMerged = group.items.filter(i => i.display_label === item.display_label).length > 1;

                                    return (
                                        <div key={item.id} className="p-3 flex items-center justify-between hover:bg-slate-50 mb-1 last:mb-0">
                                            <div className="flex items-center gap-4">
                                                <span className="w-8 h-8 flex items-center justify-center bg-slate-100 rounded text-xs font-bold text-slate-500">
                                                    {item.display_order}
                                                </span>
                                                <div>
                                                    <div className="font-bold text-sm text-slate-700 flex items-center gap-2">
                                                        {item.display_label}
                                                        {isMerged && <span className="px-1.5 py-0.5 bg-blue-100 text-blue-600 text-[10px] rounded-full">Merged (Avg)</span>}
                                                    </div>
                                                    <div className="text-xs text-slate-400 flex items-center gap-1">
                                                        {materialName}
                                                        <ArrowRight size={10} />
                                                        {group.name}
                                                    </div>
                                                </div>
                                            </div>

                                            <button
                                                onClick={() => handleDelete(item.id)}
                                                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                title="Remove mapping"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    );
                                })}
                        </div>
                    </div>
                ))}

                {Object.keys(groupedMappings).length === 0 && !loading && (
                    <div className="text-center py-12 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
                        <Droplets size={48} className="mx-auto text-slate-300 mb-3" />
                        <p className="text-slate-500 font-medium">No mappings configured yet</p>
                        <p className="text-sm text-slate-400 mt-1">Add a material to a block using the form above</p>
                    </div>
                )}
            </div>
        </div>
    );
};
