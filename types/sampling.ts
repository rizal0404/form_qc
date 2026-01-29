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
    sample_type?: SampleType; // NEW: Type of sample - hourly (regular) or composite (24h aggregated)
};

// Sample type for distinguishing hourly vs composite samples
export const SAMPLE_TYPES = ['hourly', 'composite'] as const;
export type SampleType = typeof SAMPLE_TYPES[number];

// Simplified Statuses as requested
export type SampleStatus = 'scheduled' | 'partial' | 'completed' | 'validated' | 'revision' | 'stopped';
