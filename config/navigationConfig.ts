/**
 * navigationConfig.ts — Single source of truth for all navigation items.
 *
 * Used by Sidebar (for menu rendering) and CommandPalette (for Ctrl+K search).
 * Permission filtering is handled by filterNavByPermissions() at render time.
 */

import {
    LayoutGrid, Clock, Calendar, Activity, TrendingUp, BarChart2,
    GitCompare, ClipboardList, Search, AlertTriangle, Table as TableIcon,
    Droplets, Package, Layers, Settings, Database, FileSpreadsheet, ShieldAlert,
    FlaskConical, ScanLine, MessageSquare,
    type LucideIcon,
} from 'lucide-react';
import type { FeaturePermissions, ReportPermissions, AnalysisPermissions, UserRole } from '../types';
import type { PermissionService } from '../services/permissions';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NavItemPermission {
    smartAssistant?: 'use' | 'configure';
    feature?: keyof FeaturePermissions;
    report?: keyof ReportPermissions;
    analysis?: keyof AnalysisPermissions;
    roles?: UserRole[];
}

export interface NavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    /** Full TanStack Router path. Used by useNavigate() and active-state detection. */
    path: string;
    /** Layout grouping for section headers in the Sidebar. */
    section: 'platform' | 'reports-tools';
    /** Permission requirements — if omitted, item is always visible. */
    permission?: NavItemPermission;
    /** Optional badge to display next to the label (e.g., 'New', '3') */
    badge?: { text: string; variant?: 'new' | 'count' };
    /** Static children (sub-menus with known paths). */
    children?: NavItem[];
    /**
     * If set, the Sidebar will render a dynamic Plant→Unit→SubUnit tree
     * for this item instead of (or in addition to) static children.
     */
    dynamicChildren?: 'hourly-tree' | 'daily-tree';
}

// ─── Navigation Config ────────────────────────────────────────────────────────

