import React, { useState, useEffect } from 'react';
import { X, Save, Layers, Activity, BarChart3, Calculator, CheckSquare } from 'lucide-react';
import { AnalysisParameter, SampleDefinition } from '../../types';
import { MultiSelect, Option } from '../ui/MultiSelect';
import { ExecutiveReportConfigItem, executiveReport } from '../../services/api/executiveReport';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    plantId: string;
    allSamples: SampleDefinition[];
    allParameters: AnalysisParameter[];
    onConfigChange: () => void; // Trigger refresh in parent
}

const SECTIONS = ['rawmeal', 'kilnfeed', 'clinker', 'cement'] as const;

export const ExecutiveReportConfigModal: React.FC<Props> = ({
    isOpen,
    onClose,
    plantId,
    allSamples,
    allParameters,
    onConfigChange
}) => {
    const [loading, setLoading] = useState(false);
    const [activeSection, setActiveSection] = useState<typeof SECTIONS[number]>('rawmeal');
    const [configs, setConfigs] = useState<Record<string, Partial<ExecutiveReportConfigItem>>>({});
    const [saving, setSaving] = useState(false);

    // Load existing config on mount/open
    useEffect(() => {
        if (isOpen && plantId) {
            loadConfig();
        }
    }, [isOpen, plantId]);

    const loadConfig = async () => {
        setLoading(true);
        try {
            const data = await executiveReport.getConfig(plantId);
            const configMap: Record<string, Partial<ExecutiveReportConfigItem>> = {};

            // Initialize with defaults if not found
            SECTIONS.forEach(sec => {
                const found = data.find(d => d.section === sec);
                configMap[sec] = found || {
                    plant_id: plantId,
                    section: sec,
                    chart_parameter_ids: [],
                    summary_parameter_ids: [],
                    qaf_parameter_ids: []
                };
            });

            setConfigs(configMap);
        } catch (e) {
            console.error("Failed to load config", e);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            await Promise.all(
                Object.values(configs).map(cfg => {
                    if (!cfg.section) return Promise.resolve();
                    return executiveReport.saveConfig({
                        plant_id: plantId,
                        section: cfg.section as any,
                        chart_parameter_ids: cfg.chart_parameter_ids,
                        summary_parameter_ids: cfg.summary_parameter_ids,
                        qaf_parameter_ids: cfg.qaf_parameter_ids
                    });
                })
            );
            onConfigChange();
            onClose();
        } catch (e) {
            console.error("Failed to save config", e);
            alert("Failed to save configuration");
        } finally {
            setSaving(false);
        }
    };

    const updateConfig = (field: keyof ExecutiveReportConfigItem, value: any) => {
        setConfigs(prev => ({
            ...prev,
            [activeSection]: {
                ...prev[activeSection],
                [field]: value
            }
        }));
    };

    // Filter parameters relevant to the current active section
    const sectionParameters = React.useMemo(() => {
        // Basic heuristic to filter samples by section name
        // Adjust logic as needed strictly or loosely
        const sectionKeywords: Record<string, string[]> = {
            rawmeal: ['rawmeal', 'raw meal', 'umpan', 'baku', 'rm', 'raw_meal'],
            kilnfeed: ['kiln', 'feed', 'kf', 'hotfeed'],
            clinker: ['clinker', 'klinker', 'ln', 'terak', 'cl'],
            cement: ['cement', 'semen', 'finish', 'fm', 'opc', 'pcc', 'ppc', 'cm']
        };

        const keywords = sectionKeywords[activeSection];

        // Helper for regex matching
        const matchesKeyword = (text: string, kw: string) => {
            try {
                // Escape special regex chars if any (basic ones here)
                const safeKw = kw.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
                // Word boundary check
                const regex = new RegExp(`\\b${safeKw}\\b`, 'i');
                return regex.test(text);
            } catch {
                return text.includes(kw);
            }
        };

        // Find relevant samples first
        const relevantSamples = allSamples.filter(s => {
            const text = `${s.name} ${s.category || ''}`.toLowerCase();
            return keywords.some(k => matchesKeyword(text, k));
        });

        const relevantSampleIds = relevantSamples.map(s => s.id);

        // Filter params
        return allParameters
            .filter(p => relevantSampleIds.includes(p.sample_definition_id))
            .map(p => {
                const sampleName = relevantSamples.find(s => s.id === p.sample_definition_id)?.name || '';
                return {
                    ...p,
                    displayName: `${sampleName} - ${p.name}`
                };
            })
            .sort((a, b) => a.displayName.localeCompare(b.displayName));

    }, [activeSection, allSamples, allParameters]);

    const paramOptions: Option[] = sectionParameters.map(p => ({
        value: p.id,
        label: p.displayName
    }));

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[90vh] animate-fade-in-up">

                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-slate-100">
                    <div>
                        <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                            <Layers className="text-blue-600" size={24} />
                            Executive Report Configuration
                        </h3>
                        <p className="text-sm text-slate-500">Configure parameters for {SECTIONS.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(', ')}</p>
                    </div>
                    <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 flex overflow-hidden">
                    {/* Sidebar Tabs */}
                    <div className="w-48 bg-slate-50 border-r border-slate-100 flex flex-col p-2 space-y-1">
                        {SECTIONS.map(sec => (
                            <button
                                key={sec}
                                onClick={() => setActiveSection(sec)}
                                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-left transition-all ${activeSection === sec
                                    ? 'bg-white text-blue-600 shadow-sm ring-1 ring-blue-100'
                                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                                    }`}
                            >
                                <div className={`w-2 h-8 rounded-full ${activeSection === sec ? 'bg-blue-500' : 'bg-transparent'}`} />
                                <span className="capitalize">{sec}</span>
                            </button>
                        ))}
                    </div>

                    {/* Config Area */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-white">

                        {loading ? (
                            <div className="flex items-center justify-center h-full text-slate-400">Loading config...</div>
                        ) : (
                            <>
                                {/* 1. Trend Charts */}
                                <section>
                                    <div className="flex items-center gap-2 mb-3">
                                        <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
                                            <Activity size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700">Trend Charts</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 mb-2">Select parameters to display as trend charts (sparklines) for the current month.</p>
                                    <MultiSelect
                                        options={paramOptions}
                                        value={configs[activeSection]?.chart_parameter_ids || []}
                                        onChange={(v) => updateConfig('chart_parameter_ids', v)}
                                        placeholder="Select Parameters for Charts..."
                                    />
                                </section>

                                {/* 2. Statistical Summary */}
                                <section>
                                    <div className="flex items-center gap-2 mb-3">
                                        <div className="p-2 bg-purple-100 text-purple-600 rounded-lg">
                                            <BarChart3 size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700">Daily Statistics</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 mb-2">Select parameters to show Min, Max, Avg, and SD for the selected day.</p>
                                    <MultiSelect
                                        options={paramOptions}
                                        value={configs[activeSection]?.summary_parameter_ids || []}
                                        onChange={(v) => updateConfig('summary_parameter_ids', v)}
                                        placeholder="Select Parameters for Statistics..."
                                    />
                                </section>

                                {/* 3. QAF Fulfillment */}
                                <section>
                                    <div className="flex items-center gap-2 mb-3">
                                        <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg">
                                            <Calculator size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700">QAF Fulfillment</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 mb-2">Select parameters that contribute to the Quality Assurance Factor (QAF) calculation.</p>
                                    <MultiSelect
                                        options={paramOptions}
                                        value={configs[activeSection]?.qaf_parameter_ids || []}
                                        onChange={(v) => updateConfig('qaf_parameter_ids', v)}
                                        placeholder="Select QAF Parameters..."
                                    />
                                </section>
                            </>
                        )}

                    </div>
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex justify-end gap-3">
                    <button onClick={onClose} className="px-4 py-2 text-slate-500 font-medium hover:text-slate-700">
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || loading}
                        className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 transition-all shadow-lg shadow-blue-200 hover:shadow-xl"
                    >
                        <Save size={18} />
                        {saving ? 'Saving...' : 'Save Configuration'}
                    </button>
                </div>
            </div>
        </div>
    );
};
