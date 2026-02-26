import React, { useState, useEffect } from 'react';
import { Droplets, Plus, Trash2, ArrowRight, Save, LayoutGrid, Edit2, ChevronUp, ChevronDown, X } from 'lucide-react';
import { api } from '../../services/apiProvider';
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

    // Edit Modal State (for materials)
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<MoistureBlockMaterial | null>(null);
    const [editDisplayLabel, setEditDisplayLabel] = useState('');
    const [editDisplayOrder, setEditDisplayOrder] = useState<number>(1);
    const [editBlockDisplayLabel, setEditBlockDisplayLabel] = useState('');

    // Block Edit Modal State (for blocks/sections)
    const [blockEditModalOpen, setBlockEditModalOpen] = useState(false);
    const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
    const [editingBlockName, setEditingBlockName] = useState('');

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

    // Open edit modal for a specific item
    const handleEdit = (item: MoistureBlockMaterial) => {
        setEditingItem(item);
        setEditDisplayLabel(item.display_label);
        setEditDisplayOrder(item.display_order);
        setEditBlockDisplayLabel(item.block_display_label || '');
        setEditModalOpen(true);
    };

    // Update the item
    const handleUpdate = async () => {
        if (!editingItem || !editDisplayLabel) {
            showMessage('error', 'Please fill in the display label');
            return;
        }

        try {
            await api.moisture.updateBlockMaterial(editingItem.id, {
                display_label: editDisplayLabel,
                display_order: editDisplayOrder,
                block_display_label: editBlockDisplayLabel || null
            });
            showMessage('success', 'Mapping updated successfully');
            setEditModalOpen(false);
            setEditingItem(null);
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to update mapping');
        }
    };

    // Move item up within its block
    const handleMoveUp = async (item: MoistureBlockMaterial, blockItems: MoistureBlockMaterial[]) => {
        const sortedItems = [...blockItems].sort((a, b) => a.display_order - b.display_order);
        const currentIndex = sortedItems.findIndex(i => i.id === item.id);

        if (currentIndex <= 0) return; // Already at top

        try {
            const prevItem = sortedItems[currentIndex - 1];
            const updates = [
                { id: item.id, display_order: prevItem.display_order },
                { id: prevItem.id, display_order: item.display_order }
            ];
            await api.moisture.updateBlockMaterialOrders(updates);
            showMessage('success', 'Order updated');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to reorder');
        }
    };

    // Move item down within its block
    const handleMoveDown = async (item: MoistureBlockMaterial, blockItems: MoistureBlockMaterial[]) => {
        const sortedItems = [...blockItems].sort((a, b) => a.display_order - b.display_order);
        const currentIndex = sortedItems.findIndex(i => i.id === item.id);

        if (currentIndex >= sortedItems.length - 1) return; // Already at bottom

        try {
            const nextItem = sortedItems[currentIndex + 1];
            const updates = [
                { id: item.id, display_order: nextItem.display_order },
                { id: nextItem.id, display_order: item.display_order }
            ];
            await api.moisture.updateBlockMaterialOrders(updates);
            showMessage('success', 'Order updated');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to reorder');
        }
    };

    // Open edit modal for a block
    const handleEditBlock = (blockId: string, currentName: string) => {
        setEditingBlockId(blockId);
        setEditingBlockName(currentName);
        setBlockEditModalOpen(true);
    };

    // Update block name (applies to all items in the block)
    const handleUpdateBlock = async () => {
        if (!editingBlockId || !editingBlockName.trim()) {
            showMessage('error', 'Please enter a block name');
            return;
        }

        try {
            // Update block_display_label for all items in this block
            const itemsInBlock = blockMaterials.filter(m => m.block_sample_id === editingBlockId);
            const updates = itemsInBlock.map(item => ({
                id: item.id,
                block_display_label: editingBlockName.trim()
            }));

            // Execute updates sequentially to avoid race conditions
            for (const update of updates) {
                await api.moisture.updateBlockMaterial(update.id, { block_display_label: update.block_display_label });
            }

            showMessage('success', 'Block renamed successfully');
            setBlockEditModalOpen(false);
            setEditingBlockId(null);
            setEditingBlockName('');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to rename block');
        }
    };

    // Move block up (swap min display_order with the previous block)
    const handleMoveBlockUp = async (blockId: string, allBlocks: [string, { name: string; items: MoistureBlockMaterial[]; minOrder: number }][]) => {
        const currentIndex = allBlocks.findIndex(([id]) => id === blockId);
        if (currentIndex <= 0) return; // Already at top

        try {
            const currentBlock = allBlocks[currentIndex][1];
            const prevBlock = allBlocks[currentIndex - 1][1];

            // Swap the display_order of all items between blocks
            const currentMinOrder = currentBlock.minOrder;
            const prevMinOrder = prevBlock.minOrder;

            const updates: { id: string; display_order: number }[] = [];

            // Assign previous block's orders to current block's items
            currentBlock.items.forEach((item, idx) => {
                updates.push({ id: item.id, display_order: prevMinOrder + idx });
            });

            // Assign current block's orders to previous block's items (offset by current block length)
            prevBlock.items.forEach((item, idx) => {
                updates.push({ id: item.id, display_order: prevMinOrder + currentBlock.items.length + idx });
            });

            await api.moisture.updateBlockMaterialOrders(updates);
            showMessage('success', 'Block order updated');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to reorder block');
        }
    };

    // Move block down
    const handleMoveBlockDown = async (blockId: string, allBlocks: [string, { name: string; items: MoistureBlockMaterial[]; minOrder: number }][]) => {
        const currentIndex = allBlocks.findIndex(([id]) => id === blockId);
        if (currentIndex >= allBlocks.length - 1) return; // Already at bottom

        try {
            const currentBlock = allBlocks[currentIndex][1];
            const nextBlock = allBlocks[currentIndex + 1][1];

            const currentMinOrder = currentBlock.minOrder;

            const updates: { id: string; display_order: number }[] = [];

            // Assign next block's start order to current block's items (after next block)
            nextBlock.items.forEach((item, idx) => {
                updates.push({ id: item.id, display_order: currentMinOrder + idx });
            });

            // Assign current block's items after next block
            currentBlock.items.forEach((item, idx) => {
                updates.push({ id: item.id, display_order: currentMinOrder + nextBlock.items.length + idx });
            });

            await api.moisture.updateBlockMaterialOrders(updates);
            showMessage('success', 'Block order updated');
            fetchData();
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to reorder block');
        }
    };

    // Group current mappings by block for display
    interface GroupedMapping {
        name: string;
        items: MoistureBlockMaterial[];
        minOrder: number;
    }

    const groupedMappings = blockMaterials.reduce<Record<string, GroupedMapping>>((acc, curr) => {
        const blockName = samples.find(s => s.id === curr.block_sample_id)?.name || 'Unknown Block';
        // Use custom label if available (prioritize latest added label if multiple exist for same block, 
        // though technically they should be consistent. We take the first non-null one found or just use the sample name)
        const finalBlockName = curr.block_display_label || acc[curr.block_sample_id]?.name || blockName;

        if (!acc[curr.block_sample_id]) {
            acc[curr.block_sample_id] = {
                name: finalBlockName,
                items: [],
                minOrder: curr.display_order
            };
        } else {
            if (curr.block_display_label) {
                // Update name if we encounter a custom label
                acc[curr.block_sample_id].name = curr.block_display_label;
            }
            // Track minimum order for block sorting
            acc[curr.block_sample_id].minOrder = Math.min(acc[curr.block_sample_id].minOrder, curr.display_order);
        }

        acc[curr.block_sample_id].items.push(curr);
        return acc;
    }, {});

    // Sort blocks by minOrder
    const sortedBlockEntries = (Object.entries(groupedMappings) as [string, GroupedMapping][]).sort((a, b) => a[1].minOrder - b[1].minOrder);

    return (
        <div className="space-y-6 animate-fade-in-up">
            <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-xl p-4 flex items-start gap-3 transition-colors">
                <Droplets className="text-blue-500 dark:text-blue-400 mt-1" size={20} />
                <div>
                    <h3 className="font-bold text-blue-900 dark:text-blue-300">Moisture Report Configuration</h3>
                    <p className="text-sm text-blue-700 dark:text-blue-400/80 mt-1">
                        Configure how materials are grouped into blocks for the Moisture Report.
                        Select a "Block" sample (e.g., RM 411) and assign "Material" samples (e.g., Limestone, Clay) to it.
                        <br />
                        <b>New:</b> You can rename the block header and merge multiple samples into one column (Average) by using the exact same "Display Label".
                    </p>
                </div>
            </div>

            {/* Add New Mapping Form */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
                <div className="flex items-center gap-2 mb-4 text-slate-800 dark:text-slate-100 font-bold transition-colors">
                    <Plus size={18} />
                    <h3>Add Material to Block</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 items-end transition-colors">
                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Block / Section</label>
                        <select
                            value={selectedBlockId}
                            onChange={e => setSelectedBlockId(e.target.value)}
                            className="w-full border dark:border-slate-700 p-2 rounded text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                        >
                            <option value="">-- Select Block --</option>
                            {sortedSamples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Block Alias (Optional)</label>
                        <input
                            type="text"
                            value={blockDisplayLabel}
                            onChange={e => setBlockDisplayLabel(e.target.value)}
                            placeholder="e.g. Line 1"
                            className="w-full border dark:border-slate-700 p-2 rounded text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                            title="Custom name for the block header"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Material Sample</label>
                        <select
                            value={selectedMaterialId}
                            onChange={e => setSelectedMaterialId(e.target.value)}
                            className="w-full border dark:border-slate-700 p-2 rounded text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                        >
                            <option value="">-- Select Material --</option>
                            {sortedSamples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Display Label</label>
                        <input
                            type="text"
                            value={displayLabel}
                            onChange={e => setDisplayLabel(e.target.value)}
                            placeholder="e.g. LS, Clay"
                            className="w-full border dark:border-slate-700 p-2 rounded text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                            title="Same label merges samples (Average)"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Order</label>
                        <input
                            type="number"
                            value={displayOrder}
                            onChange={e => setDisplayOrder(parseInt(e.target.value) || 1)}
                            className="w-full border dark:border-slate-700 p-2 rounded text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                        />
                    </div>

                    <div className="lg:col-span-1">
                        <button
                            onClick={handleAdd}
                            disabled={!selectedBlockId || !selectedMaterialId || !displayLabel}
                            className="w-full bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors border border-transparent dark:border-slate-700"
                        >
                            <Save size={16} /> Save
                        </button>
                    </div>
                </div>
            </div>

            {/* Grouped List */}
            <div className="grid gap-6">
                {sortedBlockEntries.map(([blockId, group], blockIndex) => (
                    <div key={blockId} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm transition-colors">
                        <div className="bg-slate-50 dark:bg-slate-800/50 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between transition-colors">
                            <div className="flex items-center gap-3">
                                <LayoutGrid size={18} className="text-slate-400 dark:text-slate-500" />
                                <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">{group.name} {group.name !== samples.find(s => s.id === blockId)?.name && <span className="text-xs font-normal text-slate-400 dark:text-slate-500 transition-colors">({samples.find(s => s.id === blockId)?.name})</span>}</h4>
                            </div>
                            <div className="flex items-center gap-2">
                                {/* Block reorder buttons */}
                                <div className="flex items-center gap-0.5 mr-2">
                                    <button
                                        onClick={() => handleMoveBlockUp(blockId, sortedBlockEntries)}
                                        disabled={blockIndex === 0}
                                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                        title="Move block up"
                                    >
                                        <ChevronUp size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleMoveBlockDown(blockId, sortedBlockEntries)}
                                        disabled={blockIndex === sortedBlockEntries.length - 1}
                                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                        title="Move block down"
                                    >
                                        <ChevronDown size={16} />
                                    </button>
                                </div>

                                {/* Block edit button */}
                                <button
                                    onClick={() => handleEditBlock(blockId, group.name)}
                                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded transition-colors"
                                    title="Rename block"
                                >
                                    <Edit2 size={16} />
                                </button>

                                <span className="text-xs bg-white dark:bg-slate-800 border dark:border-slate-700 px-2 py-0.5 rounded text-slate-500 dark:text-slate-400 ml-2 transition-colors">
                                    {group.items.length} samples
                                </span>
                            </div>
                        </div>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                            {group.items
                                .sort((a, b) => a.display_order - b.display_order)
                                .map(item => {
                                    const materialName = samples.find(s => s.id === item.material_sample_id)?.name || 'Unknown Material';
                                    const isMerged = group.items.filter(i => i.display_label === item.display_label).length > 1;

                                    return (
                                        <div key={item.id} className="p-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 mb-1 last:mb-0 transition-colors">
                                            <div className="flex items-center gap-4">
                                                <span className="w-8 h-8 flex items-center justify-center bg-slate-100 dark:bg-slate-800 rounded text-xs font-bold text-slate-500 dark:text-slate-400 transition-colors">
                                                    {item.display_order}
                                                </span>
                                                <div>
                                                    <div className="font-bold text-sm text-slate-700 dark:text-slate-200 flex items-center gap-2 transition-colors">
                                                        {item.display_label}
                                                        {isMerged && <span className="px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] rounded-full transition-colors">Merged (Avg)</span>}
                                                    </div>
                                                    <div className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1 transition-colors">
                                                        {materialName}
                                                        <ArrowRight size={10} />
                                                        {group.name}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-1">
                                                {/* Reorder buttons */}
                                                <button
                                                    onClick={() => handleMoveUp(item, group.items)}
                                                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                                                    title="Move up"
                                                >
                                                    <ChevronUp size={16} />
                                                </button>
                                                <button
                                                    onClick={() => handleMoveDown(item, group.items)}
                                                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                                                    title="Move down"
                                                >
                                                    <ChevronDown size={16} />
                                                </button>

                                                {/* Edit button */}
                                                <button
                                                    onClick={() => handleEdit(item)}
                                                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded transition-colors"
                                                    title="Edit mapping"
                                                >
                                                    <Edit2 size={16} />
                                                </button>

                                                {/* Delete button */}
                                                <button
                                                    onClick={() => handleDelete(item.id)}
                                                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded transition-colors"
                                                    title="Remove mapping"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>
                    </div>
                ))}

                {Object.keys(groupedMappings).length === 0 && !loading && (
                    <div className="text-center py-12 bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl transition-colors">
                        <Droplets size={48} className="mx-auto text-slate-300 dark:text-slate-700 mb-3" />
                        <p className="text-slate-500 dark:text-slate-500 font-medium">No mappings configured yet</p>
                        <p className="text-sm text-slate-400 dark:text-slate-600 mt-1">Add a material to a block using the form above</p>
                    </div>
                )}
            </div>

            {/* Edit Modal */}
            {editModalOpen && editingItem && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-slate-800 animate-zoom-in transition-all">
                        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800 transition-colors">
                            <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100">Edit Mapping</h3>
                            <button
                                onClick={() => {
                                    setEditModalOpen(false);
                                    setEditingItem(null);
                                }}
                                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-4 space-y-4 transition-colors">
                            {/* Show current material info */}
                            <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border dark:border-slate-800 transition-colors">
                                <div className="text-xs text-slate-500 dark:text-slate-500 mb-1">Material Sample</div>
                                <div className="font-medium text-slate-700 dark:text-slate-200">
                                    {samples.find(s => s.id === editingItem.material_sample_id)?.name || 'Unknown Material'}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Display Label</label>
                                <input
                                    type="text"
                                    value={editDisplayLabel}
                                    onChange={e => setEditDisplayLabel(e.target.value)}
                                    placeholder="e.g. LS, Clay"
                                    className="w-full border dark:border-slate-700 p-2.5 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                                />
                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 transition-colors">Same label merges samples (Average)</p>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Display Order</label>
                                <input
                                    type="number"
                                    value={editDisplayOrder}
                                    onChange={e => setEditDisplayOrder(parseInt(e.target.value) || 1)}
                                    className="w-full border dark:border-slate-700 p-2.5 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Block Alias (Optional)</label>
                                <input
                                    type="text"
                                    value={editBlockDisplayLabel}
                                    onChange={e => setEditBlockDisplayLabel(e.target.value)}
                                    placeholder="e.g. Line 1"
                                    className="w-full border dark:border-slate-700 p-2.5 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                                />
                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 transition-colors">Custom name for the block header</p>
                            </div>
                        </div>

                        <div className="flex gap-3 p-4 border-t border-slate-200 dark:border-slate-800 transition-colors">
                            <button
                                onClick={() => {
                                    setEditModalOpen(false);
                                    setEditingItem(null);
                                }}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleUpdate}
                                disabled={!editDisplayLabel}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 dark:bg-blue-700 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors shadow-sm"
                            >
                                <Save size={16} />
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Block Edit Modal */}
            {blockEditModalOpen && editingBlockId && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-slate-800 animate-zoom-in transition-all">
                        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800 transition-colors">
                            <h3 className="font-bold text-lg text-slate-800 dark:text-slate-100">Rename Block</h3>
                            <button
                                onClick={() => {
                                    setBlockEditModalOpen(false);
                                    setEditingBlockId(null);
                                    setEditingBlockName('');
                                }}
                                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-4 space-y-4 transition-colors">
                            {/* Show original sample name */}
                            <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border dark:border-slate-800 transition-colors">
                                <div className="text-xs text-slate-500 dark:text-slate-500 mb-1">Original Sample</div>
                                <div className="font-medium text-slate-700 dark:text-slate-200">
                                    {samples.find(s => s.id === editingBlockId)?.name || 'Unknown Sample'}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-500 dark:text-slate-500 mb-1 transition-colors">Block Display Name</label>
                                <input
                                    type="text"
                                    value={editingBlockName}
                                    onChange={e => setEditingBlockName(e.target.value)}
                                    placeholder="e.g. Line 1, RM 411"
                                    className="w-full border dark:border-slate-700 p-2.5 rounded-lg text-sm bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/10 outline-none transition-colors"
                                    autoFocus
                                />
                                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 transition-colors">This name will be shown in the Moisture Report header</p>
                            </div>
                        </div>

                        <div className="flex gap-3 p-4 border-t border-slate-200 dark:border-slate-800 transition-colors">
                            <button
                                onClick={() => {
                                    setBlockEditModalOpen(false);
                                    setEditingBlockId(null);
                                    setEditingBlockName('');
                                }}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleUpdateBlock}
                                disabled={!editingBlockName.trim()}
                                className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 dark:bg-blue-700 rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors shadow-sm"
                            >
                                <Save size={16} />
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
