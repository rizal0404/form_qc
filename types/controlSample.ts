/**
 * Control Sample (Sampel Kontrol) Types
 * For quality control monitoring of laboratory analysis samples
 */

/**
 * Control Sample Type (Jenis Sampel: Rawmeal, Clinker, Cement PCC, etc.)
 */
export type ControlSampleType = {
    id: string;
    plant_id: string;
    name: string;
    code: string;
    category?: 'rawmaterial' | 'clinker' | 'cement' | string;
    is_active: boolean;
    display_order: number;
    created_at?: string;
    updated_at?: string;
};

/**
 * Parameter per jenis sampel kontrol
 */
export type ControlSampleParameter = {
    id: string;
    control_sample_type_id: string;
    name: string;
    code: string;
    unit: string;
    is_calculated: boolean;
    formula?: string;
    order_index: number;
    is_active: boolean;
    created_at?: string;
};

/**
 * True Value dari sertifikat/initial test
 */
export type ControlSampleTrueValue = {
    id: string;
    control_sample_type_id: string;
    effective_date: string;
    end_date?: string;
    values: Record<string, number>;  // {"SiO2": 21.77, "Al2O3": 5.82, ...}
    loi_value?: number;
    notes?: string;
    created_by?: string;
    created_at?: string;
    updated_at?: string;
};

/**
 * Record analisis harian
 */
export type ControlSampleRecord = {
    id: string;
    control_sample_type_id: string;
    true_value_id?: string;
    analysis_date: string;
    analyst?: string;
    values: Record<string, number | null>;
    notes?: string;
    created_by?: string;
    created_at?: string;
    updated_at?: string;
};

/**
 * Konfigurasi chart & limits per parameter
 */
export type ControlSampleConfig = {
    id: string;
    control_sample_type_id: string;
    parameter_code: string;
    target_value?: number;
    lower_limit?: number;
    upper_limit?: number;
    precision_multiplier: number;  // Default: 3 (3-sigma)
    chart_min?: number;
    chart_max?: number;
    show_in_report: boolean;
    created_at?: string;
    updated_at?: string;
};

/**
 * Calculated statistics untuk laporan
 */
export type ControlSampleStatistics = {
    parameterCode: string;
    average: number;
    stdDev: number;
    precision: number;      // 3 * StdDev
    bias: number;           // TrueValue - Average
    count: number;
    min: number;
    max: number;
    trueValue?: number;
};

/**
 * Chart data point for control chart visualization
 */
export type ControlChartDataPoint = {
    date: string;
    value: number | null;
    target: number;
    lowerLimit: number;
    upperLimit: number;
    isOutOfSpec: boolean;
};

/**
 * Extended type with joined relations
 */
export type ControlSampleTypeWithRelations = ControlSampleType & {
    plant?: { id: string; name: string };
    parameters?: ControlSampleParameter[];
    active_true_value?: ControlSampleTrueValue;
};

/**
 * Form input for creating/editing control sample record
 */
export type ControlSampleRecordInput = {
    control_sample_type_id: string;
    true_value_id?: string;
    analysis_date: string;
    analyst?: string;
    values: Record<string, number | null>;
    notes?: string;
};

/**
 * Date range filter for records query
 */
export type ControlSampleDateRange = {
    startDate: string;
    endDate: string;
};
