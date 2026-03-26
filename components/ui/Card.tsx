import React from 'react';
import { cn } from '../../lib/cn';

/* ─── Card ─── */
interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
    padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingStyles = {
    none: '',
    sm: 'p-3',
    md: 'p-5',
    lg: 'p-6',
};

export function Card({ padding = 'md', className, children, ...props }: CardProps) {
    return (
        <div
            className={cn(
                'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors',
                paddingStyles[padding],
                className
            )}
            {...props}
        >
            {children}
        </div>
    );
}

/* ─── CardHeader ─── */
interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
    title: string;
    description?: string;
    icon?: React.ReactNode;
    actions?: React.ReactNode;
}

export function CardHeader({ title, description, icon, actions, className, ...props }: CardHeaderProps) {
    return (
        <div className={cn('flex items-center justify-between mb-4', className)} {...props}>
            <div className="flex items-center gap-3">
                {icon && <div className="text-cement-600 dark:text-cement-400">{icon}</div>}
                <div>
                    <h3 className="font-bold text-slate-800 dark:text-white">{title}</h3>
                    {description && <p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>}
                </div>
            </div>
            {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
    );
}
