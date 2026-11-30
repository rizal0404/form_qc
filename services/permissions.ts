/**
 * Permission Service for Granular RBAC
 * Provides centralized permission checking across the application
 */

import {
    UserProfile,
    PermissionLevel,
    FeaturePermissions,
    ReportPermissions,
    ConfigPermissions,
    AnalysisPermissions,
    UserRole
} from '../types';
import { canAccessSmartAssistant } from './domain/smartAssistant';

export class PermissionService {
    private profile: UserProfile | null;

    constructor(profile: UserProfile | null) {
        this.profile = profile;
    }

    // Check if user has admin role (full access)
    isAdmin(): boolean {
        return this.profile?.role === 'admin';
    }

    // Check if user is manager (elevated read access)
    isManager(): boolean {
        return this.profile?.role === 'manager';
    }

    hasAnyRole(roles: readonly UserRole[]): boolean {
        return this.profile ? roles.includes(this.profile.role) : false;
    }

    canAccessSmartAssistant(action: 'use' | 'configure' = 'use'): boolean {
        return canAccessSmartAssistant(this.profile, action);
    }

    // Get feature permission level with role-based defaults
    getFeaturePermission(feature: keyof FeaturePermissions): PermissionLevel {
        if (this.isAdmin()) return 'full';

        const granular = this.profile?.access_rules?.permissions?.features?.[feature];
        if (granular) return granular;

        // Role-based defaults
        return this.getDefaultFeaturePermission(feature);
    }

    // Check if user can perform action based on permission level
    canView(feature: keyof FeaturePermissions): boolean {
        const level = this.getFeaturePermission(feature);
        return level !== 'none';
    }

    canEdit(feature: keyof FeaturePermissions): boolean {
        const level = this.getFeaturePermission(feature);
        return level === 'edit' || level === 'full';
    }

    canFull(feature: keyof FeaturePermissions): boolean {
        const level = this.getFeaturePermission(feature);
        return level === 'full';
    }

    // Check if user can access a specific plant/unit/sub_unit
    canAccessScope(type: 'plants' | 'units' | 'sub_units', id: string): boolean {
        if (this.isAdmin()) return true;

        const scope = this.profile?.access_rules?.permissions?.scope?.[type];
        if (!scope) {
            // Fallback to legacy plants
            if (type === 'plants') {
                const legacyPlants = this.profile?.access_rules?.plants ?? [];
                return legacyPlants.includes('*') || legacyPlants.includes(id);
            }
            return true; // No restriction if not configured
        }
        return scope.includes('*') || scope.includes(id);
    }

    // Get all accessible plant IDs (returns ['*'] for all access)
    getAccessiblePlants(): string[] {
        if (this.isAdmin()) return ['*'];

        const scopePlants = this.profile?.access_rules?.permissions?.scope?.plants;
        if (scopePlants) return scopePlants;

        // Fallback to legacy plants
        return this.profile?.access_rules?.plants ?? [];
    }

    // Check specific report access
    canAccessReport(report: keyof ReportPermissions): boolean {
        if (this.isAdmin()) return true;

        const reportPerms = this.profile?.access_rules?.permissions?.reports;
        if (!reportPerms) return true; // Default allow if not configured

        return reportPerms[report] ?? true; // Default allow per report
    }

    // Get list of accessible reports
    getAccessibleReports(): (keyof ReportPermissions)[] {
        const allReports: (keyof ReportPermissions)[] = [
            'tabular', 'cement_quality', 'moisture', 'clinker_qaf', 'qisi', 'qaf_report'
        ];

        if (this.isAdmin()) return allReports;

        return allReports.filter(r => this.canAccessReport(r));
    }

    // Check config tab access (primarily for manager role)
    canAccessConfigTab(tab: keyof ConfigPermissions): boolean {
        if (this.isAdmin()) return true;
        if (this.profile?.role !== 'manager') return false;

        const configPerms = this.profile?.access_rules?.permissions?.config_tabs;
        if (!configPerms) return false; // Default deny for non-admin if not configured

        return configPerms[tab] ?? false; // Default deny
    }

