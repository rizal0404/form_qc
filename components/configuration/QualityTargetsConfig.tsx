import React, { useState, useEffect, useMemo } from 'react';
import { Target, Save, ChevronRight, Factory, RefreshCw, Package } from 'lucide-react';
import { api } from '../../services/api';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, QualityTarget, TargetCategory } from '../../types';

interface Props {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    onRefresh: () => void;
    showMessage: (type: 'success' | 'error', text: string) => void;
}

interface LocalTarget {
    parameter_id: string;
    min_value: string;
    max_value: string;
    isDirty: boolean;
}

// Clinker Export only allows these parameters (uppercase for matching)
const CLINKER_EXPORT_PARAMS = ['C3S', 'FCAO'];

/**
 * Check if a sample is a clinker sample based on:
 * - Category containing "Clinker"
 * - Name containing "clinker" or "CL"
 * - Unit/SubUnit containing "Kiln"
 */
const isClinkerSample = (
    sample: SampleDefinition | undefined,
    unit: ProductionUnit | undefined,
    subUnit: SubUnit | undefined
): boolean => {
    if (!sample) return false;

    const categoryMatch = sample.category?.toLowerCase().includes('clinker');
    const nameMatch = sample.name?.toLowerCase().includes('clinker') ||
        sample.name?.toUpperCase().includes('CL');
    const unitMatch = unit?.name?.toLowerCase().includes('kiln');
    const subUnitMatch = subUnit?.name?.toLowerCase().includes('kiln');

    return categoryMatch || nameMatch || unitMatch || subUnitMatch;
};

