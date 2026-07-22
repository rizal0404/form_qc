import React from 'react';
import {
    Factory,
    FlaskConical,
    Library,
    Settings2,
    ClipboardList,
    Droplets,
    Target,
    Users,
    UserCog,
    Archive,
    HardDrive,
    MessageCircle,
    CalendarDays,
    SlidersHorizontal,
} from 'lucide-react';

interface ConfigNavigationProps {
    activeTab: string;
    onTabChange: (tab: string) => void;
}

interface NavItemProps {
    id: string;
    label: string;
    icon: React.ElementType;
    isActive: boolean;
    onClick: () => void;
}

const NavItem: React.FC<NavItemProps> = ({ id, label, icon: Icon, isActive, onClick }) => (
    <button
        onClick={onClick}
        className={`w-full text-left px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-all ${isActive
                ? 'bg-white dark:bg-slate-800 shadow-sm text-primary ring-1 ring-border-light dark:ring-border-dark'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
    >
        <Icon size={18} className={isActive ? 'text-primary' : 'text-slate-400 group-hover:text-slate-600'} />
        <span>{label}</span>
    </button>
);

export const ConfigNavigation: React.FC<ConfigNavigationProps> = ({ activeTab, onTabChange }) => {
    return (
        <div className="w-64 flex-shrink-0 bg-surface-light dark:bg-surface-dark border-r border-border-light dark:border-border-dark flex flex-col h-full z-10 overflow-y-auto p-4 gap-1">

            <div className="px-3 py-2 text-xs font-bold text-slate-400 uppercase tracking-wider mb-1 mt-2">Factory Setup</div>
            <NavItem id="structure" label="Structure" icon={Factory} isActive={activeTab === 'structure'} onClick={() => onTabChange('structure')} />
            <NavItem id="samples" label="Samples" icon={FlaskConical} isActive={activeTab === 'samples'} onClick={() => onTabChange('samples')} />

            <div className="h-px bg-border-light dark:border-border-dark my-2 mx-3"></div>

            <div className="px-3 py-2 text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Quality Control</div>
            <NavItem id="library" label="Parameter Library" icon={Library} isActive={activeTab === 'library'} onClick={() => onTabChange('library')} />
            <NavItem id="parameters" label="Sample Parameters" icon={Settings2} isActive={activeTab === 'parameters'} onClick={() => onTabChange('parameters')} />
            <NavItem id="hourly" label="Hourly Report" icon={ClipboardList} isActive={activeTab === 'hourly'} onClick={() => onTabChange('hourly')} />
            <NavItem id="moisture" label="Moisture Report" icon={Droplets} isActive={activeTab === 'moisture'} onClick={() => onTabChange('moisture')} />
            <NavItem id="targets" label="Quality Targets" icon={Target} isActive={activeTab === 'targets'} onClick={() => onTabChange('targets')} />
            <NavItem id="correction" label="Correction Factor" icon={SlidersHorizontal} isActive={activeTab === 'correction'} onClick={() => onTabChange('correction')} />

            <div className="h-px bg-border-light dark:border-border-dark my-2 mx-3"></div>

            <div className="px-3 py-2 text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">General</div>
            <NavItem id="organization" label="Organization" icon={Users} isActive={activeTab === 'organization'} onClick={() => onTabChange('organization')} />
            <NavItem id="shift-crew" label="Regu Shift" icon={CalendarDays} isActive={activeTab === 'shift-crew'} onClick={() => onTabChange('shift-crew')} />
            <NavItem id="users" label="User Management" icon={UserCog} isActive={activeTab === 'users'} onClick={() => onTabChange('users')} />
            <NavItem id="archiving" label="System & Data" icon={Archive} isActive={activeTab === 'archiving'} onClick={() => onTabChange('archiving')} />
            <NavItem id="backup" label="Backup & Restore" icon={HardDrive} isActive={activeTab === 'backup'} onClick={() => onTabChange('backup')} />
            <NavItem id="whatsapp" label="WhatsApp" icon={MessageCircle} isActive={activeTab === 'whatsapp'} onClick={() => onTabChange('whatsapp')} />
        </div>
    );
};
