
import { AnalysisRecord, SampleDefinition, AnalysisParameter } from '../types';
import { supabase } from './supabaseClient';

/**
 * BACKUP CLIENT (FAILOVER PROXY)
 * 
 * This client provides read access to the Neon backup database
 * for failover scenarios when Supabase is unavailable.
 * 
 * Flow: React App -> Supabase Edge Function (read-backup) -> Neon DB
 */

export const backupClient = {
    /**
     * Fetch analysis records from the Backup Storage (Neon) via Edge Function
     */
    async getRecords(sampleId: string, startDate: Date, endDate: Date): Promise<AnalysisRecord[]> {
        console.log(`🔄 Requesting BACKUP data via Edge Function...`);

        try {
            const { data, error } = await supabase.functions.invoke('read-backup', {
                body: {
                    table: 'analysis_records',
                    sample_definition_id: sampleId,
                    start_date: startDate.toISOString(),
                    end_date: endDate.toISOString()
                }
            });

            if (error) {
                console.error("Edge Function Error:", error);
                throw error;
            }

            return data as AnalysisRecord[] || [];

        } catch (error) {
            console.error("Failed to fetch from backup:", error);
            return [];
        }
    },

    /**
     * Fetch sample definitions from Backup Storage (for failover)
     */
    async getSampleDefinitions(): Promise<SampleDefinition[]> {
        console.log(`🔄 Requesting BACKUP sample definitions...`);

        try {
            const { data, error } = await supabase.functions.invoke('read-backup', {
                body: { table: 'sample_definitions' }
            });

            if (error) throw error;
            return data as SampleDefinition[] || [];
        } catch (error) {
            console.error("Failed to fetch sample definitions from backup:", error);
            return [];
        }
    },

    /**
     * Fetch parameters from Backup Storage (for failover)
     */
    async getParameters(sampleId?: string): Promise<AnalysisParameter[]> {
        console.log(`🔄 Requesting BACKUP parameters...`);

        try {
            const { data, error } = await supabase.functions.invoke('read-backup', {
                body: {
                    table: 'parameters',
                    sample_definition_id: sampleId
                }
            });

            if (error) throw error;
            return data as AnalysisParameter[] || [];
        } catch (error) {
            console.error("Failed to fetch parameters from backup:", error);
            return [];
        }
    }
};
