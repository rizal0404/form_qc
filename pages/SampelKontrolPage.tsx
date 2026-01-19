import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../services/api/controlSample';
import { plantService } from '../services/api/organization';
import ControlSampleTypeConfig from '../components/SampelKontrol/Configuration/ControlSampleTypeConfig';
import ParameterConfig from '../components/SampelKontrol/Configuration/ParameterConfig';
import TrueValueConfig from '../components/SampelKontrol/Configuration/TrueValueConfig';
import ChartConfig from '../components/SampelKontrol/Configuration/ChartConfig';
import DailyEntryForm from '../components/SampelKontrol/InputData/DailyEntryForm';
import EntryHistory from '../components/SampelKontrol/InputData/EntryHistory';
import MonthlyReport from '../components/SampelKontrol/Reports/MonthlyReport';
import ControlChart from '../components/SampelKontrol/Visualization/ControlChart';
import ParameterSelector from '../components/SampelKontrol/Visualization/ParameterSelector';
import type { ControlSampleType, Plant } from '../types';
import { Layout, FileText, BarChart3, Settings, Database, FlaskConical, ClipboardList } from 'lucide-react';

type TabId = 'input' | 'report' | 'chart' | 'config';

export default function SampelKontrolPage() {
    const [activeTab, setActiveTab] = useState<TabId>('input');
    const [plants, setPlants] = useState<Plant[]>([]);
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [controlSampleTypes, setControlSampleTypes] = useState<ControlSampleType[]>([]);
    const [selectedType, setSelectedType] = useState<ControlSampleType | null>(null);
    const [selectedParameter, setSelectedParameter] = useState<string>('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadPlants();
    }, []);

    useEffect(() => {
        if (selectedPlantId) {
            loadControlSampleTypes();
        } else {
            setControlSampleTypes([]);
            setSelectedType(null);
        }
    }, [selectedPlantId]);

    const loadPlants = async () => {
        try {
            const data = await plantService.getAll();
            setPlants(data);
            if (data.length > 0) {
                setSelectedPlantId(data[0].id);
            }
        } catch (err) {
            console.error('Failed to load plants:', err);
        } finally {
            setLoading(false);
        }
    };

    const loadControlSampleTypes = async () => {
        if (!selectedPlantId) return;
        try {
            const data = await controlSampleApi.types.getByPlant(selectedPlantId);
            setControlSampleTypes(data);
            if (data.length > 0 && !selectedType) {
                setSelectedType(data[0]);
            }
        } catch (err) {
            console.error('Failed to load control sample types:', err);
        }
    };

    const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
        { id: 'input', label: 'Input Data', icon: <ClipboardList size={18} /> },
        { id: 'report', label: 'Monthly Report', icon: <FileText size={18} /> },
        { id: 'chart', label: 'Control Charts', icon: <BarChart3 size={18} /> },
        { id: 'config', label: 'Configuration', icon: <Settings size={18} /> },
    ];

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    <div className="text-slate-500 font-medium">Loading resources...</div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors duration-300">
            {/* Header Area */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-sm">
                <div className="max-w-7xl mx-auto px-6 py-4">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
                                <FlaskConical size={24} />
                            </div>
                            <div>
                                <h1 className="text-2xl font-black tracking-tight">Sampel Kontrol</h1>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Statistical Quality Control</p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                            <div className="relative flex-1 md:flex-none">
                                <select
                                    value={selectedPlantId}
                                    onChange={(e) => {
                                        setSelectedPlantId(e.target.value);
                                        setSelectedType(null);
                                    }}
                                    className="w-full md:w-48 appearance-none bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer"
                                >
                                    <option value="">Select Plant</option>
                                    {plants.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>
                            </div>

                            {selectedPlantId && controlSampleTypes.length > 0 && (
                                <div className="relative flex-1 md:flex-none">
                                    <select
                                        value={selectedType?.id || ''}
                                        onChange={(e) => {
                                            const type = controlSampleTypes.find(t => t.id === e.target.value);
                                            setSelectedType(type || null);
                                            setSelectedParameter('');
                                        }}
                                        className="w-full md:w-64 appearance-none bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer"
                                    >
                                        <option value="">Select Sample Type</option>
                                        {controlSampleTypes.map(t => (
                                            <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Navigation Tabs */}
                    <div className="mt-8 flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth">
                        {tabs.map(tab => {
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center gap-2 px-6 py-3 rounded-xl font-bold text-sm tracking-tight transition-all duration-200 whitespace-nowrap
                                        ${isActive
                                            ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                                        }`}
                                >
                                    {tab.icon}
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <main className="max-w-7xl mx-auto px-6 py-8">
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                    {!selectedPlantId ? (
                        <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 p-16 text-center shadow-sm">
                            <div className="w-20 h-20 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-6">
                                <Layout size={40} />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 mb-2">Welcome to Sampel Kontrol</h3>
                            <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Please select a manufacturing plant from the header to access control sample data and analytics.</p>
                        </div>
                    ) : activeTab === 'input' ? (
                        <div className="space-y-8">
                            <DailyEntryForm selectedType={selectedType} />
                            <div className="pt-4">
                                <div className="flex items-center gap-3 mb-6">
                                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                                        <Database size={16} />
                                    </div>
                                    <h3 className="text-lg font-black tracking-tight">Recent Entries</h3>
                                </div>
                                <EntryHistory selectedType={selectedType} />
                            </div>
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
                            <div className="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm min-h-[500px]">
                                <ControlChart
                                    selectedType={selectedType}
                                    selectedParameter={selectedParameter}
                                />
                            </div>
                        </div>
                    ) : activeTab === 'config' ? (
                        <div className="space-y-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                            <div className="lg:col-span-4 space-y-6">
                                <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm sticky top-32">
                                    <div className="flex items-center gap-3 mb-6 px-2">
                                        <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600">
                                            <flask-conical size={16} />
                                        </div>
                                        <h3 className="text-lg font-black tracking-tight">Main Types</h3>
                                    </div>
                                    <ControlSampleTypeConfig
                                        plants={plants}
                                        onSelect={(type) => {
                                            setSelectedType(type);
                                            loadControlSampleTypes();
                                        }}
                                    />
                                </div>
                            </div>

                            <div className="lg:col-span-8 space-y-8">
                                {selectedType ? (
                                    <>
                                        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6">
                                            <ParameterConfig selectedType={selectedType} />
                                        </div>
                                        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6">
                                            <TrueValueConfig selectedType={selectedType} />
                                        </div>
                                        <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6">
                                            <ChartConfig selectedType={selectedType} />
                                        </div>
                                    </>
                                ) : (
                                    <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center border-dashed">
                                        <p className="text-slate-400 font-medium">Select a sample type to configure parameters and limits.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : null}
                </div>
            </main>
        </div>
    );
}