export const QualityTargetsConfig: React.FC<Props> = ({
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
    const [qualityTargets, setQualityTargets] = useState<QualityTarget[]>([]);
    const [localTargets, setLocalTargets] = useState<Record<string, LocalTarget>>({});

    // Category tab state
    const [selectedCategory, setSelectedCategory] = useState<TargetCategory>('standard');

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

    // Detect if current sample is clinker
    const selectedSample = samples.find(s => s.id === selectedSampleId);
    const selectedUnit = units.find(u => u.id === selectedUnitId);
    const selectedSubUnit = subUnits.find(su => su.id === selectedSubUnitId);
    const isCurrentSampleClinker = isClinkerSample(selectedSample, selectedUnit, selectedSubUnit);

    // Reset to standard category if sample is not clinker
    useEffect(() => {
        if (!isCurrentSampleClinker && selectedCategory === 'clinker_export') {
            setSelectedCategory('standard');
        }
    }, [isCurrentSampleClinker, selectedCategory]);

    // Get parameters for selected sample, filtered by category
    const sampleParameters = useMemo(() => {
        let params = parameters
            .filter(p => p.sample_definition_id === selectedSampleId)
            .sort((a, b) => a.order_index - b.order_index);

        // For clinker_export, only show C3S and FCaO
        if (selectedCategory === 'clinker_export') {
            params = params.filter(p =>
                CLINKER_EXPORT_PARAMS.some(code =>
                    p.code?.toUpperCase() === code || p.name?.toUpperCase() === code
                )
            );
        }

        return params;
    }, [parameters, selectedSampleId, selectedCategory]);

    // Fetch quality targets when sample or category changes
    useEffect(() => {
        if (selectedSampleId && sampleParameters.length > 0) {
            fetchQualityTargets();
        }
    }, [selectedSampleId, sampleParameters, selectedCategory]);

    const fetchQualityTargets = async () => {
        if (sampleParameters.length === 0) return;

        setLoading(true);
        try {
            const paramIds = sampleParameters.map(p => p.id);
            const targets = await api.qualityTargets.getByParameterIds(paramIds, selectedCategory);
            setQualityTargets(targets);

            // Initialize local targets from fetched data
            const localMap: Record<string, LocalTarget> = {};
            sampleParameters.forEach(param => {
                const target = targets.find(t => t.parameter_id === param.id);
                localMap[param.id] = {
                    parameter_id: param.id,
                    min_value: target?.min_value?.toString() ?? '',
                    max_value: target?.max_value?.toString() ?? '',
                    isDirty: false
                };
            });
            setLocalTargets(localMap);
        } catch (error) {
            console.error('Error fetching quality targets:', error);
            showMessage('error', 'Failed to load quality targets');
        } finally {
            setLoading(false);
        }
    };

    const handleInputChange = (parameterId: string, field: 'min_value' | 'max_value', value: string) => {
        setLocalTargets(prev => ({
            ...prev,
            [parameterId]: {
                ...prev[parameterId],
                [field]: value,
                isDirty: true
            }
        }));
    };

    const handleSave = async () => {
        const dirtyTargets = Object.values(localTargets).filter(t => t.isDirty);
        if (dirtyTargets.length === 0) {
            showMessage('error', 'No changes to save');
            return;
        }

        setSaving(true);
        try {
            for (const target of dirtyTargets) {
                const minVal = target.min_value.trim() === '' ? null : parseFloat(target.min_value);
                const maxVal = target.max_value.trim() === '' ? null : parseFloat(target.max_value);

                // If both are empty, delete the target if it exists
                if (minVal === null && maxVal === null) {
                    await api.qualityTargets.deleteByParameterId(target.parameter_id, selectedCategory);
                } else {
                    await api.qualityTargets.upsert({
                        parameter_id: target.parameter_id,
                        min_value: minVal,
                        max_value: maxVal,
                        target_category: selectedCategory
                    });
                }
            }

            showMessage('success', `Saved ${dirtyTargets.length} quality target(s) for ${selectedCategory === 'clinker_export' ? 'Clinker Export' : 'Standard'}`);
            fetchQualityTargets();
        } catch (error: any) {
            console.error('Error saving quality targets:', error);
            showMessage('error', error.message || 'Failed to save quality targets');
        } finally {
            setSaving(false);
        }
    };

    const hasDirtyTargets = Object.values(localTargets).some(t => t.isDirty);

    const filteredUnits = units.filter(u => u.plant_id === selectedPlantId);
    const filteredSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
    const filteredSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);

    return (
        <div className="space-y-6 animate-fade-in-up">
            {/* Info Banner */}
            <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 flex items-start gap-3">
                <Target className="text-amber-500 mt-1" size={20} />
                <div>
                    <h3 className="font-bold text-amber-900">Quality Targets Configuration</h3>
                    <p className="text-sm text-amber-700 mt-1">
                        Set minimum and maximum target values for each parameter. These thresholds are used to calculate
                        the QAF (Quality Assurance Factor) = (data meeting target / total data) × 100%.
                    </p>
                </div>
            </div>

            {/* Sample Selector */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-wrap gap-2 items-center">
                    <div className="flex items-center gap-1 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-200">
                        <Factory size={14} className="text-slate-400" />
                        <select
                            value={selectedPlantId}
                            onChange={e => setSelectedPlantId(e.target.value)}
                            className="bg-transparent text-xs font-bold text-slate-700 outline-none w-28"
                        >
                            {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <ChevronRight size={14} className="text-slate-300" />
                    <select
                        value={selectedUnitId}
                        onChange={e => setSelectedUnitId(e.target.value)}
                        className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 outline-none w-28"
                    >
                        {filteredUnits.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                    <ChevronRight size={14} className="text-slate-300" />
                    <select
                        value={selectedSubUnitId}
                        onChange={e => setSelectedSubUnitId(e.target.value)}
                        className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 outline-none w-28"
                    >
                        {filteredSubUnits.map(su => <option key={su.id} value={su.id}>{su.name}</option>)}
                    </select>
                    <ChevronRight size={14} className="text-slate-300" />
                    <div className="flex items-center gap-1 bg-blue-50 px-2 py-1.5 rounded-lg border border-blue-100">
                        <select
                            value={selectedSampleId}
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="bg-transparent text-xs font-bold text-blue-700 outline-none w-32"
                        >
                            {filteredSamples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>

                    <div className="ml-auto flex gap-2">
                        <button
                            onClick={fetchQualityTargets}
                            disabled={loading}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-all"
                            title="Refresh"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={!hasDirtyTargets || saving}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                        >
                            <Save size={14} />
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Category Tabs - Only show for clinker samples */}
            {isCurrentSampleClinker && (
                <div className="flex gap-2">
                    <button
                        onClick={() => setSelectedCategory('standard')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${selectedCategory === 'standard'
                            ? 'bg-slate-900 text-white shadow-lg'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                            }`}
                    >
                        <Target size={16} />
                        Standard QAF
                    </button>
                    <button
                        onClick={() => setSelectedCategory('clinker_export')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${selectedCategory === 'clinker_export'
                            ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/20'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-orange-50'
                            }`}
                    >
                        <Package size={16} />
                        Clinker Export
                        <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded">C3S, FCaO</span>
                    </button>
                </div>
            )}

            {/* Clinker Export Info */}
            {selectedCategory === 'clinker_export' && (
                <div className="bg-orange-50 border border-orange-100 rounded-xl p-3 flex items-center gap-3">
                    <Package className="text-orange-500" size={18} />
                    <p className="text-sm text-orange-700">
                        <strong>Clinker Export:</strong> Hanya parameter <strong>C3S</strong> dan <strong>FCaO</strong> yang ditampilkan.
                        Target ini digunakan untuk menghitung QAF khusus ekspor klinker.
                    </p>
                </div>
            )}

            {/* Parameters Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                {loading ? (
                    <div className="p-12 text-center text-slate-400">
                        <RefreshCw size={32} className="mx-auto animate-spin mb-2" />
                        <p>Loading parameters...</p>
                    </div>
                ) : sampleParameters.length === 0 ? (
                    <div className="p-12 text-center text-slate-400">
                        <Target size={48} className="mx-auto opacity-20 mb-3" />
                        <p className="font-medium">No parameters found</p>
                        <p className="text-sm mt-1">
                            {selectedCategory === 'clinker_export'
                                ? 'No C3S or FCaO parameters found for this sample.'
                                : 'Select a sample with parameters to configure quality targets.'}
                        </p>
                    </div>
                ) : (
                    <table className="w-full text-left">
                        <thead className={`border-b border-slate-200 ${selectedCategory === 'clinker_export' ? 'bg-orange-50' : 'bg-slate-50'}`}>
                            <tr>
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">Parameter</th>
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider w-24 text-center">Unit</th>
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider w-32 text-center">Min Target</th>
                                <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider w-32 text-center">Max Target</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {sampleParameters.map(param => {
                                const local = localTargets[param.id];
                                return (
                                    <tr key={param.id} className={`hover:bg-slate-50 ${local?.isDirty ? 'bg-amber-50/50' : ''}`}>
                                        <td className="px-4 py-3">
                                            <div className="font-medium text-sm text-slate-700">{param.name}</div>
                                            <div className="text-xs text-slate-400">{param.code}</div>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className="text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-600">{param.unit}</span>
                                        </td>
                                        <td className="px-4 py-3">
                                            <input
                                                type="number"
                                                step="any"
                                                value={local?.min_value ?? ''}
                                                onChange={e => handleInputChange(param.id, 'min_value', e.target.value)}
                                                placeholder="Min"
                                                className={`w-full border rounded-lg px-3 py-1.5 text-sm text-center focus:ring-2 outline-none ${selectedCategory === 'clinker_export'
                                                    ? 'border-orange-200 focus:ring-orange-500/20'
                                                    : 'border-slate-200 focus:ring-blue-500/20'
                                                    }`}
                                            />
                                        </td>
                                        <td className="px-4 py-3">
                                            <input
                                                type="number"
                                                step="any"
                                                value={local?.max_value ?? ''}
                                                onChange={e => handleInputChange(param.id, 'max_value', e.target.value)}
                                                placeholder="Max"
                                                className={`w-full border rounded-lg px-3 py-1.5 text-sm text-center focus:ring-2 outline-none ${selectedCategory === 'clinker_export'
                                                    ? 'border-orange-200 focus:ring-orange-500/20'
                                                    : 'border-slate-200 focus:ring-blue-500/20'
                                                    }`}
                                            />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>

            {hasDirtyTargets && (
                <div className={`text-center text-xs py-2 rounded-lg border ${selectedCategory === 'clinker_export'
                    ? 'text-orange-600 bg-orange-50 border-orange-100'
                    : 'text-amber-600 bg-amber-50 border-amber-100'
                    }`}>
                    You have unsaved changes for <strong>{selectedCategory === 'clinker_export' ? 'Clinker Export' : 'Standard'}</strong> targets. Click "Save Changes" to persist.
                </div>
            )}
        </div>
    );
};
