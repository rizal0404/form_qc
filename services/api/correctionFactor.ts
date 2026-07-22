import { supabase } from '../supabaseClient';
import { CorrectionFactor } from '../../types';

/**
 * CORRECTION FACTOR SERVICE
 * 
 * CRUD operations for the correction_factors table.
 * Correction factors are applied at display-time to adjust parameter values
 * without modifying the original data in analysis_records.
 */
export const correctionFactorService = {
    /**
     * Get all correction factors
     */
    getAll: async (): Promise<CorrectionFactor[]> => {
        const { data, error } = await supabase
            .from('correction_factors')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return data as CorrectionFactor[];
    },

    /**
     * Get active correction factors for specific parameter IDs.
     * Used at display-time to apply corrections.
     */
    getActiveByParameterIds: async (parameterIds: string[]): Promise<CorrectionFactor[]> => {
        if (parameterIds.length === 0) return [];
        const { data, error } = await supabase
            .from('correction_factors')
            .select('*')
            .in('parameter_id', parameterIds)
            .eq('is_active', true);
        if (error) throw error;
        return data as CorrectionFactor[];
    },

    /**
     * Get all correction factors (active or not) for specific parameter IDs.
     * Used in the configuration UI.
     */
    getByParameterIds: async (parameterIds: string[]): Promise<CorrectionFactor[]> => {
        if (parameterIds.length === 0) return [];
        const { data, error } = await supabase
            .from('correction_factors')
            .select('*')
            .in('parameter_id', parameterIds);
        if (error) throw error;
        return data as CorrectionFactor[];
    },

    /**
     * Get correction factor for a specific parameter
     */
    getByParameterId: async (parameterId: string): Promise<CorrectionFactor | null> => {
        const { data, error } = await supabase
            .from('correction_factors')
            .select('*')
            .eq('parameter_id', parameterId)
            .maybeSingle();
        if (error) throw error;
        return data as CorrectionFactor | null;
    },

    /**
     * Create or update (upsert) a correction factor.
     * Uses parameter_id as the unique key.
     */
    upsert: async (factor: Partial<CorrectionFactor>): Promise<CorrectionFactor> => {
        const { data, error } = await supabase
            .from('correction_factors')
            .upsert({
                parameter_id: factor.parameter_id,
                correction_value: factor.correction_value ?? 0,
                correction_type: factor.correction_type || 'additive',
                is_active: factor.is_active ?? true,
                condition_enabled: factor.condition_enabled ?? false,
                condition_operator: factor.condition_operator || null,
                condition_value: factor.condition_value ?? null,
                description: factor.description || null,
                created_by: factor.created_by || null,
            }, {
                onConflict: 'parameter_id'
            })
            .select()
            .single();
        if (error) throw error;
        return data as CorrectionFactor;
    },

    /**
     * Toggle the is_active status of a correction factor
     */
    toggleActive: async (id: string, isActive: boolean): Promise<void> => {
        const { error } = await supabase
            .from('correction_factors')
            .update({ is_active: isActive })
            .eq('id', id);
        if (error) throw error;
    },

    /**
     * Delete a correction factor
     */
    delete: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('correction_factors')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },
};
