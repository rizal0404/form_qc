import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../services/api/controlSample';
import { plantService } from '../services/api/organization';
import ControlSampleTypeConfig from '../components/SampelKontrol/Configuration/ControlSampleTypeConfig';
import ParameterConfig from '../components/SampelKontrol/Configuration/ParameterConfig';
import TrueValueConfig from '../components/SampelKontrol/Configuration/TrueValueConfig';
import ChartConfig from '../components/SampelKontrol/Configuration/ChartConfig';
import ConfigTree, { ConfigCategory } from '../components/SampelKontrol/Configuration/ConfigTree';

import InputDataModal from '../components/SampelKontrol/InputData/InputDataModal';
import EntryHistory from '../components/SampelKontrol/InputData/EntryHistory';
import MonthlyReport from '../components/SampelKontrol/Reports/MonthlyReport';
import ControlChart from '../components/SampelKontrol/Visualization/ControlChart';
import ParameterSelector from '../components/SampelKontrol/Visualization/ParameterSelector';
import type { ControlSampleType, Plant, ControlSampleParameter } from '../types';
import { Layout, FileText, BarChart3, Settings, Database, FlaskConical, ClipboardList, Plus } from 'lucide-react';

type TabId = 'input' | 'report' | 'chart' | 'config';

export default function SampelKontrolPage() {
    const [activeTab, setActiveTab] = useState<TabId>('input');
    const [plants, setPlants] = useState<Plant[]>([]);
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [controlSampleTypes, setControlSampleTypes] = useState<ControlSampleType[]>([]);
    const [selectedType, setSelectedType] = useState<ControlSampleType | null>(null);
    const [activeConfigPath, setActiveConfigPath] = useState<{ typeId: string; category: ConfigCategory } | null>(null);
    const [selectedParameter, setSelectedParameter] = useState<string>('');
    const [viewMode, setViewMode] = useState<'individual' | 'all'>('individual');
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [showInputModal, setShowInputModal] = useState(false);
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
            setParameters([]);
        }
    }, [selectedPlantId]);

    useEffect(() => {
        if (selectedType) {
            loadParameters();
        } else {
            setParameters([]);
        }
    }, [selectedType]);

    const loadParameters = async () => {
        if (!selectedType) return;
        try {
            const data = await controlSampleApi.parameters.getByType(selectedType.id);
            setParameters(data);
        } catch (err) {
            console.error('Error loading parameters:', err);
        }
    };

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
        { id: 'input', label: 'Entri Data', icon: <ClipboardList size={18} /> },
        { id: 'report', label: 'Laporan Bulanan', icon: <FileText size={18} /> },
        { id: 'chart', label: 'Grafik Kontrol', icon: <BarChart3 size={18} /> },
        { id: 'config', label: 'Konfigurasi', icon: <Settings size={18} /> },
    ];

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
                <div className="flex flex-col items-center gap-3">
                    <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    <div className="text-slate-50 font-medium">Memuat sumber daya...</div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 h-full min-h-0 overflow-y-auto bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors duration-300">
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
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Kontrol Kualitas Statistik</p>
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
                                    <option value="">Pilih Plant</option>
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
                                        <option value="">Pilih Tipe Sampel</option>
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
                            <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 mb-2">Selamat datang di Sampel Kontrol</h3>
                            <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Silakan pilih plant produksi dari header untuk mengakses data dan analitik sampel kontrol.</p>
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

                            <EntryHistory selectedType={selectedType} />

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
                                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                                    <div className="flex-1 w-full">
                                        {viewMode === 'individual' ? (
                                            <ParameterSelector
                                                selectedType={selectedType}
                                                selectedParameter={selectedParameter}
                                                onSelectParameter={setSelectedParameter}
                                            />
                                        ) : (
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600">
                                                    <BarChart3 size={16} />
                                                </div>
                                                <div>
                                                    <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">Semua Parameter</h3>
                                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Review Visualisasi Menyeluruh</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div className="shrink-0 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center gap-1">
                                        <button
                                            onClick={() => setViewMode('individual')}
                                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'individual' ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
                                        >
                                            Individu
                                        </button>
                                        <button
                                            onClick={() => setViewMode('all')}
                                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'all' ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
                                        >
                                            Semua
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {viewMode === 'individual' ? (
                                <div className="bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm min-h-[500px]">
                                    <ControlChart
                                        selectedType={selectedType}
                                        selectedParameter={selectedParameter}
                                    />
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                    {parameters.map(param => (
                                        <div key={param.id} className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm min-h-[400px]">
                                            <ControlChart
                                                selectedType={selectedType}
                                                selectedParameter={param.code}
                                                isCompact={true}
                                            />
                                        </div>
                                    ))}
                                    {parameters.length === 0 && (
                                        <div className="lg:col-span-2 bg-slate-50 dark:bg-slate-800/50 p-12 rounded-[2rem] border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
                                            <p className="font-bold uppercase tracking-widest text-xs">Tidak ada parameter yang tersedia</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ) : activeTab === 'config' ? (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start min-h-[600px]">
                            {/* Left Sidebar: Tree Navigation */}
                            <div className="lg:col-span-3 space-y-6">
                                <div className="bg-white dark:bg-slate-900 p-6 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-sm sticky top-32">
                                    <div className="flex items-center gap-3 mb-6 px-2">
                                        <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                                            <Settings size={16} />
                                        </div>
                                        <h3 className="text-sm font-black uppercase tracking-widest">Struktur Data</h3>
                                    </div>
                                    
                                    <ConfigTree 
                                        plants={plants}
                                        types={controlSampleTypes}
                                        selectedPlantId={selectedPlantId}
                                        onPlantSelect={(id) => {
                                            setSelectedPlantId(id);
                                            // Reset active path if plant changes? 
                                            // Maybe not, but let's just make sure it stays consistent
                                        }}
                                        activePath={activeConfigPath}
                                        onPathSelect={(path) => {
                                            setActiveConfigPath(path);
                                            const type = controlSampleTypes.find(t => t.id === path.typeId);
                                            if (type) setSelectedType(type);
                                        }}
                                    />
                                    
                                    <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800">
                                        <button 
                                            onClick={() => {
                                                setActiveConfigPath(null);
                                                setSelectedType(null);
                                            }}
                                            className="w-full flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-slate-500 hover:text-indigo-600 transition-all text-xs font-bold uppercase tracking-tighter"
                                        >
                                            <Plus size={14} /> Tambah Tipe Baru
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Right Content Area: Focused Configuration */}
                            <div className="lg:col-span-9">
                                <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 shadow-sm min-h-[500px] p-8 animate-in fade-in slide-in-from-right-4 duration-500">
                                    {!activeConfigPath && !selectedType ? (
                                        <ControlSampleTypeConfig
                                            plants={plants}
                                            onSelect={(type) => {
                                                if (type) {
                                                    setSelectedType(type);
                                                    setActiveConfigPath({ typeId: type.id, category: 'info' });
                                                }
                                                loadControlSampleTypes();
                                            }}
                                        />
                                    ) : activeConfigPath && selectedType ? (
                                        <div className="space-y-8">
                                            {activeConfigPath.category === 'info' && (
                                                <div className="animate-in fade-in duration-300">
                                                    <ControlSampleTypeConfig
                                                        plants={plants}
                                                        onSelect={(type) => {
                                                            if (type) setSelectedType(type);
                                                            loadControlSampleTypes();
                                                        }}
                                                    />
                                                </div>
                                            )}
                                            {activeConfigPath.category === 'parameters' && (
                                                <div className="animate-in fade-in duration-300">
                                                    <ParameterConfig selectedType={selectedType} />
                                                </div>
                                            )}
                                            {activeConfigPath.category === 'targets' && (
                                                <div className="animate-in fade-in duration-300">
                                                    <TrueValueConfig selectedType={selectedType} />
                                                </div>
                                            )}
                                            {activeConfigPath.category === 'charts' && (
                                                <div className="animate-in fade-in duration-300">
                                                    <ChartConfig selectedType={selectedType} />
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center justify-center h-full py-20 text-center opacity-40">
                                            <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-3xl flex items-center justify-center text-slate-300 mb-6">
                                                <Settings size={32} />
                                            </div>
                                            <h4 className="text-slate-400 font-black uppercase tracking-widest text-sm mb-2">Pilih Item dari Tree</h4>
                                            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-widest max-w-[200px]">Silahkan pilih unit, tipe sampel, atau kategori konfigurasi untuk memulai</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>
            </main>
        </div>
    );
}
