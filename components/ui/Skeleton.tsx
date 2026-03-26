import React from 'react';
import { cn } from '../../lib/cn';

interface SkeletonProps {
    className?: string;
    variant?: 'text' | 'circular' | 'rectangular';
    width?: string | number;
    height?: string | number;
    lines?: number;
}

export function Skeleton({
    className,
    variant = 'text',
    width,
    height,
    lines = 1,
}: SkeletonProps) {
    const baseClass = 'animate-pulse bg-slate-200 dark:bg-slate-700 rounded';

    if (variant === 'circular') {
        return (
            <div
                className={cn(baseClass, 'rounded-full', className)}
                style={{ width: width || 40, height: height || 40 }}
            />
        );
    }

    if (variant === 'rectangular') {
        return (
            <div
                className={cn(baseClass, 'rounded-xl', className)}
                style={{ width: width || '100%', height: height || 120 }}
            />
        );
    }

    // Text variant — renders multiple lines
    return (
        <div className="space-y-2">
            {Array.from({ length: lines }).map((_, i) => (
                <div
                    key={i}
                    className={cn(baseClass, className)}
                    style={{
                        width: i === lines - 1 && lines > 1 ? '75%' : (width || '100%'),
                        height: height || 16,
                    }}
                />
            ))}
        </div>
    );
}

/**
 * Pre-built skeleton for a typical card layout.
 */
export function CardSkeleton({ className }: { className?: string }) {
    return (
        <div className={cn('bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4', className)}>
            <div className="flex items-center gap-3">
                <Skeleton variant="circular" width={36} height={36} />
                <Skeleton variant="text" width="40%" height={18} />
            </div>
            <Skeleton variant="text" lines={3} />
            <Skeleton variant="rectangular" height={80} />
        </div>
    );
}

/**
 * Pre-built skeleton for page loading state.
 */
export function PageSkeleton() {
    return (
        <div className="p-6 space-y-6 animate-fade-in">
            <Skeleton variant="text" width="30%" height={28} />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
            <Skeleton variant="rectangular" height={300} />
        </div>
    );
}
