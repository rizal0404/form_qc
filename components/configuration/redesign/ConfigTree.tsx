import React, { useState } from 'react';
import { Building2, ChevronDown, ChevronRight, Factory, FolderTree, Settings2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Plant, ProductionUnit, SubUnit } from '../../../types';

type NodeType = 'plant' | 'unit' | 'subUnit';

interface ConfigTreeProps {
    plants: Plant[];
    units: ProductionUnit[];
    subUnits: SubUnit[];
    selectedId: string | null;
    onSelect: (type: NodeType, id: string) => void;
}

interface HierarchyRowProps {
    label: string;
    icon: LucideIcon;
    selected: boolean;
    onSelect: () => void;
    expanded?: boolean;
    onToggle?: () => void;
}

function HierarchyRow({ label, icon: Icon, selected, onSelect, expanded, onToggle }: HierarchyRowProps) {
    return (
        <div className="qc-config-node" data-selected={selected}>
            {onToggle ? (
                <button
                    type="button"
                    className="qc-config-node-toggle"
                    aria-label={(expanded ? 'Collapse ' : 'Expand ') + label}
                    aria-expanded={expanded}
                    onClick={onToggle}
                >
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                </button>
            ) : <span aria-hidden="true" />}
            <button type="button" className="qc-config-node-label" aria-pressed={selected} onClick={onSelect}>
                <Icon size={15} aria-hidden="true" />
                {label}
            </button>
        </div>
    );
}

export function ConfigTree({ plants, units, subUnits, selectedId, onSelect }: ConfigTreeProps) {
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [query, setQuery] = useState('');
    const term = query.trim().toLocaleLowerCase();
    const matches = ({ name }: { name: string }) => name.toLocaleLowerCase().includes(term);
    const toggle = (id: string, defaultExpanded = false) => {
        setExpanded(previous => ({ ...previous, [id]: !(previous[id] ?? defaultExpanded) }));
    };
    const visiblePlants = plants.map(plant => {
        const plantMatches = matches(plant);
        const children = units.filter(unit => unit.plant_id === plant.id).map(unit => {
            const unitMatches = plantMatches || matches(unit);
            const children = subUnits.filter(subUnit => subUnit.unit_id === unit.id && (unitMatches || matches(subUnit)));
            return { unit, children, visible: unitMatches || children.length > 0 };
        }).filter(entry => entry.visible);
        return { plant, children, visible: plantMatches || children.length > 0 };
    }).filter(entry => entry.visible);

    return (
        <section className="qc-config-panel qc-config-tree" aria-labelledby="qc-config-hierarchy">
            <header className="qc-config-panel-header">
                <h2 id="qc-config-hierarchy"><FolderTree size={16} aria-hidden="true" /> Organization Hierarchy</h2>
                <input
                    type="search"
                    aria-label="Search hierarchy"
                    placeholder="Search plant, unit, or sub-unit"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                />
            </header>
            <ul className="qc-config-tree-list">
                {visiblePlants.map(({ plant, children }) => {
                    const plantExpanded = Boolean(term) || (expanded[plant.id] ?? true);
                    return (
                        <li key={plant.id}>
                            <HierarchyRow label={plant.name} icon={Building2} selected={selectedId === plant.id}
                                onSelect={() => onSelect('plant', plant.id)} expanded={plantExpanded}
                                onToggle={!term && children.length ? () => toggle(plant.id, true) : undefined} />
                            {plantExpanded && children.length > 0 && (
                                <ul>
                                    {children.map(({ unit, children: unitChildren }) => {
                                        const unitExpanded = Boolean(term) || Boolean(expanded[unit.id]);
                                        return (
                                            <li key={unit.id}>
                                                <HierarchyRow label={unit.name} icon={Factory} selected={selectedId === unit.id}
                                                    onSelect={() => onSelect('unit', unit.id)} expanded={unitExpanded}
                                                    onToggle={!term && unitChildren.length ? () => toggle(unit.id) : undefined} />
                                                {unitExpanded && unitChildren.length > 0 && (
                                                    <ul>
                                                        {unitChildren.map(subUnit => (
                                                            <li key={subUnit.id}>
                                                                <HierarchyRow label={subUnit.name} icon={Settings2} selected={selectedId === subUnit.id}
                                                                    onSelect={() => onSelect('subUnit', subUnit.id)} />
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </li>
                    );
                })}
            </ul>
            {visiblePlants.length === 0 && (
                <p className="qc-config-empty" role="status">{term ? 'No matching plants, units, or sub-units.' : 'No plants available.'}</p>
            )}
        </section>
    );
}
