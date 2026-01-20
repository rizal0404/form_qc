import { ParameterCategory } from './analysis';

export type UserRole = 'admin' | 'manager' | 'operator' | 'analyst' | 'guest';

export type Operator = {
    id: string;
    name: string;
    employee_code?: string;
    is_active: boolean;
};

export type AccessRules = {
    can_edit_config?: boolean;
    can_approve_requests?: boolean;
    allowed_plants?: string[];
    plants?: string[]; // Legacy support for older records
    // ABAC: Category-based access for analysts
    allowed_categories?: ParameterCategory[];
};

export type UserProfile = {
    id: string;
    full_name: string;
    role: UserRole;
    access_rules?: AccessRules;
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
