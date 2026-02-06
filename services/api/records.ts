import { supabase } from '../supabaseClient';
import { AnalysisRecord } from '../../types';

/**
 * ANALYSIS RECORD SERVICE
 * 
 * With redundant backup architecture, all data remains in Supabase.
 * No more Hot/Cold split - query Supabase directly.
 * Backup data in Neon is only used for disaster recovery.
 */
export const recordService = {
    getRecent: async (sampleIds: string[], days: number = 1) => {
        const startDate = new Date();
        startDate.setHours(startDate.getHours() - (days * 24));

        const { data, error } = await supabase
            .from('analysis_records')
            .select('*')
            .in('sample_definition_id', sampleIds)
            .gte('scheduled_time', startDate.toISOString())
            .order('scheduled_time', { ascending: false });

        if (error) throw error;
        return data as AnalysisRecord[];
    },

    /**
     * Fetch raw records by date range - direct query to Supabase
     * No more Hot/Cold split since all data stays in Supabase (redundant backup mode)
     */
    getRawByDateRange: async (sampleDefinitionId: string, startDate: Date, endDate: Date) => {
        try {
            const { data, error } = await supabase
                .from('analysis_records')
                .select('*')
                .eq('sample_definition_id', sampleDefinitionId)
                .gte('scheduled_time', startDate.toISOString())
                .lt('scheduled_time', endDate.toISOString())
                .order('scheduled_time', { ascending: false });

            if (error) throw error;
            return data as AnalysisRecord[];
        } catch (error) {
            console.error("Fetch Error:", error);
            throw error;
        }
    },


    getAggregatedReport: async (sampleId: string, startDate: Date, endDate: Date, interval: 'hourly' | 'daily' | 'monthly', changeoverTime: string) => {
        const { data, error } = await supabase.rpc('get_aggregated_report', {
            p_sample_id: sampleId,
            p_start_date: startDate.toISOString(),
            p_end_date: endDate.toISOString(),
            p_interval: interval,
            p_changeover_time: changeoverTime
        });

        if (error) throw error;

        // Map the RPC result to our frontend types
        return data.map((row: any) => ({
            id: row.time_bucket,
            _timeLabel: row.time_bucket,
            scheduled_time: row.time_bucket,
            status: 'aggregated',
            values: row.avg_values,
            std_values: row.std_values,
            notes: `Aggregated (${row.record_count} records)`
        })) as any[];
    },

    save: async (record: AnalysisRecord) => {
        const { id, ...payload } = record;
        // Check if ID is a phantom or missing (which means it's a new record)
        const isPhantom = id ? id.startsWith('phantom-') : true;

        const finalPayload = {
            ...payload,
            production_values: payload.production_values || {},
            direction_values: payload.direction_values || {}
        };

        const upsertData = (isPhantom && id) ? { ...finalPayload } : (isPhantom && !id ? finalPayload : record);

        const { data, error } = await supabase
            .from('analysis_records')
            .upsert(upsertData)
            .select()
            .single();

        if (error) throw error;
        return data as AnalysisRecord;
    }
};