export const NAVIGATION_CONFIG: NavItem[] = [
    {
        id: 'smart-assistant', label: 'Smart Assistant', icon: MessageSquare,
        path: '/smart-assistant', section: 'platform',
        permission: { roles: ['manager', 'admin'], smartAssistant: 'use' },
    },
    {
        id: 'smart-assistant-config', label: 'Konfigurasi Smart Assistant', icon: Settings,
        path: '/smart-assistant/config', section: 'platform',
        permission: { roles: ['manager', 'admin'], smartAssistant: 'configure' },
    },
    // ── PLATFORM ──────────────────────────────────────────────────────────────
    {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutGrid,
        path: '/dashboard',
        section: 'platform',
        permission: { feature: 'dashboard' },
    },
    {
        id: 'input-hourly',
        label: 'Input Data Hourly',
        icon: Clock,
        path: '/dashboard/input/hourly',
        section: 'platform',
        permission: { feature: 'input_data_hourly' },
        dynamicChildren: 'hourly-tree',
    },
    {
        id: 'input-daily',
        label: 'Input Data Daily',
        icon: Calendar,
        path: '/dashboard/input/daily',
        section: 'platform',
        permission: { feature: 'input_data_daily' },
        dynamicChildren: 'daily-tree',
    },
    {
        id: 'psd-entry',
        label: 'PSD Data Entry',
        icon: FileSpreadsheet,
        path: '/dashboard/input/psd',
        section: 'platform',
        permission: { roles: ['admin', 'manager'] },
        badge: { text: 'New', variant: 'new' },
    },
    {
        id: 'analysis',
        label: 'Analysis',
        icon: Activity,
        path: '/dashboard/analysis/trends',   // default to first child
        section: 'platform',
        permission: { feature: 'analysis' },
        children: [
            {
                id: 'analysis-trends',
                label: 'Trends',
                icon: TrendingUp,
                path: '/dashboard/analysis/trends',
                section: 'platform',
                permission: { analysis: 'trends' },
            },
            {
                id: 'analysis-histogram',
                label: 'Histogram',
                icon: BarChart2,
                path: '/dashboard/analysis/histogram',
                section: 'platform',
                permission: { analysis: 'histogram' },
            },
            {
                id: 'analysis-lab-comparison',
                label: 'Komparasi QA-QC',
                icon: GitCompare,
                path: '/dashboard/analysis/lab-comparison',
                section: 'platform',
                permission: { analysis: 'lab_comparison' },
            },
            {
                id: 'analysis-executive-summary',
                label: 'Executive Summary',
                icon: ClipboardList,
                path: '/dashboard/analysis/executive-summary',
                section: 'platform',
                permission: { analysis: 'executive_summary' },
            },
            {
                id: 'analysis-browser-sampel',
                label: 'Browser Sampel',
                icon: Search,
                path: '/dashboard/analysis/browser-sampel',
                section: 'platform',
                permission: { analysis: 'browser_sampel' },
            },
            {
                id: 'analysis-abnormality',
                label: 'Abnormalitas',
                icon: AlertTriangle,
                path: '/dashboard/analysis/abnormality',
                section: 'platform',
                permission: { analysis: 'abnormality' },
            },
            {
                id: 'analysis-coating-behavior',
                label: 'Coating Behavior',
                icon: Layers,
                path: '/dashboard/analysis/coating-behavior',
                section: 'platform',
                permission: { analysis: 'coating_behavior' },
            },
            {
                id: 'analysis-cement-evaluation',
                label: 'Evaluasi Mutu Semen',
                icon: FlaskConical,
                path: '/dashboard/analysis/cement-evaluation',
                section: 'platform',
                permission: { analysis: 'cement_evaluation' },
                badge: { text: 'New', variant: 'new' },
            },
            {
                id: 'analysis-psd-analysis',
                label: 'PSD Analysis',
                icon: ScanLine,
                path: '/dashboard/analysis/psd-analysis',
                section: 'platform',
                permission: { analysis: 'psd_analysis' },
                badge: { text: 'New', variant: 'new' },
            },
        ],
    },
    {
        id: 'ncqr',
        label: 'NCQR',
        icon: ShieldAlert,
        path: '/ncqr/incidents',
        section: 'platform',
        permission: { feature: 'ncqr' },
        children: [
            {
                id: 'ncqr-incidents',
                label: 'NCQR Incident',
                icon: AlertTriangle,
                path: '/ncqr/incidents',
                section: 'platform',
            },
            {
                id: 'ncqr-config',
                label: 'NCQR Configuration',
                icon: Settings,
                path: '/ncqr/config',
                section: 'platform',
                permission: { feature: 'configuration' },
            },
        ],
    },

    // ── REPORTS & TOOLS ────────────────────────────────────────────────────────
    {
        id: 'report',
        label: 'Report',
        icon: TableIcon,
        path: '/reports',
        section: 'reports-tools',
        permission: { feature: 'report' },
        children: [
            {
                id: 'report-tabular',
                label: 'Tabular Data',
                icon: TableIcon,
                path: '/reports',
                section: 'reports-tools',
                permission: { report: 'tabular' },
            },
            {
                id: 'report-moisture',
                label: 'Moisture',
                icon: Droplets,
                path: '/reports/moisture',
                section: 'reports-tools',
                permission: { report: 'moisture' },
            },
            {
                id: 'report-cement-quality',
                label: 'Cement Quality',
                icon: Package,
                path: '/reports/cement-quality',
                section: 'reports-tools',
                permission: { report: 'cement_quality' },
            },
            {
                id: 'report-clinker-qaf',
                label: 'Clinker QAF',
                icon: Layers,
                path: '/reports/clinker-qaf',
                section: 'reports-tools',
                permission: { report: 'clinker_qaf' },
            },
            {
                id: 'report-qisi',
                label: 'QISI Dashboard',
                icon: Activity,
                path: '/reports/qisi',
                section: 'reports-tools',
                permission: { report: 'qisi' },
            },
            {
                id: 'report-qaf',
                label: 'QAF Report',
                icon: BarChart2,
                path: '/reports/qaf',
                section: 'reports-tools',
                permission: { report: 'qaf_report' },
            },
        ],
    },
    {
        id: 'configuration',
        label: 'Configuration',
        icon: Settings,
        path: '/config',
        section: 'reports-tools',
        permission: { feature: 'configuration' },
    },
    {
        id: 'data-qa',
        label: 'Data QA',
        icon: Database,
        path: '/data-qa',
        section: 'reports-tools',
        permission: { feature: 'data_qa' },
    },
    {
        id: 'offline-input',
        label: 'Offline Input',
        icon: FileSpreadsheet,
        path: '/offline-entry',
        section: 'reports-tools',
        permission: { feature: 'offline_input' },
    },
    {
        id: 'sampel-kontrol',
        label: 'Sampel Kontrol',
        icon: Droplets,
        path: '/sampel-kontrol',
        section: 'reports-tools',
        permission: { feature: 'sampel_kontrol' },
    },
];

// ─── Permission Filtering ─────────────────────────────────────────────────────

/**
 * Recursively filters nav items based on a user's PermissionService.
 * Children that have no accessible items are still shown (parent menu stays visible).
 */
export function filterNavByPermissions(
    items: NavItem[],
    permissions: PermissionService,
): NavItem[] {
    return items.reduce<NavItem[]>((acc, item) => {
        const { permission } = item;
        if (permission) {
            if (permission.smartAssistant && !permissions.canAccessSmartAssistant(permission.smartAssistant)) return acc;
            if (permission.feature && !permissions.canView(permission.feature)) return acc;
            if (permission.report && !permissions.canAccessReport(permission.report)) return acc;
            if (permission.analysis && !permissions.canAccessAnalysis(permission.analysis)) return acc;
            if (permission.roles && !permissions.hasAnyRole(permission.roles)) return acc;
        }

        const filtered: NavItem = { ...item };
        if (filtered.children) {
            filtered.children = filterNavByPermissions(filtered.children, permissions);
        }
        acc.push(filtered);
        return acc;
    }, []);
}

/**
 * Returns a flat list of all nav items (including children) for search/command palette.
 */
export function flattenNavItems(items: NavItem[]): NavItem[] {
    return items.reduce<NavItem[]>((acc, item) => {
        acc.push(item);
        if (item.children) {
            acc.push(...flattenNavItems(item.children));
        }
        return acc;
    }, []);
}
