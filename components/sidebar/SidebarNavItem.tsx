import React from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

export interface SidebarNavItemProps {
    id: string;
    label: string;
    icon?: LucideIcon;
    active: boolean;
    onClick: () => void;
    isSubItem?: boolean;
    hasSubMenu?: boolean;
    isExpanded?: boolean;
    isCollapsed?: boolean;
    tooltip?: string;
    badge?: { text: string; variant?: 'new' | 'count' };
}

export function SidebarNavItem({
    id, label, icon: Icon, active, onClick, isSubItem, hasSubMenu, isExpanded, isCollapsed, tooltip, badge,
}: SidebarNavItemProps) {
    const name = tooltip ?? label;
    return (
        <button type="button" id={`sidebar-nav-${id}`} onClick={onClick} className="qc-nav-item"
            data-active={active} data-child={isSubItem || undefined}
            aria-current={active && !hasSubMenu ? 'page' : undefined}
            aria-expanded={hasSubMenu ? Boolean(isExpanded && !isCollapsed) : undefined}
            title={isCollapsed ? name : undefined} aria-label={isCollapsed ? name : undefined}
        >
            {Icon && <Icon size={isSubItem ? 16 : 18} aria-hidden="true" />}
            {!isCollapsed && <span className="qc-nav-item-label">{label}</span>}
            {!isCollapsed && badge && <span className="qc-nav-badge">{badge.text}</span>}
            {!isCollapsed && hasSubMenu && <ChevronRight size={15} className="qc-nav-chevron" aria-hidden="true" />}
        </button>
    );
}
