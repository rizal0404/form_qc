import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Import, LayoutTemplate, Calculator } from 'lucide-react';
import { api } from '../../services/api';
import { SampleDefinition, ProductionUnit, SubUnit, AnalysisParameter, ParameterTemplate, Plant, ParameterTemplateCategory } from '../../types';

interface Props {
  plants: Plant[];
  units: ProductionUnit[];
  subUnits: SubUnit[];
  samples: SampleDefinition[];
  parameters: AnalysisParameter[];
  setParameters: React.Dispatch<React.SetStateAction<AnalysisParameter[]>>;
  templates: ParameterTemplate[];
  onRefresh: () => void;
  showMessage: (type: 'success' | 'error', text: string) => void;
}

const TEMPLATE_CATEGORIES: ParameterTemplateCategory[] = ['XRF', 'Manual', 'Production', 'Calculated'];

export const Parameters: React.FC<Props> = ({ plants, units, subUnits, samples, parameters, setParameters, templates, onRefresh, showMessage }) => {
  // Filters
  const [selectedPlantIdFilter, setSelectedPlantIdFilter] = useState<string>('');
  const [selectedUnitIdFilter, setSelectedUnitIdFilter] = useState<string>('');
  
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');
  
  // Local State for Editing UI responsiveness
  const [localParams, setLocalParams] = useState<AnalysisParameter[]>([]);
  
  // Selections
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [importSourceSampleId, setImportSourceSampleId] = useState<string>('');
  
  useEffect(() => {
    // Auto-select first plant if none is selected
    if (plants.length > 0 && !selectedPlantIdFilter) {
      setSelectedPlantIdFilter(plants[0].id);
    }
  }, [plants, selectedPlantIdFilter]);

  useEffect(() => {
    if (selectedSampleId) {
      const current = parameters
        .filter(p => p.sample_definition_id === selectedSampleId)
        .sort((a,b) => a.order_index - b.order_index);
      setLocalParams(JSON.parse(JSON.stringify(current))); // Deep copy
    } else {
      setLocalParams([]);
    }
  }, [selectedSampleId, parameters]);
  
  const filteredUnits = useMemo(() => {
    if (!selectedPlantIdFilter) return [];
    return units.filter(u => u.plant_id === selectedPlantIdFilter);
  }, [selectedPlantIdFilter, units]);

  const filteredSamples = useMemo(() => {
    if (!selectedPlantIdFilter) return [];

    const relevantUnitIds = selectedUnitIdFilter 
      ? [selectedUnitIdFilter] 
      : filteredUnits.map(u => u.id);
    
    const relevantSubUnitIds = new Set(
      subUnits
        .filter(su => relevantUnitIds.includes(su.unit_id))
        .map(su => su.id)
    );

    return samples.filter(s => relevantSubUnitIds.has(s.sub_unit_id));
  }, [selectedPlantIdFilter, selectedUnitIdFilter, filteredUnits, subUnits, samples]);
  
  const handlePlantFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedPlantIdFilter(e.target.value);
    setSelectedUnitIdFilter('');
    setSelectedSampleId('');
  };

  const handleUnitFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedUnitIdFilter(e.target.value);
    setSelectedSampleId('');
  };

  // Updates local state for instant UI feedback
  const handleParameterChange = (id: string, updates: Partial<AnalysisParameter>) => {
    setLocalParams(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  };

  // Saves changes to the database
  const handleUpdateParameter = async (id: string, updates: Partial<AnalysisParameter>) => {
      // Optimistic update to parent state for persistence across selections
      setParameters(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
      
      try {
          await api.parameters.update(id, updates);
      } catch (e: any) {
          showMessage('error', `Update failed: ${e.message}`);
          onRefresh(); // Revert on error
      }
  };

  const handleDeleteParameter = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this parameter? This cannot be undone.')) return;
    
    const paramToDelete = localParams.find(p => p.id === id);
    if (!paramToDelete) return;

    // Optimistic UI delete
    setLocalParams(prev => prev.filter(p => p.id !== id));
    setParameters(prev => prev.filter(p => p.id !== id));

    try {
        await api.parameters.delete(id);
        showMessage('success', 'Parameter deleted.');
    } catch (e: any) {
        showMessage('error', `Delete failed: ${e.message}`);
        onRefresh(); // Revert on error
    }
  };


  const handleAssignFromLibrary = async () => {
    if (!selectedSampleId || !selectedTemplateId) return;
    const template = templates.find(t => t.id === selectedTemplateId);
    if (!template) return;

    if (localParams.some(p => p.code === template.code)) {
        showMessage('error', `Parameter with code '${template.code}' already exists.`);
        return;
    }

    const maxOrder = localParams.reduce((max, p) => Math.max(max, p.order_index || 0), 0);

    const newParamData: Partial<AnalysisParameter> = {
        sample_definition_id: selectedSampleId,
        name: template.name,
        code: template.code,
        unit: template.unit,
        is_calculated: template.is_calculated || template.category === 'Calculated',
        formula: template.formula,
        order_index: maxOrder + 1,
        parameter_type: template.category === 'Production' ? 'production_input' : 'quality',
    };

    try {
        const createdParam = await api.parameters.create(newParamData);
        setParameters(prev => [...prev, createdParam].sort((a,b) => a.order_index - b.order_index));
        showMessage('success', 'Parameter added.');
    } catch(e: any) {
        showMessage('error', `Failed to add parameter: ${e.message}`);
    } finally {
        setSelectedTemplateId('');
    }
  };

  const handleImportParameters = async () => {
    if (!selectedSampleId || !importSourceSampleId) return;
    const sourceParams = parameters.filter(p => p.sample_definition_id === importSourceSampleId);
    if (sourceParams.length === 0) {
      showMessage('error', 'Source sample has no parameters.');
      return;
    }

    const maxOrder = localParams.reduce((max, p) => Math.max(max, p.order_index || 0), 0);
    const currentCodes = new Set(localParams.map(p => p.code));

    const paramsToCreate = sourceParams
        .filter(p => !currentCodes.has(p.code))
        .map((p, i) => {
            const { id, ...rest } = p; // remove old id
            return {
                ...rest,
                sample_definition_id: selectedSampleId,
                order_index: maxOrder + i + 1,
            };
        });

    if (paramsToCreate.length > 0) {
        try {
            const createdParams = await api.parameters.createBulk(paramsToCreate);
            setParameters(prev => [...prev, ...createdParams]);
            showMessage('success', `Imported ${createdParams.length} parameters.`);
        } catch (e: any) {
            showMessage('error', `Import failed: ${e.message}`);
        }
    } else {
        showMessage('error', 'All parameters from source already exist.');
    }
    setImportSourceSampleId('');
  };
  
  const groupedTemplates = useMemo(() => {
    const groups: Record<string, ParameterTemplate[]> = {};
    templates.forEach(t => {
        const category = t.category || 'Manual';
        if (!groups[category]) groups[category] = [];
        groups[category].push(t);
    });
    return groups;
  }, [templates]);

  const getParamBgColor = (type: string) => {
    switch (type) {
      case 'production_input': return 'bg-green-50/70 border-green-200';
      case 'production_calculated': return 'bg-teal-50/70 border-teal-200';
      default: return 'bg-white border-gray-200';
    }
  };

  const getSampleLabel = (sample: SampleDefinition) => {
      const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
      const unit = subUnit ? units.find(u => u.id === subUnit.unit_id) : undefined;
      const plant = unit ? plants.find(p => p.id === unit.plant_id) : undefined;
      return `${sample.name} (${plant?.name} / ${unit?.name} / ${subUnit?.name})`;
  };

  return (
    <div className="h-full flex flex-col">
        {/* Toolbar */}
        <div className="flex-shrink-0 mb-6 space-y-4">
            {/* Filter Bar */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Plant</label>
                    <select 
                        className="w-full border p-2 rounded bg-white" 
                        value={selectedPlantIdFilter} 
                        onChange={handlePlantFilterChange}
                    >
                        {plants.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-xs font-bold text-gray-500 mb-1">Filter by Unit</label>
                    <select 
                        className="w-full border p-2 rounded bg-white" 
                        value={selectedUnitIdFilter} 
                        onChange={handleUnitFilterChange}
                        disabled={!selectedPlantIdFilter}
                    >
                        <option value="">-- All Units in Plant --</option>
                        {filteredUnits.map(u => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                        ))}
                    </select>
                </div>
            </div>
        
            {/* Selection & Actions */}
            <div className="flex gap-4 items-end">
                <div className="flex-1">
                    <label className="block text-xs font-bold text-gray-500 mb-1">Select Sample Definition</label>
                    <select 
                        className="w-full border p-2 rounded bg-white" 
                        value={selectedSampleId} 
                        onChange={e => setSelectedSampleId(e.target.value)}
                        disabled={!selectedPlantIdFilter}
                    >
                        <option value="">-- Select Sample --</option>
                        {filteredSamples.map(s => (
                            <option key={s.id} value={s.id}>
                                {getSampleLabel(s)}
                            </option>
                        ))}
                    </select>
                </div>
                {selectedSampleId && (
                    <div className="flex-[2] flex gap-4 p-3 bg-gray-50 rounded-lg border">
                        <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">Add from Library</label>
                        <div className="flex gap-2">
                                <select 
                                    className="flex-1 border p-2 rounded text-sm w-0 bg-white"
                                    value={selectedTemplateId}
                                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                                >
                                    <option value="">-- Select --</option>
                                    {TEMPLATE_CATEGORIES.map(cat => (
                                        <optgroup key={cat} label={cat}>
                                            {groupedTemplates[cat]?.map(t => (
                                                <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                                            ))}
                                        </optgroup>
                                    ))}
                                </select>
                                <button onClick={handleAssignFromLibrary} disabled={!selectedTemplateId} className="bg-cement-800 text-white px-3 py-2 rounded flex items-center gap-2 disabled:opacity-50 text-sm">
                                    <Plus size={14} /> Add
                                </button>
                        </div>
                        </div>
                        <div className="w-px bg-gray-200"></div>
                        <div className="flex-1">
                            <label className="block text-xs text-gray-500 mb-1">Copy All from Another</label>
                            <div className="flex gap-2">
                                <select className="flex-1 border p-2 rounded text-sm w-0 bg-white" value={importSourceSampleId} onChange={(e) => setImportSourceSampleId(e.target.value)}>
                                    <option value="">-- Select Source --</option>
                                    {samples.filter(s => s.id !== selectedSampleId).map(s => (
                                        <option key={s.id} value={s.id}>{getSampleLabel(s)}</option>
                                    ))}
                                </select>
                                <button onClick={handleImportParameters} disabled={!importSourceSampleId} className="bg-white border text-gray-700 px-3 py-2 rounded hover:bg-gray-100 flex items-center gap-2 text-sm disabled:opacity-50">
                                    <Import size={14} /> Import
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>

        {/* Parameter List */}
        <div className="flex-1 overflow-y-auto pr-2">
            {selectedSampleId ? (
                <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 text-xs font-bold text-gray-500 px-3 uppercase sticky top-0 bg-gray-50/80 py-2 backdrop-blur-sm z-10">
                        <div className="col-span-1">Order</div>
                        <div className="col-span-2">Name & Code</div>
                        <div className="col-span-1">Unit</div>
                        <div className="col-span-2">Type</div>
                        <div className="col-span-1">Card?</div>
                        <div className="col-span-4">Formula / MinMax</div>
                        <div className="text-right">Action</div>
                    </div>
                    {localParams.map(param => (
                        <div key={param.id} className={`grid grid-cols-12 gap-2 items-center p-2 rounded border ${getParamBgColor(param.parameter_type)}`}>
                            <div className="col-span-1"><input type="number" className="w-full border rounded p-1 text-center" value={param.order_index} onChange={(e) => handleParameterChange(param.id, { order_index: parseInt(e.target.value) })} onBlur={() => handleUpdateParameter(param.id, {order_index: param.order_index})} /></div>
                            <div className="col-span-2"><input className="w-full font-bold text-sm bg-transparent outline-none" value={param.name} onChange={(e) => handleParameterChange(param.id, { name: e.target.value })} onBlur={() => handleUpdateParameter(param.id, {name: param.name})} /><div className="text-[10px] text-gray-400 font-mono">{param.code}</div></div>
                            <div className="col-span-1"><input className="w-full border rounded p-1 text-center" value={param.unit} onChange={(e) => handleParameterChange(param.id, { unit: e.target.value })} onBlur={() => handleUpdateParameter(param.id, {unit: param.unit})}/></div>
                            <div className="col-span-2"><select value={param.parameter_type || 'quality'} onChange={(e) => { const newType = e.target.value as any; const updates = { parameter_type: newType, is_calculated: newType === 'production_calculated' }; handleParameterChange(param.id, updates); handleUpdateParameter(param.id, updates); }} className="w-full border rounded p-1 text-xs bg-white"><option value="quality">Quality</option><option value="production_input">Production Input</option><option value="production_calculated">Production Calc</option></select></div>
                            <div className="col-span-1 flex justify-center"><button onClick={() => { const newValue = !param.is_displayed_on_card; handleParameterChange(param.id, {is_displayed_on_card: newValue}); handleUpdateParameter(param.id, {is_displayed_on_card: newValue}); }} className={`p-1.5 rounded ${param.is_displayed_on_card ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-400'}`}><LayoutTemplate size={16} /></button></div>
                            <div className="col-span-4">{param.is_calculated ? (<div className="relative"><Calculator size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-blue-500" /><input className="w-full border border-blue-300 rounded p-1 pl-6 text-xs font-mono" value={param.formula || ''} placeholder="Formula..." onChange={(e) => handleParameterChange(param.id, { formula: e.target.value })} onBlur={() => handleUpdateParameter(param.id, {formula: param.formula})}/></div>) : (<div className="flex gap-1"><input className="w-1/2 border rounded p-1 text-xs" placeholder="Min" type="number" step="0.1" value={param.min_valid ?? ''} onChange={(e) => handleParameterChange(param.id, { min_valid: e.target.value ? parseFloat(e.target.value) : undefined })} onBlur={() => handleUpdateParameter(param.id, {min_valid: param.min_valid})} /><input className="w-1/2 border rounded p-1 text-xs" placeholder="Max" type="number" step="0.1" value={param.max_valid ?? ''} onChange={(e) => handleParameterChange(param.id, { max_valid: e.target.value ? parseFloat(e.target.value) : undefined })} onBlur={() => handleUpdateParameter(param.id, {max_valid: param.max_valid})} /></div>)}</div>
                            <div className="text-right"><button onClick={() => handleDeleteParameter(param.id)} className="text-gray-400 hover:text-red-500"><Trash2 size={16} /></button></div>
                        </div>
                    ))}
                    {localParams.length === 0 && <div className="p-8 text-center text-gray-400 border border-dashed rounded bg-gray-50">No parameters defined for this sample.</div>}
                </div>
            ) : <div className="text-center p-12 bg-gray-50 border border-dashed rounded text-gray-400">Select a Sample to configure its parameters.</div>}
        </div>
    </div>
  );
};