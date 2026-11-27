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
    onNavigate?: () => void;
}

export const SidebarPlantTree: React.FC<SidebarPlantTreeProps> = ({
    basePath,
    parentMenuId,
    isCollapsed = false,
    onNavigate,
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
        onNavigate?.();
    };

    return (
        <div className="qc-nav-tree">
            {plantUnits.map((unit: ProductionUnit) => {
                const unitKey = `tree-unit-${unit.id}`;
                const isUnitExpanded = expandedMenus[unitKey] ?? false;
                const subUnits = getSubUnits(unit.id);

                return (
                    <div key={unit.id}>
                        <button
                            onClick={() => toggleUnit(unit.id)}
                            type="button"
                            aria-expanded={isUnitExpanded}
                        >
                            <Layers size={12} aria-hidden="true" />
                            <span className="qc-nav-item-label">{unit.name}</span>
                            <ChevronRight
                                size={10}
                                className={`flex-shrink-0 transition-transform duration-200 ${isUnitExpanded ? 'rotate-90' : ''}`}
                            />
                        </button>

                        {isUnitExpanded && (
                            <div className="qc-nav-tree">
                                {subUnits.map((su: SubUnit) => {
                                    const isActive = selectedSubUnitId === su.id;
                                    return (
                                        <button
                                            key={su.id}
                                            onClick={() => handleSubUnitClick(unit.id, su.id)}
                                            type="button"
                                            data-active={isActive}
                                            aria-current={isActive ? "true" : undefined}
                                        >
                                            <Circle
                                                size={5}
                                                className={isActive ? "fill-current" : undefined} aria-hidden="true"
                                            />
                                            <span className="qc-nav-item-label">{su.name}</span>
                                        </button>
                                    );
                                })}
                                {subUnits.length === 0 && (
                                    <p className="qc-nav-empty">Subunit belum tersedia.</p>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};
