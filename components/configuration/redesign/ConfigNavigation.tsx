import React from 'react';
import {
    Archive, CalendarDays, ClipboardList, Droplets, Factory, FlaskConical,
    HardDrive, Library, MessageCircle, Settings2, SlidersHorizontal, Target, UserCog, Users,
} from 'lucide-react';

const groups = [
    {
        label: 'Factory Setup',
        items: [
            { id: 'structure', label: 'Structure', icon: Factory },
            { id: 'samples', label: 'Samples', icon: FlaskConical },
        ],
    },
    {
        label: 'Quality Control',
        items: [
            { id: 'library', label: 'Parameter Library', icon: Library },
            { id: 'parameters', label: 'Sample Parameters', icon: Settings2 },
            { id: 'hourly', label: 'Hourly Report', icon: ClipboardList },
            { id: 'moisture', label: 'Moisture Report', icon: Droplets },
            { id: 'targets', label: 'Quality Targets', icon: Target },
            { id: 'correction', label: 'Correction Factor', icon: SlidersHorizontal },
        ],
    },
    {
        label: 'General',
        items: [
            { id: 'organization', label: 'Organization', icon: Users },
            { id: 'shift-crew', label: 'Regu Shift', icon: CalendarDays },
            { id: 'users', label: 'User Management', icon: UserCog },
            { id: 'archiving', label: 'System & Data', icon: Archive },
            { id: 'backup', label: 'Backup & Restore', icon: HardDrive },
            { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
        ],
    },
];

export function getConfigSectionLabel(id: string) {
    return groups.flatMap(group => group.items).find(item => item.id === id)?.label ?? id;
}

interface ConfigNavigationProps {
    activeTab: string;
    onTabChange: (tab: string) => void;
}

export function ConfigNavigation({ activeTab, onTabChange }: ConfigNavigationProps) {
    return (
        <nav className="qc-config-nav" aria-label="Configuration sections">
            <div className="qc-config-nav-list">
                {groups.map(group => (
                    <section key={group.label} aria-label={group.label}>
                        <h2>{group.label}</h2>
                        {group.items.map(({ id, label, icon: Icon }) => (
                            <button
                                key={id}
                                type="button"
                                aria-current={activeTab === id ? 'page' : undefined}
                                onClick={() => onTabChange(id)}
                            >
                                <Icon size={16} aria-hidden="true" />
                                {label}
                            </button>
                        ))}
                    </section>
                ))}
            </div>
            <label className="qc-config-section-picker">
                <span>Section</span>
                <select value={activeTab} onChange={event => onTabChange(event.target.value)}>
                    {groups.map(group => (
                        <optgroup key={group.label} label={group.label}>
                            {group.items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </optgroup>
                    ))}
                </select>
            </label>
        </nav>
    );
}
