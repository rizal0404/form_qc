/**
 * SidebarNavItem — A single nav item in the sidebar.
 *
 * Fully typed; no `any` props. Handles active state, sub-item indentation,
 * collapsed tooltip mode, and expand/collapse chevron for sub-menus.
 */

import React from 'react';
import { ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react';

export interface SidebarNavItemProps {
    id: string;
    label: string;
    icon?: LucideIcon;
    active: boolean;
    onClick: () => void;
    /** True when this is a second-level (indented) item */
    isSubItem?: boolean;
    /** True when this item has a collapsible sub-menu */
    hasSubMenu?: boolean;
    /** Whether the sub-menu is expanded (only relevant when hasSubMenu=true) */
    isExpanded?: boolean;
    /** True when the sidebar is in collapsed (icon-only) mode */
    isCollapsed?: boolean;
    /** Accessible tooltip text override (defaults to label) */
    tooltip?: string;
    /** Optional badge to display next to the label */
    badge?: { text: string; variant?: 'new' | 'count' };
}

export const SidebarNavItem: React.FC<SidebarNavItemProps> = ({
    id,
    label,
    icon: Icon,
    active,
    onClick,
    isSubItem = false,
    hasSubMenu = false,
    isExpanded = false,
    isCollapsed = false,
    tooltip,
    badge,
}) => {
    const tooltipText = tooltip ?? label;

    const baseClass = [
        'w-full flex items-center gap-3 rounded-lg transition-all duration-200 group relative',
        isSubItem ? 'px-3 py-2 ml-3 opacity-90' : 'px-3 py-2.5',
        active
            ? 'bg-emerald-900/30 text-emerald-400'
            : 'text-slate-400 hover:bg-white/5 hover:text-slate-200',
    ].join(' ');

    return (
        <button
            id={`sidebar-nav-${id}`}
            onClick={onClick}
            className={baseClass}
            aria-current={active ? 'page' : undefined}
            title={isCollapsed ? tooltipText : undefined}
        >
            {/* Icon */}
            {Icon && (
                <div className={[
                    'flex-shrink-0 transition-colors',
                    isSubItem ? 'p-1' : 'p-1',
                    active
                        ? 'text-emerald-400'
                        : 'text-slate-500 group-hover:text-slate-400',
                ].filter(Boolean).join(' ')}>
                    <Icon size={isSubItem ? 16 : 18} strokeWidth={2} />
                </div>
            )}

            {/* Label (hidden in collapsed mode) */}
            {!isCollapsed && (
                <span className={[
                    'flex-1 text-left truncate transition-colors text-sm',
                    isSubItem ? 'font-medium' : 'font-medium tracking-wide',
                ].join(' ')}>
                    {label}
                </span>
            )}

            {/* Badge */}
            {!isCollapsed && badge && (
                <span className={`flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    badge.variant === 'new'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-amber-500/20 text-amber-500'
                }`}>
                    {badge.text}
                </span>
            )}

            {/* Expand/collapse chevron */}
            {!isCollapsed && hasSubMenu && (
                <div className={`flex-shrink-0 transition-transform duration-200 ml-1 ${isExpanded ? 'rotate-0' : '-rotate-90'}`}>
                    {isExpanded
                        ? <ChevronDown size={14} className={active ? 'text-emerald-400/80' : 'text-slate-500'} />
                        : <ChevronDown size={14} className={active ? 'text-emerald-400/80' : 'text-slate-500'} />
                    }
                </div>
            )}

            {/* Collapsed mode: tooltip indicator */}
            {isCollapsed && (
                <span className="
                    absolute left-full ml-3 px-2 py-1 bg-slate-800 text-white text-xs rounded-lg
                    opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap
                    z-50 shadow-lg border border-slate-700
                ">
                    {tooltipText}
                </span>
            )}
        </button>
    );
};
