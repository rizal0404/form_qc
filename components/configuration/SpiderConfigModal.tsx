import React, { useState, useEffect } from 'react';
import { X, Save, Plus, Trash2, ChevronDown, Info } from 'lucide-react';
import { SpiderChartConfig } from '../../types/abnormality';
import { AnalysisParameter } from '../../types';
import { api } from '../../services/apiProvider';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    entityType: 'unit' | 'sub_unit' | 'sample';
    entityId: string;
    entityName: string;
    sampleId?: string;
    onSave: () => void;
}

const AVAILABLE_PARAMS = [
    { code: 'START_STOP_PCT', name: 'Start-Stop (% Duration)', needsQualityParams: false, needsPerDay: true, unit: 'jam/hari' },
    { code: 'START_STOP_FREQ', name: 'Start-Stop (Frequency)', needsQualityParams: false, needsPerDay: true, unit: 'x/hari' },
    { code: 'OUTLIER_PCT', name: 'Control Sample Outliers (%)', needsQualityParams: false, needsPerDay: false, unit: '%' },
    { code: 'QAF', name: 'Quality Assurance Factor (QAF)', needsQualityParams: true, needsPerDay: false, unit: '%' },
    { code: 'STDDEV', name: 'Standard Deviation', needsQualityParams: true, needsPerDay: false, unit: '' }
];

