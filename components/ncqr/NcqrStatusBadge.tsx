import React from 'react';
import { NcqrType, NcqrStatus } from '../../types/ncqr';

interface StatusBadgeProps {
    status?: NcqrStatus;
    type?: NcqrType;
    className?: string;
}

export const NcqrStatusBadge: React.FC<StatusBadgeProps> = ({
    status,
    type,
    className = ''
}) => {
    if (type) {
        // Severe/Incident Level Styling
        let styles = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
        
        switch (type) {
            case 'MINOR 1':
                styles = 'bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400 border border-amber-500/20';
                break;
            case 'MINOR 2':
                styles = 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/20 dark:text-orange-400 border border-orange-500/20';
                break;
            case 'MAYOR':
                styles = 'bg-red-500/10 text-red-600 dark:bg-red-500/20 dark:text-red-400 border border-red-500/20';
                break;
            case 'EQR':
                styles = 'bg-rose-950/40 text-rose-500 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-900/50';
                break;
        }

        return (
            <span className={`inline-flex items-center px-3 py-1 rounded-xl text-xs font-black tracking-widest uppercase transition-all duration-200 ${styles} ${className}`}>
                {type}
            </span>
        );
    }

    if (status) {
        // Status Workflow Styling
        let styles = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';

        switch (status) {
            case 'in_progress':
                styles = 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-500/20';
                break;
            case 'resolved':
                styles = 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/20';
                break;
            case 'closed':
                styles = 'bg-slate-500/10 text-slate-500 dark:bg-slate-800/40 dark:text-slate-500 border border-slate-500/10';
                break;
        }

        const displayLabel = status === 'in_progress' ? 'In Progress' : status === 'resolved' ? 'Resolved' : 'Closed';

        return (
            <span className={`inline-flex items-center px-3 py-1 rounded-xl text-xs font-bold tracking-tight transition-all duration-200 ${styles} ${className}`}>
                <span className="w-1.5 h-1.5 rounded-full mr-1.5 bg-current animate-pulse"></span>
                {displayLabel}
            </span>
        );
    }

    return null;
};
