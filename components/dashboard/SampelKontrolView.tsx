import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../services/api/controlSample';
import ControlSampleTypeConfig from '../SampelKontrol/Configuration/ControlSampleTypeConfig';
import ParameterConfig from '../SampelKontrol/Configuration/ParameterConfig';
import TrueValueConfig from '../SampelKontrol/Configuration/TrueValueConfig';
import ChartConfig from '../SampelKontrol/Configuration/ChartConfig';
import InputDataModal from '../SampelKontrol/InputData/InputDataModal';
import EntryHistory from '../SampelKontrol/InputData/EntryHistory';
import MonthlyReport from '../SampelKontrol/Reports/MonthlyReport';
import ControlChart from '../SampelKontrol/Visualization/ControlChart';
import ParameterSelector from '../SampelKontrol/Visualization/ParameterSelector';
import type { ControlSampleType, Plant, UserProfile } from '../../types';
import { ClipboardList, FileText, BarChart3, Settings, FlaskConical, Layout, Plus, Database } from 'lucide-react';

type TabId = 'input' | 'report' | 'chart' | 'config';

interface Props {
    plants: Plant[];
    selectedPlantId: string;
    userProfile: UserProfile | null;
}

export const SampelKontrolView: React.FC<Props> = ({ plants, selectedPlantId, userProfile }) => {
    const [activeTab, setActiveTab] = useState<TabId>('input');
    const [controlSampleTypes, setControlSampleTypes] = useState<ControlSampleType[]>([]);
    const [selectedType, setSelectedType] = useState<ControlSampleType | null>(null);
    const [selectedParameter, setSelectedParameter] = useState<string>('');
    const [showInputModal, setShowInputModal] = useState(false);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (selectedPlantId) {
            loadControlSampleTypes();
        } else {
            setControlSampleTypes([]);
            setSelectedType(null);
        }
    }, [selectedPlantId]);

    const loadControlSampleTypes = async () => {
        if (!selectedPlantId) return;
        setLoading(true);
        try {
            const data = await controlSampleApi.types.getByPlant(selectedPlantId);
            setControlSampleTypes(data);
            if (data.length > 0 && !selectedType) {
                setSelectedType(data[0]);
            }
        } catch (err) {
            console.error('Failed to load control sample types:', err);
        } finally {
            setLoading(false);
        }
    };

    const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
        { id: 'input', label: 'Input', icon: <ClipboardList size={16} /> },
        { id: 'report', label: 'Report', icon: <FileText size={16} /> },
        { id: 'chart', label: 'Chart', icon: <BarChart3 size={16} /> },
        ...(userProfile?.role === 'admin' ? [{ id: 'config' as TabId, label: 'Config', icon: <Settings size={16} /> }] : []),
    ];

    return (
        <div className="space-y-6">
            {/* Header with sample type selector and tabs */}
            <div className="bg-white dark:bg-slate-900/60 backdrop-blur-md rounded-[2rem] shadow-sm border border-slate-200 dark:border-slate-800/60 p-5 transition-all duration-300">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-blue-600/10 dark:bg-blue-600/20 rounded-xl flex items-center justify-center text-blue-600 dark:text-blue-400">
                            <FlaskConical size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">
                                Sampel Kontrol
                            </h2>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">SQC Overview</p>
                        </div>
                    </div>

                    {/* Sample Type Selector */}
                    <div className="flex items-center gap-3">
                        {loading && (
                            <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                        )}
                        {selectedPlantId && controlSampleTypes.length > 0 && (
                            <div className="relative group">
                                <select
                                    value={selectedType?.id || ''}
                                    onChange={(e) => {
                                        const type = controlSampleTypes.find(t => t.id === e.target.value);
                                        setSelectedType(type || null);
                                        setSelectedParameter('');
                                    }}
                                    className="appearance-none bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer min-w-[200px]"
                                >
                                    <option value="">Select Sample Type</option>
                                    {controlSampleTypes.map(t => (
                                        <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                                    ))}
                                </select>
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                                    <Layout size={14} />
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                    {tabs.map(tab => {
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl transition-all duration-200 whitespace-nowrap
                                    ${isActive
                                        ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                        : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/50'
                                    }`}
                            >
                                {tab.icon}
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Content Area */}
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                {!selectedPlantId ? (
                    <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
                        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                            <Layout size={32} />
                        </div>
                        <p className="font-medium">Please select a plant from the header to get started.</p>
                    </div>
                ) : activeTab === 'input' ? (
                    <div className="space-y-6">
                        {/* Actions Header */}
                        <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row justify-between items-center gap-4">
                            <div>
                                <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">Data Harian</h2>
                                <p className="text-sm text-slate-500 dark:text-slate-400 font-medium">Kelola dan input data sampel kontrol harian</p>
                            </div>

                            <button
                                onClick={() => setShowInputModal(true)}
                                disabled={!selectedType}
                                className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed group"
                            >
                                <Plus size={20} className="group-hover:rotate-90 transition-transform" />
                                <span>Input Data Baru</span>
                            </button>
                        </div>

                        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition-all">
                            <EntryHistory selectedType={selectedType} />
                        </div>

                        {/* Input Modal */}
                        <InputDataModal
                            isOpen={showInputModal}
                            onClose={() => setShowInputModal(false)}
                            selectedType={selectedType}
                        />
                    </div>
                ) : activeTab === 'report' ? (
                    <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                        <MonthlyReport selectedType={selectedType} />
                    </div>
                ) : activeTab === 'chart' ? (
                    <div className="space-y-6">
                        <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                            <ParameterSelector
                                selectedType={selectedType}
                                selectedParameter={selectedParameter}
                                onSelectParameter={setSelectedParameter}
                            />
                        </div>
                        <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                            <ControlChart
                                selectedType={selectedType}
                                selectedParameter={selectedParameter}
                            />
                        </div>
                    </div>
                ) : activeTab === 'config' ? (
                    <div className="space-y-6">
                        <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                            <ControlSampleTypeConfig
                                plants={plants}
                                onSelect={(type) => {
                                    setSelectedType(type);
                                    loadControlSampleTypes();
                                }}
                            />
                        </div>
                        {selectedType && (
                            <div className="space-y-6">
                                <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                                    <ParameterConfig selectedType={selectedType} />
                                </div>
                                <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                                    <TrueValueConfig selectedType={selectedType} />
                                </div>
                                <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
                                    <ChartConfig selectedType={selectedType} />
                                </div>
                            </div>
                        )}
                    </div>
                ) : null}
            </div>
        </div>
    );
};
