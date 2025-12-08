import React, { useState } from 'react';
import { Plus, Trash2, Edit2, Factory, FlaskConical, X, Layers } from 'lucide-react';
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
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
  
  // Modals state
  const [editModal, setEditModal] = useState<{ isOpen: boolean; type: 'plants' | 'units' | 'sub_units' | 'sample_definitions'; id: string; currentName: string }>({ isOpen: false, type: 'plants', id: '', currentName: '' });
  const [addUnitData, setAddUnitData] = useState<{ plantId: string, isOpen: boolean }>({ plantId: '', isOpen: false });
  const [addSubUnitData, setAddSubUnitData] = useState<{ unitId: string, isOpen: boolean }>({ unitId: '', isOpen: false });
  const [deleteData, setDeleteData] = useState<{ table: string, id: string } | null>(null);
  const [newUnitName, setNewUnitName] = useState('');
  const [newSubUnitName, setNewSubUnitName] = useState('');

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
        setSamples(prev => [...prev, newSample].sort((a,b) => a.name.localeCompare(b.name)));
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

  const getSubUnitLabel = (subUnit: SubUnit) => {
    const unit = units.find(u => u.id === subUnit.unit_id);
    const plant = unit ? plants.find(p => p.id === unit.plant_id) : null;
    return `${plant?.name} / ${unit?.name} / ${subUnit.name}`;
  };

  return (
    <div className="space-y-6">
      {activeTab === 'structure' && (
        <div className="space-y-6 animate-fade-in-up">
            <div className="flex gap-2 mb-4">
                <input 
                    className="border p-2 rounded flex-1" 
                    placeholder="New Plant Name..." 
                    value={newItemName}
                    onChange={e => setNewItemName(e.target.value)}
                />
                <button onClick={handleAddPlant} className="bg-cement-800 text-white px-4 py-2 rounded flex items-center gap-2">
                    <Plus size={16} /> Add Plant
                </button>
            </div>

            <div className="grid gap-6">
                {plants.map(plant => (
                    <div key={plant.id} className="border rounded-lg bg-white overflow-hidden shadow-sm">
                        <div className="bg-gray-50 p-3 flex justify-between items-center border-b">
                            <div className="flex items-center gap-2 font-bold text-cement-800">
                                <Factory size={18} /> {plant.name}
                            </div>
                            <div className="flex gap-2">
                                <button onClick={() => openEditModal('plants', plant.id, plant.name)} className="text-xs bg-white border border-gray-300 text-gray-600 px-2 py-1 rounded hover:bg-gray-50"><Edit2 size={12} /></button>
                                <button onClick={() => requestAddUnit(plant.id)} className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded hover:bg-blue-100">+ Add Unit</button>
                                <button onClick={() => setDeleteData({table: 'plants', id: plant.id})} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
                            </div>
                        </div>
                        <div className="p-4 space-y-3">
                            {units.filter(u => u.plant_id === plant.id).length === 0 && <span className="text-xs text-gray-400 italic px-2">No units defined</span>}
                            {units.filter(u => u.plant_id === plant.id).map(unit => (
                                <div key={unit.id} className="border rounded-md bg-white">
                                    <div className="flex justify-between items-center text-sm p-2 hover:bg-gray-50 rounded-t-md group bg-gray-50/50 border-b">
                                        <span className="font-semibold text-gray-700">{unit.name}</span>
                                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button onClick={() => openEditModal('units', unit.id, unit.name)} className="text-gray-400 hover:text-blue-500"><Edit2 size={14} /></button>
                                            <button onClick={() => requestAddSubUnit(unit.id)} className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded hover:bg-blue-100 text-nowrap">+ Add Sub-Unit</button>
                                            <button onClick={() => setDeleteData({table: 'units', id: unit.id})} className="text-gray-300 hover:text-red-500"><Trash2 size={14} /></button>
                                        </div>
                                    </div>
                                    <ul className="p-2 space-y-1">
                                      {subUnits.filter(su => su.unit_id === unit.id).map(subUnit => (
                                          <li key={subUnit.id} className="flex justify-between items-center text-sm p-1.5 hover:bg-gray-50 rounded group">
                                            <span className="flex items-center gap-2"><Layers size={12} className="text-gray-300"/>{subUnit.name}</span>
                                            <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                              <button onClick={() => openEditModal('sub_units', subUnit.id, subUnit.name)} className="text-gray-400 hover:text-blue-500"><Edit2 size={12} /></button>
                                              <button onClick={() => setDeleteData({table: 'sub_units', id: subUnit.id})} className="text-gray-300 hover:text-red-500"><Trash2 size={12} /></button>
                                            </div>
                                          </li>
                                      ))}
                                      {subUnits.filter(su => su.unit_id === unit.id).length === 0 && <span className="text-xs text-gray-400 italic px-2">No sub-units</span>}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </div>
      )}

      {activeTab === 'samples' && (
        <div className="animate-fade-in-up">
             <div className="flex gap-4 mb-6 items-end">
                <div className="flex-1">
                    <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Sub-Unit</label>
                    <select 
                        className="w-full border p-2 rounded" 
                        value={selectedSubUnitId} 
                        onChange={e => setSelectedSubUnitId(e.target.value)}
                    >
                        <option value="">-- Select Sub-Unit --</option>
                        {subUnits.map(su => (
                            <option key={su.id} value={su.id}>
                                {getSubUnitLabel(su)}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex-[2] flex gap-2">
                    <input 
                        className="border p-2 rounded flex-1" 
                        placeholder="New Sample Name (e.g. Kiln Feed)..." 
                        value={newItemName}
                        onChange={e => setNewItemName(e.target.value)}
                        disabled={!selectedSubUnitId}
                    />
                    <button 
                        onClick={handleAddSample} 
                        disabled={!selectedSubUnitId || !newItemName}
                        className="bg-cement-800 text-white px-4 py-2 rounded flex items-center gap-2 disabled:opacity-50"
                    >
                        <Plus size={16} /> Add Sample
                    </button>
                </div>
            </div>

            {selectedSubUnitId ? (
                <div className="border rounded-lg overflow-hidden bg-white">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 text-gray-600 font-medium border-b">
                            <tr>
                                <th className="p-3">Sample Name</th>
                                <th className="p-3">Category</th>
                                <th className="p-3">Product Type</th>
                                <th className="p-3">Interval (Hrs)</th>
                                <th className="p-3">Status</th>
                                <th className="p-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(sample => (
                                <tr key={sample.id} className="hover:bg-gray-50 group">
                                    <td className="p-3 font-medium flex items-center gap-2">
                                        <FlaskConical size={14} className="text-blue-500"/>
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
                                        <button onClick={() => setDeleteData({table: 'sample_definitions', id: sample.id})} className="text-gray-400 hover:text-red-500">
                                            <Trash2 size={16} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {samples.filter(s => s.sub_unit_id === selectedSubUnitId).length === 0 && (
                                <tr><td colSpan={6} className="p-8 text-center text-gray-400">No samples defined for this sub-unit.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="text-center p-12 bg-gray-50 border border-dashed rounded text-gray-400">Select a Sub-Unit above to manage its samples.</div>
            )}
        </div>
      )}

        {/* --- MODALS --- */}
        {deleteData && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200">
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
                <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200">
                    <div className="flex justify-between items-center mb-4">
                         <h3 className="text-lg font-bold text-gray-800">Edit Name</h3>
                         <button onClick={() => setEditModal({...editModal, isOpen: false})}><X size={18} className="text-gray-400"/></button>
                    </div>
                    <div className="mb-6">
                        <label className="block text-xs font-bold text-gray-500 mb-1">New Name</label>
                        <input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" value={editModal.currentName} onChange={e => setEditModal({...editModal, currentName: e.target.value})} autoFocus/>
                    </div>
                    <div className="flex justify-end gap-3"><button onClick={() => setEditModal({...editModal, isOpen: false})} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmEdit} className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-sm font-medium">Save Changes</button></div>
                </div>
            </div>
        )}
        {addUnitData.isOpen && (
             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200">
                    <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-gray-800">Add New Unit</h3><button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })}><X size={18} className="text-gray-400"/></button></div>
                    <div className="mb-6"><label className="block text-xs font-bold text-gray-500 mb-1">Unit Name</label><input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. Raw Mill 2" value={newUnitName} onChange={e => setNewUnitName(e.target.value)} autoFocus/></div>
                    <div className="flex justify-end gap-3"><button onClick={() => setAddUnitData({ ...addUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmAddUnit} className="px-4 py-2 bg-cement-800 text-white hover:bg-cement-900 rounded-md text-sm font-medium">Add Unit</button></div>
                </div>
            </div>
        )}
        {addSubUnitData.isOpen && (
             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                <div className="bg-white rounded-lg shadow-xl p-6 w-96 border border-gray-200">
                    <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-gray-800">Add New Sub-Unit</h3><button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })}><X size={18} className="text-gray-400"/></button></div>
                    <div className="mb-6"><label className="block text-xs font-bold text-gray-500 mb-1">Sub-Unit Name</label><input className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. Raw Mill 411" value={newSubUnitName} onChange={e => setNewSubUnitName(e.target.value)} autoFocus/></div>
                    <div className="flex justify-end gap-3"><button onClick={() => setAddSubUnitData({ ...addSubUnitData, isOpen: false })} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md text-sm font-medium">Cancel</button><button onClick={confirmAddSubUnit} className="px-4 py-2 bg-cement-800 text-white hover:bg-cement-900 rounded-md text-sm font-medium">Add Sub-Unit</button></div>
                </div>
            </div>
        )}
    </div>
  );
};