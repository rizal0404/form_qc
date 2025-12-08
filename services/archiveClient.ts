
import { AnalysisRecord } from '../types';
import { supabase } from './supabaseClient';

/**
 * ARCHIVE CLIENT (SECURE PROXY)
 * 
 * Direct connection to Postgres (Neon) from browser is insecure because it exposes the password.
 * Instead, we use a Supabase Edge Function as a secure proxy.
 * 
 * Flow: React App -> Supabase Edge Function -> Neon DB
 */

export const archiveClient = {
    /**
     * Fetch records from the Cold Storage (Neon) via Edge Function
     */
    async getRecords(sampleId: string, startDate: Date, endDate: Date): Promise<AnalysisRecord[]> {
        console.log(`❄️ Requesting COLD data via Edge Function...`);
        
        try {
            // Invoke the Supabase Edge Function named 'read-archive'
            const { data, error } = await supabase.functions.invoke('read-archive', {
                body: { 
                    sample_definition_id: sampleId,
                    start_date: startDate.toISOString(),
                    end_date: endDate.toISOString()
                }
            });

            if (error) {
                console.error("Edge Function Error:", error);
                throw error;
            }

            // Map data from Archive DB structure if necessary, or return directly
            return data as AnalysisRecord[] || [];

        } catch (error) {
            console.error("Failed to fetch from archive:", error);
            // Fail gracefully so the report can still show Hot data
            return []; 
        }
    }
};