    // Get list of accessible config tabs
    getAccessibleConfigTabs(): (keyof ConfigPermissions)[] {
        const allTabs: (keyof ConfigPermissions)[] = [
            'organization', 'parameters', 'moisture', 'hourly_report',
            'whatsapp', 'quality_targets', 'user_management', 'backup_restore', 'system'
        ];

        if (this.isAdmin()) return allTabs;

        return allTabs.filter(t => this.canAccessConfigTab(t));
    }

    // Check analysis feature access
    canAccessAnalysis(feature: keyof AnalysisPermissions): boolean {
        if (this.isAdmin()) return true;

        // FIRST: Check granular permissions if configured
        const analysisPerms = this.profile?.access_rules?.permissions?.analysis;
        if (analysisPerms && feature in analysisPerms) {
            // Explicit permission exists - use it regardless of role
            return analysisPerms[feature] ?? false;
        }

        // New analysis modules are rollout-gated. Existing profiles must opt in
        // explicitly instead of inheriting the permissive legacy fallback.
        if (feature === 'cement_evaluation' || feature === 'psd_analysis') return false;

        // THEN: Apply role-based defaults if no granular permission configured
        if (this.profile?.role === 'guest') return false;

        return true; // Default allow for non-guest if not configured
    }

    // Get list of accessible analysis features
    getAccessibleAnalysisFeatures(): (keyof AnalysisPermissions)[] {
        const allFeatures: (keyof AnalysisPermissions)[] = [
            'trends', 'histogram', 'lab_comparison',
            'executive_summary', 'browser_sampel', 'abnormality', 'composite',
            'coating_behavior', 'cement_evaluation', 'psd_analysis'
        ];

        if (this.isAdmin()) return allFeatures;

        return allFeatures.filter(f => this.canAccessAnalysis(f));
    }

    // Default permissions based on role
    private getDefaultFeaturePermission(feature: keyof FeaturePermissions): PermissionLevel {
        const role = this.profile?.role;

        const defaults: Record<string, Record<keyof FeaturePermissions, PermissionLevel>> = {
            admin: {
                dashboard: 'full', input_data: 'full', input_data_hourly: 'full', input_data_daily: 'full',
                analysis: 'full', report: 'full', sampel_kontrol: 'full', offline_input: 'full',
                data_qa: 'full', configuration: 'full', ncqr: 'full',
            },
            manager: {
                dashboard: 'view', input_data: 'view', input_data_hourly: 'view', input_data_daily: 'view',
                analysis: 'view', report: 'full', sampel_kontrol: 'view', offline_input: 'view',
                data_qa: 'view', configuration: 'view', ncqr: 'view',
            },
            operator: {
                dashboard: 'view', input_data: 'edit', input_data_hourly: 'edit', input_data_daily: 'none',
                analysis: 'view', report: 'view', sampel_kontrol: 'edit', offline_input: 'edit',
                data_qa: 'edit', configuration: 'none', ncqr: 'view',
            },
            analyst: {
                dashboard: 'view', input_data: 'edit', input_data_hourly: 'none', input_data_daily: 'edit',
                analysis: 'view', report: 'view', sampel_kontrol: 'edit', offline_input: 'edit',
                data_qa: 'none', configuration: 'none', ncqr: 'view',
            },
            guest: {
                dashboard: 'none', input_data: 'none', input_data_hourly: 'none', input_data_daily: 'none',
                analysis: 'none', report: 'view', sampel_kontrol: 'none', offline_input: 'none',
                data_qa: 'none', configuration: 'none', ncqr: 'none',
            },
        };

        return defaults[role || 'guest']?.[feature] ?? 'none';
    }
}

// React Hook for easy access in components
export function usePermissions(userProfile: UserProfile | null): PermissionService {
    return new PermissionService(userProfile);
}

// Helper: Create a PermissionService instance
export function createPermissionService(userProfile: UserProfile | null): PermissionService {
    return new PermissionService(userProfile);
}
