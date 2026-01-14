import React, { useState } from 'react';
import { X, Eye, EyeOff, Plus, Trash2, Droplets, FlaskConical } from 'lucide-react';
import { AnalysisParameter, SampleDefinition } from '../../types';
import { MultiSelect, Option } from '../ui/MultiSelect';
import { FeederConfigItem } from '../../services/api/cementReportConfig';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    // Quality Parameters Configuration
    availableParams: AnalysisParameter[];
    hiddenParamCodes: string[];
    onToggleParam: (code: string) => void;
    // Feeder Configuration
    availableFeederSamples: SampleDefinition[];
    feederConfig: FeederConfigItem[];
    onUpdateFeederConfig: (newConfig: FeederConfigItem[]) => void;
    allParameters: AnalysisParameter[]; // Needed to show options for feeder params
}

export const CementReportConfigModal: React.FC<Props> = ({
    isOpen,
    onClose,
    availableParams,
    hiddenParamCodes,
    onToggleParam,
    availableFeederSamples,
    feederConfig,
    onUpdateFeederConfig,
    allParameters
}) => {
    const [selectedSampleToAdd, setSelectedSampleToAdd] = useState('');

    if (!isOpen) return null;

    // Filter available samples (exclude already selected)
    const availableSamples = availableFeederSamples
        .filter(s => !feederConfig.some(f => f.sampleId === s.id))
        .sort((a, b) => a.name.localeCompare(b.name));

    const handleAddFeeder = (sampleId: string) => {
        // Default to showing H2O if available, or just empty
        // Try to find H2O parameter code for this sample
        const h2oParam = allParameters.find(p => p.sample_definition_id === sampleId && (p.code === 'H2O' || p.code === 'Moisture' || p.code === 'KA'));
        const initialParams = h2oParam ? [h2oParam.code] : ['H2O']; // Fallback to 'H2O' code even if not strictly found, or leave empty? Better to assume H2O is desired.

        const newItem: FeederConfigItem = {
            sampleId: sampleId,
            paramCodes: initialParams
        };
        onUpdateFeederConfig([...feederConfig, newItem]);
        setSelectedSampleToAdd('');
    };

    const handleRemoveFeeder = (sampleId: string) => {
        onUpdateFeederConfig(feederConfig.filter(f => f.sampleId !== sampleId));
    };

    const handleUpdateFeederParams = (sampleId: string, newParamCodes: string[]) => {
        const updated = feederConfig.map(f =>
            f.sampleId === sampleId ? { ...f, paramCodes: newParamCodes } : f
        );
        onUpdateFeederConfig(updated);
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-colors">
            <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh] animate-fade-in-up transition-colors">

                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-slate-800 transition-colors">
                    <div>
                        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Report Configuration</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400">Customize columns and data sources</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-8">

                    {/* Section 1: Quality Parameters Visibility */}
                    <section>
                        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300 mb-4 uppercase tracking-wider">
                            <Eye size={16} className="text-emerald-500 dark:text-emerald-400" />
                            Quality Parameters Visibility
                        </h4>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            {availableParams.map(param => {
                                const isHidden = hiddenParamCodes.includes(param.code);
                                return (
                                    <button
                                        key={param.id}
                                        onClick={() => onToggleParam(param.code)}
                                        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-sm transition-all ${isHidden
                                            ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                                            : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 font-medium shadow-sm'
                                            }`}
                                    >
                                        <span>{param.name}</span>
                                        {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                                    </button>
                                );
                            })}
                        </div>
                    </section>

                    {/* Section 2: Feeder & Parameter Selection */}
                    <section>
                        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300 mb-4 uppercase tracking-wider">
                            <FlaskConical size={16} className="text-blue-500 dark:text-blue-400" />
                            Feeder & Parameter Selection
                        </h4>

                        <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-xl p-4 mb-4 transition-colors">
                            <div className="flex flex-col md:flex-row gap-3">
                                <div className="flex-1">
                                    <label className="block text-xs font-bold text-blue-700 dark:text-blue-400 mb-1">Add Feeder Material</label>
                                    <select
                                        value={selectedSampleToAdd}
                                        onChange={(e) => setSelectedSampleToAdd(e.target.value)}
                                        className="w-full text-sm border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 dark:text-slate-200"
                                    >
                                        <option value="" className="dark:bg-slate-900">-- Select Material --</option>
                                        {availableSamples.map(s => (
                                            <option key={s.id} value={s.id} className="dark:bg-slate-900">{s.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex items-end">
                                    <button
                                        onClick={() => {
                                            if (selectedSampleToAdd) {
                                                handleAddFeeder(selectedSampleToAdd);
                                            }
                                        }}
                                        disabled={!selectedSampleToAdd}
                                        className="px-4 py-2 bg-blue-600 dark:bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-all"
                                    >
                                        <Plus size={16} /> Add Feeder
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Selected Feeders List */}
                        {feederConfig.length > 0 ? (
                            <div className="space-y-3">
                                {feederConfig.map(item => {
                                    const sample = availableFeederSamples.find(s => s.id === item.sampleId)
                                        // Fallback if sample not found (e.g. inactive?)
                                        || { id: item.sampleId, name: 'Unknown Sample' } as SampleDefinition;

                                    // Get params for THIS sample
                                    const sampleParams = allParameters.filter(p => p.sample_definition_id === item.sampleId);

                                    // If no params found (maybe raw material record doesn't have defined params?), fallback to standard options?
                                    // Or assume they exist. Let's provide H2O as a hardcoded option if list is empty?
                                    // Ideally `allParameters` has everything.

                                    const paramOptions: Option[] = sampleParams.map(p => ({
                                        value: p.code,
                                        label: p.name
                                    }));

                                    // Add common fallbacks if list is empty or specific codes missing?
                                    // For now, trust the DB params.

                                    return (
                                        <div key={item.sampleId} className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                <div className="flex items-center gap-3 min-w-[200px]">
                                                    <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold text-xs transition-colors">
                                                        F
                                                    </div>
                                                    <span className="font-bold text-slate-700 dark:text-slate-200">{sample.name}</span>
                                                </div>

                                                <div className="flex-1 w-full md:w-auto">
                                                    <label className="block text-[10px] uppercase font-bold text-slate-400 dark:text-slate-500 mb-1">Selected Parameters</label>
                                                    <MultiSelect
                                                        options={paramOptions}
                                                        value={item.paramCodes}
                                                        onChange={(newVal) => handleUpdateFeederParams(item.sampleId, newVal)}
                                                        placeholder="Select params (e.g. H2O, CaO)..."
                                                        className="w-full"
                                                    />
                                                </div>

                                                <button
                                                    onClick={() => handleRemoveFeeder(item.sampleId)}
                                                    className="p-2 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors self-end md:self-center"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-center py-8 text-slate-400 dark:text-slate-500 text-sm border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-900/50 transition-colors">
                                No feeder materials added.
                            </div>
                        )}
                    </section>
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-2xl flex justify-end transition-colors">
                    <button
                        onClick={onClose}
                        className="px-6 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl font-medium hover:bg-slate-800 dark:hover:bg-white transition-shadow shadow-lg shadow-slate-200 dark:shadow-none hover:shadow-xl"
                    >
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
};
