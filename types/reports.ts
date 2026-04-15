// Hourly Report Configuration
export type HourlyReportTemplate = {
    id: string;
    name: string;
    plant_id: string;
    is_active: boolean;
};

export type HourlyReportItem = {
    id: string;
    template_id: string;
    sample_id: string;
    display_name: string;
    section_header?: string;
    order_index: number;
    parameters: string[]; // array of parameter codes
    parameter_labels?: string; // string for header labels
    show_estimasi_indeks: boolean;
    // Setpoint sub-item for cement samples
    show_setpoint?: boolean;
    setpoint_parameters?: string[]; // production parameter codes
    setpoint_labels?: string; // custom header labels for setpoint
    // Standard deviation display
    show_stddev?: boolean;
    stddev_parameters?: string[]; // parameter codes to compute std dev for
    stddev_labels?: string; // custom labels override (auto-generated from codes if empty)
};
