/**
 * PermissionConfigModal - Granular RBAC Permission Configuration
 * Allows admins to configure detailed permissions for each user
 */

import React, { useState, useEffect } from 'react';
import { X, Check, Shield, Factory, FileText, Settings, Activity, ChevronRight, CheckSquare, Square, Loader2 } from 'lucide-react';
import {
    UserProfile,
    Plant,
    ProductionUnit,
    SubUnit,
    GranularPermissions,
    FeaturePermissions,
    ReportPermissions,
    ConfigPermissions,
    AnalysisPermissions,
    PermissionLevel
} from '../../types';
import { api } from '../../services/apiProvider';

interface Props {
    user: UserProfile;
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    onClose: () => void;
    onSave: (userId: string, permissions: GranularPermissions) => Promise<void>;
}

type TabType = 'features' | 'scope' | 'reports' | 'config' | 'analysis';

const FEATURE_LABELS: Record<keyof FeaturePermissions, string> = {
    dashboard: 'Dashboard',
    input_data: 'Input Data (Legacy)',
    input_data_hourly: 'Input Data (Hourly)',
    input_data_daily: 'Input Data (Daily/Composite)',
    analysis: 'Analysis (Overview)',
    report: 'Report',
    sampel_kontrol: 'Sampel Kontrol',
    offline_input: 'Offline Input',
    data_qa: 'Data QA',
    configuration: 'Configuration',
    ncqr: 'NCQR Incident',
};

const REPORT_LABELS: Record<keyof ReportPermissions, string> = {
    tabular: 'Tabular Report',
    cement_quality: 'Mutu Semen',
    moisture: 'Moisture Report',
    clinker_qaf: 'QAF Clinker',
    qisi: 'QISI Dashboard',
    qaf_report: 'QAF Report',
};

const CONFIG_LABELS: Record<keyof ConfigPermissions, string> = {
    organization: 'Organization',
    parameters: 'Parameters',
    moisture: 'Moisture Config',
    hourly_report: 'Hourly Report',
    whatsapp: 'WhatsApp Recipients',
    quality_targets: 'Quality Targets',
    user_management: 'User Management',
    backup_restore: 'Backup & Restore',
    system: 'System',
};

const ANALYSIS_LABELS: Record<keyof AnalysisPermissions, string> = {
    trends: 'Trends',
    histogram: 'Histogram',
    lab_comparison: 'Komparasi QA-QC',
    executive_summary: 'Executive Summary',
    browser_sampel: 'Browser Sampel',
    abnormality: 'Abnormalitas',
    composite: 'Composite XRD/XRF',
    coating_behavior: 'Coating Behavior',
    cement_evaluation: 'Evaluasi Mutu Semen',
    psd_analysis: 'PSD Analysis',
};

