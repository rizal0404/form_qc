import { ParameterCategory } from './analysis';

export type UserRole = 'admin' | 'manager' | 'operator' | 'analyst' | 'guest';

export type Operator = {
    id: string;
    name: string;
    employee_code?: string;
    is_active: boolean;
};

// === GRANULAR RBAC PERMISSION TYPES ===
export type PermissionLevel = 'none' | 'view' | 'edit' | 'full';

export type FeaturePermissions = {
    dashboard?: PermissionLevel;
    input_data?: PermissionLevel; // Legacy: fallback for backward compatibility
    input_data_hourly?: PermissionLevel; // NEW: Hourly sample input (for operators)
    input_data_daily?: PermissionLevel; // NEW: Composite/Daily sample input (for analysts)
    analysis?: PermissionLevel;
    report?: PermissionLevel;
    sampel_kontrol?: PermissionLevel;
    offline_input?: PermissionLevel;
    data_qa?: PermissionLevel;
    configuration?: PermissionLevel;
    ncqr?: PermissionLevel;
};

export type ScopePermissions = {
    plants?: string[];
    units?: string[];
    sub_units?: string[];
    samples?: string[];
    categories?: string[];
};

export type SmartAssistantActionPermissions = {
    use?: boolean | 'allow' | 'deny';
    configure?: boolean | 'allow' | 'deny';
    /** Assistant-only assignment; leaves legacy feature scope unchanged. Explicit empty means deny. */
    scope?: ScopePermissions;
};

export type ReportPermissions = {
    tabular?: boolean;
    cement_quality?: boolean;
    moisture?: boolean;
    clinker_qaf?: boolean;
    qisi?: boolean;
    qaf_report?: boolean;
};

export type ConfigPermissions = {
    organization?: boolean;
    parameters?: boolean;
    moisture?: boolean;
    hourly_report?: boolean;
    whatsapp?: boolean;
    quality_targets?: boolean;
    user_management?: boolean;
    backup_restore?: boolean;
    system?: boolean;
};

export type AnalysisPermissions = {
    trends?: boolean;
    histogram?: boolean;
    lab_comparison?: boolean;
    executive_summary?: boolean;
    browser_sampel?: boolean;
    abnormality?: boolean;
    composite?: boolean; // NEW: XRD/XRF composite sample analysis
    coating_behavior?: boolean; // Coating Behavior scatter plots (SM vs AM, LP vs SM)
    cement_evaluation?: boolean; // Combined QC/QA/feeder/XRD cement evaluation
    psd_analysis?: boolean; // Standalone PSD report; rollout-gated/default-off
};

export type GranularPermissions = {
    features?: FeaturePermissions;
    scope?: ScopePermissions;
    smart_assistant?: SmartAssistantActionPermissions;
    reports?: ReportPermissions;
    config_tabs?: ConfigPermissions;
    analysis?: AnalysisPermissions;
};

export type AccessRules = {
    can_edit_config?: boolean;
    can_approve_requests?: boolean;
    allowed_plants?: string[];
    plants?: string[]; // Legacy support for older records
    // ABAC: Category-based access for analysts
    allowed_categories?: ParameterCategory[];
    // Granular RBAC permissions
    permissions?: GranularPermissions;
};

export type UserProfile = {
    id: string;
    full_name: string;
    role: UserRole;
    access_rules?: AccessRules;
    /** Fresh database field; optional while older cached profiles expire. */
    status?: 'pending' | 'active' | 'suspended' | 'deactivated';
    /** Increased when role, status, or access rules change. */
    permission_version?: number;
    updated_at?: string;
    last_sign_in_at?: string;
};

export type UserLoginRecord = {
    id: string;
    user_id: string;
    signed_in_at: string;
    ip_address?: string;
    user_agent?: string;
    provider?: string;
};
