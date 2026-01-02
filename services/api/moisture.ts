import { supabase } from '../supabaseClient';
import {
    MoistureBlockMaterial,
    MoistureBlockMaterialWithSamples,
    MoistureBlockConfig,
    MoistureBlockData,
    MoistureDayRow
} from '../../types/moisture';
import { SampleDefinition } from '../../types/sampling';

// Re-export or use the types
// Note: SampleDefinition might need to be imported from sampling if not in moisture
// Check if moisture exports SampleDefinition? 
// Actually moisture.ts imports SampleDefinition from ./sampling.
// So importing it from moisture.ts is fine if it re-exports it?
// Checking types/moisture.ts... it IMPORTS it, but does not EXPORT it.
// So I should import SampleDefinition from ../../types/sampling or ../../types/index. 
// Ideally ../../types/sampling.

// Let's look at the original imports:
// import { SampleDefinition } from '../../types';
// Since types/moisture.ts doesn't export SampleDefinition, I need to get it from ../../types/sampling.

// But wait, the original code had: 
// } from '../../types';
// And it worked.

// Now I want to be specific.
// types/moisture.ts has: import { SampleDefinition } from './sampling';
// So it uses it.

// Let's be safe and clean.


/**
 * MOISTURE REPORT SERVICE
 * Manages moisture block configurations and data fetching for monthly reports
 */
