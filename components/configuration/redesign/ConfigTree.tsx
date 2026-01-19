import React, { useState } from 'react';
import { ChevronRight, ChevronDown, Plus, Filter, Expand, Building2, Factory, Settings2, Flame, FolderTree } from 'lucide-react';
import { Plant, ProductionUnit, SubUnit } from '../../../types';

interface ConfigTreeProps {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    selectedId: string | null;
    onSelect: (type: 'plant' | 'unit' | 'subUnit', id: string) => void;
}

export const ConfigTree: React.FC<ConfigTreeProps> = ({ plants, units, subUnits, selectedId, onSelect }) => {
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set(plants.map(p => p.id))); // Default expand plants

    const toggleExpand = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const newExpanded = new Set(expandedIds);
        if (newExpanded.has(id)) {
            newExpanded.delete(id);
        } else {
            newExpanded.add(id);
        }
        setExpandedIds(newExpanded);
    };

    const TreeItem = ({
        id,
        label,
        icon: Icon,
        type,
        level = 0,
        hasChildren = false,
        isExpanded = false,
        isSelected = false,
        tag
    }: any) => {
        return (
            <div className={`relative mb-1 ${level > 0 ? 'ml-3 pl-4 border-l border-slate-200 dark:border-slate-700' : ''}`}>
                {level > 0 && <div className="absolute left-[-20px] top-[20px] w-5 h-px bg-slate-200 dark:bg-slate-700"></div>}

                <div
                    onClick={() => onSelect(type, id)}
                    className={`
            flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors group
            ${isSelected
                            ? 'bg-primary/10 border border-primary/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
                        }
          `}
                >
                    {hasChildren ? (
                        <button
                            onClick={(e) => toggleExpand(id, e)}
                            className={`p-0.5 rounded text-slate-400 hover:text-slate-600 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                        >
                            <ChevronRight size={16} />
                        </button>
                    ) : (
                        <span className="w-5"></span> // Spacer
                    )}

                    <Icon
                        size={18}
                        className={isSelected ? 'text-primary' : type === 'plant' ? 'text-slate-500' : 'text-slate-400'}
                    />

                    <span className={`text-sm ${isSelected ? 'font-bold text-primary' : type === 'plant' ? 'font-semibold text-slate-700 dark:text-slate-200' : 'font-medium text-slate-700 dark:text-slate-300'}`}>
                        {label}
                    </span>

                    {tag && (
                        <span className="ml-auto text-[10px] font-bold bg-white dark:bg-slate-800 text-primary border border-primary/30 px-1.5 rounded">
                            {tag}
                        </span>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="w-1/3 bg-surface-light dark:bg-surface-dark rounded-lg border border-border-light dark:border-border-dark shadow-sm flex flex-col h-full overflow-hidden">
            <div className="p-4 border-b border-border-light dark:border-border-dark flex justify-between items-center bg-slate-50/50 dark:bg-slate-800/50">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                    <FolderTree size={18} className="text-slate-400" /> Organization Hierarchy
                </h3>
                <div className="flex gap-1">
                    <button className="p-1 text-slate-400 hover:text-primary transition-colors" title="Expand All">
                        <Expand size={18} />
                    </button>
                    <button className="p-1 text-slate-400 hover:text-primary transition-colors" title="Filter Tree">
                        <Filter size={18} />
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
                {plants.map(plant => {
                    const plantUnits = units.filter(u => u.plant_id === plant.id);
                    const isPlantExpanded = expandedIds.has(plant.id);

                    return (
                        <div key={plant.id}>
                            <TreeItem
                                id={plant.id}
                                label={plant.name}
                                type="plant"
                                icon={Building2}
                                hasChildren={plantUnits.length > 0}
                                isExpanded={isPlantExpanded}
                                isSelected={selectedId === plant.id}
                            />

                            {isPlantExpanded && (
                                <div className="relative">
                                    {plantUnits.map(unit => {
                                        const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
                                        const isUnitExpanded = expandedIds.has(unit.id);

                                        return (
                                            <div key={unit.id}>
                                                <TreeItem
                                                    id={unit.id}
                                                    label={unit.name}
                                                    type="unit"
                                                    icon={Factory}
                                                    level={1}
                                                    hasChildren={unitSubUnits.length > 0}
                                                    isExpanded={isUnitExpanded}
                                                    isSelected={selectedId === unit.id}
                                                />

                                                {isUnitExpanded && (
                                                    <div className="relative">
                                                        {unitSubUnits.map(subUnit => (
                                                            <TreeItem
                                                                key={subUnit.id}
                                                                id={subUnit.id}
                                                                label={subUnit.name}
                                                                type="subUnit"
                                                                icon={subUnit.name.toLowerCase().includes('kiln') ? Flame : Settings2}
                                                                level={2}
                                                                hasChildren={false}
                                                                isSelected={selectedId === subUnit.id}
                                                                tag={selectedId === subUnit.id ? 'ACTIVE' : undefined}
                                                            />
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            <div className="p-4 border-t border-border-light dark:border-border-dark bg-slate-50 dark:bg-slate-800/50">
                <button className="w-full flex items-center justify-center gap-2 py-2 border border-dashed border-slate-300 dark:border-slate-600 rounded-lg text-slate-500 hover:text-primary hover:border-primary hover:bg-primary/5 transition-all text-sm font-medium">
                    <Plus size={18} />
                    Add New Plant Node
                </button>
            </div>
        </div>
    );
};
