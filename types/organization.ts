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

// Organization Types
export type Shift = {
    id: string;
    name: string; // e.g., "Morning", "Shift A"
    code: string; // e.g., "1", "A"
    start_time: string; // e.g., "07:00"
    end_time: string; // e.g., "15:00"
};
