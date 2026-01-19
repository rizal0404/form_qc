import React from 'react';
import { Search, Bell, HelpCircle, Home, Monitor } from 'lucide-react';

interface ConfigHeaderProps {
    onSearch: (query: string) => void;
    title?: string;
}

export const ConfigHeader: React.FC<ConfigHeaderProps> = ({ onSearch, title = "Plant Hierarchy" }) => {
    return (
        <header className="h-16 flex items-center justify-between px-6 bg-surface-light dark:bg-surface-dark border-b border-border-light dark:border-border-dark z-10 shrink-0">
            <div className="flex items-center gap-4">
                <h2 className="text-lg font-bold text-slate-800 dark:text-white">System Configuration</h2>
                <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-2"></div>
                <div className="flex items-center gap-2 text-sm text-slate-500">
                    <Home size={18} />
                    <span>/</span>
                    <span>Configuration</span>
                    <span>/</span>
                    <span className="text-primary font-medium">{title}</span>
                </div>
            </div>

            <div className="flex items-center gap-4">
                <div className="relative group">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Search className="text-slate-400" size={20} />
                    </div>
                    <input
                        type="text"
                        className="block w-64 pl-10 pr-3 py-1.5 border border-border-light dark:border-border-dark rounded-md leading-5 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-700 focus:ring-1 focus:ring-primary focus:border-primary sm:text-sm transition-colors"
                        placeholder="Search units, IDs, or tags..."
                        onChange={(e) => onSearch(e.target.value)}
                    />
                </div>

                <button className="relative p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                    <Bell size={20} />
                    <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-white dark:border-surface-dark"></span>
                </button>

                <button className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                    <HelpCircle size={20} />
                </button>
            </div>
        </header>
    );
};
