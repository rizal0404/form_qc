// === NCQR Level Types ===
export type NcqrType = 'MINOR 1' | 'MINOR 2' | 'MAYOR' | 'EQR';
export type NcqrStatus = 'in_progress' | 'resolved' | 'closed';
export type NcqrUserRole = 'issuer' | 'receiver';

// === NCQR Config ===
export interface NcqrConfig {
    id: string;
    plant_id: string;
    minor1_hours: number;
    minor2_hours: number;
    mayor_hours: number;
    eqr_hours: number;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

// === NCQR Parameter Assignment ===
export interface NcqrParameter {
    id: string;
    sub_unit_id: string;
    parameter_id: string;
    is_active: boolean;
    created_at?: string;
    // Joined fields
    parameter_name?: string;
    parameter_code?: string;
    sub_unit_name?: string;
}

// === NCQR User Assignment ===
export interface NcqrUserAssignment {
    id: string;
    plant_id: string;
    unit_id: string | null;
    user_id: string;
    role: NcqrUserRole;
    is_active: boolean;
    created_at?: string;
    // Joined fields
    user_name?: string;
    user_email?: string;
    plant_name?: string;
    unit_name?: string;
}

// === NCQR Incident (main record) ===
export interface NcqrIncident {
    id: string;
    incident_number: string;
    plant_id: string;
    unit_id: string;
    sub_unit_id: string;
    ncqr_type: NcqrType;
    first_outspec_time: string;
    last_outspec_time?: string;
    consecutive_hours: number;
    status: NcqrStatus;
    analisa?: string;
    tindakan?: string;
    pencegahan?: string;
    response_by?: string;
    response_at?: string;
    verifikasi?: string;
    verified_by?: string;
    verified_at?: string;
    closed_at?: string;
    issued_by?: string;
    created_at: string;
    updated_at: string;
    // Joined fields
    plant_name?: string;
    unit_name?: string;
    sub_unit_name?: string;
    details?: NcqrIncidentDetail[];
}

// === NCQR Incident Detail ===
export interface NcqrIncidentDetail {
    id: string;
    incident_id: string;
    parameter_id: string;
    parameter_name: string;
    component_code?: string;
    scheduled_time: string;
    actual_value: number | null;
    target_min: number | null;
    target_max: number | null;
    analysis_record_id?: string;
}

// === NCQR Escalation Log ===
export interface NcqrEscalationLog {
    id: string;
    incident_id: string;
    from_type: NcqrType | null;
    to_type: NcqrType;
    escalated_at: string;
    consecutive_hours: number;
}

// === Filter ===
export interface NcqrFilter {
    plantId?: string;
    unitId?: string;
    status?: NcqrStatus[];
    ncqrType?: NcqrType;
    dateFrom?: string;
    dateTo?: string;
    periode?: 'hourly' | 'daily';
    search?: string;
}
