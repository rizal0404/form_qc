import React from 'react';
import { cn } from '../../lib/cn';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    label?: string;
    error?: string;
    hint?: string;
    icon?: React.ReactNode;
    iconRight?: React.ReactNode;
    fullWidth?: boolean;
}

export function Input({
    label,
    error,
    hint,
    icon,
    iconRight,
    fullWidth = true,
    className,
    id,
    ...props
}: InputProps) {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');

    return (
        <div className={cn(fullWidth && 'w-full')}>
            {label && (
                <label htmlFor={inputId} className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {label}
                </label>
            )}
            <div className="relative">
                {icon && (
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {icon}
                    </div>
                )}
                <input
                    id={inputId}
                    className={cn(
                        'w-full bg-white dark:bg-slate-800 border rounded-lg text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-colors',
                        'focus:ring-2 focus:ring-primary/30 focus:border-primary',
                        error
                            ? 'border-red-300 dark:border-red-700'
                            : 'border-slate-300 dark:border-slate-700',
                        icon ? 'pl-10' : 'pl-3',
                        iconRight ? 'pr-10' : 'pr-3',
                        'py-2',
                        className
                    )}
                    {...props}
                />
                {iconRight && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        {iconRight}
                    </div>
                )}
            </div>
            {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
            {hint && !error && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{hint}</p>}
        </div>
    );
}
