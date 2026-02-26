
import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Import, LayoutTemplate, Calculator, AlertCircle, Check, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { SampleDefinition, ProductionUnit, SubUnit, AnalysisParameter, ParameterTemplate, Plant } from '../../types';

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
                .sort((a, b) => a.order_index - b.order_index);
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

    const handleDeleteAllParameters = async () => {
        if (!selectedSampleId || localParams.length === 0) return;

        const sample = samples.find(s => s.id === selectedSampleId);
        if (!window.confirm(
            `Are you sure you want to delete ALL ${localParams.length} parameters from "${sample?.name}"? This cannot be undone.`
        )) return;

        const idsToDelete = localParams.map(p => p.id);

        // Optimistic UI delete
        setLocalParams([]);
        setParameters(prev => prev.filter(p => p.sample_definition_id !== selectedSampleId));

        try {
            await api.parameters.deleteBulk(idsToDelete);
            showMessage('success', `Deleted ${idsToDelete.length} parameters.`);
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

        // Determine type based on category
        let pType: 'quality' | 'production_input' | 'production_calculated' = 'quality';
        if (template.main_category === 'Production') {
            pType = template.is_calculated ? 'production_calculated' : 'production_input';
        }

        const newParamData: Partial<AnalysisParameter> = {
            sample_definition_id: selectedSampleId,
            name: template.name,
            code: template.code,
            unit: template.unit,
            is_calculated: template.is_calculated || template.category === 'Calculated',
            formula: template.formula,
            order_index: maxOrder + 1,
            parameter_type: pType,
            // ABAC: Copy category from template for analyst access control
            category: template.category,
        };

        try {
            const createdParam = await api.parameters.create(newParamData);
            setParameters(prev => [...prev, createdParam].sort((a, b) => a.order_index - b.order_index));
            showMessage('success', 'Parameter added.');
        } catch (e: any) {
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

    // Group Templates by Main Category for the Dropdown
    const groupedTemplates = useMemo(() => {
        const groups: Record<string, ParameterTemplate[]> = {};
        templates.forEach(t => {
            const main = t.main_category || 'Other';
            if (!groups[main]) groups[main] = [];
            groups[main].push(t);
        });
        return groups;
    }, [templates]);

    const sortedMainCategories = useMemo(() => Object.keys(groupedTemplates).sort(), [groupedTemplates]);

    const getParamBgColor = (type: string) => {
        switch (type) {
            case 'production_input': return 'bg-emerald-50/50 border-emerald-100 hover:border-emerald-200';
            case 'production_calculated': return 'bg-cyan-50/50 border-cyan-100 hover:border-cyan-200';
            default: return 'bg-white border-gray-100 hover:border-blue-200';
        }
    };

    const getSampleLabel = (sample: SampleDefinition) => {
        const subUnit = subUnits.find(su => su.id === sample.sub_unit_id);
        const unit = subUnit ? units.find(u => u.id === subUnit.unit_id) : undefined;
        return `${sample.name} (${unit?.name || 'Unknown Unit'})`;
    };

    return (
        <div className="h-full flex flex-col bg-slate-50/50 dark:bg-slate-950/20 transition-colors">
            {/* Compact Header */}
            <div className="bg-white dark:bg-slate-900/80 border-b border-gray-200 dark:border-slate-800 px-4 py-3 shadow-sm z-10 transition-colors">
                <div className="flex flex-col gap-3">
                    {/* Row 1: Filters & Sample Selection */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                        {/* Plant */}
                        <div className="md:col-span-2">
                            <label className="block text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1 transition-colors">Plant</label>
                            <select
                                className="w-full border border-gray-200 dark:border-slate-700 px-2 py-1.5 rounded-lg bg-gray-50/50 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:border-blue-500 outline-none transition-all"
                                value={selectedPlantIdFilter}
                                onChange={handlePlantFilterChange}
                            >
                                {plants.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        {/* Unit */}
                        <div className="md:col-span-2">
                            <label className="block text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1 transition-colors">Unit</label>
                            <select
                                className="w-full border border-gray-200 dark:border-slate-700 px-2 py-1.5 rounded-lg bg-gray-50/50 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:border-blue-500 outline-none transition-all disabled:opacity-30 transition-all"
                                value={selectedUnitIdFilter}
                                onChange={handleUnitFilterChange}
                                disabled={!selectedPlantIdFilter}
                            >
                                <option value="">All Units</option>
                                {filteredUnits.map(u => (
                                    <option key={u.id} value={u.id}>{u.name}</option>
                                ))}
                            </select>
                        </div>
                        {/* Sample Definition - Takes larger space */}
                        <div className="md:col-span-8">
                            <label className="block text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-1 transition-colors">Sample Definition</label>
                            <select
                                className="w-full border border-gray-200 dark:border-slate-700 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 text-sm font-bold text-slate-700 dark:text-slate-100 focus:border-blue-500 outline-none transition-all disabled:opacity-30"
                                value={selectedSampleId}
                                onChange={e => setSelectedSampleId(e.target.value)}
                                disabled={!selectedPlantIdFilter}
                            >
                                <option value="">-- Select Sample to Configure --</option>
                                {[...filteredSamples]
                                    .sort((a, b) => getSampleLabel(a).localeCompare(getSampleLabel(b)))
                                    .map(s => (
                                        <option key={s.id} value={s.id}>
                                            {getSampleLabel(s)}
                                        </option>
                                    ))}
                            </select>
                        </div>
                    </div>

                    {/* Row 2: Actions & Tools (Conditional) */}
                    {selectedSampleId && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-gray-100 dark:border-slate-800 transition-colors">
                            {/* Add From Library */}
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase whitespace-nowrap hidden lg:block transition-colors">Add New:</span>
                                <div className="flex-1 flex gap-2">
                                    <div className="relative flex-1">
                                        <select
                                            className="w-full border border-gray-200 dark:border-slate-700 pl-2 pr-6 py-1.5 rounded-lg text-xs bg-gray-50 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 text-slate-700 dark:text-slate-200 outline-none appearance-none transition-all"
                                            value={selectedTemplateId}
                                            onChange={(e) => setSelectedTemplateId(e.target.value)}
                                        >
                                            <option value="">Select Template...</option>
                                            {sortedMainCategories.map(main => (
                                                <optgroup key={main} label={main}>
                                                    {groupedTemplates[main].sort((a, b) => a.name.localeCompare(b.name)).map(t => (
                                                        <option key={t.id} value={t.id}>
                                                            {t.category !== 'Manual' ? `[${t.category}] ` : ''}{t.name} ({t.code})
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            ))}
                                        </select>
                                        <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400 dark:text-slate-600">
                                            <ArrowRight size={12} className="rotate-90" />
                                        </div>
                                    </div>
                                    <button
                                        onClick={handleAssignFromLibrary}
                                        disabled={!selectedTemplateId}
                                        className="bg-cement-800 dark:bg-cement-700 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-cement-900 dark:hover:bg-cement-600 transition-all text-xs font-semibold shadow-sm"
                                    >
                                        <Plus size={14} /> Add
                                    </button>
                                </div>
                            </div>

                            {/* Import / Copy */}
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase whitespace-nowrap hidden lg:block transition-colors">Copy From:</span>
                                <div className="flex-1 flex gap-2">
                                    <div className="relative flex-1">
                                        <select
                                            className="w-full border border-gray-200 dark:border-slate-700 pl-2 pr-6 py-1.5 rounded-lg text-xs bg-gray-50 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 text-slate-700 dark:text-slate-200 outline-none appearance-none transition-all"
                                            value={importSourceSampleId}
                                            onChange={(e) => setImportSourceSampleId(e.target.value)}
                                        >
                                            <option value="">Select Source Sample...</option>
                                            {samples
                                                .filter(s => s.id !== selectedSampleId)
                                                .sort((a, b) => getSampleLabel(a).localeCompare(getSampleLabel(b)))
                                                .map(s => (
                                                    <option key={s.id} value={s.id}>{getSampleLabel(s)}</option>
                                                ))}
                                        </select>
                                        <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400 dark:text-slate-600">
                                            <ArrowRight size={12} className="rotate-90" />
                                        </div>
                                    </div>
                                    <button
                                        onClick={handleImportParameters}
                                        disabled={!importSourceSampleId}
                                        className="bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 flex items-center gap-1.5 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
                                    >
                                        <Import size={14} /> Import
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Content Area */}
            {selectedSampleId ? (
                <div className="flex-1 flex flex-col min-h-0 px-4 pb-4 pt-4 transition-colors">
                    {/* Parameters Table */}
                    <div className="flex-1 bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden flex flex-col transition-colors">
                        <div className="grid grid-cols-12 gap-3 bg-gray-50 dark:bg-slate-800/50 border-b border-gray-200 dark:border-slate-800 px-4 py-2.5 text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider transition-colors">
                            <div className="col-span-1 text-center">Order</div>
                            <div className="col-span-1 text-center" title="Order for SpreadsheetView">View</div>
                            <div className="col-span-2">Name & Code</div>
                            <div className="col-span-1 text-center">Unit</div>
                            <div className="col-span-2">Type</div>
                            <div className="col-span-1 text-center">Card?</div>
                            <div className="col-span-3">Formula / MinMax</div>
                            <div className="col-span-1 text-right">Action</div>
                        </div>

                        <div className="overflow-y-auto flex-1 p-0 space-y-0">
                            {localParams.map((param, idx) => (
                                <div key={param.id} className={`grid grid-cols-12 gap-3 items-center px-4 py-2 border-b border-gray-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/30 dark:bg-slate-800/20'}`}>
                                    <div className="col-span-1">
                                        <input
                                            type="number"
                                            className="w-full border border-gray-200 dark:border-slate-700 rounded p-1 text-center bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none text-xs font-mono text-slate-700 dark:text-slate-200 transition-colors"
                                            value={param.order_index}
                                            onChange={(e) => handleParameterChange(param.id, { order_index: parseInt(e.target.value) })}
                                            onBlur={() => handleUpdateParameter(param.id, { order_index: param.order_index })}
                                        />
                                    </div>
                                    <div className="col-span-1">
                                        <div className="flex items-center gap-1">
                                            <input
                                                type="number"
                                                className="w-10 border border-blue-200 dark:border-blue-800/50 rounded p-1 text-center bg-blue-50/50 dark:bg-blue-900/20 focus:bg-white dark:focus:bg-blue-900/40 focus:ring-2 focus:ring-blue-500/20 outline-none text-xs font-mono text-blue-700 dark:text-blue-300 transition-colors"
                                                value={param.spreadsheetview_order ?? ''}
                                                placeholder="-"
                                                title="SpreadsheetView column order"
                                                onChange={(e) => handleParameterChange(param.id, { spreadsheetview_order: e.target.value ? parseInt(e.target.value) : undefined })}
                                                onBlur={() => handleUpdateParameter(param.id, { spreadsheetview_order: param.spreadsheetview_order })}
                                            />
                                            <button
                                                onClick={() => {
                                                    const newValue = param.is_visible_in_spreadsheet === false ? true : false;
                                                    handleParameterChange(param.id, { is_visible_in_spreadsheet: newValue });
                                                    handleUpdateParameter(param.id, { is_visible_in_spreadsheet: newValue });
                                                }}
                                                className={`p-1 rounded transition-colors ${param.is_visible_in_spreadsheet !== false
                                                    ? 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30'
                                                    : 'text-gray-300 dark:text-slate-600 hover:bg-gray-100 dark:hover:bg-slate-800'
                                                    }`}
                                                title={param.is_visible_in_spreadsheet !== false ? "Visible in SpreadsheetView (click to hide)" : "Hidden in SpreadsheetView (click to show)"}
                                            >
                                                {param.is_visible_in_spreadsheet !== false ? <Eye size={14} /> : <EyeOff size={14} />}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="col-span-2">
                                        <div className="flex flex-col">
                                            <input
                                                className="w-full font-bold text-sm bg-transparent outline-none focus:bg-white dark:focus:bg-slate-800 rounded px-1 -ml-1 text-slate-700 dark:text-slate-100 transition-colors"
                                                value={param.name}
                                                onChange={(e) => handleParameterChange(param.id, { name: e.target.value })}
                                                onBlur={() => handleUpdateParameter(param.id, { name: param.name })}
                                            />
                                            <div className="text-[10px] text-gray-400 dark:text-slate-500 font-mono flex items-center gap-1 transition-colors">
                                                <span className="px-1">{param.code}</span>
                                                <div className={`w-1.5 h-1.5 rounded-full ${param.parameter_type === 'production_input' ? 'bg-emerald-400 dark:bg-emerald-500' : param.parameter_type === 'production_calculated' ? 'bg-cyan-400 dark:bg-cyan-500' : 'bg-blue-400 dark:bg-blue-500'}`}></div>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="col-span-1">
                                        <input
                                            className="w-full border border-gray-200 dark:border-slate-700 rounded p-1 text-center bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none text-xs text-slate-700 dark:text-slate-200 transition-colors"
                                            value={param.unit}
                                            onChange={(e) => handleParameterChange(param.id, { unit: e.target.value })}
                                            onBlur={() => handleUpdateParameter(param.id, { unit: param.unit })}
                                        />
                                    </div>
                                    <div className="col-span-2">
                                        <select
                                            value={param.parameter_type || 'quality'}
                                            onChange={(e) => {
                                                const newType = e.target.value as any;
                                                const updates = { parameter_type: newType, is_calculated: newType === 'production_calculated' };
                                                handleParameterChange(param.id, updates);
                                                handleUpdateParameter(param.id, updates);
                                            }}
                                            className="w-full border border-gray-200 dark:border-slate-700 rounded p-1 text-[11px] bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none font-medium text-slate-600 dark:text-slate-300 transition-colors"
                                        >
                                            <option value="quality" className="dark:bg-slate-900">Quality</option>
                                            <option value="production_input" className="dark:bg-slate-900">Input</option>
                                            <option value="production_calculated" className="dark:bg-slate-900">Calc</option>
                                        </select>
                                    </div>
                                    <div className="col-span-1 flex justify-center">
                                        <button
                                            onClick={() => { const newValue = !param.is_displayed_on_card; handleParameterChange(param.id, { is_displayed_on_card: newValue }); handleUpdateParameter(param.id, { is_displayed_on_card: newValue }); }}
                                            className={`p-1.5 rounded-md transition-colors ${param.is_displayed_on_card ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400' : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500 hover:bg-gray-200 dark:hover:bg-slate-700'}`}
                                            title="Show on Dashboard Card"
                                        >
                                            <LayoutTemplate size={14} />
                                        </button>
                                    </div>
                                    <div className="col-span-3">
                                        <div className="flex flex-col gap-1.5">
                                            {param.is_calculated && (
                                                <div className="relative group w-full transition-all">
                                                    <Calculator size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-500 dark:text-blue-400" />
                                                    <input
                                                        className="w-full border border-blue-200 dark:border-blue-800/50 rounded p-1 pl-7 text-[11px] font-mono bg-blue-50/50 dark:bg-blue-900/20 focus:bg-white dark:focus:bg-blue-900/40 focus:ring-2 focus:ring-blue-500/20 outline-none text-slate-600 dark:text-blue-200 truncate group-hover:bg-white dark:group-hover:bg-blue-900/40 transition-colors"
                                                        value={param.formula || ''}
                                                        placeholder="Formula..."
                                                        onChange={(e) => handleParameterChange(param.id, { formula: e.target.value })}
                                                        onBlur={() => handleUpdateParameter(param.id, { formula: param.formula })}
                                                        title={param.formula}
                                                    />
                                                </div>
                                            )}
                                            <div className="flex gap-2">
                                                <input
                                                    className="w-1/2 border border-gray-200 dark:border-slate-700 rounded p-1 text-[11px] bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none text-slate-700 dark:text-slate-200 transition-colors"
                                                    placeholder="Min"
                                                    type="number"
                                                    step="0.01"
                                                    value={param.min_valid ?? ''}
                                                    onChange={(e) => handleParameterChange(param.id, { min_valid: e.target.value ? parseFloat(e.target.value) : undefined })}
                                                    onBlur={() => handleUpdateParameter(param.id, { min_valid: param.min_valid })}
                                                />
                                                <input
                                                    className="w-1/2 border border-gray-200 dark:border-slate-700 rounded p-1 text-[11px] bg-transparent focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none text-slate-700 dark:text-slate-200 transition-colors"
                                                    placeholder="Max"
                                                    type="number"
                                                    step="0.01"
                                                    value={param.max_valid ?? ''}
                                                    onChange={(e) => handleParameterChange(param.id, { max_valid: e.target.value ? parseFloat(e.target.value) : undefined })}
                                                    onBlur={() => handleUpdateParameter(param.id, { max_valid: param.max_valid })}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="col-span-1 text-right">
                                        <button
                                            onClick={() => handleDeleteParameter(param.id)}
                                            className="p-1.5 text-gray-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}

                            {localParams.length === 0 && (
                                <div className="flex flex-col items-center justify-center py-16 text-gray-400 dark:text-slate-600 transition-colors">
                                    <AlertCircle size={32} className="mb-2 opacity-50" />
                                    <p className="text-sm font-medium">No parameters defined for this sample.</p>
                                    <p className="text-xs mt-1">Add from library or copy from another sample.</p>
                                </div>
                            )}
                        </div>
                        {localParams.length > 0 && (
                            <div className="px-4 py-2 border-t border-gray-200 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/50 flex justify-end transition-colors">
                                <button
                                    onClick={handleDeleteAllParameters}
                                    className="text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/30 px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors"
                                >
                                    <Trash2 size={14} />
                                    Delete All ({localParams.length})
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 dark:text-slate-600 transition-colors">
                    <LayoutTemplate size={48} className="mb-4 opacity-20" />
                    <p className="font-medium text-slate-500 dark:text-slate-400">No Sample Selected</p>
                    <p className="text-sm mt-1 text-slate-400 dark:text-slate-500">Please select a Plant, Unit, and Sample Definition above to configure parameters.</p>
                </div>
            )}
        </div>
    );
};
