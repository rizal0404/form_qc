




export type Plant = {
  id: string;
  name: string;
  display_order?: number;
};

export type ProductionUnit = {
  id: string;
  plant_id: string;
  name: string; // Changed from enum to string for flexibility
  display_order?: number;
};

// NEW: SubUnit type to represent the new hierarchy level
export type SubUnit = {
  id: string;
  unit_id: string;
  name: string;
  display_order?: number;
};

export type SampleCategory = string;

// NEW: For managing categories in the database
export type SampleCategoryDefinition = {
  id: string;
  name: string;
};

// NEW: For managing product types in the database
export type ProductType = {
  id: string;
  name: string;
};

// Silo destination for cement/rawmeal routing
export type SiloDestination = {
  id: string;
  name: string;
  silo_type: 'cement' | 'rawmeal';
  is_active?: boolean;
  display_order?: number;
};

// Dust destination for CKD/EP routing
export type DustDestination = {
  id: string;
  name: string;
  is_active?: boolean;
  display_order?: number;
};

// Direction values stored in analysis_records
export type DirectionValues = {
  silo_destination?: string;      // Name of silo (e.g., "Silo Semen 4")
  dust_destination?: string;       // Name of dust destination (e.g., "Kiln", "Cement Mill")
  dust_percentage?: number;        // Percentage (0-100%)
};

export type SampleDefinition = {
  id: string;
  sub_unit_id: string; // Changed from unit_id
  name: string; // e.g., "Line 1 Rawmeal", "PCC Type 1"
  category: SampleCategory;
  product_type?: string; // e.g., "OPC", "PCC"
  schedule_interval_hours?: number; // e.g., 1 or 2
  schedule_start_time?: string; // e.g., "02:00" - when sampling should start, loops based on interval
  is_active?: boolean; // New status field
  display_order?: number;
};

export type ParameterTemplateCategory = 'XRF' | 'Manual' | 'Production' | 'Calculated';

// Parameter categories that analysts can be restricted to
export type ParameterCategory = 'XRF' | 'Manual' | 'Production' | 'Calculated';

export type ParameterTemplate = {
  id: string;
  name: string;
  code: string;
  unit: string;
  is_calculated: boolean;
  formula?: string;
  category?: ParameterTemplateCategory;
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
  min_valid?: number;
  max_valid?: number;
  order_index: number;
  is_displayed_on_card?: boolean; // Controls visibility on dashboard slot card
  parameter_type: ParameterType; // NEW: Differentiates quality vs production params
  category?: ParameterCategory; // ABAC: Category for analyst access control
};

// Simplified Statuses as requested
export type SampleStatus = 'scheduled' | 'partial' | 'validated' | 'stopped';

export type AnalysisRecord = {
  id: string;
  sample_definition_id: string;
  scheduled_time: string; // ISO string
  collected_time?: string;
  status: SampleStatus;
  shift: string; // Changed from literal union to string to support dynamic shifts
  operator?: string;
  values: Record<string, number>; // { "SiO2": 12.5, "LSF": 98.2 }
  production_values?: Record<string, number>; // NEW: { "% Clinker": 75, "Ton Semen": 150 }
  direction_values?: DirectionValues; // For silo/dust routing info
  notes?: string;
  // Validation workflow fields
  entered_by?: string;
  validated_by?: string;
  validation_status?: ValidationStatus;
  validation_notes?: string;
  validated_at?: string;
};

// Organization Types
export type Shift = {
  id: string;
  name: string; // e.g., "Morning", "Shift A"
  code: string; // e.g., "1", "A"
  start_time: string; // e.g., "07:00"
  end_time: string; // e.g., "15:00"
};

export type Operator = {
  id: string;
  name: string;
  employee_code?: string;
  is_active: boolean;
};

// System Settings
export type AppSetting = {
  key: string;
  value: string;
  description?: string;
  updated_at?: string;
};

export type ArchivingLog = {
  id: string;
  executed_at: string;
  status: 'success' | 'error';
  records_moved: number;
  records_deleted: number;
  message: string;
  duration_ms?: number;
};

export type GoogleSettings = {
  folderId: string;
  email: string;
  connected: boolean;
};

export type ExportLog = {
  id: string;
  executed_at: string;
  status: 'success' | 'error';
  records_exported: number;
  spreadsheet_name: string;
  message: string;
};

export type TimeSettings = {
  timezone: string;
  day_changeover_time: string;
};

export type UserRole = 'admin' | 'operator' | 'analyst' | 'guest';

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
};

// Validation status for analyst-submitted data
export type ValidationStatus = 'none' | 'pending' | 'validated' | 'rejected';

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
};