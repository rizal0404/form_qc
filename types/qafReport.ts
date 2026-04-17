/**
 * QAF Report Types
 * Types for Quality Assurance Factor (QAF) reporting across all samples/units
 */

// ─── Database Entities ────────────────────────────────────────────────

/** Business unit grouping for QAF report (e.g. RKC 4, CM 23, Unit Tambang) */
export interface QAFBusinessUnit {
    id: string;
    plant_id: string;
    name: string;
    target_qaf: number;       // Target QAF for Fulfillment (%)
    display_order: number;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

/** Mapping of sample_definitions to business units */
export interface QAFUnitSample {
    id: string;
    business_unit_id: string;
    sample_definition_id: string;
    display_order: number;
    created_at?: string;
}

/** QAF-specific quality target per sample-parameter */
export interface QAFAttributeTarget {
    id: string;
    sample_definition_id: string;
    parameter_code: string;
    parameter_name?: string;
    min_value: number | null;
    max_value: number | null;
    target_description?: string;
    display_order: number;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
}

/** Monthly production tonnage */
export interface QAFProductionTonnage {
    id: string;
    sample_definition_id: string;
    year: number;
    month: number;
    tonnage: number;
    entered_by?: string;
    created_at?: string;
    updated_at?: string;
}

/** Cached monthly QAF calculation result */
export interface QAFMonthlyCache {
    id: string;
    business_unit_id: string;
    sample_definition_id: string;
    parameter_code: string;
    year: number;
    month: number;
    meet_count: number;
    total_count: number;
    qaf_value: number | null;
    calculated_at: string;
}

// ─── Calculated Results ───────────────────────────────────────────────

/** QAF result for a single attribute (parameter) within a sample */
export interface QAFAttributeResult {
    parameter_code: string;
    parameter_name: string;
    target_description: string;
    /** Monthly QAF values (index 0 = Jan, 11 = Dec). null = no data */
    monthly_values: (number | null)[];
    /** Year-to-date QAF */
    ytd_value: number | null;
}

/** QAF result for a single sample (Sub-total = average of all attribute QAFs) */
export interface QAFSampleResult {
    sample_id: string;
    sample_name: string;
    attributes: QAFAttributeResult[];
    /** Sub-total QAF per month (average of all attribute QAFs) */
    monthly_subtotal: (number | null)[];
    /** Year-to-date sub-total */
    ytd_subtotal: number | null;
}

/** Monthly tonnage for a sample */
export interface QAFTonnageRow {
    sample_id: string;
    sample_name: string;
    /** Monthly tonnage (index 0 = Jan, 11 = Dec) */
    monthly_tonnage: number[];
    /** Total tonnage for the year */
    total_tonnage: number;
}

/** QAF proportional result for a business unit */
export interface QAFBusinessUnitResult {
    business_unit_id: string;
    business_unit_name: string;
    target_qaf: number;
    samples: QAFSampleResult[];
    tonnage: QAFTonnageRow[];
    /** QAF proporsional per month */
    monthly_qaf_prop: (number | null)[];
    /** YTD QAF proporsional */
    ytd_qaf_prop: number | null;
    /** Fulfillment per month (QAFprop / Target * 100) */
    monthly_fulfillment: (number | null)[];
    /** YTD Fulfillment */
    ytd_fulfillment: number | null;
}

/** Full QAF report data for a plant in a given year */
export interface QAFReportData {
    plant_id: string;
    plant_name: string;
    year: number;
    business_units: QAFBusinessUnitResult[];
    /** Timestamp of the most recent calculation across all cached data */
    last_calculated_at: string | null;
}
