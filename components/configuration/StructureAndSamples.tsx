import React, { useState, useEffect } from 'react';
import {
    Plus, Trash2, Edit2, Factory, FlaskConical, X, Layers,
    ChevronRight, ChevronDown, Folder, Target, MoreHorizontal, CornerDownRight,
    ChevronUp, Sparkles
} from 'lucide-react';
import { api } from '../../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, SampleCategoryDefinition, ProductType, SAMPLE_TYPES, SampleType } from '../../types';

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

        try {
            if (table === 'plants') {
                await api.plants.update(item.id, { display_order: targetOrder });
                await api.plants.update(targetItem.id, { display_order: itemOrder });
            } else if (table === 'units') {
                await api.units.update(item.id, { display_order: targetOrder });
                await api.units.update(targetItem.id, { display_order: itemOrder });
            } else if (table === 'sub_units') {
                await api.subUnits.update(item.id, { display_order: targetOrder });
                await api.subUnits.update(targetItem.id, { display_order: itemOrder });
            } else if (table === 'sample_definitions') {
                await api.samples.update(item.id, { display_order: targetOrder });
                await api.samples.update(targetItem.id, { display_order: itemOrder });
            }
            onRefresh();
        } catch (err: any) {
            showMessage('error', 'Failed to reorder items');
            console.error(err);
        }
    };

    const handleAddPlant = async () => {
        if (!newItemName) return;
        try {
            await api.plants.create(newItemName);
            setNewItemName('');
            onRefresh();
        } catch (err: any) {
            showMessage('error', err.message);
        }
    };

    const requestAddUnit = (plantId: string) => {
        setAddUnitData({ plantId, isOpen: true });
        setNewUnitName('');
    };

    const confirmAddUnit = async () => {
        if (!newUnitName || !addUnitData.plantId) return;
        try {
            await api.units.create(addUnitData.plantId, newUnitName);
            onRefresh();
        } catch (err: any) {
            showMessage('error', err.message);
        }
        setAddUnitData({ plantId: '', isOpen: false });
    };

    const requestAddSubUnit = (unitId: string) => {
        setAddSubUnitData({ unitId, isOpen: true });
        setNewSubUnitName('');
    };

    const confirmAddSubUnit = async () => {
        if (!newSubUnitName || !addSubUnitData.unitId) return;
        try {
            await api.subUnits.create(addSubUnitData.unitId, newSubUnitName);
            onRefresh();
        } catch (err: any) {
            showMessage('error', err.message);
        }
        setAddSubUnitData({ unitId: '', isOpen: false });
    };

    const handleAddSample = async () => {
        if (!selectedSubUnitId || !newItemName) return;
        try {
            const newSample = await api.samples.create({
                sub_unit_id: selectedSubUnitId,
                name: newItemName,
                category: sampleCategories[0]?.name || 'RawMaterial',
                schedule_interval_hours: 1,
                is_active: true,
                sample_type: 'hourly'
            });

            if (newSample) {
                setSamples(prev => [...prev, newSample].sort((a, b) => a.name.localeCompare(b.name)));
            }
            setNewItemName('');
        } catch (err: any) {
            showMessage('error', err.message);
        }
    };

    const handleUpdateSample = async (id: string, updates: Partial<SampleDefinition>) => {
        // Optimistic UI update
        setSamples(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));

        try {
            await api.samples.update(id, updates);
        } catch (err: any) {
            showMessage('error', `Update failed: ${err.message}`);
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

        try {
            if (type === 'plants') await api.plants.update(id, { name: currentName });
            if (type === 'units') await api.units.update(id, { name: currentName });
            if (type === 'sub_units') await api.subUnits.update(id, { name: currentName });
            if (type === 'sample_definitions') await api.samples.update(id, { name: currentName });

            showMessage('success', 'Item updated successfully');
            if (type !== 'sample_definitions') {
                onRefresh();
            }
        } catch (err: any) {
            showMessage('error', err.message);
            onRefresh();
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

        try {
            if (table === 'plants') await api.plants.delete(id);
            if (table === 'units') await api.units.delete(id);
            if (table === 'sub_units') await api.subUnits.delete(id);
            if (table === 'sample_definitions') await api.samples.delete(id);

            showMessage('success', 'Item deleted');
            if (table !== 'sample_definitions') {
                onRefresh();
            }
        } catch (err: any) {
            showMessage('error', err.message);
            onRefresh();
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
                                        className="bg-white dark:bg-slate-900 p-4 flex justify-between items-center cursor-pointer select-none group border-b border-slate-100 dark:border-white/10 transition-colors"
                                        onClick={() => toggleNode(plant.id)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <button className={`p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 transition-all ${isExpanded ? 'rotate-90' : ''}`}>
                                                <ChevronRight size={18} />
                                            </button>
                                            <div className="p-2 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg transition-colors">
                                                <Factory size={18} />
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-slate-800 dark:text-white text-base transition-colors">{plant.name}</h3>
                                                <p className="text-xs text-slate-400 dark:text-slate-500 font-medium transition-colors">{plantUnits.length} Units</p>
                                            </div>
                                        </div>
                                        <div className="flex gap-2"> {/* Removed opacity-0 for reorder controls */}
                                            {/* Reorder Buttons */}
                                            <div className="flex flex-col gap-0.5 mr-2" onClick={e => e.stopPropagation()}>
                                                <button
                                                    onClick={() => handleReorder('plants', plant.id, 'up', plants)}
                                                    disabled={index === 0}
                                                    className="p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    <ChevronUp size={14} />
                                                </button>
                                                <button
                                                    onClick={() => handleReorder('plants', plant.id, 'down', plants)}
                                                    disabled={index === plants.length - 1}
                                                    className="p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    <ChevronDown size={14} />
                                                </button>
                                            </div>

                                            <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-all">
                                                <button onClick={(e) => { e.stopPropagation(); openEditModal('plants', plant.id, plant.name) }} className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors"><Edit2 size={16} /></button>
                                                <button onClick={(e) => { e.stopPropagation(); setDeleteData({ table: 'plants', id: plant.id }) }} className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"><Trash2 size={16} /></button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Plant Body */}
                                    {isExpanded && (
                                        <div className="p-4 bg-slate-50/30 dark:bg-slate-800/20 transition-colors">
                                            <div className="space-y-4 ml-3 border-l-2 border-slate-200 dark:border-slate-800 pl-6 py-2">
                                                {plantUnits.map(unit => {
                                                    const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
                                                    const isUnitExpanded = expandedNodes[unit.id] ?? true;

                                                    return (
                                                        <div key={unit.id} className="relative group/unit">
                                                            {/* Connecting Line Horizontal */}
                                                            <div className="absolute -left-[26px] top-4 w-6 h-px bg-slate-200 dark:bg-slate-800" />

                                                            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-lg p-3 hover:border-blue-300 dark:hover:border-blue-500/30 transition-all shadow-sm">
                                                                {/* Unit Header */}
                                                                <div className="flex justify-between items-center">
                                                                    <div
                                                                        className="flex items-center gap-3 cursor-pointer select-none flex-1 group"
                                                                        onClick={() => toggleNode(unit.id)}
                                                                    >
                                                                        <button className={`text-slate-400 transition-all ${isUnitExpanded ? 'rotate-90' : ''}`}>
                                                                            <ChevronRight size={14} />
                                                                        </button>
                                                                        <Folder size={16} className="text-amber-400 dark:text-amber-500" />
                                                                        <span className="font-bold text-sm text-slate-700 dark:text-slate-200 transition-colors">{unit.name}</span>
                                                                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2 py-0.5 rounded-full transition-colors">{unitSubUnits.length}</span>
                                                                    </div>
                                                                    <div className="flex gap-1 items-center">
                                                                        {/* Reorder Buttons */}
                                                                        <div className="flex flex-col gap-0.5 mr-2 opacity-100" onClick={e => e.stopPropagation()}>
                                                                            <button
                                                                                onClick={() => handleReorder('units', unit.id, 'up', plantUnits)}
                                                                                disabled={plantUnits.indexOf(unit) === 0}
                                                                                className="p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                                            >
                                                                                <ChevronUp size={10} />
                                                                            </button>
                                                                            <button
                                                                                onClick={() => handleReorder('units', unit.id, 'down', plantUnits)}
                                                                                disabled={plantUnits.indexOf(unit) === plantUnits.length - 1}
                                                                                className="p-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                                            >
                                                                                <ChevronDown size={10} />
                                                                            </button>
                                                                        </div>

                                                                        <button onClick={() => requestAddSubUnit(unit.id)} className="text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-blue-600 dark:hover:bg-blue-500 hover:text-white px-2 py-1 rounded transition-all transition-colors">+ Sub-Unit</button>
                                                                        <button onClick={() => openEditModal('units', unit.id, unit.name)} className="p-1.5 text-slate-400 hover:text-blue-500 dark:hover:text-blue-400 rounded transition-colors"><Edit2 size={14} /></button>
                                                                        <button onClick={() => setDeleteData({ table: 'units', id: unit.id })} className="p-1.5 text-slate-400 hover:text-red-500 dark:hover:text-red-400 rounded transition-colors"><Trash2 size={14} /></button>
                                                                    </div>

                                                                </div>

                                                                {/* Unit Sub-Items (SubUnits) */}
                                                                {isUnitExpanded && (
                                                                    <div className="mt-3 space-y-2 pl-4 border-l border-slate-100 dark:border-slate-800 ml-1.5 transition-colors">
                                                                        {unitSubUnits.map(subUnit => (
                                                                            <div key={subUnit.id} className="flex justify-between items-center group/subunit py-1">
                                                                                <div className="flex items-center gap-2">
                                                                                    <CornerDownRight size={12} className="text-slate-300 dark:text-slate-600" />
                                                                                    <Target size={14} className="text-indigo-400 dark:text-indigo-500" />
                                                                                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300 transition-colors">{subUnit.name}</span>
                                                                                </div>
                                                                                <div className="flex gap-1 items-center">
                                                                                    {/* Reorder Buttons */}
                                                                                    <div className="flex gap-1 mr-2 opacity-100 group-hover/subunit:opacity-100 transition-all">
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleReorder('sub_units', subUnit.id, 'up', unitSubUnits); }}
                                                                                            disabled={unitSubUnits.indexOf(subUnit) === 0}
                                                                                            className="text-slate-300 dark:text-slate-600 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-10 disabled:cursor-not-allowed transition-colors"
                                                                                        >
                                                                                            <ChevronUp size={12} />
                                                                                        </button>
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleReorder('sub_units', subUnit.id, 'down', unitSubUnits); }}
                                                                                            disabled={unitSubUnits.indexOf(subUnit) === unitSubUnits.length - 1}
                                                                                            className="text-slate-300 dark:text-slate-600 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-10 disabled:cursor-not-allowed transition-colors"
                                                                                        >
                                                                                            <ChevronDown size={12} />
                                                                                        </button>
                                                                                    </div>
                                                                                    <div className="flex gap-1 opacity-0 group-hover/subunit:opacity-100 transition-all">
                                                                                        <button onClick={() => openEditModal('sub_units', subUnit.id, subUnit.name)} className="p-1 text-slate-300 dark:text-slate-600 hover:text-blue-500 dark:hover:text-blue-400 transition-colors"><Edit2 size={12} /></button>
                                                                                        <button onClick={() => setDeleteData({ table: 'sub_units', id: subUnit.id })} className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-500 dark:hover:text-red-400 transition-colors"><Trash2 size={12} /></button>
                                                                                    </div>
                                                                                </div>

                                                                            </div>
                                                                        ))}
                                                                        {unitSubUnits.length === 0 && (
                                                                            <div className="text-xs text-slate-400 dark:text-slate-500 italic pl-5 py-1">No sub-units. Add one above.</div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                                {/* Add Unit Button */}
                                                <div className="relative pt-2">
                                                    <div className="absolute -left-[26px] top-5 w-6 h-px bg-slate-200 dark:bg-slate-800 transition-colors" />
                                                    <button
                                                        onClick={() => requestAddUnit(plant.id)}
                                                        className="flex items-center gap-2 text-sm font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 px-4 py-2 rounded-lg transition-all border border-blue-100 dark:border-blue-500/30 border-dashed w-full justify-center shadow-sm"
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
                    <div className="flex flex-col lg:flex-row gap-4 mb-6 lg:items-end p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-white/5 transition-colors">
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 mb-1.5 uppercase tracking-widest transition-colors">Filter by Plant</label>
                                <select
                                    className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                    value={selectedPlantId}
                                    onChange={e => {
                                        setSelectedPlantId(e.target.value);
                                        setSelectedUnitId('');
                                        setSelectedSubUnitId('');
                                    }}
                                >
                                    <option value="" className="dark:bg-slate-900">-- Select Plant --</option>
                                    {plants.map(p => (
                                        <option key={p.id} value={p.id} className="dark:bg-slate-900">{p.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 mb-1.5 uppercase tracking-widest transition-colors">Filter by Unit</label>
                                <select
                                    className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50 disabled:text-gray-400 dark:disabled:text-slate-600 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                    value={selectedUnitId}
                                    onChange={e => {
                                        setSelectedUnitId(e.target.value);
                                        setSelectedSubUnitId('');
                                    }}
                                    disabled={!selectedPlantId}
                                >
                                    <option value="" className="dark:bg-slate-900">-- Select Unit --</option>
                                    {units.filter(u => u.plant_id === selectedPlantId).map(u => (
                                        <option key={u.id} value={u.id} className="dark:bg-slate-900">{u.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 mb-1.5 uppercase tracking-widest transition-colors">Filter by Sub-Unit</label>
                                <select
                                    className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-50 disabled:text-gray-400 dark:disabled:text-slate-600 focus:ring-2 focus:ring-blue-500/20 outline-none transition-all"
                                    value={selectedSubUnitId}
                                    onChange={e => setSelectedSubUnitId(e.target.value)}
                                    disabled={!selectedUnitId}
                                >
                                    <option value="" className="dark:bg-slate-900">-- Select Sub-Unit --</option>
                                    {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (
                                        <option key={su.id} value={su.id} className="dark:bg-slate-900">{su.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="lg:w-1/3 flex gap-2">
                            <input
                                className="border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl flex-1 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                                placeholder="New Sample Name..."
                                value={newItemName}
                                onChange={e => setNewItemName(e.target.value)}
                                disabled={!selectedSubUnitId}
                            />
                            <button
                                onClick={handleAddSample}
                                disabled={!selectedSubUnitId || !newItemName}
                                className="bg-cement-800 dark:bg-cement-700 text-white px-5 py-2.5 rounded-xl flex items-center gap-2 disabled:opacity-50 text-sm font-bold whitespace-nowrap hover:bg-cement-900 dark:hover:bg-cement-600 transition-all shadow-lg"
                            >
                                <Plus size={16} /> Add Sample
                            </button>
                        </div>
                    </div>

                    {selectedSubUnitId ? (
                        <div className="border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm transition-colors">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-gray-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-white/10 transition-colors">
                                    <tr>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Sample Name</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Type</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Category</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Product Type</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Jam Mulai</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Interval (Hrs)</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest">Status</th>
                                        <th className="p-4 uppercase text-[10px] tracking-widest text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                                    {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map((sample, index, currentFilteredSamples) => (
                                        <tr key={sample.id} className="hover:bg-gray-50 dark:hover:bg-white/5 group transition-colors">
                                            <td className="p-4 font-bold text-slate-700 dark:text-slate-200 flex items-center gap-3 transition-colors">
                                                <div className="flex flex-col gap-0.5 mr-1">
                                                    <button
                                                        onClick={() => handleReorder('sample_definitions', sample.id, 'up', currentFilteredSamples)}
                                                        disabled={index === 0}
                                                        className="p-0.5 text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                    >
                                                        <ChevronUp size={12} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleReorder('sample_definitions', sample.id, 'down', currentFilteredSamples)}
                                                        disabled={index === currentFilteredSamples.length - 1}
                                                        className="p-0.5 text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                                                    >
                                                        <ChevronDown size={12} />
                                                    </button>
                                                </div>
                                                {sample.sample_type === 'composite' ? (
                                                    <Sparkles size={16} className="text-emerald-500" />
                                                ) : (
                                                    <FlaskConical size={16} className="text-blue-500 dark:text-blue-400" />
                                                )}
                                                {sample.name}
                                                {sample.sample_type === 'composite' && (
                                                    <span className="px-2 py-0.5 text-[10px] bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-full font-bold">
                                                        COMPOSITE
                                                    </span>
                                                )}
                                                <button
                                                    onClick={() => openEditModal('sample_definitions', sample.id, sample.name)}
                                                    className="text-slate-300 dark:text-slate-600 hover:text-blue-500 dark:hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-all"
                                                >
                                                    <Edit2 size={14} />
                                                </button>
                                            </td>
                                            <td className="p-4">
                                                <select
                                                    value={sample.sample_type || 'hourly'}
                                                    onChange={(e) => handleUpdateSample(sample.id, { sample_type: e.target.value as SampleType })}
                                                    className={`border rounded-lg text-xs p-1.5 bg-white dark:bg-slate-800 outline-none transition-colors appearance-none ${sample.sample_type === 'composite'
                                                        ? 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400'
                                                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                                        }`}
                                                >
                                                    {SAMPLE_TYPES.map(t => (
                                                        <option key={t} value={t} className="dark:bg-slate-900">
                                                            {t === 'composite' ? 'Composite (Daily)' : 'Hourly'}
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="p-4">
                                                <select
                                                    value={sample.category}
                                                    onChange={(e) => handleUpdateSample(sample.id, { category: e.target.value as any })}
                                                    className="border-slate-200 dark:border-slate-700 border rounded-lg text-xs p-1.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none transition-colors appearance-none"
                                                >
                                                    {sampleCategories.map(c => (
                                                        <option key={c.id} value={c.name} className="dark:bg-slate-900">{c.name}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="p-4">
                                                {sample.category === 'Cement' && (
                                                    <select
                                                        value={sample.product_type || ''}
                                                        onChange={(e) => handleUpdateSample(sample.id, { product_type: e.target.value })}
                                                        className="border-slate-200 dark:border-slate-700 border rounded-lg text-xs p-1.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none transition-colors appearance-none w-full"
                                                    >
                                                        <option value="" className="dark:bg-slate-900">- Select -</option>
                                                        {productTypes.map(pt => (
                                                            <option key={pt.id} value={pt.name} className="dark:bg-slate-900">{pt.name}</option>
                                                        ))}
                                                    </select>
                                                )}
                                            </td>
                                            <td className="p-4">
                                                <input
                                                    type="time"
                                                    className="w-24 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5 text-center text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none transition-colors"
                                                    value={sample.schedule_start_time || '00:00'}
                                                    onChange={(e) => handleUpdateSample(sample.id, { schedule_start_time: e.target.value })}
                                                    disabled={sample.sample_type === 'composite'}
                                                />
                                            </td>
                                            <td className="p-4 text-center">
                                                {sample.sample_type === 'composite' ? (
                                                    <span className="text-xs text-slate-400 dark:text-slate-500">24h</span>
                                                ) : (
                                                    <input
                                                        type="number"
                                                        className="w-16 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5 text-center text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none transition-colors"
                                                        value={sample.schedule_interval_hours || 1}
                                                        onChange={(e) => handleUpdateSample(sample.id, { schedule_interval_hours: parseInt(e.target.value) })}
                                                    />
                                                )}
                                            </td>
                                            <td className="p-4">
                                                <button
                                                    onClick={() => handleUpdateSample(sample.id, { is_active: sample.is_active === false ? true : false })}
                                                    className={`text-[10px] px-3 py-1 rounded-full border font-bold w-20 text-center transition-all ${sample.is_active !== false ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100' : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-500 hover:bg-slate-200 transition-colors'}`}
                                                >
                                                    {sample.is_active !== false ? 'ACTIVE' : 'INACTIVE'}
                                                </button>
                                            </td>
                                            <td className="p-4 text-right">
                                                <button onClick={() => setDeleteData({ table: 'sample_definitions', id: sample.id })} className="p-2 text-slate-300 hover:text-red-500 dark:hover:text-red-400 transition-colors">
                                                    <Trash2 size={16} />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                    {samples.filter(s => s.sub_unit_id === selectedSubUnitId).length === 0 && (
                                        <tr><td colSpan={8} className="p-10 text-center text-slate-400 dark:text-slate-500 italic transition-colors">No samples defined for this sub-unit.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="text-center p-16 bg-slate-50 dark:bg-slate-900/30 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400 dark:text-slate-600 transition-colors font-bold">
                            Select a Plant, Unit, and Sub-Unit above to manage its samples.
                        </div>
                    )}
                </div>
            )}

            {/* --- MODALS --- */}
            {deleteData && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
                        <h3 className="text-lg font-bold text-red-600 dark:text-red-400 mb-4 transition-colors">Confirm Deletion</h3>
                        <p className="text-gray-600 dark:text-slate-400 text-sm mb-6 transition-colors leading-relaxed">Are you sure? Deleting this item may also delete all related sub-items (e.g., deleting a Unit deletes its Sub-Units and Samples).</p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setDeleteData(null)} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                            <button onClick={confirmDelete} className="px-6 py-2 bg-red-600 text-white hover:bg-red-700 rounded-xl text-sm font-bold transition-all shadow-lg shadow-red-200/20">Delete</button>
                        </div>
                    </div>
                </div>
            )}
            {editModal.isOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
                        <div className="flex justify-between items-center mb-4 transition-colors">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white transition-colors">Edit Name</h3>
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
                        </div>
                        <div className="mb-6">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider transition-colors">New Name</label>
                            <input className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/50 outline-none transition-colors" value={editModal.currentName} onChange={e => setEditModal({ ...editModal, currentName: e.target.value })} autoFocus />
                        </div>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setEditModal({ ...editModal, isOpen: false })} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                            <button onClick={confirmEdit} className="px-6 py-2 bg-blue-600 text-white hover:bg-blue-500 rounded-xl text-sm font-bold transition-all shadow-lg shadow-blue-200/20 dark:shadow-blue-900/40">Save Changes</button>
                        </div>
                    </div>
                </div>
            )}
            {addUnitData.isOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
                        <div className="flex justify-between items-center mb-4 transition-colors">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white transition-colors">Add New Unit</h3>
                            <button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })} className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
                        </div>
                        <div className="mb-6">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider transition-colors">Unit Name</label>
                            <input className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/50 outline-none transition-colors" placeholder="e.g. Raw Mill 2" value={newUnitName} onChange={e => setNewUnitName(e.target.value)} autoFocus />
                        </div>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                            <button onClick={confirmAddUnit} className="px-6 py-2 bg-cement-800 dark:bg-cement-700 text-white hover:bg-cement-700 dark:hover:bg-cement-600 rounded-xl text-sm font-bold transition-all shadow-lg">Add Unit</button>
                        </div>
                    </div>
                </div>
            )}
            {addSubUnitData.isOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 dark:bg-black/60 backdrop-blur-[2px] transition-all">
                    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 w-96 border border-slate-200 dark:border-white/10 animate-zoom-in transition-colors">
                        <div className="flex justify-between items-center mb-4 transition-colors">
                            <h3 className="text-lg font-bold text-gray-800 dark:text-white transition-colors">Add New Sub-Unit</h3>
                            <button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })} className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
                        </div>
                        <div className="mb-6">
                            <label className="block text-xs font-bold text-gray-500 dark:text-slate-400 mb-1.5 uppercase tracking-wider transition-colors">Sub-Unit Name</label>
                            <input className="w-full border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/50 outline-none transition-colors" placeholder="e.g. Raw Mill 411" value={newSubUnitName} onChange={e => setNewSubUnitName(e.target.value)} autoFocus />
                        </div>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-sm font-bold transition-colors">Cancel</button>
                            <button onClick={confirmAddSubUnit} className="px-6 py-2 bg-cement-800 dark:bg-cement-700 text-white hover:bg-cement-700 dark:hover:bg-cement-600 rounded-xl text-sm font-bold transition-all shadow-lg">Add Sub-Unit</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
