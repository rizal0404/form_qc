/**
 * SidebarPlantTree — Plant → Unit → SubUnit expandable tree.
 *
 * Rendered inside Input Data (Hourly/Daily) menu items.
 * When a subunit is clicked, updates Zustand selectedSubUnitId
 * and navigates to the given base path.
 */

import React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, Layers, Circle } from 'lucide-react';
import { useAppStore } from '../../stores/appStore';
import { useQueryMetadata } from '../../hooks';
import { useAuthStore } from '../../stores/authStore';
import type { Plant, ProductionUnit, SubUnit } from '../../types';

interface SidebarPlantTreeProps {
    /** The base path to navigate to when a subunit is selected */
    basePath: string;
    /** Top-level menu id that owns this tree */
    parentMenuId: string;
    /** Filter: 'hourly' = hide composite-only, 'composite' = hide hourly-only */
    sampleTypeFilter: 'hourly' | 'composite';
    isCollapsed?: boolean;
}

export const SidebarPlantTree: React.FC<SidebarPlantTreeProps> = ({
    basePath,
    parentMenuId,
    isCollapsed = false,
}) => {
    const navigate = useNavigate();
    const { selectedPlantId, selectedSubUnitId, setSelectedSubUnitId } = useAppStore();
    const { expandedMenus, setExpandedMenus } = useAppStore();
    const { plants: allPlants, units: allUnits, subUnits: allSubUnits } = useQueryMetadata();
    const userProfile = useAuthStore((s) => s.userProfile);

    // Filter plants by user access rules
    const plants = React.useMemo(() => {
        if (!userProfile || userProfile.role === 'admin') return allPlants;
        const access = userProfile.access_rules || {};
        // @ts-ignore legacy compat (allowed_plants vs plants)
        const rules = access.allowed_plants || access.plants || [];
        if (rules.includes('*')) return allPlants;
        return allPlants.filter((p: Plant) => rules.includes(p.id));
    }, [allPlants, userProfile]);

    // Only show units for the currently selected plant
    const plantUnits = React.useMemo(
        () => allUnits.filter((u: ProductionUnit) => u.plant_id === selectedPlantId),
        [allUnits, selectedPlantId],
    );

    const getSubUnits = (unitId: string) =>
        allSubUnits.filter((su: SubUnit) => su.unit_id === unitId);

    if (isCollapsed || plants.length === 0) return null;

    const toggleUnit = (unitId: string) => {
        const key = `tree-unit-${unitId}`;
        const isExpanded = expandedMenus[key] ?? false;
        setExpandedMenus(isExpanded ? { [parentMenuId]: true } : { [parentMenuId]: true, [key]: true });
    };

    const handleSubUnitClick = (unitId: string, subUnitId: string) => {
        setSelectedSubUnitId(subUnitId);
        setExpandedMenus({ [parentMenuId]: true, [`tree-unit-${unitId}`]: true });
        navigate({ to: basePath });
    };

    return (
        <div className="ml-4 mt-1 space-y-0.5 border-l border-slate-700/50 pl-3">
            {plantUnits.map((unit: ProductionUnit) => {
                const unitKey = `tree-unit-${unit.id}`;
                const isUnitExpanded = expandedMenus[unitKey] ?? false;
                const subUnits = getSubUnits(unit.id);

                return (
                    <div key={unit.id}>
                        <button
                            onClick={() => toggleUnit(unit.id)}
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/5 transition-all text-xs font-semibold group"
                        >
                            <Layers size={12} className="flex-shrink-0 text-slate-500 group-hover:text-slate-300" />
                            <span className="flex-1 text-left truncate">{unit.name}</span>
                            <ChevronRight
                                size={10}
                                className={`flex-shrink-0 transition-transform duration-200 text-slate-600 ${isUnitExpanded ? 'rotate-90' : ''}`}
                            />
                        </button>

                        {isUnitExpanded && (
                            <div className="ml-3 mt-0.5 space-y-0.5 border-l border-slate-700/50 pl-2">
                                {subUnits.map((su: SubUnit) => {
                                    const isActive = selectedSubUnitId === su.id;
                                    return (
                                        <button
                                            key={su.id}
                                            onClick={() => handleSubUnitClick(unit.id, su.id)}
                                            className={[
                                                'w-full flex items-center gap-2 px-2 py-1.5 rounded-lg transition-all text-xs group',
                                                isActive
                                                    ? 'bg-blue-600/20 text-blue-300 font-semibold'
                                                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 font-medium',
                                            ].join(' ')}
                                        >
                                            <Circle
                                                size={5}
                                                className={`flex-shrink-0 ${isActive ? 'text-blue-400 fill-current' : 'text-slate-600'}`}
                                            />
                                            <span className="flex-1 text-left truncate">{su.name}</span>
                                        </button>
                                    );
                                })}
                                {subUnits.length === 0 && (
                                    <p className="text-slate-600 text-[10px] italic px-2 py-1">No sub-units</p>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};
