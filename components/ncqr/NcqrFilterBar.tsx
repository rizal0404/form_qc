import React, { useState, useEffect } from 'react';
import { Search, RotateCcw } from 'lucide-react';
import { plantService, unitService } from '../../services/api/organization';
import { Plant, ProductionUnit } from '../../types';
import { NcqrFilter, NcqrStatus } from '../../types/ncqr';

interface FilterBarProps {
    onFilterChange: (filters: NcqrFilter) => void;
    onReset: () => void;
}

export const NcqrFilterBar: React.FC<FilterBarProps> = ({
    onFilterChange,
    onReset
}) => {
    const [plants, setPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    
    // Form States
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [periode, setPeriode] = useState<'hourly' | 'daily'>('hourly');
    const [search, setSearch] = useState<string>('');
    const [statuses, setStatuses] = useState<NcqrStatus[]>(['in_progress', 'resolved', 'closed']);

    useEffect(() => {
        loadPlants();
    }, []);

    useEffect(() => {
        if (selectedPlantId) {
            loadUnits(selectedPlantId);
        } else {
            setUnits([]);
            setSelectedUnitId('');
        }
    }, [selectedPlantId]);

    const loadPlants = async () => {
        try {
            const data = await plantService.getAll();
            setPlants(data);
            if (data.length > 0) {
                // Set default plant if available
                setSelectedPlantId(data[0].id);
            }
        } catch (err) {
            console.error('Error loading plants:', err);
        }
    };

    const loadUnits = async (plantId: string) => {
        try {
            const data = await unitService.getByPlant(plantId);
            setUnits(data);
            setSelectedUnitId(''); // reset unit on plant change
        } catch (err) {
            console.error('Error loading units:', err);
        }
    };

    const handleSearchClick = () => {
        onFilterChange({
            plantId: selectedPlantId || undefined,
            unitId: selectedUnitId || undefined,
            periode: periode,
            status: statuses,
            search: search.trim() || undefined
        });
    };

    const handleStatusToggle = (status: NcqrStatus) => {
        setStatuses(prev => 
            prev.includes(status) 
                ? prev.filter(s => s !== status) 
                : [...prev, status]
        );
    };

    const handleReset = () => {
        setSelectedPlantId(plants[0]?.id || '');
        setSelectedUnitId('');
        setPeriode('hourly');
        setSearch('');
        setStatuses(['in_progress', 'resolved', 'closed']);
        onReset();
    };

    return (
        <div className="bg-white dark:bg-slate-900/60 backdrop-blur-md p-6 rounded-[2rem] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-6">
            
            {/* Top row: Checkboxes and Dropdowns */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
                
                {/* Status Column */}
                <div className="lg:col-span-4 space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Status</label>
                    <div className="flex flex-wrap items-center gap-3 bg-slate-50 dark:bg-slate-800/40 p-2 border border-slate-200 dark:border-slate-800/80 rounded-xl">
                        {(['in_progress', 'resolved', 'closed'] as NcqrStatus[]).map(status => {
                            const isChecked = statuses.includes(status);
                            const label = status === 'in_progress' ? 'In Progress' : status === 'resolved' ? 'Resolved' : 'Closed';
                            
                            return (
                                <label 
                                    key={status}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer select-none
                                        ${isChecked 
                                            ? 'bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400' 
                                            : 'text-slate-400 dark:text-slate-500 hover:text-slate-600'
                                        }`}
                                >
                                    <input 
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => handleStatusToggle(status)}
                                        className="sr-only"
                                    />
                                    <span className={`w-1.5 h-1.5 rounded-full ${isChecked ? 'bg-blue-500' : 'bg-slate-300 dark:bg-slate-700'}`}></span>
                                    {label}
                                </label>
                            );
                        })}
                    </div>
                </div>

                {/* Plant Selector */}
                <div className="lg:col-span-3 space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Plant</label>
                    <select
                        value={selectedPlantId}
                        onChange={(e) => setSelectedPlantId(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-800/45 border border-slate-200 dark:border-slate-800/80 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer"
                    >
                        <option value="">Pilih Plant</option>
                        {plants.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                </div>

                {/* Unit Selector */}
                <div className="lg:col-span-2 space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Unit</label>
                    <select
                        value={selectedUnitId}
                        onChange={(e) => setSelectedUnitId(e.target.value)}
                        disabled={!selectedPlantId}
                        className="w-full bg-slate-50 dark:bg-slate-800/45 border border-slate-200 dark:border-slate-800/80 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <option value="">Semua Unit</option>
                        {units.map(u => (
                            <option key={u.id} value={u.id}>{u.name}</option>
                        ))}
                    </select>
                </div>

                {/* Periode Selector */}
                <div className="lg:col-span-2 space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Periode</label>
                    <select
                        value={periode}
                        onChange={(e) => setPeriode(e.target.value as any)}
                        className="w-full bg-slate-50 dark:bg-slate-800/45 border border-slate-200 dark:border-slate-800/80 rounded-xl px-4 py-2.5 text-xs font-bold outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer"
                    >
                        <option value="hourly">HOURLY</option>
                        <option value="daily">DAILY</option>
                    </select>
                </div>

                {/* Search / Action Button */}
                <div className="lg:col-span-1">
                    <button
                        onClick={handleSearchClick}
                        className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-500/15 transition-all outline-none"
                    >
                        <Search size={16} />
                    </button>
                </div>

            </div>

            {/* Bottom Row: Search Box and Reset */}
            <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800/60">
                <div className="relative w-full max-w-md group">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 transition-colors" size={14} />
                    <input
                        type="text"
                        placeholder="Search incident number, sub-unit..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-800/45 border border-slate-200 dark:border-slate-800/85 rounded-xl py-2 pl-10 pr-4 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 outline-none focus:border-blue-500 transition-all"
                    />
                </div>

                <button
                    onClick={handleReset}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                >
                    <RotateCcw size={14} />
                    Reset Filters
                </button>
            </div>

        </div>
    );
};
