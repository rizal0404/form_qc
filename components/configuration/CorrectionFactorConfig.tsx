import React, { useState, useEffect, useMemo } from 'react';
import { Target, Save, ChevronRight, Factory, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api } from '../../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, CorrectionFactor, CorrectionType, ConditionOperator } from '../../types';

interface Props {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

interface LocalFactor {
    id?: string;
    parameter_id: string;
    correction_value: string;
    correction_type: CorrectionType;
    is_active: boolean;
    condition_enabled: boolean;
    condition_operator: ConditionOperator | '';
    condition_value: string;
    description: string;
    isDirty: boolean;
    isNew: boolean;
}

export const CorrectionFactorConfig: React.FC<Props> = ({
    plants,
    units,
    subUnits,
    samples,
    parameters,
    onRefresh,
    showMessage
}) => {
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [localFactors, setLocalFactors] = useState<Record<string, LocalFactor>>({});

    // Selection state
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');

    // Auto-select first plant
    useEffect(() => {
        if (plants.length > 0 && !selectedPlantId) {
            setSelectedPlantId(plants[0].id);
        }
    }, [plants, selectedPlantId]);

    // Auto-select first unit when plant changes
    useEffect(() => {
        if (selectedPlantId) {
            const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (plantUnits.length > 0) {
                setSelectedUnitId(plantUnits[0].id);
            } else {
                setSelectedUnitId('');
            }
        }
    }, [selectedPlantId, units]);

    // Auto-select first sub-unit when unit changes
    useEffect(() => {
        if (selectedUnitId) {
            const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (unitSubUnits.length > 0) {
                setSelectedSubUnitId(unitSubUnits[0].id);
            } else {
                setSelectedSubUnitId('');
            }
        }
    }, [selectedUnitId, subUnits]);

    // Auto-select first sample when sub-unit changes
    useEffect(() => {
        if (selectedSubUnitId) {
            const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (subUnitSamples.length > 0) {
                setSelectedSampleId(subUnitSamples[0].id);
            } else {
                setSelectedSampleId('');
            }
        }
    }, [selectedSubUnitId, samples]);

    const sampleParameters = useMemo(() => {
        return parameters
            .filter(p => p.sample_definition_id === selectedSampleId)
            .sort((a, b) => a.order_index - b.order_index);
    }, [parameters, selectedSampleId]);

    useEffect(() => {
        if (selectedSampleId && sampleParameters.length > 0) {
            fetchFactors();
        }
    }, [selectedSampleId, sampleParameters]);

    const fetchFactors = async () => {
        if (sampleParameters.length === 0) return;

        setLoading(true);
        try {
            const paramIds = sampleParameters.map(p => p.id);
            const factors = await api.correctionFactors.getByParameterIds(paramIds);

            const localMap: Record<string, LocalFactor> = {};
            sampleParameters.forEach(param => {
                const existing = factors.find(f => f.parameter_id === param.id);
                if (existing) {
                    localMap[param.id] = {
                        id: existing.id,
                        parameter_id: param.id,
                        correction_value: existing.correction_value.toString(),
                        correction_type: existing.correction_type,
                        is_active: existing.is_active,
                        condition_enabled: existing.condition_enabled,
                        condition_operator: existing.condition_operator || '',
                        condition_value: existing.condition_value?.toString() ?? '',
                        description: existing.description || '',
                        isDirty: false,
                        isNew: false
                    };
                } else {
                    localMap[param.id] = {
                        parameter_id: param.id,
                        correction_value: '',
                        correction_type: 'additive',
                        is_active: true,
                        condition_enabled: false,
                        condition_operator: '',
                        condition_value: '',
                        description: '',
                        isDirty: false,
                        isNew: true
                    };
                }
            });
            setLocalFactors(localMap);
        } catch (error) {
            console.error('Error fetching correction factors:', error);
            showMessage('error', 'Failed to load correction factors');
        } finally {
            setLoading(false);
        }
    };

    const handleInputChange = (parameterId: string, field: keyof LocalFactor, value: any) => {
        setLocalFactors(prev => ({
            ...prev,
            [parameterId]: {
                ...prev[parameterId],
                [field]: value,
                isDirty: true
            }
        }));
    };

    const handleToggleActive = async (paramId: string) => {
        const factor = localFactors[paramId];
        const newActiveState = !factor.is_active;
        
        // If it's saved in DB, toggle via API immediately
        if (!factor.isNew && factor.id) {
            try {
                await api.correctionFactors.toggleActive(factor.id, newActiveState);
                setLocalFactors(prev => ({
                    ...prev,
                    [paramId]: {
                        ...prev[paramId],
                        is_active: newActiveState
                    }
                }));
                showMessage('success', 'Active status updated');
            } catch (error: any) {
                showMessage('error', error.message || 'Failed to update status');
            }
        } else {
            // Just update local state
            handleInputChange(paramId, 'is_active', newActiveState);
        }
    };

    const handleDelete = async (paramId: string) => {
        const factor = localFactors[paramId];
        if (factor.isNew || !factor.id) return;
        
        if (!window.confirm('Are you sure you want to delete this correction factor?')) return;
        
        try {
            await api.correctionFactors.delete(factor.id);
            showMessage('success', 'Correction factor deleted');
            await fetchFactors(); // reload to reset state
        } catch (error: any) {
            showMessage('error', error.message || 'Failed to delete');
        }
    };

    const saveSingle = async (paramId: string) => {
        const target = localFactors[paramId];
        if (!target.isDirty && !target.isNew) return;

        const val = parseFloat(target.correction_value);
        if (isNaN(val)) {
            showMessage('error', 'Correction value must be a valid number');
            return;
        }

        const condVal = parseFloat(target.condition_value);
        if (target.condition_enabled && (isNaN(condVal) || !target.condition_operator)) {
            showMessage('error', 'Condition requires both operator and value');
            return;
        }

        setSaving(true);
        try {
            await api.correctionFactors.upsert({
                parameter_id: target.parameter_id,
                correction_value: val,
                correction_type: target.correction_type,
                is_active: target.is_active,
                condition_enabled: target.condition_enabled,
                condition_operator: target.condition_enabled ? (target.condition_operator as ConditionOperator) : null,
                condition_value: target.condition_enabled ? condVal : null,
                description: target.description || null
            });
            showMessage('success', 'Correction factor saved');
            await fetchFactors();
        } catch (error: any) {
            console.error('Error saving:', error);
            showMessage('error', error.message || 'Failed to save correction factor');
        } finally {
            setSaving(false);
        }
    };

    const handleSaveAll = async () => {
        const dirtyFactors = Object.values(localFactors).filter(f => f.isDirty && f.correction_value !== '');
        if (dirtyFactors.length === 0) {
            showMessage('error', 'No valid changes to save');
            return;
        }

        setSaving(true);
        try {
            for (const target of dirtyFactors) {
                const val = parseFloat(target.correction_value);
                if (isNaN(val)) continue;
                
                const condVal = parseFloat(target.condition_value);
                const hasValidCondition = target.condition_enabled && !isNaN(condVal) && target.condition_operator;

                await api.correctionFactors.upsert({
                    parameter_id: target.parameter_id,
                    correction_value: val,
                    correction_type: target.correction_type,
                    is_active: target.is_active,
                    condition_enabled: target.condition_enabled,
                    condition_operator: hasValidCondition ? (target.condition_operator as ConditionOperator) : null,
                    condition_value: hasValidCondition ? condVal : null,
                    description: target.description || null
                });
            }

            showMessage('success', `Saved ${dirtyFactors.length} correction factor(s)`);
            fetchFactors();
        } catch (error: any) {
            console.error('Error saving all:', error);
            showMessage('error', error.message || 'Failed to save all factors');
        } finally {
            setSaving(false);
        }
    };

    const hasDirtyFactors = Object.values(localFactors).some(f => f.isDirty && f.correction_value !== '');

    const filteredUnits = units.filter(u => u.plant_id === selectedPlantId);
    const filteredSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
    const filteredSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);

