import React, { useState } from 'react';
import { cn } from '../../lib/cn';

interface Tab {
    id: string;
    label: string;
    icon?: React.ReactNode;
    disabled?: boolean;
}

interface TabsProps {
    tabs: Tab[];
    activeTab: string;
    onChange: (tabId: string) => void;
    variant?: 'underline' | 'pills';
    size?: 'sm' | 'md';
    className?: string;
}

export function Tabs({ tabs, activeTab, onChange, variant = 'underline', size = 'md', className }: TabsProps) {
    return (
        <div
            className={cn(
                'flex gap-1',
                variant === 'underline' && 'border-b border-slate-200 dark:border-slate-800',
                className
            )}
        >
            {tabs.map(tab => (
                <button
                    key={tab.id}
                    onClick={() => !tab.disabled && onChange(tab.id)}
                    disabled={tab.disabled}
                    className={cn(
                        'flex items-center gap-1.5 font-medium transition-all whitespace-nowrap',
                        size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
                        tab.disabled && 'opacity-40 cursor-not-allowed',
                        variant === 'underline' && [
                            '-mb-px border-b-2',
                            activeTab === tab.id
                                ? 'border-primary text-primary'
                                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600',
                        ],
                        variant === 'pills' && [
                            'rounded-lg',
                            activeTab === tab.id
                                ? 'bg-primary text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800',
                        ]
                    )}
                >
                    {tab.icon}
                    {tab.label}
                </button>
            ))}
        </div>
    );
}
