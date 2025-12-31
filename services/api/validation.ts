import { supabase } from '../supabaseClient';
import { AnalysisRecord, ValidationStatus } from '../../types';

/**
 * VALIDATION SERVICE (ABAC for Analysts)
 * Manages record validation workflow between analysts and operators
 */
export const validationService = {
    // Get pending validations for an operator (filtered by their accessible plants)
    getPending: async (operatorId: string) => {
        // First get operator's accessible plants
        const { data: profile } = await supabase
            .from('user_profiles')
            .select('access_rules')
            .eq('id', operatorId)
            .single();

        const accessiblePlants = profile?.access_rules?.plants || [];

        // Get records with pending validation status
        // TODO: Add proper plant filtering once we have the join logic
        const { data, error } = await supabase
            .from('analysis_records')
            .select('*')
            .eq('validation_status', 'pending')
            .order('scheduled_time', { ascending: false });

        if (error) throw error;
        return data as AnalysisRecord[];
    },

    // Submit record for validation (called when analyst saves)
    submitForValidation: async (recordId: string, analystId: string) => {
        const { error } = await supabase
            .from('analysis_records')
            .update({
                entered_by: analystId,
                validation_status: 'pending' as ValidationStatus
            })
            .eq('id', recordId);

        if (error) throw error;
    },

    // Validate or reject a record (called by operator)
    validate: async (recordId: string, approved: boolean, validatorId: string, notes?: string) => {
        const { error } = await supabase
            .from('analysis_records')
            .update({
                validated_by: validatorId,
                validation_status: approved ? 'validated' : 'rejected' as ValidationStatus,
                validation_notes: notes || null,
                validated_at: new Date().toISOString()
            })
            .eq('id', recordId);

        if (error) throw error;
    },

    // Get count of pending validations (for badge/notification)
    getPendingCount: async (operatorId: string) => {
        const { count, error } = await supabase
            .from('analysis_records')
            .select('*', { count: 'exact', head: true })
            .eq('validation_status', 'pending');

        if (error) throw error;
        return count || 0;
    }
};
