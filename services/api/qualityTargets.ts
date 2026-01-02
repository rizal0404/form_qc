import { supabase } from '../supabaseClient';
import { QualityTarget } from '../../types';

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
     */
    getByParameterIds: async (parameterIds: string[]): Promise<QualityTarget[]> => {
        if (parameterIds.length === 0) return [];
        const { data, error } = await supabase
            .from('quality_targets')
            .select('*')
            .in('parameter_id', parameterIds);
        if (error) throw error;
        return data as QualityTarget[];
    },

    /**
     * Create or update a quality target (upsert)
     */
    upsert: async (target: Partial<QualityTarget>): Promise<QualityTarget> => {
        const { data, error } = await supabase
            .from('quality_targets')
            .upsert({
                parameter_id: target.parameter_id,
                min_value: target.min_value,
                max_value: target.max_value
            }, {
                onConflict: 'parameter_id'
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
     * Delete quality target by parameter ID
     */
    deleteByParameterId: async (parameterId: string): Promise<void> => {
        const { error } = await supabase
            .from('quality_targets')
            .delete()
            .eq('parameter_id', parameterId);
        if (error) throw error;
    }
};