export const SpiderConfigModal: React.FC<Props> = ({
    isOpen, onClose, entityType, entityId, entityName, sampleId, onSave
}) => {
    const [configs, setConfigs] = useState<Partial<SpiderChartConfig>[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [availableQualityParams, setAvailableQualityParams] = useState<AnalysisParameter[]>([]);
    const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

    useEffect(() => {
        if (isOpen && entityId) {
            fetchConfig();
            fetchQualityParameters();
        }
    }, [isOpen, entityId, sampleId]);

    const fetchConfig = async () => {
        try {
            setLoading(true);
            const data = await api.abnormality.getSpiderConfig(entityType, entityId);
            setConfigs(data);
        } catch (error) {
            console.error('Error fetching config:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchQualityParameters = async () => {
        try {
            if (sampleId) {
                const params = await api.parameters.getBySampleId(sampleId);
                setAvailableQualityParams(params);
            } else {
                const params = await api.parameters.getAll();
                setAvailableQualityParams(params);
            }
        } catch (error) {
            console.error('Error fetching quality parameters:', error);
        }
    };

    const handleAddParam = () => {
        setConfigs([
            ...configs,
            {
                entityType,
                entityId,
                parameterCode: 'START_STOP_PCT',
                parameterName: 'Start-Stop Duration',
                weight: 1,
                targetValue: 100,
                displayOrder: configs.length + 1,
                isActive: true,
                qualityParameters: [],
                targetPerDay: 2, // Default: max 2 hours stop per day
                minQaf: 90,      // Default: min 90% QAF
                maxStddev: 1     // Default: max 1 unit stddev
            }
        ]);
        setExpandedIndex(configs.length);
    };

    const handleRemoveParam = (index: number) => {
        const newConfigs = [...configs];
        newConfigs.splice(index, 1);
        setConfigs(newConfigs);
        if (expandedIndex === index) setExpandedIndex(null);
    };

    const updateConfig = (index: number, field: keyof SpiderChartConfig, value: any) => {
        const newConfigs = [...configs];
        newConfigs[index] = { ...newConfigs[index], [field]: value };

        if (field === 'parameterCode') {
            const param = AVAILABLE_PARAMS.find(p => p.code === value);
            if (param) {
                newConfigs[index].parameterName = param.name;
                if (!param.needsQualityParams) {
                    newConfigs[index].qualityParameters = [];
                }
            }
        }

        setConfigs(newConfigs);
    };

    const toggleQualityParam = (configIndex: number, paramCode: string) => {
        const config = configs[configIndex];
        const current = config.qualityParameters || [];
        const updated = current.includes(paramCode)
            ? current.filter(p => p !== paramCode)
            : [...current, paramCode];
        updateConfig(configIndex, 'qualityParameters', updated);
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            await api.abnormality.upsertSpiderConfig(configs);
            onSave();
            onClose();
        } catch (error) {
            console.error('Error saving config:', error);
            alert('Failed to save configuration');
        } finally {
            setSaving(false);
        }
    };

    const getParamMeta = (code?: string) => AVAILABLE_PARAMS.find(p => p.code === code);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[90vh]">
                <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10 rounded-t-2xl">
                    <div>
                        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                            Konfigurasi Spider Chart
                        </h2>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            {entityName} ({entityType})
                        </p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors">
                        <X size={20} className="text-slate-500" />
                    </button>
                </div>

                {/* Info Box */}
                <div className="mx-6 mt-4 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg flex gap-2">
                    <Info size={18} className="text-blue-500 flex-shrink-0 mt-0.5" />
                    <div className="text-xs text-blue-700 dark:text-blue-300 space-y-1">
                        <p><strong>Start-Stop</strong>: Target per hari otomatis dikali jumlah hari dalam rentang filter.</p>
                        <p><strong>QAF</strong>: Persentase data dalam target kualitas. Min QAF = skor minimum yang diterima.</p>
                        <p><strong>StdDev</strong>: Standar deviasi parameter. Max StdDev = batas maksimum yang diterima.</p>
                    </div>
                </div>

                <div className="p-6 overflow-y-auto flex-1">
                    {loading ? (
                        <div className="text-center py-8 text-slate-400 animate-pulse">Loading configuration...</div>
                    ) : (
                        <div className="space-y-4">
                            {configs.map((config, idx) => {
                                const meta = getParamMeta(config.parameterCode);
                                return (
                                    <div key={idx} className="bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                                        {/* Main Row */}
                                        <div className="p-4 flex gap-4 items-start">
                                            <div className="flex-1 grid grid-cols-2 gap-4">
                                                <div>
                                                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Parameter</label>
                                                    <select
                                                        value={config.parameterCode}
                                                        onChange={(e) => updateConfig(idx, 'parameterCode', e.target.value)}
                                                        className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                    >
                                                        {AVAILABLE_PARAMS.map(p => (
                                                            <option key={p.code} value={p.code}>{p.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Display Name</label>
                                                    <input
                                                        type="text"
                                                        value={config.parameterName}
                                                        onChange={(e) => updateConfig(idx, 'parameterName', e.target.value)}
                                                        className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">Weight</label>
                                                    <input
                                                        type="number"
                                                        step="0.1"
                                                        min="0"
                                                        value={config.weight}
                                                        onChange={(e) => updateConfig(idx, 'weight', parseFloat(e.target.value))}
                                                        className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                    />
                                                </div>

                                                {/* Conditional fields based on parameter type */}
                                                {meta?.needsPerDay && (
                                                    <div>
                                                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                                                            Target Max/Hari ({meta.unit})
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="0.1"
                                                            min="0"
                                                            value={config.targetPerDay ?? ''}
                                                            onChange={(e) => updateConfig(idx, 'targetPerDay', parseFloat(e.target.value))}
                                                            className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                            placeholder={config.parameterCode === 'START_STOP_PCT' ? 'e.g., 2 jam' : 'e.g., 3 kali'}
                                                        />
                                                    </div>
                                                )}

                                                {config.parameterCode === 'QAF' && (
                                                    <div>
                                                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                                                            Min QAF Target (%)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="1"
                                                            min="0"
                                                            max="100"
                                                            value={config.minQaf ?? ''}
                                                            onChange={(e) => updateConfig(idx, 'minQaf', parseFloat(e.target.value))}
                                                            className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                            placeholder="e.g., 90"
                                                        />
                                                    </div>
                                                )}

                                                {config.parameterCode === 'STDDEV' && (
                                                    <div>
                                                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                                                            Max StdDev Target
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="0.1"
                                                            min="0"
                                                            value={config.maxStddev ?? ''}
                                                            onChange={(e) => updateConfig(idx, 'maxStddev', parseFloat(e.target.value))}
                                                            className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                            placeholder="e.g., 1.5"
                                                        />
                                                    </div>
                                                )}

                                                {config.parameterCode === 'OUTLIER_PCT' && (
                                                    <div>
                                                        <label className="text-xs font-semibold text-slate-500 uppercase block mb-1">
                                                            Max Outlier Target (%)
                                                        </label>
                                                        <input
                                                            type="number"
                                                            step="1"
                                                            min="0"
                                                            max="100"
                                                            value={config.targetValue ?? ''}
                                                            onChange={(e) => updateConfig(idx, 'targetValue', parseFloat(e.target.value))}
                                                            className="w-full text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-2"
                                                            placeholder="e.g., 5"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex flex-col gap-2 mt-6">
                                                {meta?.needsQualityParams && (
                                                    <button
                                                        onClick={() => setExpandedIndex(expandedIndex === idx ? null : idx)}
                                                        className="p-2 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition"
                                                        title="Configure Quality Parameters"
                                                    >
                                                        <ChevronDown size={18} className={`transition-transform ${expandedIndex === idx ? 'rotate-180' : ''}`} />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleRemoveParam(idx)}
                                                    className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Expanded Quality Parameters Selection */}
                                        {meta?.needsQualityParams && expandedIndex === idx && (
                                            <div className="px-4 pb-4 border-t border-slate-200 dark:border-slate-700 pt-3">
                                                <label className="text-xs font-semibold text-slate-500 uppercase block mb-2">
                                                    Pilih Parameter Kualitas untuk {config.parameterCode === 'QAF' ? 'QAF' : 'StdDev'}
                                                </label>
                                                {availableQualityParams.length === 0 ? (
                                                    <p className="text-xs text-slate-400 italic">No parameters available. Select a sample first.</p>
                                                ) : (
                                                    <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                                                        {availableQualityParams.map(p => {
                                                            const isSelected = (config.qualityParameters || []).includes(p.code);
                                                            return (
                                                                <button
                                                                    key={p.id}
                                                                    onClick={() => toggleQualityParam(idx, p.code)}
                                                                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${isSelected
                                                                            ? 'bg-blue-600 text-white border-blue-600'
                                                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:border-blue-400'
                                                                        }`}
                                                                >
                                                                    {p.code}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                                {(config.qualityParameters || []).length > 0 && (
                                                    <div className="mt-2 text-xs text-slate-500">
                                                        Selected: <span className="font-mono text-blue-600 dark:text-blue-400">{(config.qualityParameters || []).join(', ')}</span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            <button
                                onClick={handleAddParam}
                                className="w-full py-3 flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl text-slate-500 hover:border-blue-500 hover:text-blue-500 transition-colors font-medium"
                            >
                                <Plus size={18} />
                                Add Parameter
                            </button>
                        </div>
                    )}
                </div>

                <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 rounded-b-2xl flex justify-end gap-3 sticky bottom-0">
                    <button
                        onClick={onClose}
                        className="px-6 py-2.5 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-all"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="px-6 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 shadow-lg shadow-blue-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
                    >
                        <Save size={18} />
                        {saving ? 'Saving...' : 'Save Configuration'}
                    </button>
                </div>
            </div>
        </div>
    );
};
