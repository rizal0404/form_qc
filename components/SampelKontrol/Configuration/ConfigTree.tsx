import React, { useState } from 'react';
import type { Plant, ControlSampleType } from '../../../types';
import { 
    ChevronRight, 
    ChevronDown, 
    FlaskConical, 
    Settings2, 
    ListFilter, 
    Target, 
    AreaChart,
    Factory
} from 'lucide-react';

export type ConfigCategory = 'info' | 'parameters' | 'targets' | 'charts';

interface Props {
    plants: Plant[];
    types: ControlSampleType[];
    selectedPlantId: string;
    onPlantSelect: (id: string) => void;
    activePath: { typeId: string; category: ConfigCategory } | null;
    onPathSelect: (path: { typeId: string; category: ConfigCategory }) => void;
}

export default function ConfigTree({ 
    plants, 
    types, 
    selectedPlantId, 
    onPlantSelect,
    activePath,
    onPathSelect 
}: Props) {
    const [expandedPlants, setExpandedPlants] = useState<string[]>([selectedPlantId]);
    const [expandedTypes, setExpandedTypes] = useState<string[]>([]);

    const togglePlant = (id: string) => {
        setExpandedPlants(prev => 
            prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
        );
        onPlantSelect(id);
    };

    const toggleType = (id: string) => {
        setExpandedTypes(prev => 
            prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]
        );
    };

    const categories: { id: ConfigCategory; label: string; icon: any }[] = [
        { id: 'info', label: 'Info Umum', icon: Settings2 },
        { id: 'parameters', label: 'Parameter', icon: ListFilter },
        { id: 'targets', label: 'Target Nilai', icon: Target },
        { id: 'charts', label: 'Batas Grafik', icon: AreaChart },
    ];

    return (
        <div className="space-y-2 select-none">
            {plants.map(plant => (
                <div key={plant.id} className="space-y-1">
                    <div 
                        onClick={() => togglePlant(plant.id)}
                        className={`flex items-center gap-2 p-2 rounded-xl cursor-pointer transition-all ${
                            selectedPlantId === plant.id ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                    >
                        {expandedPlants.includes(plant.id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <Factory size={16} className="shrink-0" />
                        <span className="text-sm font-black truncate">{plant.name}</span>
                    </div>

                    {expandedPlants.includes(plant.id) && (
                        <div className="ml-4 pl-4 border-l border-slate-100 dark:border-slate-800 space-y-1">
                            {types.filter(t => t.plant_id === plant.id).length === 0 ? (
                                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest py-3 px-2">Belum ada tipe sampel</p>
                            ) : (
                                types.filter(t => t.plant_id === plant.id).map(type => (
                                    <div key={type.id} className="space-y-1">
                                        <div 
                                            onClick={() => toggleType(type.id)}
                                            className={`flex items-center gap-2 p-2 rounded-xl cursor-pointer transition-all ${
                                                activePath?.typeId === type.id ? 'text-indigo-600' : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500'
                                            }`}
                                        >
                                            {expandedTypes.includes(type.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                            <FlaskConical size={14} className="shrink-0" />
                                            <span className="text-xs font-bold truncate">{type.name}</span>
                                        </div>

                                        {expandedTypes.includes(type.id) && (
                                            <div className="ml-3 pl-3 border-l border-slate-100 dark:border-slate-800 space-y-1">
                                                {categories.map(cat => (
                                                    <div 
                                                        key={cat.id}
                                                        onClick={() => onPathSelect({ typeId: type.id, category: cat.id })}
                                                        className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-all ${
                                                            activePath?.typeId === type.id && activePath?.category === cat.id
                                                                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/20'
                                                                : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                                                        }`}
                                                    >
                                                        <cat.icon size={12} className="shrink-0" />
                                                        <span className="text-[11px] font-black uppercase tracking-tight">{cat.label}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}
