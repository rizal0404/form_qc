import { DirectionValues } from './organization';
import { SampleStatus } from './sampling';

export type ParameterTemplateCategory = 'XRF' | 'XRD' | 'Manual' | 'Production' | 'Calculated' | 'WetAnalysis' | 'Physics' | 'Visual' | 'Other';

// Parameter categories that analysts can be restricted to
export type ParameterCategory = 'XRF' | 'XRD' | 'Manual' | 'Production' | 'Calculated' | 'WetAnalysis' | 'Physics' | 'Visual' | 'Other';

export type ParameterTemplate = {
    id: string;
    name: string;
    code: string;
    unit: string;
    is_calculated: boolean;
    formula?: string;
    category?: ParameterTemplateCategory;
    main_category?: string;
};

export type ParameterType = 'quality' | 'production_input' | 'production_calculated';

export type AnalysisParameter = {
    id: string;
    sample_definition_id: string;
    name: string; // e.g., "SiO2", "LSF"
    code: string; // used for formula var
    unit: string; // "%", "deg", "mm"
    is_calculated: boolean;
    formula?: string; // JavaScript expression string e.g., "(CaO * 100) / (2.8*SiO2...)"
    min_valid?: number | null;
    max_valid?: number | null;
    order_index: number;
    spreadsheetview_order?: number; // Custom column order for SpreadsheetView (falls back to order_index)
    is_visible_in_spreadsheet?: boolean; // Controls visibility in SpreadsheetView (defaults to true)
    is_displayed_on_card?: boolean; // Controls visibility on dashboard slot card
    parameter_type: ParameterType; // NEW: Differentiates quality vs production params
    category?: ParameterCategory; // ABAC: Category for analyst access control
};

// Validation status for analyst-submitted data
export type ValidationStatus = 'none' | 'pending' | 'validated' | 'rejected';

export type AnalysisRecord = {
    id: string;
    sample_definition_id: string;
    scheduled_time: string; // ISO string
    collected_time?: string;
    status: SampleStatus;
    shift: string; // Changed from literal union to string to support dynamic shifts
    operator?: string;
    values: Record<string, number | null>; // { "SiO2": 12.5, "LSF": 98.2 }
    production_values?: Record<string, number | null>; // NEW: { "% Clinker": 75, "Ton Semen": 150 }
    direction_values?: DirectionValues; // For silo/dust routing info
    notes?: string;
    // Validation workflow fields
    entered_by?: string;
    validated_by?: string;
    validation_status?: ValidationStatus;
    validation_notes?: string;
    validated_at?: string;
};