    const getPreview = (factor: LocalFactor) => {
        const val = parseFloat(factor.correction_value);
        if (isNaN(val)) return '-';
        const base = 500;
        let res = base;
        if (factor.correction_type === 'additive') {
            res = base + val;
        } else {
            res = base * val;
        }
        return `${base} → ${res.toFixed(1)}`;
    };

    return (
        <div className="space-y-6 animate-fade-in-up">
            {/* Info Banner */}
            <div className="bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-900/30 rounded-xl p-4 flex items-start gap-3 transition-colors">
                <SlidersHorizontal className="text-indigo-500 dark:text-indigo-400 mt-1" size={20} />
                <div>
                    <h3 className="font-bold text-indigo-900 dark:text-indigo-300">Faktor Koreksi Parameter</h3>
                    <p className="text-sm text-indigo-700 dark:text-indigo-400/80 mt-1">
                        Atur nilai koreksi (additive / multiplicative) yang akan diaplikasikan ke nilai parameter pada saat ditampilkan.
                    </p>
                </div>
            </div>

            {/* Sample Selector */}
            <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
                <div className="flex flex-wrap gap-2 items-center">
                    <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800/50 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 transition-colors">
                        <Factory size={14} className="text-slate-400 dark:text-slate-500" />
                        <select
                            value={selectedPlantId}
                            onChange={e => setSelectedPlantId(e.target.value)}
                            className="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors"
                        >
                            {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                    <select
                        value={selectedUnitId}
                        onChange={e => setSelectedUnitId(e.target.value)}
                        className="bg-white dark:bg-slate-900 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors"
                    >
                        {filteredUnits.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                    <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                    <select
                        value={selectedSubUnitId}
                        onChange={e => setSelectedSubUnitId(e.target.value)}
                        className="bg-white dark:bg-slate-900 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none w-28 transition-colors"
                    >
                        {filteredSubUnits.map(su => <option key={su.id} value={su.id}>{su.name}</option>)}
                    </select>
                    <ChevronRight size={14} className="text-slate-300 dark:text-slate-600" />
                    <div className="flex items-center gap-1 bg-blue-50 dark:bg-blue-900/10 px-2 py-1.5 rounded-lg border border-blue-100 dark:border-blue-900/30 transition-colors">
                        <select
                            value={selectedSampleId}
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="bg-transparent text-xs font-bold text-blue-700 dark:text-blue-300 outline-none w-32 transition-colors"
                        >
                            {filteredSamples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>

                    <div className="ml-auto flex gap-2">
                        <button
                            onClick={fetchFactors}
                            disabled={loading}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-all"
                            title="Refresh"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                        <button
                            onClick={handleSaveAll}
                            disabled={!hasDirtyFactors || saving}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all border border-transparent dark:border-slate-700"
                        >
                            <Save size={14} />
                            {saving ? 'Saving...' : 'Save All'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Parameters List */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm transition-colors">
                {loading ? (
                    <div className="p-12 text-center text-slate-400 dark:text-slate-500">
                        <RefreshCw size={32} className="mx-auto animate-spin mb-2" />
                        <p>Loading parameters...</p>
                    </div>
                ) : sampleParameters.length === 0 ? (
                    <div className="p-12 text-center text-slate-400">
                        <SlidersHorizontal size={48} className="mx-auto opacity-20 mb-3" />
                        <p className="font-medium">No parameters found</p>
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 transition-colors">
                        {sampleParameters.map(param => {
                            const local = localFactors[param.id];
                            if (!local) return null;

                            return (
                                <div key={param.id} className={`p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${local.isDirty ? 'bg-indigo-50/50 dark:bg-indigo-900/10' : ''}`}>
                                    <div className="flex items-start gap-4 flex-col lg:flex-row">
                                        <div className="w-full lg:w-48 shrink-0">
                                            <div className="font-medium text-sm text-slate-700 dark:text-slate-200 transition-colors">{param.name}</div>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="text-xs text-slate-400 dark:text-slate-500 transition-colors">{param.code}</span>
                                                <span className="text-xs bg-slate-100 dark:bg-slate-800 px-1.5 rounded text-slate-600 dark:text-slate-400 transition-colors">{param.unit}</span>
                                            </div>
                                        </div>
                                        
                                        <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-end">
                                            <div>
                                                <label className="block text-xs font-medium text-slate-500 mb-1">Correction Type</label>
                                                <select
                                                    value={local.correction_type}
                                                    onChange={e => handleInputChange(param.id, 'correction_type', e.target.value)}
                                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20"
                                                >
                                                    <option value="additive">Additive (+/-)</option>
                                                    <option value="multiplicative">Multiplicative (×)</option>
                                                </select>
                                            </div>
                                            
                                            <div>
                                                <label className="block text-xs font-medium text-slate-500 mb-1">Value</label>
                                                <input
                                                    type="number"
                                                    step="any"
                                                    placeholder="e.g. -40"
                                                    value={local.correction_value}
                                                    onChange={e => handleInputChange(param.id, 'correction_value', e.target.value)}
                                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20"
                                                />
                                            </div>

                                            <div className="md:col-span-2 space-y-2">
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        checked={local.condition_enabled}
                                                        onChange={e => handleInputChange(param.id, 'condition_enabled', e.target.checked)}
                                                        className="rounded text-blue-600 w-4 h-4"
                                                    />
                                                    <label className="text-xs font-medium text-slate-500">Condition (Optional)</label>
                                                </div>
                                                {local.condition_enabled && (
                                                    <div className="flex gap-2">
                                                        <select
                                                            value={local.condition_operator}
                                                            onChange={e => handleInputChange(param.id, 'condition_operator', e.target.value)}
                                                            className="w-20 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none"
                                                        >
                                                            <option value="" disabled>Op</option>
                                                            <option value=">">&gt;</option>
                                                            <option value="<">&lt;</option>
                                                            <option value=">=">&ge;</option>
                                                            <option value="<=">&le;</option>
                                                            <option value="=">=</option>
                                                            <option value="!=">&ne;</option>
                                                        </select>
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            placeholder="Threshold"
                                                            value={local.condition_value}
                                                            onChange={e => handleInputChange(param.id, 'condition_value', e.target.value)}
                                                            className="flex-1 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                            
                                            <div className="md:col-span-2 xl:col-span-3">
                                                <label className="block text-xs font-medium text-slate-500 mb-1">Description</label>
                                                <input
                                                    type="text"
                                                    placeholder="Reason for correction..."
                                                    value={local.description}
                                                    onChange={e => handleInputChange(param.id, 'description', e.target.value)}
                                                    className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 outline-none"
                                                />
                                            </div>

                                            <div className="md:col-span-2 xl:col-span-1 flex items-center justify-between pb-1">
                                                <div className="text-xs text-slate-500">
                                                    Preview: <strong className="text-slate-700 dark:text-slate-300">{getPreview(local)}</strong>
                                                </div>
                                            </div>
                                        </div>
                                        
                                        <div className="w-full lg:w-auto shrink-0 flex items-center lg:flex-col justify-end gap-2 mt-4 lg:mt-0">
                                            {!local.isNew && (
                                                <div className="flex items-center gap-2 mr-auto lg:mr-0 mb-0 lg:mb-2 text-xs">
                                                    <span className={local.is_active ? 'text-green-600 font-medium' : 'text-slate-500'}>
                                                        {local.is_active ? 'Active' : 'Inactive'}
                                                    </span>
                                                    <button
                                                        onClick={() => handleToggleActive(param.id)}
                                                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${local.is_active ? 'bg-green-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                                                    >
                                                        <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${local.is_active ? 'translate-x-5' : 'translate-x-1'}`} />
                                                    </button>
                                                </div>
                                            )}
                                            
                                            <div className="flex items-center gap-2">
                                                {!local.isNew && (
                                                    <button
                                                        onClick={() => handleDelete(param.id)}
                                                        title="Delete Correction"
                                                        className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => saveSingle(param.id)}
                                                    disabled={(!local.isDirty && !local.isNew) || local.correction_value === '' || saving}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium rounded-lg hover:bg-blue-100 dark:hover:bg-blue-500/20 disabled:opacity-50 transition-colors border border-blue-200 dark:border-blue-500/30"
                                                >
                                                    <Save size={14} />
                                                    Save
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            
            {hasDirtyFactors && (
                <div className="text-center text-xs py-2 rounded-lg border border-indigo-100 dark:border-indigo-900/30 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/10 transition-colors">
                    You have unsaved changes. Click "Save All" to persist.
                </div>
            )}
        </div>
    );
};
