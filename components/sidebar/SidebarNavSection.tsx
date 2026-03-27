/**
 * SidebarNavSection — Renders a labeled group of nav items.
 *
 * Shows an optional section label (hidden in collapsed mode),
 * then a list of SidebarNavItems with optional sub-menus.
 */

import React from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { SidebarNavItem } from './SidebarNavItem';
import { SidebarPlantTree } from './SidebarPlantTree';
import { useAppStore } from '../../stores/appStore';
import type { NavItem } from '../../config/navigationConfig';

interface SidebarNavSectionProps {
    label?: string;
    items: NavItem[];
    isCollapsed: boolean;
}

export const SidebarNavSection: React.FC<SidebarNavSectionProps> = ({
    label,
    items,
    isCollapsed,
}) => {
    const navigate = useNavigate();
    const routerState = useRouterState();
    const currentPath = routerState.location.pathname;
    const { expandedMenus, setExpandedMenus } = useAppStore();

    /** Check if a given path matches the current route (exact or prefix match) */
    const isActive = (path: string) => {
        if (path === '/dashboard') return currentPath === '/dashboard' || currentPath === '/dashboard/';
        return currentPath.startsWith(path);
    };

    const handleItemClick = (item: NavItem, expanded: boolean) => {
        if (item.children || item.dynamicChildren) {
            setExpandedMenus(expanded ? {} : { [item.id]: true });
        } else {
            setExpandedMenus({});
            navigate({ to: item.path });
        }
    };

    const handleChildClick = (parentId: string, path: string) => {
        setExpandedMenus({ [parentId]: true });
        navigate({ to: path });
    };

    return (
        <div className="mb-2">
            {/* Section label */}
            {label && !isCollapsed && (
                <p className="px-3 mt-4 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 select-none">
                    {label}
                </p>
            )}

            <div className="space-y-0.5">
                {items.map((item) => {
                    const isItemActive = isActive(item.path);
                    const hasExpansion = !!(item.children?.length || item.dynamicChildren);
                    const isExpanded = expandedMenus[item.id] ?? false;
                    // Auto-expand parent when a child route is active
                    const shouldAutoExpand = hasExpansion && Boolean(
                        item.children?.some((child) => isActive(child.path)) ||
                        (item.dynamicChildren && isActive(item.path))
                    );
                    const expanded = isExpanded || shouldAutoExpand;

                    return (
                        <div key={item.id}>
                            <SidebarNavItem
                                id={item.id}
                                label={item.label}
                                icon={item.icon}
                                badge={item.badge}
                                active={isItemActive}
                                onClick={() => handleItemClick(item, expanded)}
                                hasSubMenu={hasExpansion}
                                isExpanded={expanded}
                                isCollapsed={isCollapsed}
                            />

                            {/* Static children (e.g., Analysis sub-tabs, Report sub-tabs) */}
                            {expanded && !isCollapsed && item.children && item.children.length > 0 && (
                                <div className="mt-0.5 space-y-0.5">
                                    {item.children.map((child) => (
                                        <SidebarNavItem
                                            key={child.id}
                                            id={child.id}
                                            label={child.label}
                                            icon={child.icon}
                                            badge={child.badge}
                                            active={isActive(child.path)}
                                            onClick={() => handleChildClick(item.id, child.path)}
                                            isSubItem
                                            isCollapsed={isCollapsed}
                                        />
                                    ))}
                                </div>
                            )}

                            {/* Dynamic Plant→Unit→SubUnit tree (for Input Data items) */}
                            {expanded && !isCollapsed && item.dynamicChildren && (
                                <SidebarPlantTree
                                    basePath={item.path}
                                    parentMenuId={item.id}
                                    sampleTypeFilter={
                                        item.dynamicChildren === 'hourly-tree' ? 'hourly' : 'composite'
                                    }
                                    isCollapsed={isCollapsed}
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
