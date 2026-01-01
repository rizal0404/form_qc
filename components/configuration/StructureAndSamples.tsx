import React, { useState, useEffect } from 'react';
import {
    Plus, Trash2, Edit2, Factory, FlaskConical, X, Layers,
    ChevronRight, ChevronDown, Folder, Target, MoreHorizontal, CornerDownRight,
    ChevronUp
} from 'lucide-react';
import { supabase } from '../../services/supabaseClient';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, SampleCategoryDefinition, ProductType } from '../../types';

interface Props {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    setSamples: React.Dispatch<React.SetStateAction<SampleDefinition[]>>;
    sampleCategories: SampleCategoryDefinition[];
    productTypes: ProductType[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
    activeTab: 'structure' | 'samples';
}

export const StructureAndSamples: React.FC<Props> = ({
    plants, units, subUnits, samples, setSamples, sampleCategories, productTypes, onRefresh, showMessage, activeTab
}) => {
    const [newItemName, setNewItemName] = useState('');

    // Selection for Samples Tab
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');

    // Tree State
    const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

    // Modals state
    const [editModal, setEditModal] = useState<{ isOpen: boolean; type: 'plants' | 'units' | 'sub_units' | 'sample_definitions'; id: string; currentName: string }>({ isOpen: false, type: 'plants', id: '', currentName: '' });
    const [addUnitData, setAddUnitData] = useState<{ plantId: string, isOpen: boolean }>({ plantId: '', isOpen: false });
    const [addSubUnitData, setAddSubUnitData] = useState<{ unitId: string, isOpen: boolean }>({ unitId: '', isOpen: false });
    const [deleteData, setDeleteData] = useState<{ table: string, id: string } | null>(null);
    const [newUnitName, setNewUnitName] = useState('');
    const [newSubUnitName, setNewSubUnitName] = useState('');

    // Auto-expand all plants initially
    useEffect(() => {
        const initial: Record<string, boolean> = {};
        plants.forEach(p => initial[p.id] = true);
        units.forEach(u => initial[u.id] = true);
        setExpandedNodes(prev => ({ ...initial, ...prev }));
    }, [plants.length, units.length]);

    const toggleNode = (id: string) => {
        setExpandedNodes(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const handleReorder = async (
        table: 'plants' | 'units' | 'sub_units' | 'sample_definitions',
        id: string,
        direction: 'up' | 'down',
        currentItems: any[]
    ) => {
        const itemIndex = currentItems.findIndex(i => i.id === id);
        if (itemIndex === -1) return;

        const targetIndex = direction === 'up' ? itemIndex - 1 : itemIndex + 1;
        if (targetIndex < 0 || targetIndex >= currentItems.length) return;

        const item = currentItems[itemIndex];
        const targetItem = currentItems[targetIndex];

        // Swap display_order
        const itemOrder = item.display_order || itemIndex + 1;
        const targetOrder = targetItem.display_order || targetIndex + 1;

        // Update database
        const { error: error1 } = await supabase.from(table).update({ display_order: targetOrder }).eq('id', item.id);
        const { error: error2 } = await supabase.from(table).update({ display_order: itemOrder }).eq('id', targetItem.id);

        if (error1 || error2) {
            showMessage('error', 'Failed to reorder items');
            console.error(error1, error2);
        } else {
            onRefresh();
        }
    };

    const handleAddPlant = async () => {
        if (!newItemName) return;
        const { error } = await supabase.from('plants').insert({ name: newItemName });
        if (error) { showMessage('error', error.message); return; }
        setNewItemName('');
        onRefresh();
    };

    const requestAddUnit = (plantId: string) => {
        setAddUnitData({ plantId, isOpen: true });
        setNewUnitName('');
    };

    const confirmAddUnit = async () => {
        if (!newUnitName || !addUnitData.plantId) return;
        const { error } = await supabase.from('units').insert({ plant_id: addUnitData.plantId, name: newUnitName });
        if (error) showMessage('error', error.message);
        else onRefresh();
        setAddUnitData({ plantId: '', isOpen: false });
    };

    const requestAddSubUnit = (unitId: string) => {
        setAddSubUnitData({ unitId, isOpen: true });
        setNewSubUnitName('');
    };

    const confirmAddSubUnit = async () => {
        if (!newSubUnitName || !addSubUnitData.unitId) return;
        const { error } = await supabase.from('sub_units').insert({ unit_id: addSubUnitData.unitId, name: newSubUnitName });
        if (error) showMessage('error', error.message);
        else onRefresh();
        setAddSubUnitData({ unitId: '', isOpen: false });
    };

    const handleAddSample = async () => {
        if (!selectedSubUnitId || !newItemName) return;
        const { data: newSample, error } = await supabase.from('sample_definitions').insert({
            sub_unit_id: selectedSubUnitId,
            name: newItemName,
            category: sampleCategories[0]?.name || 'RawMaterial',
            schedule_interval_hours: 1,
            is_active: true
        }).select().single();

        if (error) {
            showMessage('error', error.message);
            return;
        }

        if (newSample) {
            setSamples(prev => [...prev, newSample].sort((a, b) => a.name.localeCompare(b.name)));
        }
        setNewItemName('');
    };

    const handleUpdateSample = async (id: string, updates: Partial<SampleDefinition>) => {
        // Optimistic UI update
        setSamples(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));

        const { error } = await supabase.from('sample_definitions').update(updates).eq('id', id);
        if (error) {
            showMessage('error', `Update failed: ${error.message}`);
            // Revert on error
            onRefresh();
        }
    };

    const openEditModal = (type: 'plants' | 'units' | 'sub_units' | 'sample_definitions', id: string, currentName: string) => {
        setEditModal({ isOpen: true, type, id, currentName });
    };

    const confirmEdit = async () => {
        if (!editModal.currentName) return;
        const { type, id, currentName } = editModal;

        // Optimistic update for samples
        if (type === 'sample_definitions') {
            setSamples(prev => prev.map(s => s.id === id ? { ...s, name: currentName } : s));
        }

        const { error } = await supabase.from(type).update({ name: currentName }).eq('id', id);

        if (error) {
            showMessage('error', error.message);
            onRefresh(); // Revert on error
        } else {
            showMessage('success', 'Item updated successfully');
            // For structure, we still need to refresh
            if (type !== 'sample_definitions') {
                onRefresh();
            }
        }
        setEditModal({ isOpen: false, type: 'plants', id: '', currentName: '' });
    };

    const confirmDelete = async () => {
        if (!deleteData) return;
        const { table, id } = deleteData;

        // Optimistic UI update for samples
        if (table === 'sample_definitions') {
            setSamples(prev => prev.filter(s => s.id !== id));
        }

        const { error } = await supabase.from(table).delete().eq('id', id);

        if (error) {
            showMessage('error', error.message);
            onRefresh(); // Revert on error
        } else {
            showMessage('success', 'Item deleted');
            // For structure, we still need to refresh
            if (table !== 'sample_definitions') {
                onRefresh();
            }
        }
        setDeleteData(null);
    };

    return (
        <div className="space-y-6">
            {activeTab === 'structure' && (
                <div className="space-y-6 animate-fade-in-up">
                    {/* ... (Create Plant Section remains) */}

                    {/* Plants Tree */}
                    <div className="flex flex-col gap-6">
                        {plants.length === 0 && (
                            <div className="text-center py-10 text-slate-400">No plants configured yet.</div>
                        )}

                        {plants.map((plant, index) => { // Added index
                            const plantUnits = units.filter(u => u.plant_id === plant.id);
                            const isExpanded = expandedNodes[plant.id] ?? true;

                            return (
                                <div key={plant.id} className="border border-slate-200 rounded-xl bg-white overflow-hidden shadow-sm transition-shadow hover:shadow-md">
                                    {/* Plant Header */}
                                    <div
                                        className="bg-white p-4 flex justify-between items-center cursor-pointer select-none group border-b border-slate-100"
                                        onClick={() => toggleNode(plant.id)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <button className={`p-1 rounded hover:bg-slate-100 text-slate-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}>
                                                <ChevronRight size={18} />
                                            </button>
                                            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                                                <Factory size={18} />
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-slate-800 text-base">{plant.name}</h3>
                                                <p className="text-xs text-slate-400 font-medium">{plantUnits.length} Units</p>
                                            </div>
                                        </div>
                                        <div className="flex gap-2"> {/* Removed opacity-0 for reorder controls */}
                                            {/* Reorder Buttons */}
                                            <div className="flex flex-col gap-0.5 mr-2" onClick={e => e.stopPropagation()}>
                                                <button
                                                    onClick={() => handleReorder('plants', plant.id, 'up', plants)}
                                                    disabled={index === 0}
                                                    className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                >
                                                    <ChevronUp size={14} />
                                                </button>
                                                <button
                                                    onClick={() => handleReorder('plants', plant.id, 'down', plants)}
                                                    disabled={index === plants.length - 1}
                                                    className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                >
                                                    <ChevronDown size={14} />
                                                </button>
                                            </div>

                                            <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={(e) => { e.stopPropagation(); openEditModal('plants', plant.id, plant.name) }} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                <button onClick={(e) => { e.stopPropagation(); setDeleteData({ table: 'plants', id: plant.id }) }} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Plant Body */}
                                    {isExpanded && (
                                        <div className="p-4 bg-slate-50/30">
                                            <div className="space-y-4 ml-3 border-l-2 border-slate-200 pl-6 py-2">
                                                {plantUnits.map(unit => {
                                                    const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
                                                    const isUnitExpanded = expandedNodes[unit.id] ?? true;

                                                    return (
                                                        <div key={unit.id} className="relative group/unit">
                                                            {/* Connecting Line Horizontal */}
                                                            <div className="absolute -left-[26px] top-4 w-6 h-px bg-slate-200" />

                                                            <div className="bg-white border border-slate-200 rounded-lg p-3 hover:border-blue-300 transition-colors">
                                                                {/* Unit Header */}
                                                                <div className="flex justify-between items-center">
                                                                    <div
                                                                        className="flex items-center gap-3 cursor-pointer select-none flex-1"
                                                                        onClick={() => toggleNode(unit.id)}
                                                                    >
                                                                        <button className={`text-slate-400 transition-transform ${isUnitExpanded ? 'rotate-90' : ''}`}>
                                                                            <ChevronRight size={14} />
                                                                        </button>
                                                                        <Folder size={16} className="text-amber-400" />
                                                                        <span className="font-bold text-sm text-slate-700">{unit.name}</span>
                                                                        <span className="text-[10px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{unitSubUnits.length}</span>
                                                                    </div>
                                                                    <div className="flex gap-1 items-center">
                                                                        {/* Reorder Buttons */}
                                                                        <div className="flex flex-col gap-0.5 mr-2 opacity-100" onClick={e => e.stopPropagation()}>
                                                                            <button
                                                                                onClick={() => handleReorder('units', unit.id, 'up', plantUnits)}
                                                                                disabled={plantUnits.indexOf(unit) === 0}
                                                                                className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                                            >
                                                                                <ChevronUp size={10} />
                                                                            </button>
                                                                            <button
                                                                                onClick={() => handleReorder('units', unit.id, 'down', plantUnits)}
                                                                                disabled={plantUnits.indexOf(unit) === plantUnits.length - 1}
                                                                                className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                                            >
                                                                                <ChevronDown size={10} />
                                                                            </button>
                                                                        </div>

                                                                        <button onClick={() => requestAddSubUnit(unit.id)} className="text-[10px] font-bold bg-slate-100 text-slate-600 hover:bg-blue-600 hover:text-white px-2 py-1 rounded transition-colors">+ Sub-Unit</button>
                                                                        <button onClick={() => openEditModal('units', unit.id, unit.name)} className="p-1.5 text-slate-400 hover:text-blue-500 rounded"><Edit2 size={14} /></button>
                                                                        <button onClick={() => setDeleteData({ table: 'units', id: unit.id })} className="p-1.5 text-slate-400 hover:text-red-500 rounded"><Trash2 size={14} /></button>
                                                                    </div>

                                                                </div>

                                                                {/* Unit Sub-Items (SubUnits) */}
                                                                {isUnitExpanded && (
                                                                    <div className="mt-3 space-y-2 pl-4 border-l border-slate-100 ml-1.5">
                                                                        {unitSubUnits.map(subUnit => (
                                                                            <div key={subUnit.id} className="flex justify-between items-center group/subunit py-1">
                                                                                <div className="flex items-center gap-2">
                                                                                    <CornerDownRight size={12} className="text-slate-300" />
                                                                                    <Target size={14} className="text-indigo-400" />
                                                                                    <span className="text-sm font-medium text-slate-600">{subUnit.name}</span>
                                                                                </div>
                                                                                <div className="flex gap-1 items-center">
                                                                                    {/* Reorder Buttons */}
                                                                                    <div className="flex gap-1 mr-2 opacity-100 group-hover/subunit:opacity-100 transition-opacity">
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleReorder('sub_units', subUnit.id, 'up', unitSubUnits); }}
                                                                                            disabled={unitSubUnits.indexOf(subUnit) === 0}
                                                                                            className="text-slate-300 hover:text-blue-600 disabled:opacity-10 disabled:cursor-not-allowed"
                                                                                        >
                                                                                            <ChevronUp size={12} />
                                                                                        </button>
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleReorder('sub_units', subUnit.id, 'down', unitSubUnits); }}
                                                                                            disabled={unitSubUnits.indexOf(subUnit) === unitSubUnits.length - 1}
                                                                                            className="text-slate-300 hover:text-blue-600 disabled:opacity-10 disabled:cursor-not-allowed"
                                                                                        >
                                                                                            <ChevronDown size={12} />
                                                                                        </button>
                                                                                    </div>
                                                                                    <div className="flex gap-1 opacity-0 group-hover/subunit:opacity-100 transition-opacity">
                                                                                        <button onClick={() => openEditModal('sub_units', subUnit.id, subUnit.name)} className="p-1 text-slate-300 hover:text-blue-500"><Edit2 size={12} /></button>
                                                                                        <button onClick={() => setDeleteData({ table: 'sub_units', id: subUnit.id })} className="p-1 text-slate-300 hover:text-red-500"><Trash2 size={12} /></button>
                                                                                    </div>
                                                                                </div>

                                                                            </div>
                                                                        ))}
                                                                        {unitSubUnits.length === 0 && (
                                                                            <div className="text-xs text-slate-400 italic pl-5 py-1">No sub-units. Add one above.</div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                                {/* Add Unit Button */}
                                                <div className="relative pt-2">
                                                    <div className="absolute -left-[26px] top-5 w-6 h-px bg-slate-200" />
                                                    <button
                                                        onClick={() => requestAddUnit(plant.id)}
                                                        className="flex items-center gap-2 text-sm font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 px-4 py-2 rounded-lg transition-colors border border-blue-100 border-dashed w-full justify-center"
                                                    >
                                                        <Plus size={16} /> Add Unit to {plant.name}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {activeTab === 'samples' && (
                <div className="animate-fade-in-up">
                    <div className="flex flex-col lg:flex-row gap-4 mb-6 lg:items-end">
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Plant</label>
                                <select
                                    className="w-full border p-2 rounded text-sm bg-white focus:ring-2 focus:ring-blue-500/20 outline-none"
                                    value={selectedPlantId}
                                    onChange={e => {
                                        setSelectedPlantId(e.target.value);
                                        setSelectedUnitId('');
                                        setSelectedSubUnitId('');
                                    }}
                                >
                                    <option value="">-- Select Plant --</option>
                                    {plants.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Unit</label>
                                <select
                                    className="w-full border p-2 rounded text-sm bg-white disabled:bg-gray-50 disabled:text-gray-400 focus:ring-2 focus:ring-blue-500/20 outline-none"
                                    value={selectedUnitId}
                                    onChange={e => {
                                        setSelectedUnitId(e.target.value);
                                        setSelectedSubUnitId('');
                                    }}
                                    disabled={!selectedPlantId}
                                >
                                    <option value="">-- Select Unit --</option>
                                    {units.filter(u => u.plant_id === selectedPlantId).map(u => (
                                        <option key={u.id} value={u.id}>{u.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Sub-Unit</label>
                                <select
                                    className="w-full border p-2 rounded text-sm bg-white disabled:bg-gray-50 disabled:text-gray-400 focus:ring-2 focus:ring-blue-500/20 outline-none"
                                    value={selectedSubUnitId}
                                    onChange={e => setSelectedSubUnitId(e.target.value)}
                                    disabled={!selectedUnitId}
                                >
                                    <option value="">-- Select Sub-Unit --</option>
                                    {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (
                                        <option key={su.id} value={su.id}>{su.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="lg:w-1/3 flex gap-2">
                            <input
                                className="border p-2 rounded flex-1 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                placeholder="New Sample Name (e.g. Kiln Feed)..."
                                value={newItemName}
                                onChange={e => setNewItemName(e.target.value)}
                                disabled={!selectedSubUnitId}
                            />
                            <button
                                onClick={handleAddSample}
                                disabled={!selectedSubUnitId || !newItemName}
                                className="bg-cement-800 text-white px-4 py-2 rounded flex items-center gap-2 disabled:opacity-50 text-sm font-bold whitespace-nowrap hover:bg-cement-900 transition-colors shadow-sm"
                            >
                                <Plus size={16} /> Add Sample
                            </button>
                        </div>
                    </div>

                    {selectedSubUnitId ? (
                        <div className="border rounded-lg overflow-hidden bg-white shadow-sm">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-gray-50 text-gray-600 font-medium border-b">
                                    <tr>
                                        <th className="p-3">Sample Name</th>
                                        <th className="p-3">Category</th>
                                        <th className="p-3">Product Type</th>
                                        <th className="p-3">Jam Mulai</th>
                                        <th className="p-3">Interval (Hrs)</th>
                                        <th className="p-3">Status</th>
                                        <th className="p-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map((sample, index, currentFilteredSamples) => (
                                        <tr key={sample.id} className="hover:bg-gray-50 group">
                                            <td className="p-3 font-medium flex items-center gap-2">
                                                <div className="flex flex-col gap-0.5 mr-1">
                                                    <button
                                                        onClick={() => handleReorder('sample_definitions', sample.id, 'up', currentFilteredSamples)}
                                                        disabled={index === 0}
                                                        className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                    >
                                                        <ChevronUp size={10} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleReorder('sample_definitions', sample.id, 'down', currentFilteredSamples)}
                                                        disabled={index === currentFilteredSamples.length - 1}
                                                        className="p-0.5 text-slate-400 hover:text-blue-600 disabled:opacity-20 disabled:cursor-not-allowed"
                                                    >
                                                        <ChevronDown size={10} />
                                                    </button>
                                                </div>
                                                <FlaskConical size={14} className="text-blue-500" />
                                                {sample.name}
                                                <button
                                                    onClick={() => openEditModal('sample_definitions', sample.id, sample.name)}
                                                    className="text-gray-300 hover:text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                                >
                                                    <Edit2 size={12} />
                                                </button>
                                            </td>
                                            <td className="p-3">
                                                <select
                                                    value={sample.category}
                                                    onChange={(e) => handleUpdateSample(sample.id, { category: e.target.value as any })}
                                                    className="border-gray-200 border rounded text-xs p-1 bg-white"
                                                >
                                                    {sampleCategories.map(c => (
                                                        <option key={c.id} value={c.name}>{c.name}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="p-3">
                                                {sample.category === 'Cement' && (
                                                    <select
                                                        value={sample.product_type || ''}
                                                        onChange={(e) => handleUpdateSample(sample.id, { product_type: e.target.value })}
                                                        className="border-gray-200 border rounded text-xs p-1 bg-white w-full"
                                                    >
                                                        <option value="">- Select -</option>
                                                        {productTypes.map(pt => (
                                                            <option key={pt.id} value={pt.name}>{pt.name}</option>
                                                        ))}
                                                    </select>
                                                )}
                                            </td>
                                            <td className="p-3">
                                                <input
                                                    type="time"
                                                    className="w-24 border rounded p-1 text-center text-xs"
                                                    value={sample.schedule_start_time || '00:00'}
                                                    onChange={(e) => handleUpdateSample(sample.id, { schedule_start_time: e.target.value })}
                                                    title="Jam mulai sampling (contoh: 02:00 = sampling dimulai jam genap dari jam 2)"
                                                />
                                            </td>
                                            <td className="p-3">
                                                <input
                                                    type="number"
                                                    className="w-16 border rounded p-1 text-center"
                                                    value={sample.schedule_interval_hours || 1}
                                                    onChange={(e) => handleUpdateSample(sample.id, { schedule_interval_hours: parseInt(e.target.value) })}
                                                />
                                            </td>
                                            <td className="p-3">
                                                <button
                                                    onClick={() => handleUpdateSample(sample.id, { is_active: sample.is_active === false ? true : false })}
                                                    className={`text-xs px-2 py-1 rounded-full border font-medium w-16 text-center transition-colors ${sample.is_active !== false ? 'bg-green-50 border-green-200 text-green-700 hover:bg-green-100' : 'bg-gray-100 border-gray-200 text-gray-500 hover:bg-gray-200'}`}
                                                >
                                                    {sample.is_active !== false ? 'Active' : 'Inactive'}
                                                </button>
                                            </td>
                                            <td className="p-3 text-right">
                                                <button onClick={() => setDeleteData({ table: 'sample_definitions', id: sample.id })} className="text-gray-400 hover:text-red-500">
                                                    <Trash2 size={16} />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                    {samples.filter(s => s.sub_unit_id === selectedSubUnitId).length === 0 && (
                                        <tr><td colSpan={7} className="p-8 text-center text-gray-400">No samples defined for this sub-unit.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="text-center p-12 bg-gray-50 border border-dashed rounded text-gray-400">Select a Plant, Unit, and Sub-Unit above to manage its samples.</div>
                    )}
                </div>
            )}

            {/* --- MODALS --- */}
            {deleteData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <h3 className="text-lg font-bold text-red-600 mb-4">Confirm Deletion</h3>
                        <p className="text-gray-600 text-sm mb-6">Are you sure? Deleting this item may also delete all related sub-items (e.g., deleting a Unit deletes its Sub-Units and Samples).</p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setDeleteData(null)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button>
                            <button onClick={confirmDelete} className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-md text-sm font-medium">Delete</button>
                        </div>
                    </div>
                </div>
            )}
            {editModal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-gray-800">Edit Name</h3>
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })}><X size={18} className="text-gray-400" /></button>
                        </div>
                        <div className="mb-6">
                            <label className="block text-xs font-bold text-gray-500 mb-1">New Name</label>
                            <input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" value={editModal.currentName} onChange={e => setEditModal({ ...editModal, currentName: e.target.value })} autoFocus />
                        </div>
                        <div className="flex justify-end gap-3"><button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmEdit} className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-sm font-medium">Save Changes</button></div>
                    </div>
                </div>
            )}
            {addUnitData.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-gray-800">Add New Unit</h3><button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })}><X size={18} className="text-gray-400" /></button></div>
                        <div className="mb-6"><label className="block text-xs font-bold text-gray-500 mb-1">Unit Name</label><input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. Raw Mill 2" value={newUnitName} onChange={e => setNewUnitName(e.target.value)} autoFocus /></div>
                        <div className="flex justify-end gap-3"><button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmAddUnit} className="px-4 py-2 bg-cement-800 text-white hover:bg-cement-900 rounded-md text-sm font-medium">Add Unit</button></div>
                    </div>
                </div>
            )}
            {addSubUnitData.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                    <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200 animate-zoom-in">
                        <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-gray-800">Add New Sub-Unit</h3><button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })}><X size={18} className="text-gray-400" /></button></div>
                        <div className="mb-6"><label className="block text-xs font-bold text-gray-500 mb-1">Sub-Unit Name</label><input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. Raw Mill 411" value={newSubUnitName} onChange={e => setNewSubUnitName(e.target.value)} autoFocus /></div>
                        <div className="flex justify-end gap-3"><button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmAddSubUnit} className="px-4 py-2 bg-cement-800 text-white hover:bg-cement-900 rounded-md text-sm font-medium">Add Sub-Unit</button></div>
                    </div>
                </div>
            )}
        </div>
    );
};
