import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Save, ClipboardList, ChevronUp, ChevronDown, ChevronRight, Check, Settings, X, Pencil } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { Plant, SampleDefinition, AnalysisParameter, HourlyReportTemplate, HourlyReportItem } from '../../types';

interface HourlyReportConfigProps {
    plants: Plant[];
    samples: SampleDefinition[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

export const HourlyReportConfig: React.FC<HourlyReportConfigProps> = ({
    plants,
    samples,
    onRefresh,
    showMessage
}) => {
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [templates, setTemplates] = useState<HourlyReportTemplate[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<HourlyReportTemplate | null>(null);
    const [templateItems, setTemplateItems] = useState<HourlyReportItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [isParamModalOpen, setIsParamModalOpen] = useState(false);
    const [isSetpointModalOpen, setIsSetpointModalOpen] = useState(false);
    const [isStddevModalOpen, setIsStddevModalOpen] = useState(false);
    const [currentEditingItemIndex, setCurrentEditingItemIndex] = useState<number | null>(null);
    const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

    // Initialize selected plant
    useEffect(() => {
        if (plants.length > 0 && !selectedPlantId) {
            setSelectedPlantId(plants[0].id);
        }
    }, [plants, selectedPlantId]);

    // Fetch templates when plant changes
    useEffect(() => {
        if (selectedPlantId) {
            fetchTemplates();
        }
    }, [selectedPlantId]);

    // Fetch Parameters (all) to filter client side or fetch on demand
    useEffect(() => {
        api.parameters.getAll().then(setParameters);
    }, []);

    const fetchTemplates = async () => {
        try {
            setLoading(true);
            const data = await api.reports.getTemplates(selectedPlantId);
            setTemplates(data || []);
            // Reset selection if current selection not in new list
            if (selectedTemplate && !data.find(t => t.id === selectedTemplate.id)) {
                setSelectedTemplate(null);
                setTemplateItems([]);
            }
        } catch (error) {
            console.error(error);
            showMessage('error', 'Failed to load templates');
        } finally {
            setLoading(false);
        }
    };

    const handleCreateTemplate = async () => {
        const name = prompt("Enter template name:");
        if (!name) return;

        try {
            setLoading(true);
            const newTemplate = await api.reports.createTemplate({
                name,
                plant_id: selectedPlantId,
                is_active: true
            });
            setTemplates([...templates, newTemplate]);
            handleSelectTemplate(newTemplate);
            showMessage('success', 'Template created');
        } catch (error) {
            console.error(error);
            showMessage('error', 'Failed to create template');
        } finally {
            setLoading(false);
        }
    };

    const handleSelectTemplate = async (template: HourlyReportTemplate) => {
        setSelectedTemplate(template);
        try {
            setLoading(true);
            const items = await api.reports.getItems(template.id);
            setTemplateItems(items || []);
        } catch (error) {
            console.error(error);
            showMessage('error', 'Failed to load template items');
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteTemplate = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!confirm("Are you sure?")) return;
        try {
            await api.reports.deleteTemplate(id);
            setTemplates(templates.filter(t => t.id !== id));
            if (selectedTemplate?.id === id) {
                setSelectedTemplate(null);
                setTemplateItems([]);
            }
            showMessage('success', 'Template deleted');
        } catch (error) {
            showMessage('error', 'Failed to delete template');
        }
    };

    const handleRenameTemplate = async (id: string, currentName: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const newName = prompt("Enter new template name:", currentName);
        if (!newName || newName === currentName) return;

        try {
            setLoading(true);
            await api.reports.updateTemplate(id, { name: newName });
            setTemplates(templates.map(t => t.id === id ? { ...t, name: newName } : t));
            if (selectedTemplate?.id === id) {
                setSelectedTemplate({ ...selectedTemplate, name: newName });
            }
            showMessage('success', 'Template renamed');
        } catch (error) {
            console.error(error);
            showMessage('error', 'Failed to rename template');
        } finally {
            setLoading(false);
        }
    };

    // --- ITEM MANAGEMENT ---

    const handleAddItem = () => {
        if (!selectedTemplate) return;

        // Default to first available sample for this plant if possible, or just empty
        // But we need a valid sample_id eventually. 
        // Let's just add a placeholder and let user select sample.
        const newItem: HourlyReportItem = {
            id: `temp-${Date.now()}`, // Temp ID
            template_id: selectedTemplate.id,
            sample_id: samples[0]?.id || '',
            display_name: 'New Item',
            order_index: templateItems.length + 1,
            parameters: [],
            show_estimasi_indeks: false
        };
        setTemplateItems([...templateItems, newItem]);
    };

    const handleUpdateItem = (index: number, updates: Partial<HourlyReportItem>) => {
        const newItems = [...templateItems];
        newItems[index] = { ...newItems[index], ...updates };

        // Auto-update display name if sample changes and display_name was default? 
        // Maybe better to leave it manual or auto-set on first selection.
        if (updates.sample_id) {
            const sample = samples.find(s => s.id === updates.sample_id);
            if (sample) {
                // You might want to auto-set display name to sample name if it looks like "New Item"
                if (newItems[index].display_name === 'New Item') {
                    newItems[index].display_name = sample.name;
                }
            }
        }
        setTemplateItems(newItems);
    };

    const handleRemoveItem = (index: number) => {
        const newItems = templateItems.filter((_, i) => i !== index);
        setTemplateItems(newItems);
    };

    const handleMoveItem = (index: number, direction: 'up' | 'down') => {
        if (direction === 'up' && index === 0) return;
        if (direction === 'down' && index === templateItems.length - 1) return;

        const newItems = [...templateItems];
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        [newItems[index], newItems[targetIndex]] = [newItems[targetIndex], newItems[index]];
        setTemplateItems(newItems);
    };

    const handleSaveConfig = async () => {
        if (!selectedTemplate) return;

        try {
            setLoading(true);
            // Clean up items before saving (remove temp IDs, fix order index)
            const cleanItems = templateItems.map((item, idx) => ({
                template_id: item.template_id,
                sample_id: item.sample_id,
                display_name: item.display_name,
                section_header: item.section_header || null,

                order_index: idx + 1,
                parameters: item.parameters, // string[]
                parameter_labels: item.parameter_labels,
                show_estimasi_indeks: item.show_estimasi_indeks,
                // Setpoint fields
                show_setpoint: item.show_setpoint || false,
                setpoint_parameters: item.setpoint_parameters || [],
                setpoint_labels: item.setpoint_labels || null,
                // Stddev fields
                show_stddev: item.show_stddev || false,
                stddev_parameters: item.stddev_parameters || [],
                stddev_labels: item.stddev_labels || null
            }));

            await api.reports.saveTemplateItems(selectedTemplate.id, cleanItems);
            // Reload items to get real IDs
            await handleSelectTemplate(selectedTemplate);
            showMessage('success', 'Configuration saved');
        } catch (error) {
            console.error(error);
            showMessage('error', 'Failed to save configuration');
        } finally {
            setLoading(false);
        }
    };

    // --- PARAMETER SELECTION MODAL ---
    const openParamModal = (index: number) => {
        setCurrentEditingItemIndex(index);
        setIsParamModalOpen(true);
    };

    const toggleParameter = (code: string) => {
        if (currentEditingItemIndex === null) return;

        const item = templateItems[currentEditingItemIndex];
        const currentParams = item.parameters || [];
        let newParams;

        if (currentParams.includes(code)) {
            // Remove parameter
            newParams = currentParams.filter(c => c !== code);
        } else {
            // Add parameter at the end - preserve user's selection order
            newParams = [...currentParams, code];
        }

        handleUpdateItem(currentEditingItemIndex, { parameters: newParams });
    };

    // Move parameter order in the list
    const moveParameterOrder = (paramCode: string, direction: 'up' | 'down') => {
        if (currentEditingItemIndex === null) return;

        const item = templateItems[currentEditingItemIndex];
        const currentParams = [...(item.parameters || [])];
        const currentIndex = currentParams.indexOf(paramCode);

        if (currentIndex === -1) return;
        if (direction === 'up' && currentIndex === 0) return;
        if (direction === 'down' && currentIndex === currentParams.length - 1) return;

        const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
        [currentParams[currentIndex], currentParams[targetIndex]] = [currentParams[targetIndex], currentParams[currentIndex]];

        handleUpdateItem(currentEditingItemIndex, { parameters: currentParams });
    };

    // --- SETPOINT PARAMETER SELECTION ---
    const openSetpointModal = (index: number) => {
        setCurrentEditingItemIndex(index);
        setIsSetpointModalOpen(true);
    };

    const toggleSetpointParameter = (code: string) => {
        if (currentEditingItemIndex === null) return;

        const item = templateItems[currentEditingItemIndex];
        const currentParams = item.setpoint_parameters || [];
        let newParams;

        if (currentParams.includes(code)) {
            newParams = currentParams.filter(c => c !== code);
        } else {
            // Add at the end - preserve user's selection order
            newParams = [...currentParams, code];
        }

        handleUpdateItem(currentEditingItemIndex, { setpoint_parameters: newParams });
    };

    // --- STDDEV PARAMETER SELECTION ---
    const openStddevModal = (index: number) => {
        setCurrentEditingItemIndex(index);
        setIsStddevModalOpen(true);
    };

    const toggleStddevParameter = (code: string) => {
        if (currentEditingItemIndex === null) return;

        const item = templateItems[currentEditingItemIndex];
        const currentParams = item.stddev_parameters || [];
        let newParams;

        if (currentParams.includes(code)) {
            newParams = currentParams.filter(c => c !== code);
        } else {
            newParams = [...currentParams, code];
        }

        handleUpdateItem(currentEditingItemIndex, { stddev_parameters: newParams });
    };

    // Toggle category collapse state
    const toggleCategoryCollapse = (category: string) => {
        setCollapsedCategories(prev => ({
            ...prev,
            [category]: !prev[category]
        }));
    };

    // ALL parameters for the sample (grouped by category in the modal)
    const currentItemSampleParams = currentEditingItemIndex !== null && templateItems[currentEditingItemIndex]
        ? parameters.filter(p => p.sample_definition_id === templateItems[currentEditingItemIndex].sample_id).sort((a, b) => a.order_index - b.order_index)
        : [];

    // Group parameters by category
    const groupedParams = currentItemSampleParams.reduce<Record<string, typeof currentItemSampleParams>>((acc, param) => {
        const category = param.category || 'Other';
        if (!acc[category]) {
            acc[category] = [];
        }
        acc[category].push(param);
        return acc;
    }, {});

    // Order categories: XRF, Manual, Calculated, Production, Other
    const categoryOrder = ['XRF', 'Manual', 'Calculated', 'Production', 'Other'];
    const sortedCategories = Object.keys(groupedParams).sort((a, b) => {
        const idxA = categoryOrder.indexOf(a);
        const idxB = categoryOrder.indexOf(b);
        return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
    });

    // Production parameters (setpoint)
    const currentItemProductionParams = currentEditingItemIndex !== null && templateItems[currentEditingItemIndex]
        ? parameters.filter(p => p.sample_definition_id === templateItems[currentEditingItemIndex].sample_id && p.parameter_type === 'production_input').sort((a, b) => a.order_index - b.order_index)
        : [];

    // Helper to check if sample is cement category
    const isCementSample = (sampleId: string) => {
        const sample = samples.find(s => s.id === sampleId);
        return sample?.category?.toLowerCase() === 'cement';
    };

    return (
        <div className="flex h-full gap-6 transition-colors">
            {/* Templates List */}
            <div className="w-1/4 bg-slate-50 dark:bg-slate-900/50 border dark:border-slate-800 rounded-lg p-4 flex flex-col gap-4 transition-colors">
                <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-700 dark:text-slate-200 transition-colors">Templates</h3>
                    <button onClick={handleCreateTemplate} className="p-1.5 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded hover:bg-blue-200 dark:hover:bg-blue-900/60 transition-colors">
                        <Plus size={16} />
                    </button>
                </div>

                <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs text-gray-500 dark:text-slate-400 transition-colors">Plant:</span>
                    <select
                        value={selectedPlantId}
                        onChange={(e) => setSelectedPlantId(e.target.value)}
                        className="text-xs border dark:border-slate-700 rounded p-1 flex-1 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 transition-colors outline-none focus:ring-1 focus:ring-blue-500"
                    >
                        {plants.map(p => <option key={p.id} value={p.id} className="dark:bg-slate-900">{p.name}</option>)}
                    </select>
                </div>

                <div className="flex-1 overflow-y-auto flex flex-col gap-2">
                    {templates.map(t => (
                        <div
                            key={t.id}
                            onClick={() => handleSelectTemplate(t)}
                            className={`p-3 rounded border cursor-pointer flex justify-between items-center group transition-all ${selectedTemplate?.id === t.id ? 'bg-white dark:bg-slate-800 border-blue-500 dark:border-blue-400 shadow-md' : 'bg-white dark:bg-slate-800/20 border-gray-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/50'}`}
                        >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                <ClipboardList size={16} className="text-gray-400 dark:text-slate-500 flex-shrink-0" />
                                <span className="font-medium text-sm text-gray-700 dark:text-slate-200 truncate transition-colors">{t.name}</span>
                            </div>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                <button
                                    onClick={(e) => handleRenameTemplate(t.id, t.name, e)}
                                    className="text-gray-300 hover:text-blue-500 dark:text-slate-600 dark:hover:text-blue-400 p-1 transition-colors"
                                    title="Rename"
                                >
                                    <Pencil size={12} />
                                </button>
                                <button
                                    onClick={(e) => handleDeleteTemplate(t.id, e)}
                                    className="text-gray-300 hover:text-red-500 dark:text-slate-600 dark:hover:text-red-400 p-1 transition-colors"
                                    title="Delete"
                                >
                                    <Trash2 size={12} />
                                </button>
                            </div>
                        </div>
                    ))}
                    {templates.length === 0 && !loading && (
                        <div className="text-center text-gray-400 dark:text-slate-500 text-sm py-4 italic transition-colors">No templates found.</div>
                    )}
                </div>
            </div>

            {/* Template Editor */}
            <div className="flex-1 bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-lg p-6 flex flex-col overflow-hidden transition-colors">
                {selectedTemplate ? (
                    <>
                        <div className="flex items-center justify-between mb-6 pb-4 border-b dark:border-slate-800 transition-colors">
                            <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100 transition-colors">{selectedTemplate.name}</h2>
                            <div className="flex gap-2">
                                <button
                                    onClick={handleSaveConfig}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-lg hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors shadow-sm"
                                    disabled={loading}
                                >
                                    <Save size={16} /> Save Changes
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto pr-2">
                            <div className="flex flex-col gap-4">
                                {templateItems.map((item, idx) => (
                                    <div key={item.id || idx} className="bg-gray-50 dark:bg-slate-800/50 border border-gray-200 dark:border-slate-800 rounded-lg p-4 transition-all hover:shadow-md">

                                        {/* Header / Section - Optional */}
                                        <div className="mb-3 flex items-center gap-4">
                                            <div className="flex flex-col gap-1 w-1/4">
                                                <label className="text-[10px] uppercase font-bold text-gray-400 dark:text-slate-500 transition-colors">Section Header (Optional)</label>
                                                <input
                                                    type="text"
                                                    value={item.section_header || ''}
                                                    onChange={(e) => handleUpdateItem(idx, { section_header: e.target.value })}
                                                    placeholder="e.g. Clinker"
                                                    className="text-xs border border-gray-300 dark:border-slate-700 rounded p-1.5 bg-white dark:bg-slate-800 focus:border-blue-500 dark:focus:border-blue-400 outline-none font-bold text-blue-800 dark:text-blue-400 transition-colors"
                                                />
                                            </div>

                                            <div className="flex-1 border-t border-dashed border-gray-300 dark:border-slate-700 mt-4 transition-colors"></div>

                                            {/* Ordering Controls */}
                                            <div className="flex items-center gap-1 transition-colors">
                                                <button onClick={() => handleMoveItem(idx, 'up')} disabled={idx === 0} className="p-1 hover:bg-gray-200 dark:hover:bg-slate-700 rounded disabled:opacity-30 dark:text-slate-400"><ChevronUp size={14} /></button>
                                                <button onClick={() => handleMoveItem(idx, 'down')} disabled={idx === templateItems.length - 1} className="p-1 hover:bg-gray-200 dark:hover:bg-slate-700 rounded disabled:opacity-30 dark:text-slate-400"><ChevronDown size={14} /></button>
                                                <button onClick={() => handleRemoveItem(idx)} className="p-1 hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 dark:text-red-400 rounded ml-2 transition-colors"><X size={14} /></button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-12 gap-4 items-end">
                                            {/* Sample Selection */}
                                            <div className="col-span-3">
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Source Sample</label>
                                                <select
                                                    value={item.sample_id}
                                                    onChange={(e) => handleUpdateItem(idx, { sample_id: e.target.value, parameters: [] })} // Reset params on sample change
                                                    className="w-full text-xs border border-gray-300 dark:border-slate-700 rounded p-1.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:border-blue-500 dark:focus:border-blue-400 outline-none transition-colors"
                                                >
                                                    <option value="" disabled className="dark:bg-slate-900">Select Sample...</option>
                                                    {samples.filter(s => {
                                                        // Filter by plant implicitly via sub_units -> units -> plant
                                                        // Since we don't have direct link in sample, we rely on user correct selection or filter "samples" prop passed from parent
                                                        // Assuming samples passed in props are already filtered or all available.
                                                        return true;
                                                    }).map(s => (
                                                        <option key={s.id} value={s.id} className="dark:bg-slate-900">{s.name}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            {/* Display Name */}
                                            <div className="col-span-2">
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Display Name</label>
                                                <input
                                                    type="text"
                                                    value={item.display_name}
                                                    onChange={(e) => handleUpdateItem(idx, { display_name: e.target.value })}
                                                    placeholder="e.g. CL 4"
                                                    className="w-full text-xs border border-gray-300 dark:border-slate-700 rounded p-1.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:border-blue-500 dark:focus:border-blue-400 outline-none transition-colors"
                                                />
                                            </div>

                                            {/* Parameters Trigger */}
                                            <div className="col-span-3">
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Parameters</label>
                                                <button
                                                    onClick={() => openParamModal(idx)}
                                                    className="w-full text-left text-xs bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded p-1.5 flex justify-between items-center hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors"
                                                >
                                                    <span className="truncate dark:text-slate-200">
                                                        {item.parameters?.length ? `${item.parameters.length} selected` : 'Select...'}
                                                    </span>
                                                    <Settings size={12} className="text-gray-400 dark:text-slate-500" />
                                                </button>
                                            </div>

                                            {/* Manual Labels */}
                                            <div className="col-span-2">
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 dark:text-slate-500 mb-1 transition-colors">Header Labels</label>
                                                <input
                                                    type="text"
                                                    value={item.parameter_labels || ''}
                                                    onChange={(e) => handleUpdateItem(idx, { parameter_labels: e.target.value })}
                                                    placeholder="e.g. LSF | SM | AM"
                                                    className="w-full text-xs border border-gray-300 dark:border-slate-700 rounded p-1.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 focus:border-blue-500 dark:focus:border-blue-400 outline-none transition-colors"
                                                />
                                                <p className="text-[9px] text-gray-400 dark:text-slate-500 mt-0.5 transition-colors">Overrides auto-generated</p>
                                            </div>

                                            {/* Options */}
                                            <div className="col-span-2 flex items-center mb-1">
                                                <label className="flex items-center gap-2 cursor-pointer transition-colors group">
                                                    <input
                                                        type="checkbox"
                                                        checked={item.show_estimasi_indeks}
                                                        onChange={(e) => handleUpdateItem(idx, { show_estimasi_indeks: e.target.checked })}
                                                        className="rounded text-blue-600 dark:text-blue-500 focus:ring-blue-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 transition-colors"
                                                    />
                                                    <span className="text-xs text-gray-600 dark:text-slate-300 group-hover:text-blue-500 dark:group-hover:text-blue-400 transition-colors">Show Est. Index</span>
                                                </label>
                                            </div>
                                        </div>

                                        {/* Preview of selected params with reorder controls */}
                                        {item.parameters && item.parameters.length > 0 && (
                                            <div className="mt-3 p-2 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors">
                                                <div className="flex items-center justify-between mb-2">
                                                    <span className="text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 transition-colors">Parameter Order (drag to reorder)</span>
                                                    <span className="text-[10px] text-slate-400 dark:text-slate-500 transition-colors">{item.parameters.length} params</span>
                                                </div>
                                                <div className="flex flex-wrap gap-1">
                                                    {item.parameters.map((code, paramIdx) => (
                                                        <div key={code} className="flex items-center gap-0.5 bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-900 rounded group hover:border-blue-400 dark:hover:border-blue-700 transition-colors">
                                                            <span className="text-[9px] px-1 text-blue-400 dark:text-blue-500 font-mono transition-colors">{paramIdx + 1}</span>
                                                            <span className="text-[10px] px-1 py-0.5 text-blue-700 dark:text-blue-300 font-medium transition-colors">{code}</span>
                                                            <div className="flex flex-col border-l border-blue-100 dark:border-blue-900 transition-colors">
                                                                <button
                                                                    onClick={() => {
                                                                        // Reorder within main template items
                                                                        const params = [...item.parameters];
                                                                        if (paramIdx > 0) {
                                                                            [params[paramIdx], params[paramIdx - 1]] = [params[paramIdx - 1], params[paramIdx]];
                                                                            handleUpdateItem(idx, { parameters: params });
                                                                        }
                                                                    }}
                                                                    disabled={paramIdx === 0}
                                                                    className="p-0.5 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                                                    title="Move up"
                                                                >
                                                                    <ChevronUp size={10} className="text-blue-500 dark:text-blue-400" />
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        const params = [...item.parameters];
                                                                        if (paramIdx < params.length - 1) {
                                                                            [params[paramIdx], params[paramIdx + 1]] = [params[paramIdx + 1], params[paramIdx]];
                                                                            handleUpdateItem(idx, { parameters: params });
                                                                        }
                                                                    }}
                                                                    disabled={paramIdx === item.parameters.length - 1}
                                                                    className="p-0.5 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                                                    title="Move down"
                                                                >
                                                                    <ChevronDown size={10} className="text-blue-500 dark:text-blue-400" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Std. Deviasi Section - Available for all items */}
                                        <div className="mt-4 pt-4 border-t border-dashed border-teal-200 dark:border-teal-900/50 bg-teal-50/50 dark:bg-teal-900/10 -mx-4 -mb-4 px-4 pb-4 rounded-b-lg transition-colors">
                                            <div className="flex items-center justify-between mb-3">
                                                <label className="flex items-center gap-2 cursor-pointer transition-colors group">
                                                    <input
                                                        type="checkbox"
                                                        checked={item.show_stddev || false}
                                                        onChange={(e) => handleUpdateItem(idx, { show_stddev: e.target.checked })}
                                                        className="rounded text-teal-500 focus:ring-teal-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 transition-colors"
                                                    />
                                                    <span className="text-xs font-bold text-teal-700 dark:text-teal-400 group-hover:text-teal-500 transition-colors">Show Std. Deviasi</span>
                                                </label>
                                                <span className="text-[9px] text-teal-400 dark:text-teal-600 uppercase transition-colors">Statistik</span>
                                            </div>

                                            {item.show_stddev && (
                                                <div className="grid grid-cols-12 gap-4 items-end transition-colors">
                                                    <div className="col-span-5">
                                                        <label className="block text-[10px] uppercase font-bold text-teal-600 dark:text-teal-500 mb-1 transition-colors">Stddev Parameters</label>
                                                        <button
                                                            onClick={() => openStddevModal(idx)}
                                                            className="w-full text-left text-xs bg-white dark:bg-slate-800 border border-teal-200 dark:border-teal-900/50 rounded p-1.5 flex justify-between items-center hover:border-teal-400 dark:hover:border-teal-500/50 transition-colors"
                                                        >
                                                            <span className="truncate dark:text-teal-200">
                                                                {item.stddev_parameters?.length ? `${item.stddev_parameters.length} selected` : 'Select...'}
                                                            </span>
                                                            <Settings size={12} className="text-teal-400 dark:text-teal-600" />
                                                        </button>
                                                    </div>
                                                    <div className="col-span-5">
                                                        <label className="block text-[10px] uppercase font-bold text-teal-600 dark:text-teal-500 mb-1 transition-colors">Stddev Labels (Optional)</label>
                                                        <input
                                                            type="text"
                                                            value={item.stddev_labels || ''}
                                                            onChange={(e) => handleUpdateItem(idx, { stddev_labels: e.target.value })}
                                                            placeholder="e.g. LSF/SM/AM"
                                                            className="w-full text-xs border border-teal-200 dark:border-teal-900/50 rounded p-1.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-teal-200 focus:border-teal-500 dark:focus:border-teal-400 outline-none transition-colors"
                                                        />
                                                        <p className="text-[9px] text-teal-400 dark:text-teal-600 mt-0.5 transition-colors">Auto: codes joined by /</p>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Preview stddev params */}
                                            {item.show_stddev && item.stddev_parameters && item.stddev_parameters.length > 0 && (
                                                <div className="mt-2 p-2 bg-teal-50/50 dark:bg-teal-900/20 rounded-lg border border-teal-100 dark:border-teal-900/30 transition-colors">
                                                    <div className="flex items-center justify-between mb-2">
                                                        <span className="text-[10px] uppercase font-bold text-teal-400 dark:text-teal-500 transition-colors">Stddev Params</span>
                                                        <span className="text-[10px] text-teal-400 dark:text-teal-500 transition-colors">{item.stddev_parameters.length} params</span>
                                                    </div>
                                                    <div className="flex flex-wrap gap-1">
                                                        {item.stddev_parameters.map((code) => (
                                                            <span key={code} className="text-[10px] px-2 py-0.5 bg-white dark:bg-slate-800 border border-teal-200 dark:border-teal-900/50 rounded text-teal-700 dark:text-teal-300 font-medium transition-colors">
                                                                {code}
                                                            </span>
                                                        ))}
                                                    </div>
                                                    <div className="mt-1.5 text-[9px] text-teal-500 dark:text-teal-600 font-mono transition-colors">
                                                        Preview: {item.stddev_labels || item.stddev_parameters.join('/')} : x.xx/{new Array(item.stddev_parameters.length - 1).fill('x.xx').join('/')}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Setpoint Section - Only for Cement samples */}
                                        {isCementSample(item.sample_id) && (
                                            <div className="mt-4 pt-4 border-t border-dashed border-orange-200 dark:border-orange-900/50 bg-orange-50/50 dark:bg-orange-900/10 -mx-4 -mb-4 px-4 pb-4 rounded-b-lg transition-colors">
                                                <div className="flex items-center justify-between mb-3">
                                                    <label className="flex items-center gap-2 cursor-pointer transition-colors group">
                                                        <input
                                                            type="checkbox"
                                                            checked={item.show_setpoint || false}
                                                            onChange={(e) => handleUpdateItem(idx, { show_setpoint: e.target.checked })}
                                                            className="rounded text-orange-500 focus:ring-orange-500 bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-700 transition-colors"
                                                        />
                                                        <span className="text-xs font-bold text-orange-700 dark:text-orange-400 group-hover:text-orange-500 transition-colors">Add Setpoint Row</span>
                                                    </label>
                                                    <span className="text-[9px] text-orange-400 dark:text-orange-600 uppercase transition-colors">Cement Only</span>
                                                </div>

                                                {item.show_setpoint && (
                                                    <div className="grid grid-cols-12 gap-4 items-end transition-colors">
                                                        <div className="col-span-5">
                                                            <label className="block text-[10px] uppercase font-bold text-orange-600 dark:text-orange-500 mb-1 transition-colors">Setpoint Parameters</label>
                                                            <button
                                                                onClick={() => openSetpointModal(idx)}
                                                                className="w-full text-left text-xs bg-white dark:bg-slate-800 border border-orange-200 dark:border-orange-900/50 rounded p-1.5 flex justify-between items-center hover:border-orange-400 dark:hover:border-orange-500/50 transition-colors"
                                                            >
                                                                <span className="truncate dark:text-orange-200">
                                                                    {item.setpoint_parameters?.length ? `${item.setpoint_parameters.length} selected` : 'Select...'}
                                                                </span>
                                                                <Settings size={12} className="text-orange-400 dark:text-orange-600" />
                                                            </button>
                                                        </div>
                                                        <div className="col-span-5">
                                                            <label className="block text-[10px] uppercase font-bold text-orange-600 dark:text-orange-500 mb-1 transition-colors">Setpoint Labels</label>
                                                            <input
                                                                type="text"
                                                                value={item.setpoint_labels || ''}
                                                                onChange={(e) => handleUpdateItem(idx, { setpoint_labels: e.target.value })}
                                                                placeholder="e.g. CL | LS | GY | FT | FA"
                                                                className="w-full text-xs border border-orange-200 dark:border-orange-900/50 rounded p-1.5 bg-white dark:bg-slate-800 text-gray-700 dark:text-orange-200 focus:border-orange-500 dark:focus:border-orange-400 outline-none transition-colors"
                                                            />
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Preview setpoint params with reorder controls */}
                                                {item.show_setpoint && item.setpoint_parameters && item.setpoint_parameters.length > 0 && (
                                                    <div className="mt-2 p-2 bg-orange-50/50 dark:bg-orange-900/20 rounded-lg border border-orange-100 dark:border-orange-900/30 transition-colors">
                                                        <div className="flex items-center justify-between mb-2">
                                                            <span className="text-[10px] uppercase font-bold text-orange-400 dark:text-orange-500 transition-colors">Setpoint Order</span>
                                                            <span className="text-[10px] text-orange-400 dark:text-orange-500 transition-colors">{item.setpoint_parameters.length} params</span>
                                                        </div>
                                                        <div className="flex flex-wrap gap-1">
                                                            {item.setpoint_parameters.map((code, paramIdx) => (
                                                                <div key={code} className="flex items-center gap-0.5 bg-white dark:bg-slate-800 border border-orange-200 dark:border-orange-900/50 rounded group hover:border-orange-400 dark:hover:border-orange-700 transition-colors">
                                                                    <span className="text-[9px] px-1 text-orange-400 dark:text-orange-500 font-mono transition-colors">{paramIdx + 1}</span>
                                                                    <span className="text-[10px] px-1 py-0.5 text-orange-700 dark:text-orange-300 font-medium transition-colors">{code}</span>
                                                                    <div className="flex flex-col border-l border-orange-100 dark:border-orange-900/50 transition-colors">
                                                                        <button
                                                                            onClick={() => {
                                                                                const params = [...item.setpoint_parameters!];
                                                                                if (paramIdx > 0) {
                                                                                    [params[paramIdx], params[paramIdx - 1]] = [params[paramIdx - 1], params[paramIdx]];
                                                                                    handleUpdateItem(idx, { setpoint_parameters: params });
                                                                                }
                                                                            }}
                                                                            disabled={paramIdx === 0}
                                                                            className="p-0.5 hover:bg-orange-50 dark:hover:bg-orange-900/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                                                            title="Move up"
                                                                        >
                                                                            <ChevronUp size={10} className="text-orange-500 dark:text-orange-400" />
                                                                        </button>
                                                                        <button
                                                                            onClick={() => {
                                                                                const params = [...item.setpoint_parameters!];
                                                                                if (paramIdx < params.length - 1) {
                                                                                    [params[paramIdx], params[paramIdx + 1]] = [params[paramIdx + 1], params[paramIdx]];
                                                                                    handleUpdateItem(idx, { setpoint_parameters: params });
                                                                                }
                                                                            }}
                                                                            disabled={paramIdx === item.setpoint_parameters.length - 1}
                                                                            className="p-0.5 hover:bg-orange-50 dark:hover:bg-orange-900/30 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                                                            title="Move down"
                                                                        >
                                                                            <ChevronDown size={10} className="text-orange-500 dark:text-orange-400" />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                    </div>
                                ))}

                                <button
                                    onClick={handleAddItem}
                                    className="w-full py-3 border-2 border-dashed border-gray-300 dark:border-slate-800 rounded-lg text-gray-400 dark:text-slate-600 hover:border-blue-400 dark:hover:border-blue-500/50 hover:text-blue-500 dark:hover:text-blue-400 transition-all flex items-center justify-center gap-2 font-medium"
                                >
                                    <Plus size={18} /> Add Item
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-300 dark:text-slate-700 transition-colors">
                        <ClipboardList size={48} className="mb-2 opacity-50" />
                        <p>Select or create a template to configure</p>
                    </div>
                )}
            </div>

            {/* Parameter Selection Modal */}
            {isParamModalOpen && currentEditingItemIndex !== null && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-all" onClick={() => setIsParamModalOpen(false)}>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-[450px] max-h-[90vh] flex flex-col border dark:border-slate-800 transition-all overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b dark:border-slate-800 flex justify-between items-center bg-gray-50 dark:bg-slate-800/50 rounded-t-xl transition-colors">
                            <div>
                                <h3 className="font-bold text-gray-700 dark:text-slate-100 transition-colors">Select Parameters</h3>
                                <p className="text-xs text-gray-400 dark:text-slate-500 mt-0.5 transition-colors">
                                    {templateItems[currentEditingItemIndex].parameters?.length || 0} parameter(s) selected
                                </p>
                            </div>
                            <button onClick={() => setIsParamModalOpen(false)} className="p-2 hover:bg-gray-200 dark:hover:bg-slate-700 rounded-full transition-colors"><X size={18} className="text-gray-400 dark:text-slate-500" /></button>
                        </div>
                        <div className="p-4 overflow-y-auto flex-1 transition-colors">
                            {sortedCategories.length > 0 ? (
                                <div className="space-y-2">
                                    {sortedCategories.map(category => {
                                        const categoryParams = groupedParams[category];
                                        const selectedInCategory = categoryParams.filter(p =>
                                            templateItems[currentEditingItemIndex].parameters?.includes(p.code)
                                        ).length;
                                        const isCollapsed = collapsedCategories[category];

                                        // Category color based on type
                                        const getCategoryColor = (cat: string) => {
                                            switch (cat) {
                                                case 'XRF': return 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800/50';
                                                case 'Manual': return 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800/50';
                                                case 'Calculated': return 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800/50';
                                                case 'Production': return 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800/50';
                                                default: return 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-400 border-gray-200 dark:border-slate-700';
                                            }
                                        };

                                        return (
                                            <div key={category} className="border dark:border-slate-800 rounded-lg overflow-hidden transition-colors mb-2 last:mb-0">
                                                {/* Category Header */}
                                                <button
                                                    onClick={() => toggleCategoryCollapse(category)}
                                                    className={`w-full flex items-center justify-between p-3 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors ${getCategoryColor(category).replace('bg-', 'hover:bg-').split(' ')[0]}/30`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <ChevronRight
                                                            size={16}
                                                            className={`text-gray-400 dark:text-slate-500 transition-transform ${!isCollapsed ? 'rotate-90' : ''}`}
                                                        />
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors ${getCategoryColor(category)}`}>
                                                            {category}
                                                        </span>
                                                        <span className="text-[10px] text-gray-500 dark:text-slate-500 transition-colors">
                                                            ({categoryParams.length} parameter{categoryParams.length !== 1 ? 's' : ''})
                                                        </span>
                                                    </div>
                                                    {selectedInCategory > 0 && (
                                                        <span className="text-[10px] bg-blue-500 dark:bg-blue-600 text-white px-2 py-0.5 rounded-full transition-colors shadow-sm">
                                                            {selectedInCategory} selected
                                                        </span>
                                                    )}
                                                </button>

                                                {/* Category Items */}
                                                {!isCollapsed && (
                                                    <div className="border-t dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors">
                                                        {categoryParams.map(param => {
                                                            const isSelected = templateItems[currentEditingItemIndex].parameters?.includes(param.code);
                                                            return (
                                                                <label
                                                                    key={param.id}
                                                                    className="flex items-center gap-3 p-2.5 pl-8 hover:bg-gray-50 dark:hover:bg-slate-800/50 cursor-pointer border-b border-gray-50 dark:border-slate-800/50 last:border-b-0 transition-colors"
                                                                    onClick={() => toggleParameter(param.code)}
                                                                >
                                                                    <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800'}`}>
                                                                        {isSelected && <Check size={10} className="text-white" />}
                                                                    </div>
                                                                    <div className="flex-1">
                                                                        <div className="text-sm font-medium text-gray-700 dark:text-slate-200 transition-colors">{param.name} ({param.code})</div>
                                                                        <div className="text-[10px] text-gray-400 dark:text-slate-500 transition-colors">{param.unit}</div>
                                                                    </div>
                                                                    {param.parameter_type === 'production_input' && (
                                                                        <span className="text-[9px] bg-orange-50 dark:bg-orange-900/20 text-orange-500 dark:text-orange-400 px-1.5 py-0.5 rounded transition-colors">Production</span>
                                                                    )}
                                                                    {param.is_calculated && (
                                                                        <span className="text-[9px] bg-green-50 dark:bg-green-900/20 text-green-500 dark:text-green-400 px-1.5 py-0.5 rounded transition-colors">Calc</span>
                                                                    )}
                                                                </label>
                                                            )
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-gray-400 dark:text-slate-600 transition-colors">
                                    No parameters found for this sample.
                                </div>
                            )}
                        </div>
                        <div className="p-4 border-t dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50 rounded-b-xl flex justify-between items-center transition-colors">
                            <button
                                onClick={() => setCollapsedCategories({})}
                                className="text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200 transition-colors font-medium"
                            >
                                Expand All
                            </button>
                            <button onClick={() => setIsParamModalOpen(false)} className="px-5 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-700 dark:hover:bg-blue-600 transition-colors shadow-sm">Done</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Setpoint Parameter Selection Modal */}
            {isSetpointModalOpen && currentEditingItemIndex !== null && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-all" onClick={() => setIsSetpointModalOpen(false)}>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-[400px] max-h-[85vh] flex flex-col border dark:border-slate-800 transition-all overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b dark:border-slate-800 flex justify-between items-center bg-orange-50 dark:bg-orange-900/20 rounded-t-xl transition-colors">
                            <h3 className="font-bold text-orange-700 dark:text-orange-400 transition-colors">Select Setpoint Parameters</h3>
                            <button onClick={() => setIsSetpointModalOpen(false)} className="p-2 hover:bg-orange-100 dark:hover:bg-orange-900/30 rounded-full transition-colors"><X size={18} className="text-orange-400 dark:text-orange-500 transition-colors" /></button>
                        </div>
                        <div className="p-4 overflow-y-auto flex-1 transition-colors">
                            {currentItemProductionParams.length > 0 ? (
                                <div className="space-y-1">
                                    {currentItemProductionParams.map(param => {
                                        const isSelected = templateItems[currentEditingItemIndex].setpoint_parameters?.includes(param.code);
                                        return (
                                            <label
                                                key={param.id}
                                                className="flex items-center gap-3 p-2.5 hover:bg-orange-50 dark:hover:bg-orange-900/20 rounded-lg cursor-pointer border border-transparent hover:border-orange-100 dark:hover:border-orange-900/50 transition-colors group"
                                                onClick={() => toggleSetpointParameter(param.code)}
                                            >
                                                <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-orange-500 border-orange-500' : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800'}`}>
                                                    {isSelected && <Check size={10} className="text-white" />}
                                                </div>
                                                <div className="flex-1">
                                                    <div className="text-sm font-medium text-gray-700 dark:text-slate-200 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">{param.name} ({param.code})</div>
                                                    <div className="text-[10px] text-orange-400 dark:text-orange-600 transition-colors">Production Parameter - {param.unit}</div>
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-gray-400 dark:text-slate-600 transition-colors">
                                    No production parameters found for this sample.
                                </div>
                            )}
                        </div>
                        <div className="p-4 border-t dark:border-slate-800 bg-orange-50 dark:bg-orange-900/10 rounded-b-xl flex justify-end transition-colors">
                            <button onClick={() => setIsSetpointModalOpen(false)} className="px-5 py-2 bg-orange-500 dark:bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-600 dark:hover:bg-orange-500 transition-colors shadow-sm">Done</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Stddev Parameter Selection Modal */}
            {isStddevModalOpen && currentEditingItemIndex !== null && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-all" onClick={() => setIsStddevModalOpen(false)}>
                    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-[400px] max-h-[85vh] flex flex-col border dark:border-slate-800 transition-all overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b dark:border-slate-800 flex justify-between items-center bg-teal-50 dark:bg-teal-900/20 rounded-t-xl transition-colors">
                            <div>
                                <h3 className="font-bold text-teal-700 dark:text-teal-400 transition-colors">Select Stddev Parameters</h3>
                                <p className="text-xs text-teal-500 dark:text-teal-600 mt-0.5 transition-colors">
                                    Choose from selected main parameters
                                </p>
                            </div>
                            <button onClick={() => setIsStddevModalOpen(false)} className="p-2 hover:bg-teal-100 dark:hover:bg-teal-900/30 rounded-full transition-colors"><X size={18} className="text-teal-400 dark:text-teal-500 transition-colors" /></button>
                        </div>
                        <div className="p-4 overflow-y-auto flex-1 transition-colors">
                            {(templateItems[currentEditingItemIndex]?.parameters?.length || 0) > 0 ? (
                                <div className="space-y-1">
                                    {templateItems[currentEditingItemIndex].parameters.map(code => {
                                        const isSelected = templateItems[currentEditingItemIndex].stddev_parameters?.includes(code);
                                        const paramDef = parameters.find(p => p.code === code && p.sample_definition_id === templateItems[currentEditingItemIndex].sample_id);
                                        return (
                                            <label
                                                key={code}
                                                className="flex items-center gap-3 p-2.5 hover:bg-teal-50 dark:hover:bg-teal-900/20 rounded-lg cursor-pointer border border-transparent hover:border-teal-100 dark:hover:border-teal-900/50 transition-colors group"
                                                onClick={() => toggleStddevParameter(code)}
                                            >
                                                <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-teal-500 border-teal-500' : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800'}`}>
                                                    {isSelected && <Check size={10} className="text-white" />}
                                                </div>
                                                <div className="flex-1">
                                                    <div className="text-sm font-medium text-gray-700 dark:text-slate-200 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                                                        {paramDef ? `${paramDef.name} (${code})` : code}
                                                    </div>
                                                    {paramDef?.unit && (
                                                        <div className="text-[10px] text-teal-400 dark:text-teal-600 transition-colors">{paramDef.unit}</div>
                                                    )}
                                                </div>
                                            </label>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-gray-400 dark:text-slate-600 transition-colors">
                                    No main parameters selected yet. Select parameters first.
                                </div>
                            )}
                        </div>
                        <div className="p-4 border-t dark:border-slate-800 bg-teal-50 dark:bg-teal-900/10 rounded-b-xl flex justify-between items-center transition-colors">
                            <span className="text-xs text-teal-500 dark:text-teal-600">
                                {templateItems[currentEditingItemIndex]?.stddev_parameters?.length || 0} selected
                            </span>
                            <button onClick={() => setIsStddevModalOpen(false)} className="px-5 py-2 bg-teal-500 dark:bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-600 dark:hover:bg-teal-500 transition-colors shadow-sm">Done</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
