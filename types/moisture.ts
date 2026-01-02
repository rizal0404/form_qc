import { SampleDefinition } from './sampling';

// Database entity for routing
export interface MoistureBlockMaterial {
    id: string;
    block_sample_id: string;
    material_sample_id: string;
    display_label: string;
    display_order: number;
    block_display_label?: string | null;
    created_at?: string;
}

// Enriched type with joined sample data
export interface MoistureBlockMaterialWithSamples extends MoistureBlockMaterial {
    block_sample?: SampleDefinition;
    material_sample?: SampleDefinition;
}

// Configuration type for UI - grouped by block
export interface MoistureBlockConfig {
    blockSample: SampleDefinition;
    materials: {
        sample: SampleDefinition;
        displayLabel: string;
        displayOrder: number;
        linkedSamples?: SampleDefinition[];
    }[];
}

// Data type for report display
export interface MoistureBlockData {
    blockId: string;
    blockName: string;
    outletLabel: string;
    isCement?: boolean; // New flag to trigger IKest column
    materials: { id: string; label: string }[];
    days: MoistureDayRow[];
}

export interface MoistureDayRow {
    day: number;
    materialValues: Record<string, number | null>; // material_sample_id => H2O value
    outletValue: number | null;
    ikestValue?: number | null; // Optional IKest for cement samples
}
