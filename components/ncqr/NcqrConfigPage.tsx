import React, { useState, useEffect } from 'react';
import { Settings, Users, Layers, Clock, Plus, Trash2, ArrowLeft } from 'lucide-react';
import { plantService, unitService, subUnitService } from '../../services/api/organization';
import { sampleService, parameterService } from '../../services/api/samples';
import { userService } from '../../services/api/users';
import { ncqrService } from '../../services/api/ncqr';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, UserProfile } from '../../types';
import { NcqrConfig, NcqrParameter, NcqrUserAssignment, NcqrUserRole } from '../../types/ncqr';

interface ConfigPageProps {
    onBack?: () => void;
}

type TabId = 'users' | 'parameters' | 'durations';

export const NcqrConfigPage: React.FC<ConfigPageProps> = ({ onBack }) => {
    const [activeTab, setActiveTab] = useState<TabId>('users');
    const [plants, setPlants] = useState<Plant[]>([]);
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadPlants();
    }, []);

    const loadPlants = async () => {
        setLoading(true);
        try {
            const data = await plantService.getAll();
            setPlants(data);
            if (data.length > 0) {
                setSelectedPlantId(data[0].id);
            }
        } catch (err) {
            console.error('Error loading plants:', err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex-1 h-full min-h-0 overflow-y-auto bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors">
            
            {/* Header */}
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30 shadow-sm">
                <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={onBack}
                            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h1 className="text-xl font-black tracking-tight">NCQR Configuration</h1>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Pengaturan Parameter, Tim & Threshold Mutu</p>
                        </div>
                    </div>

                    <div className="relative">
                        <select
                            value={selectedPlantId}
                            onChange={(e) => setSelectedPlantId(e.target.value)}
                            className="appearance-none bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer"
                        >
                            <option value="">Pilih Plant</option>
                            {plants.map(p => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Tabs selection bar */}
                <div className="max-w-7xl mx-auto px-6 flex items-center gap-1 overflow-x-auto no-scrollbar pt-2 pb-4">
                    <button
                        onClick={() => setActiveTab('users')}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs tracking-tight transition-all whitespace-nowrap
                            ${activeTab === 'users'
                                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                    >
                        <Users size={16} />
                        User Management
                    </button>

                    <button
                        onClick={() => setActiveTab('parameters')}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs tracking-tight transition-all whitespace-nowrap
                            ${activeTab === 'parameters'
                                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                    >
                        <Layers size={16} />
                        Parameter Assignment
                    </button>

                    <button
                        onClick={() => setActiveTab('durations')}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs tracking-tight transition-all whitespace-nowrap
                            ${activeTab === 'durations'
                                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                                : 'text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                    >
                        <Clock size={16} />
                        Duration Config
                    </button>
                </div>
            </div>

            {/* Main Content Area */}
            <main className="max-w-7xl mx-auto px-6 py-8">
                {loading || !selectedPlantId ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                        <div className="text-slate-400 text-xs font-bold uppercase tracking-widest">Loading configuration...</div>
                    </div>
                ) : (
                    <div className="animate-in fade-in duration-300">
                        {activeTab === 'users' && <UserManagementTab plantId={selectedPlantId} />}
                        {activeTab === 'parameters' && <ParametersTab plantId={selectedPlantId} />}
                        {activeTab === 'durations' && <DurationsTab plantId={selectedPlantId} />}
                    </div>
                )}
            </main>

        </div>
    );
};

// ============================================================================
// TAB 1: USER MANAGEMENT TAB
// ============================================================================
const UserManagementTab: React.FC<{ plantId: string }> = ({ plantId }) => {
    const [assignments, setAssignments] = useState<NcqrUserAssignment[]>([]);
    const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    
    // Add form states
    const [selectedUserId, setSelectedUserId] = useState('');
    const [selectedUnitId, setSelectedUnitId] = useState('');
    const [role, setRole] = useState<NcqrUserRole>('receiver');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadData();
    }, [plantId]);

    const loadData = async () => {
        setLoading(true);
        try {
            const [usersData, unitsData, assignData] = await Promise.all([
                userService.getAll(),
                unitService.getByPlant(plantId),
                ncqrService.getUserAssignments(plantId)
            ]);
            setAllUsers(usersData || []);
            setUnits(unitsData || []);
            setAssignments(assignData || []);
        } catch (err) {
            console.error('Error loading user management config:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleAssignUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedUserId) return;
        try {
            await ncqrService.upsertUserAssignment({
                plant_id: plantId,
                unit_id: selectedUnitId || null,
                user_id: selectedUserId,
                role: role,
                is_active: true
            });
            // Reset and reload
            setSelectedUserId('');
            setSelectedUnitId('');
            loadData();
        } catch (err) {
            console.error('Error assigning user:', err);
        }
    };

    const handleRemoveAssignment = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus penugasan user ini?')) return;
        try {
            await ncqrService.removeUserAssignment(id);
            loadData();
        } catch (err) {
            console.error('Error removing assignment:', err);
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Left: Assign Form */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                <div className="flex items-center gap-2 mb-6">
                    <Plus className="text-blue-500" size={18} />
                    <h2 className="text-sm font-black uppercase tracking-wider">Assign User</h2>
                </div>

                <form onSubmit={handleAssignUser} className="space-y-4">
                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih User</label>
                        <select
                            value={selectedUserId}
                            onChange={(e) => setSelectedUserId(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer"
                            required
                        >
                            <option value="">Pilih User Profile</option>
                            {allUsers.map(u => (
                                <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Unit (Khusus Penerima)</label>
                        <select
                            value={selectedUnitId}
                            onChange={(e) => setSelectedUnitId(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer"
                        >
                            <option value="">Semua Unit (Global)</option>
                            {units.map(u => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">NCQR Role</label>
                        <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/40 p-1 border border-slate-200 dark:border-slate-850 rounded-xl">
                            <button
                                type="button"
                                onClick={() => setRole('receiver')}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${role === 'receiver' ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
                            >
                                Penerima
                            </button>
                            <button
                                type="button"
                                onClick={() => setRole('issuer')}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${role === 'issuer' ? 'bg-white dark:bg-slate-700 text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'}`}
                            >
                                Pemberi/QC
                            </button>
                        </div>
                    </div>

                    <button
                        type="submit"
                        className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-blue-500/15 transition-all mt-6"
                    >
                        Tambah Penugasan
                    </button>
                </form>
            </div>

            {/* Right: List Assignments */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="flex items-center gap-2 mb-6">
                    <Users className="text-indigo-500" size={18} />
                    <h2 className="text-sm font-black uppercase tracking-wider">Registered Users</h2>
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-b border-slate-200 dark:border-slate-800 font-black uppercase tracking-wider">
                                    <th className="px-4 py-3">User</th>
                                    <th className="px-4 py-3">NCQR Role</th>
                                    <th className="px-4 py-3">Unit</th>
                                    <th className="px-4 py-3 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-150 dark:divide-slate-800/80 font-medium">
                                {assignments.map((a) => (
                                    <tr key={a.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                        <td className="px-4 py-3 font-bold">{a.user_name}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider
                                                ${a.role === 'issuer' 
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400' 
                                                    : 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400'
                                                }`}>
                                                {a.role === 'issuer' ? 'Pemberi / QC' : 'Penerima'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-slate-400 font-bold">{a.unit_name || 'Semua Unit (Global)'}</td>
                                        <td className="px-4 py-3 text-right">
                                            <button
                                                onClick={() => handleRemoveAssignment(a.id)}
                                                className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {assignments.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-4 py-8 text-center text-slate-400 italic">Belum ada penugasan user untuk plant ini.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

        </div>
    );
};

// ============================================================================
// TAB 2: PARAMETER ASSIGNMENT TAB
// ============================================================================
const ParametersTab: React.FC<{ plantId: string }> = ({ plantId }) => {
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [assignedParams, setAssignedParams] = useState<NcqrParameter[]>([]);

    // Selector cascading states
    const [selectedUnitId, setSelectedUnitId] = useState('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState('');
    const [selectedSampleId, setSelectedSampleId] = useState('');
    const [selectedParamId, setSelectedParamId] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadUnits();
        loadAssignedParameters();
    }, [plantId]);

    useEffect(() => {
        if (selectedUnitId) {
            loadSubUnits(selectedUnitId);
        } else {
            setSubUnits([]);
            setSelectedSubUnitId('');
            setSamples([]);
            setSelectedSampleId('');
        }
    }, [selectedUnitId]);

    useEffect(() => {
        if (selectedSubUnitId) {
            loadSamples(selectedSubUnitId);
        } else {
            setSamples([]);
            setSelectedSampleId('');
        }
    }, [selectedSubUnitId]);

    useEffect(() => {
        if (selectedSampleId) {
            loadParameters(selectedSampleId);
        } else {
            setParameters([]);
            setSelectedParamId('');
        }
    }, [selectedSampleId]);

    const loadUnits = async () => {
        try {
            const data = await unitService.getByPlant(plantId);
            setUnits(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadSubUnits = async (unitId: string) => {
        try {
            const data = await subUnitService.getByUnit(unitId);
            setSubUnits(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadSamples = async (subUnitId: string) => {
        try {
            const data = await sampleService.getBySubUnit(subUnitId);
            setSamples(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadParameters = async (sampleId: string) => {
        try {
            const data = await parameterService.getBySampleId(sampleId);
            setParameters(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadAssignedParameters = async () => {
        setLoading(true);
        try {
            const data = await ncqrService.getParameters();
            setAssignedParams(data);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleAssignParameter = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedSubUnitId || !selectedParamId) return;
        try {
            await ncqrService.assignParameter(selectedSubUnitId, selectedParamId);
            setSelectedParamId('');
            loadAssignedParameters();
        } catch (err) {
            console.error(err);
        }
    };

    const handleRemoveParameter = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menghapus parameter ini dari NCQR?')) return;
        try {
            await ncqrService.removeParameter(id);
            loadAssignedParameters();
        } catch (err) {
            console.error(err);
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Assign Form */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm h-fit">
                <div className="flex items-center gap-2 mb-6">
                    <Plus className="text-blue-500" size={18} />
                    <h2 className="text-sm font-black uppercase tracking-wider">Assign Parameter</h2>
                </div>

                <form onSubmit={handleAssignParameter} className="space-y-4">
                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Unit</label>
                        <select
                            value={selectedUnitId}
                            onChange={(e) => setSelectedUnitId(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer"
                            required
                        >
                            <option value="">Pilih Unit</option>
                            {units.map(u => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Sub-Unit</label>
                        <select
                            value={selectedSubUnitId}
                            onChange={(e) => setSelectedSubUnitId(e.target.value)}
                            disabled={!selectedUnitId}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50"
                            required
                        >
                            <option value="">Pilih Sub-Unit</option>
                            {subUnits.map(su => (
                                <option key={su.id} value={su.id}>{su.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Sample</label>
                        <select
                            value={selectedSampleId}
                            onChange={(e) => setSelectedSampleId(e.target.value)}
                            disabled={!selectedSubUnitId}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50"
                            required
                        >
                            <option value="">Pilih Sample Definition</option>
                            {samples.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Parameter</label>
                        <select
                            value={selectedParamId}
                            onChange={(e) => setSelectedParamId(e.target.value)}
                            disabled={!selectedSampleId}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50"
                            required
                        >
                            <option value="">Pilih Parameter</option>
                            {parameters.map(p => (
                                <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                            ))}
                        </select>
                    </div>

                    <button
                        type="submit"
                        disabled={!selectedParamId}
                        className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-blue-500/15 transition-all mt-6 disabled:opacity-50"
                    >
                        Assign ke NCQR
                    </button>
                </form>
            </div>

            {/* List Table */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="flex items-center gap-2 mb-6">
                    <Layers className="text-indigo-500" size={18} />
                    <h2 className="text-sm font-black uppercase tracking-wider">NCQR Component Parameters</h2>
                </div>

                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-400 border-b border-slate-200 dark:border-slate-800 font-black uppercase tracking-wider">
                                    <th className="px-4 py-3">Sub-Unit</th>
                                    <th className="px-4 py-3">Parameter Name</th>
                                    <th className="px-4 py-3">Code</th>
                                    <th className="px-4 py-3 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-150 dark:divide-slate-800/80 font-medium">
                                {assignedParams.map((ap) => (
                                    <tr key={ap.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                        <td className="px-4 py-3 font-bold text-slate-700 dark:text-slate-200">{ap.sub_unit_name}</td>
                                        <td className="px-4 py-3 text-slate-500 dark:text-slate-350">{ap.parameter_name}</td>
                                        <td className="px-4 py-3 text-indigo-600 font-bold">{ap.parameter_code}</td>
                                        <td className="px-4 py-3 text-right">
                                            <button
                                                onClick={() => handleRemoveParameter(ap.id)}
                                                className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {assignedParams.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-4 py-8 text-center text-slate-400 italic">Belum ada parameter yang didaftarkan ke NCQR.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

        </div>
    );
};

// ============================================================================
// TAB 3: DURATIONS CONFIGURATION TAB
// ============================================================================
const DurationsTab: React.FC<{ plantId: string }> = ({ plantId }) => {
    const [minor1, setMinor1] = useState(3);
    const [minor2, setMinor2] = useState(6);
    const [mayor, setMayor] = useState(12);
    const [eqr, setEqr] = useState(24);
    
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        loadConfig();
    }, [plantId]);

    const loadConfig = async () => {
        try {
            const data = await ncqrService.getConfig(plantId);
            if (data) {
                setMinor1(data.minor1_hours);
                setMinor2(data.minor2_hours);
                setMayor(data.mayor_hours);
                setEqr(data.eqr_hours);
            } else {
                // Reset to defaults
                setMinor1(3);
                setMinor2(6);
                setMayor(12);
                setEqr(24);
            }
        } catch (err) {
            console.error('Failed to load NCQR config:', err);
        }
    };

    const handleSaveConfig = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            await ncqrService.upsertConfig({
                plant_id: plantId,
                minor1_hours: minor1,
                minor2_hours: minor2,
                mayor_hours: mayor,
                eqr_hours: eqr,
                is_active: true
            });
            alert('Konfigurasi durasi NCQR berhasil disimpan.');
        } catch (err) {
            console.error('Failed to save config:', err);
            alert('Gagal menyimpan konfigurasi.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 p-8 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center gap-2 mb-8">
                <Clock className="text-blue-500" size={20} />
                <div>
                    <h2 className="text-base font-black tracking-tight">Durasi Threshold NCQR</h2>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Atur batas jam berturut-turut out-of-spec untuk tingkat NCQR</p>
                </div>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-6 font-sans">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Minor 1 (Jam Berturut-turut)</label>
                        <input
                            type="number"
                            min={1}
                            value={minor1}
                            onChange={(e) => setMinor1(parseInt(e.target.value) || 0)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500"
                            required
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Minor 2 (Jam Berturut-turut)</label>
                        <input
                            type="number"
                            min={1}
                            value={minor2}
                            onChange={(e) => setMinor2(parseInt(e.target.value) || 0)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500"
                            required
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Mayor (Jam Berturut-turut)</label>
                        <input
                            type="number"
                            min={1}
                            value={mayor}
                            onChange={(e) => setMayor(parseInt(e.target.value) || 0)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500"
                            required
                        />
                    </div>

                    <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">EQR (Jam Berturut-turut)</label>
                        <input
                            type="number"
                            min={1}
                            value={eqr}
                            onChange={(e) => setEqr(parseInt(e.target.value) || 0)}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:border-blue-500"
                            required
                        />
                    </div>
                </div>

                <div className="flex justify-end gap-3 pt-6 border-t border-slate-100 dark:border-slate-850">
                    <button
                        type="button"
                        onClick={loadConfig}
                        className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 rounded-xl font-bold text-xs transition-all"
                    >
                        Reset Defaults
                    </button>
                    <button
                        type="submit"
                        disabled={saving}
                        className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs shadow-lg shadow-blue-500/15 transition-all"
                    >
                        {saving ? 'Menyimpan...' : 'Simpan Konfigurasi'}
                    </button>
                </div>
            </form>
        </div>
    );
};
