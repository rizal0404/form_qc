import React, { useState, useEffect } from 'react';
import { X, Save, Layers, Activity, BarChart3, Calculator, Settings2, Layout } from 'lucide-react';
import { AnalysisParameter, SampleDefinition } from '../../types';
import { MultiSelect, Option } from '../ui/MultiSelect';
import { ExecutiveReportConfigItem, executiveReport, LayoutConfig, DEFAULT_LAYOUT_CONFIG } from '../../services/api/executiveReport';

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
                    qaf_parameter_ids: [],
                    histogram_parameter_ids: [],
                    layout_config: DEFAULT_LAYOUT_CONFIG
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
                (Object.values(configs) as Partial<ExecutiveReportConfigItem>[]).map(cfg => {
                    if (!cfg.section) return Promise.resolve();
                    return executiveReport.saveConfig({
                        plant_id: plantId,
                        section: cfg.section as any,
                        chart_parameter_ids: cfg.chart_parameter_ids,
                        summary_parameter_ids: cfg.summary_parameter_ids,
                        qaf_parameter_ids: cfg.qaf_parameter_ids,
                        histogram_parameter_ids: cfg.histogram_parameter_ids,
                        layout_config: cfg.layout_config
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

    const updateLayoutConfig = (field: keyof LayoutConfig, value: any) => {
        setConfigs(prev => {
            const currentLayout = prev[activeSection]?.layout_config || DEFAULT_LAYOUT_CONFIG;
            return {
                ...prev,
                [activeSection]: {
                    ...prev[activeSection],
                    layout_config: {
                        ...currentLayout,
                        [field]: value
                    }
                }
            };
        });
    };

    const currentLayoutConfig = configs[activeSection]?.layout_config || DEFAULT_LAYOUT_CONFIG;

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
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-all">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col h-[90vh] border border-gray-200 dark:border-slate-800 animate-fade-in-up transition-all">

                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-slate-800 transition-colors">
                    <div>
                        <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 transition-colors">
                            <Layers className="text-blue-600 dark:text-blue-400" size={24} />
                            Executive Report Configuration
                        </h3>
                        <p className="text-sm text-slate-500 dark:text-slate-500 transition-colors">Configure parameters for {SECTIONS.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(', ')}</p>
                    </div>
                    <button onClick={onClose} className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 flex overflow-hidden">
                    {/* Sidebar Tabs */}
                    <div className="w-48 bg-slate-50 dark:bg-slate-800/50 border-r border-slate-100 dark:border-slate-800 flex flex-col p-2 space-y-1 transition-colors">
                        {SECTIONS.map(sec => (
                            <button
                                key={sec}
                                onClick={() => setActiveSection(sec)}
                                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-left transition-all ${activeSection === sec
                                    ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm ring-1 ring-blue-100 dark:ring-blue-900/30'
                                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-300'
                                    }`}
                            >
                                <div className={`w-2 h-8 rounded-full transition-colors ${activeSection === sec ? 'bg-blue-500 dark:bg-blue-400' : 'bg-transparent'}`} />
                                <span className="capitalize">{sec}</span>
                            </button>
                        ))}
                    </div>

                    {/* Config Area */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-white dark:bg-slate-900 transition-colors">

                        {loading ? (
                            <div className="flex items-center justify-center h-full text-slate-400 dark:text-slate-500 transition-colors">Loading config...</div>
                        ) : (
                            <>
                                {/* 1. Trend Charts */}
                                <section>
                                    <div className="flex items-center gap-2 mb-3">
                                        <div className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg transition-colors">
                                            <Activity size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">Trend Charts</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-500 mb-2 transition-colors">Select parameters to display as trend charts (sparklines) for the current month.</p>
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
                                        <div className="p-2 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-lg transition-colors">
                                            <BarChart3 size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">Daily Statistics</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-500 mb-2 transition-colors">Select parameters to show Min, Max, Avg, and SD for the selected day.</p>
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
                                        <div className="p-2 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-lg transition-colors">
                                            <Calculator size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">QAF Fulfillment</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-500 mb-2 transition-colors">Select parameters that contribute to the Quality Assurance Factor (QAF) calculation.</p>
                                    <MultiSelect
                                        options={paramOptions}
                                        value={configs[activeSection]?.qaf_parameter_ids || []}
                                        onChange={(v) => updateConfig('qaf_parameter_ids', v)}
                                        placeholder="Select QAF Parameters..."
                                    />
                                </section>

                                {/* 4. Histogram Charts */}
                                <section>
                                    <div className="flex items-center gap-2 mb-3">
                                        <div className="p-2 bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 rounded-lg transition-colors">
                                            <BarChart3 size={18} className="rotate-90" />
                                        </div>
                                        <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">Histogram Charts</h4>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-500 mb-2 transition-colors">Select parameters to display as histogram distribution charts.</p>
                                    <MultiSelect
                                        options={paramOptions}
                                        value={configs[activeSection]?.histogram_parameter_ids || []}
                                        onChange={(v) => updateConfig('histogram_parameter_ids', v)}
                                        placeholder="Select Parameters for Histogram..."
                                    />
                                </section>

                                {/* 5. Layout Configuration */}
                                <section className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-100 dark:border-slate-700">
                                    <div className="flex items-center gap-2 mb-4">
                                        <div className="p-2 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg transition-colors">
                                            <Layout size={18} />
                                        </div>
                                        <h4 className="font-bold text-slate-700 dark:text-slate-200 transition-colors">Layout Options</h4>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                        {/* Columns */}
                                        <div>
                                            <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Chart Columns</label>
                                            <select
                                                value={currentLayoutConfig.columns}
                                                onChange={(e) => updateLayoutConfig('columns', parseInt(e.target.value) as 1 | 2 | 3)}
                                                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500/20 outline-none transition-colors text-slate-700 dark:text-slate-200"
                                            >
                                                <option value={1}>1 Column</option>
                                                <option value={2}>2 Columns</option>
                                                <option value={3}>3 Columns</option>
                                            </select>
                                        </div>

                                        {/* Chart Size */}
                                        <div>
                                            <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">Chart Size</label>
                                            <select
                                                value={currentLayoutConfig.chart_size}
                                                onChange={(e) => updateLayoutConfig('chart_size', e.target.value as 'small' | 'medium' | 'large')}
                                                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500/20 outline-none transition-colors text-slate-700 dark:text-slate-200"
                                            >
                                                <option value="small">Small</option>
                                                <option value="medium">Medium</option>
                                                <option value="large">Large</option>
                                            </select>
                                        </div>
                                    </div>

                                    {/* Section Visibility */}
                                    <div className="mt-4">
                                        <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 block">Show Sections</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            {[
                                                { key: 'show_qaf', label: 'QAF Fulfillment' },
                                                { key: 'show_summary', label: 'Quality Summary' },
                                                { key: 'show_trend', label: 'Trend Charts' },
                                                { key: 'show_histogram', label: 'Histogram Charts' },
                                                { key: 'show_abnormality', label: 'Abnormality Notes' }
                                            ].map(({ key, label }) => (
                                                <label key={key} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        checked={(currentLayoutConfig as any)[key]}
                                                        onChange={(e) => updateLayoutConfig(key as keyof LayoutConfig, e.target.checked)}
                                                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 dark:bg-slate-700"
                                                    />
                                                    {label}
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </section>
                            </>
                        )}

                    </div>
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-2xl flex justify-end gap-3 transition-colors">
                    <button onClick={onClose} className="px-4 py-2 text-slate-500 dark:text-slate-400 font-medium hover:text-slate-700 dark:hover:text-slate-300 transition-colors">
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={saving || loading}
                        className="flex items-center gap-2 px-6 py-2 bg-blue-600 dark:bg-blue-700 text-white rounded-xl font-medium hover:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-50 transition-all shadow-lg shadow-blue-200 dark:shadow-blue-900/40 hover:shadow-xl"
                    >
                        <Save size={18} />
                        {saving ? 'Saving...' : 'Save Configuration'}
                    </button>
                </div>
            </div>
        </div>
    );
};
