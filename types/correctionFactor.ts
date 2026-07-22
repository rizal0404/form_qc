/**
 * CORRECTION FACTOR TYPES
 * 
 * Types for the correction factor feature that allows
 * display-time adjustment of parameter values.
 */

export type CorrectionType = 'additive' | 'multiplicative';
export type ConditionOperator = '>' | '<' | '>=' | '<=' | '=' | '!=';

export interface CorrectionFactor {
    id: string;
    parameter_id: string;
    correction_value: number;
    correction_type: CorrectionType;
    is_active: boolean;
    condition_enabled: boolean;
    condition_operator?: ConditionOperator | null;
    condition_value?: number | null;
    description?: string | null;
    created_at?: string;
    updated_at?: string;
    created_by?: string | null;
}