export const moistureService = {
    /**
     * Get all moisture block configurations (blocks with their materials)
     */
    getBlockConfigs: async (): Promise<MoistureBlockConfig[]> => {
        const { data, error } = await supabase
            .from('moisture_block_materials')
            .select(`
        id,
        block_sample_id,
        material_sample_id,
        display_label,
        display_order,
        block_sample:sample_definitions!block_sample_id(*),
        material_sample:sample_definitions!material_sample_id(*)
      `)
            .order('display_order');

        if (error) throw error;
        if (!data) return [];

        // Group by block_sample_id
        const grouped = new Map<string, MoistureBlockConfig>();

        for (const row of (data as unknown) as MoistureBlockMaterialWithSamples[]) {
            if (!row.block_sample || !row.material_sample) continue;

            const blockId = row.block_sample_id;

            if (!grouped.has(blockId)) {
                // If block_display_label is set, override the sample name
                // Note: We might need to handle this in the UI or extend SampleDefinition temporarily
                // ideally, we update the block name at the report level
                const blockSample = { ...row.block_sample };
                if (row.block_display_label) {
                    blockSample.name = row.block_display_label; // Override name for display
                }

                grouped.set(blockId, {
                    blockSample: blockSample,
                    materials: []
                });
            }

            const config = grouped.get(blockId)!;

            // Check if this material (display_label) already exists in this block
            // If so, we are merging multiple samples into one column
            const existingMaterial = config.materials.find(m => m.displayLabel === row.display_label);

            if (existingMaterial) {
                // Add sample ID to the existing material entry (we need to track all sample IDs for this column)
                // We need to upgrade 'materials' to support multiple samples per column
                // Current structure: { sample: SampleDefinition, displayLabel: string, ... }
                // We'll treat the 'sample' as the PRIMARY sample (first one added) but we need to know linked samples
                if (!existingMaterial.linkedSamples) {
                    existingMaterial.linkedSamples = [];
                }
                existingMaterial.linkedSamples.push(row.material_sample);
            } else {
                config.materials.push({
                    sample: row.material_sample,
                    displayLabel: row.display_label,
                    displayOrder: row.display_order,
                    linkedSamples: [row.material_sample] // Start tracking linked samples
                });
            }
        }

        // Sort materials within each block
        for (const config of grouped.values()) {
            config.materials.sort((a, b) => a.displayOrder - b.displayOrder);
        }

        return Array.from(grouped.values());
    },

    /**
     * Get moisture data for blocks in a specific month
     * Fetches H2O parameter values from analysis_records for each material sample
     */
    getMoistureData: async (
        blockConfigs: MoistureBlockConfig[],
        year: number,
        month: number
    ): Promise<MoistureBlockData[]> => {
        const results: MoistureBlockData[] = [];

        // Calculate date range for the month
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0); // Last day of month
        endDate.setHours(23, 59, 59, 999);

        // Optimization: Fetch all data in one go if possible, or batched per block to avoid too many small queries
        // For now, per block is acceptable if number of blocks is small (< 20)

        for (const config of blockConfigs) {
            // Collect all unique sample IDs to fetch (materials + block outlet)
            // Flatten linkedSamples if they exist
            const materialSampleIds = config.materials.flatMap(m =>
                m.linkedSamples ? m.linkedSamples.map(s => s.id) : [m.sample.id]
            );

            const sampleIds = [
                config.blockSample.id,
                ...new Set(materialSampleIds) // Ensure uniqueness
            ];

            // Fetch all records for these samples in the date range
            const { data: records, error } = await supabase
                .from('analysis_records')
                .select('sample_definition_id, scheduled_time, values')
                .in('sample_definition_id', sampleIds)
                .gte('scheduled_time', startDate.toISOString())
                .lte('scheduled_time', endDate.toISOString())
                // .eq('status', 'validated') // Optionally filter by status
                .order('scheduled_time', { ascending: true }); // Ascending for easier day mapping

            if (error) {
                console.error('Error fetching moisture records:', error);
                continue;
            }

            // Aggregate by day
            const dayData = new Map<number, MoistureDayRow>();

            // Initialize all days
            for (let day = 1; day <= 31; day++) {
                dayData.set(day, {
                    day,
                    materialValues: {},
                    outletValue: null,
                    // Helper to accumulate values for averaging: { [displayLabel_id]: { sum: 0, count: 0 } }
                });
            }

            // Helper map to track temporary sums for averaging
            // map[day][material_sample_id] = value (already resolved priority)
            const resolvedValues = new Map<string, number>(); // key: "day-sampleId" -> value

            for (const record of records || []) {
                const recordDate = new Date(record.scheduled_time);
                const day = recordDate.getDate();

                if (!dayData.has(day)) continue;

                // Robust parameter search: H2O, KA, Moisture
                let h2oValue = record.values?.['H2O'] ?? record.values?.['KA'] ?? record.values?.['Moisture'] ?? null;

                if (h2oValue === null && record.values) {
                    const keys = Object.keys(record.values);
                    const h2oKey = keys.find(k => /h2o|moisture|kadar air/i.test(k));
                    if (h2oKey) {
                        h2oValue = record.values[h2oKey];
                    }
                }

                // Check for IKest if block sample is "cement" related
                // We'll check if the record belongs to the block sample and look for IKest
                let ikestValue: number | null = null;
                if (record.sample_definition_id === config.blockSample.id) {
                    // Check if sample type suggests it's cement or just look for the value anyway?
                    // User said "untuk sampel dengan type 'cement'".
                    // Safest is to check if 'IKest' exists.
                    ikestValue = record.values?.['IKest'] ?? null;

                    // Also check case-insensitive if null
                    if (ikestValue === null && record.values) {
                        const keys = Object.keys(record.values);
                        const ikestKey = keys.find(k => /ikest/i.test(k));
                        if (ikestKey) {
                            ikestValue = record.values[ikestKey];
                        }
                    }
                }

                if (h2oValue !== null || ikestValue !== null) {
                    const key = `${day}-${record.sample_definition_id}`;

                    if (h2oValue !== null) {
                        resolvedValues.set(key, h2oValue);
                    }

                    // Store IKest with suffix
                    if (ikestValue !== null) {
                        resolvedValues.set(`${key}-IKest`, ikestValue);
                    }
                }
            }

            // Now populate dayData based on config (handling averaging)
            for (let day = 1; day <= 31; day++) {
                const dayRow = dayData.get(day)!;

                // 1. Outlet Value
                const outletKey = `${day}-${config.blockSample.id}`;
                if (resolvedValues.has(outletKey)) {
                    dayRow.outletValue = resolvedValues.get(outletKey)!;
                }

                // Check if we have IKest for this day (only for block sample)
                const ikestKey = `${outletKey}-IKest`;
                if (resolvedValues.has(ikestKey)) {
                    dayRow.ikestValue = resolvedValues.get(ikestKey)!;
                }

                // 2. Material Values (Average if linkedSamples exist)
                for (const material of config.materials) {
                    // Identify which samples contribute to this column
                    const contributingSamples = material.linkedSamples || [material.sample];

                    let sum = 0;
                    let count = 0;

                    for (const sample of contributingSamples) {
                        const key = `${day}-${sample.id}`;
                        if (resolvedValues.has(key)) {
                            const val = resolvedValues.get(key)!;
                            if (val > 0) { // Requirement: "jika nilainya >0"
                                sum += val;
                                count++;
                            }
                        }
                    }

                    if (count > 0) {
                        // Assign average to the PRIMARY sample ID for this column
                        // The UI uses material.sample.id as the key for display
                        dayRow.materialValues[material.sample.id] = parseFloat((sum / count).toFixed(2));
                    }
                }
            }

            // Determine if cement for IKest column
            // Check product_type or name
            const isCement = /cement|semen|pcc|opc/i.test(config.blockSample.product_type || '') ||
                /cement|semen/i.test(config.blockSample.name);

            results.push({
                blockId: config.blockSample.id,
                blockName: config.blockSample.name,
                outletLabel: `${config.blockSample.name} KA Outlet`,
                isCement,
                materials: config.materials.map(m => ({
                    id: m.sample.id,
                    label: m.displayLabel
                })),
                days: Array.from(dayData.values())
            });
        }

        return results;
    },

    /**
     * Get all block materials (raw data for admin)
     */
    getBlockMaterials: async (): Promise<MoistureBlockMaterial[]> => {
        const { data, error } = await supabase
            .from('moisture_block_materials')
            .select('*')
            .order('display_order');

        if (error) throw error;
        return data || [];
    },

    /**
     * Save a block material routing (admin only)
     */
    saveBlockMaterial: async (material: Omit<MoistureBlockMaterial, 'id' | 'created_at'>): Promise<MoistureBlockMaterial> => {
        const { data, error } = await supabase
            .from('moisture_block_materials')
            .upsert(material)
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    /**
     * Delete a block material routing (admin only)
     */
    deleteBlockMaterial: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('moisture_block_materials')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },

    /**
     * Update a block material routing (admin only)
     */
    updateBlockMaterial: async (
        id: string,
        updates: Partial<Pick<MoistureBlockMaterial, 'display_label' | 'display_order' | 'block_display_label'>>
    ): Promise<MoistureBlockMaterial> => {
        const { data, error } = await supabase
            .from('moisture_block_materials')
            .update(updates)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    /**
     * Bulk update display_order for multiple block materials (for reordering)
     */
    updateBlockMaterialOrders: async (
        updates: { id: string; display_order: number }[]
    ): Promise<void> => {
        // Execute updates in parallel
        const promises = updates.map(({ id, display_order }) =>
            supabase
                .from('moisture_block_materials')
                .update({ display_order })
                .eq('id', id)
        );

        const results = await Promise.all(promises);
        const errorResult = results.find(r => r.error);
        if (errorResult?.error) throw errorResult.error;
    }
};
