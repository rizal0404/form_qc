import React from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Home } from 'lucide-react';

interface BreadcrumbItem {
    label: string;
    href?: string;
}

interface BreadcrumbProps {
    items: BreadcrumbItem[];
    variant?: 'refero';
}

export function Breadcrumb({ items, variant }: BreadcrumbProps) {
    if (variant === 'refero') {
        return (
            <nav aria-label="Lokasi halaman" className="mb-2">
                <ol className="qc-breadcrumb">
                    <li><Link to="/" aria-label="Beranda"><Home size={15} aria-hidden="true" /></Link></li>
                    {items.map((item, index) => {
                        const current = index === items.length - 1;
                        return (
                            <li key={item.label}>
                                <ChevronRight size={14} aria-hidden="true" />
                                {item.href && !current
                                    ? <Link to={item.href}>{item.label}</Link>
                                    : <span aria-current={current ? 'page' : undefined}>{item.label}</span>}
                            </li>
                        );
                    })}
                </ol>
            </nav>
        );
    }
    return (
        <nav className="flex text-sm text-slate-500 dark:text-slate-400 font-medium mb-4 items-center">
            <a href="#/" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center">
                <Home size={14} className="mr-1" />
            </a>
            {items.map((item, index) => (
                <React.Fragment key={index}>
                    <ChevronRight size={14} className="mx-2 flex-shrink-0 text-slate-400 dark:text-slate-600" />
                    {item.href ? (
                        <a href={item.href} className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate max-w-[150px] sm:max-w-[200px]">
                            {item.label}
                        </a>
                    ) : (
                        <span className="text-slate-800 dark:text-slate-200 font-semibold truncate max-w-[150px] sm:max-w-[200px]">
                            {item.label}
                        </span>
                    )}
                </React.Fragment>
            ))}
        </nav>
    );
}
