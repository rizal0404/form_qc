import { supabase } from '../supabaseClient';
import { QualityTarget, TargetCategory } from '../../types';

/**
 * QUALITY TARGETS SERVICE
 * Manages quality target thresholds for QAF calculation
 */
export const qualityTargetsService = {
    /**
     * Get all quality targets
     */
    getAll: async (): Promise<QualityTarget[]> => {
        const { data, error } = await supabase
            .from('quality_targets')
            .select('*');
        if (error) throw error;
        return data as QualityTarget[];
    },

    /**
     * Get quality targets for specific parameter IDs
     * @param parameterIds - Array of parameter IDs to fetch targets for
     * @param category - Optional category filter ('standard' or 'clinker_export')
     */
    getByParameterIds: async (parameterIds: string[], category?: TargetCategory): Promise<QualityTarget[]> => {
        if (parameterIds.length === 0) return [];

        let query = supabase
            .from('quality_targets')
            .select('*')
            .in('parameter_id', parameterIds);

        if (category) {
            query = query.eq('target_category', category);
        }

        const { data, error } = await query;
        if (error) throw error;
        return data as QualityTarget[];
    },

    /**
     * Get quality targets by parameter IDs and specific category
     */
    getByParameterIdsAndCategory: async (parameterIds: string[], category: TargetCategory): Promise<QualityTarget[]> => {
        if (parameterIds.length === 0) return [];
        const { data, error } = await supabase
            .from('quality_targets')
            .select('*')
            .in('parameter_id', parameterIds)
            .eq('target_category', category);
        if (error) throw error;
        return data as QualityTarget[];
    },

    /**
     * Create or update a quality target (upsert)
     * Uses parameter_id + target_category as unique key
     */
    upsert: async (target: Partial<QualityTarget>): Promise<QualityTarget> => {
        const category = target.target_category || 'standard';
        const { data, error } = await supabase
            .from('quality_targets')
            .upsert({
                parameter_id: target.parameter_id,
                min_value: target.min_value,
                max_value: target.max_value,
                target_category: category
            }, {
                onConflict: 'parameter_id,target_category'
            })
            .select()
            .single();
        if (error) throw error;
        return data as QualityTarget;
    },

    /**
     * Delete a quality target
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('quality_targets')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    /**
     * Delete quality target by parameter ID and category
     */
    deleteByParameterId: async (parameterId: string, category: TargetCategory = 'standard'): Promise<void> => {
        const { error } = await supabase
            .from('quality_targets')
            .delete()
            .eq('parameter_id', parameterId)
            .eq('target_category', category);
        if (error) throw error;
    }
};