const PERMISSION_LEVELS: { value: PermissionLevel; label: string; color: string }[] = [
    { value: 'none', label: 'None', color: 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-slate-500' },
    { value: 'view', label: 'View', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400' },
    { value: 'edit', label: 'Edit', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' },
    { value: 'full', label: 'Full', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' },
];

export const PermissionConfigModal: React.FC<Props> = ({
    user,
    plants,
    units,
    subUnits,
    onClose,
    onSave,
}) => {
    const [activeTab, setActiveTab] = useState<TabType>('features');
    const [isSaving, setIsSaving] = useState(false);

    // Initialize permissions from user's existing access_rules
    const initialPermissions: GranularPermissions = user.access_rules?.permissions ?? {};

    const [features, setFeatures] = useState<FeaturePermissions>(initialPermissions.features ?? {});
    const [scope, setScope] = useState<{ plants: string[]; units: string[]; sub_units: string[] }>({
        plants: initialPermissions.scope?.plants ?? user.access_rules?.allowed_plants ?? user.access_rules?.plants ?? [],
        units: initialPermissions.scope?.units ?? [],
        sub_units: initialPermissions.scope?.sub_units ?? [],
    });
    // Initialize reports with explicit booleans (default: all enabled)
    const [reports, setReports] = useState<ReportPermissions>(() => {
        const existing = initialPermissions.reports ?? {};
        return {
            tabular: existing.tabular ?? true,
            cement_quality: existing.cement_quality ?? true,
            moisture: existing.moisture ?? true,
            clinker_qaf: existing.clinker_qaf ?? true,
            qisi: existing.qisi ?? true,
            qaf_report: existing.qaf_report ?? true,
        };
    });
    const [configTabs, setConfigTabs] = useState<ConfigPermissions>(initialPermissions.config_tabs ?? {});
    // Initialize analysis with explicit booleans (default: all enabled)
    const [analysis, setAnalysis] = useState<AnalysisPermissions>(() => {
        const existing = initialPermissions.analysis ?? {};
        return {
            trends: existing.trends ?? true,
            histogram: existing.histogram ?? true,
            lab_comparison: existing.lab_comparison ?? true,
            executive_summary: existing.executive_summary ?? true,
            browser_sampel: existing.browser_sampel ?? true,
            abnormality: existing.abnormality ?? true,
            composite: existing.composite ?? true,
            coating_behavior: existing.coating_behavior ?? true,
            cement_evaluation: existing.cement_evaluation ?? false,
            psd_analysis: existing.psd_analysis ?? false,
        };
    });

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const permissions: GranularPermissions = {
                features: Object.keys(features).length > 0 ? features : undefined,
                scope: initialPermissions.scope || scope.plants.length || scope.units.length || scope.sub_units.length
                    ? { ...initialPermissions.scope, ...scope }
                    : undefined,
                reports: Object.keys(reports).length > 0 ? reports : undefined,
                config_tabs: Object.keys(configTabs).length > 0 ? configTabs : undefined,
                analysis: Object.keys(analysis).length > 0 ? analysis : undefined,
            };
            await onSave(user.id, permissions);
            onClose();
        } catch (e) {
            console.error('Failed to save permissions:', e);
        } finally {
            setIsSaving(false);
        }
    };

    // Feature permission toggle
    const setFeatureLevel = (key: keyof FeaturePermissions, level: PermissionLevel) => {
        setFeatures(prev => ({ ...prev, [key]: level }));
    };

    // Scope toggles
    const toggleScopePlant = (plantId: string) => {
        if (plantId === '*') {
            setScope({ plants: scope.plants.includes('*') ? [] : ['*'], units: [], sub_units: [] });
        } else {
            const newPlants = scope.plants.includes(plantId)
                ? scope.plants.filter(id => id !== plantId)
                : [...scope.plants.filter(id => id !== '*'), plantId];
            setScope({ ...scope, plants: newPlants });
        }
    };

    // Report toggles - simple boolean toggle
    const toggleReport = (key: keyof ReportPermissions) => {
        setReports(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    // Config tab toggles
    const toggleConfigTab = (key: keyof ConfigPermissions) => {
        setConfigTabs(prev => ({ ...prev, [key]: !prev[key] }));
    };

    // Analysis toggles - simple boolean toggle
    const toggleAnalysis = (key: keyof AnalysisPermissions) => {
        setAnalysis(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
        { id: 'features', label: 'Features', icon: <Shield size={14} /> },
        { id: 'scope', label: 'Scope', icon: <Factory size={14} /> },
        { id: 'reports', label: 'Reports', icon: <FileText size={14} /> },
        { id: 'config', label: 'Config Tabs', icon: <Settings size={14} /> },
        { id: 'analysis', label: 'Analysis', icon: <Activity size={14} /> },
    ];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 backdrop-blur-[2px]">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col border dark:border-slate-800 animate-zoom-in">
                {/* Header */}
                <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex justify-between items-center">
                    <div>
                        <h3 className="text-lg font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2">
                            <Shield size={20} className="text-purple-500" />
                            Granular Permissions
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                            Configure detailed access for <span className="font-bold text-gray-700 dark:text-slate-300">{user.full_name}</span>
                        </p>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-gray-200 dark:border-slate-800 px-4 overflow-x-auto">
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all whitespace-nowrap
                                ${activeTab === tab.id
                                    ? 'border-purple-500 text-purple-600 dark:text-purple-400'
                                    : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200'
                                }`}
                        >
                            {tab.icon}
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6">
                    {/* Features Tab */}
                    {activeTab === 'features' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 dark:text-slate-400 mb-4">
                                Set permission level for each application feature. Override role defaults with granular control.
                            </p>
                            {(Object.keys(FEATURE_LABELS) as (keyof FeaturePermissions)[]).map(key => (
                                <div key={key} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-slate-800/50 rounded-lg">
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-200">{FEATURE_LABELS[key]}</span>
                                    <div className="flex gap-1">
                                        {PERMISSION_LEVELS.map(level => (
                                            <button
                                                key={level.value}
                                                onClick={() => setFeatureLevel(key, level.value)}
                                                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all border
                                                    ${features[key] === level.value
                                                        ? `${level.color} border-current`
                                                        : 'bg-white dark:bg-slate-900 text-gray-400 dark:text-slate-500 border-gray-200 dark:border-slate-700 hover:border-gray-400 dark:hover:border-slate-500'
                                                    }`}
                                            >
                                                {level.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Scope Tab */}
                    {activeTab === 'scope' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 dark:text-slate-400 mb-4">
                                Select which plants, units, and sub-units this user can access.
                            </p>
                            {/* All Plants Toggle */}
                            <label className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg cursor-pointer border border-blue-200 dark:border-blue-800">
                                {scope.plants.includes('*')
                                    ? <CheckSquare size={18} className="text-blue-600 dark:text-blue-400" />
                                    : <Square size={18} className="text-gray-300 dark:text-slate-600" />
                                }
                                <span className="text-sm font-bold text-blue-700 dark:text-blue-300">All Plants (Global Access)</span>
                                <input
                                    type="checkbox"
                                    className="hidden"
                                    checked={scope.plants.includes('*')}
                                    onChange={() => toggleScopePlant('*')}
                                />
                            </label>

                            {/* Individual Plants */}
                            {!scope.plants.includes('*') && (
                                <div className="space-y-2 mt-4">
                                    {plants.map(plant => (
                                        <label key={plant.id} className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-slate-800/50 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
                                            {scope.plants.includes(plant.id)
                                                ? <CheckSquare size={18} className="text-blue-600 dark:text-blue-400" />
                                                : <Square size={18} className="text-gray-300 dark:text-slate-600" />
                                            }
                                            <span className="text-sm font-medium text-gray-700 dark:text-slate-200">{plant.name}</span>
                                            <input
                                                type="checkbox"
                                                className="hidden"
                                                checked={scope.plants.includes(plant.id)}
                                                onChange={() => toggleScopePlant(plant.id)}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Reports Tab */}
                    {activeTab === 'reports' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 dark:text-slate-400 mb-4">
                                Enable or disable access to specific report types.
                            </p>
                            {(Object.keys(REPORT_LABELS) as (keyof ReportPermissions)[]).map(key => (
                                <label key={key} className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-slate-800/50 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
                                    {!!reports[key]
                                        ? <CheckSquare size={18} className="text-emerald-600 dark:text-emerald-400" />
                                        : <Square size={18} className="text-gray-300 dark:text-slate-600" />
                                    }
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-200">{REPORT_LABELS[key]}</span>
                                    <input
                                        type="checkbox"
                                        className="hidden"
                                        checked={!!reports[key]}
                                        onChange={() => toggleReport(key)}
                                    />
                                </label>
                            ))}
                        </div>
                    )}

                    {/* Config Tabs Tab */}
                    {activeTab === 'config' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 dark:text-slate-400 mb-4">
                                For <span className="font-bold">Manager</span> role: Select which configuration tabs are accessible.
                            </p>
                            {user.role !== 'manager' && (
                                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg text-sm text-amber-700 dark:text-amber-300">
                                    ⚠️ Config tab permissions only apply to <strong>Manager</strong> role. Current role: <strong>{user.role}</strong>
                                </div>
                            )}
                            {(Object.keys(CONFIG_LABELS) as (keyof ConfigPermissions)[]).map(key => (
                                <label key={key} className={`flex items-center gap-3 p-3 bg-gray-50 dark:bg-slate-800/50 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors ${user.role !== 'manager' ? 'opacity-50' : ''}`}>
                                    {configTabs[key]
                                        ? <CheckSquare size={18} className="text-purple-600 dark:text-purple-400" />
                                        : <Square size={18} className="text-gray-300 dark:text-slate-600" />
                                    }
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-200">{CONFIG_LABELS[key]}</span>
                                    <input
                                        type="checkbox"
                                        className="hidden"
                                        checked={!!configTabs[key]}
                                        onChange={() => toggleConfigTab(key)}
                                        disabled={user.role !== 'manager'}
                                    />
                                </label>
                            ))}
                        </div>
                    )}

                    {/* Analysis Tab */}
                    {activeTab === 'analysis' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 dark:text-slate-400 mb-4">
                                Enable or disable access to specific analysis features.
                            </p>
                            {(Object.keys(ANALYSIS_LABELS) as (keyof AnalysisPermissions)[]).map(key => (
                                <label key={key} className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-slate-800/50 rounded-lg cursor-pointer hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors">
                                    {!!analysis[key]
                                        ? <CheckSquare size={18} className="text-teal-600 dark:text-teal-400" />
                                        : <Square size={18} className="text-gray-300 dark:text-slate-600" />
                                    }
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-200">{ANALYSIS_LABELS[key]}</span>
                                    <input
                                        type="checkbox"
                                        className="hidden"
                                        checked={!!analysis[key]}
                                        onChange={() => toggleAnalysis(key)}
                                    />
                                </label>
                            ))}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-gray-200 dark:border-slate-800 flex justify-end gap-3 bg-gray-50 dark:bg-slate-900/50">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-gray-600 dark:text-slate-400 hover:bg-gray-200 dark:hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={isSaving}
                        className="px-5 py-2 bg-purple-600 dark:bg-purple-700 text-white hover:bg-purple-700 dark:hover:bg-purple-600 rounded-lg text-sm font-medium transition-all flex items-center gap-2 disabled:opacity-60"
                    >
                        {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                        {isSaving ? 'Saving...' : 'Save Permissions'}
                    </button>
                </div>
            </div>
        </div>
    );
};
