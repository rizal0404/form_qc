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
     * Fetch raw records by date range - direct query to Supabase with automatic batch pagination
     * Overcomes PostgREST 1000-row default limit for long date ranges.
     */
    getRawByDateRange: async (sampleDefinitionId: string, startDate: Date, endDate: Date) => {
        try {
            let allRecords: AnalysisRecord[] = [];
            let from = 0;
            const pageSize = 1000;
            let hasMore = true;

            while (hasMore) {
                const { data, error } = await supabase
                    .from('analysis_records')
                    .select('*')
                    .eq('sample_definition_id', sampleDefinitionId)
                    .gte('scheduled_time', startDate.toISOString())
                    .lt('scheduled_time', endDate.toISOString())
                    .order('scheduled_time', { ascending: false })
                    .range(from, from + pageSize - 1);

                if (error) throw error;

                if (!data || data.length === 0) {
                    hasMore = false;
                } else {
                    allRecords = allRecords.concat(data as AnalysisRecord[]);
                    if (data.length < pageSize) {
                        hasMore = false;
                    } else {
                        from += pageSize;
                    }
                }
            }

            return allRecords;
        } catch (error) {
            console.error("Fetch Error:", error);
            throw error;
        }
    },


    getAggregatedReport: async (sampleId: string, startDate: Date, endDate: Date, interval: 'hourly' | 'daily' | 'monthly', changeoverTime: string) => {
        let allData: any[] = [];
        let from = 0;
        const pageSize = 1000;
        let hasMore = true;

        while (hasMore) {
            const { data, error } = await supabase.rpc('get_aggregated_report', {
                p_sample_id: sampleId,
                p_start_date: startDate.toISOString(),
                p_end_date: endDate.toISOString(),
                p_interval: interval,
                p_changeover_time: changeoverTime
            }).range(from, from + pageSize - 1);

            if (error) throw error;

            if (!data || data.length === 0) {
                hasMore = false;
            } else {
                allData = allData.concat(data);
                if (data.length < pageSize) {
                    hasMore = false;
                } else {
                    from += pageSize;
                }
            }
        }

        // Map the RPC result to our frontend types
        return allData.map((row: any) => ({
            id: row.time_bucket,
            _timeLabel: row.time_bucket,
            scheduled_time: row.time_bucket,
            status: 'aggregated',
            values: row.avg_values,
            std_values: row.std_values,
            notes: `Aggregated (${row.record_count} records)`
        })) as any[];
    },

    save: async (record: AnalysisRecord & { _abnormalityIds?: string[] }) => {
        // Strip _abnormalityIds — it's NOT a DB column, just metadata for the abnormality linkage
        const { _abnormalityIds, ...recordWithoutMeta } = record as any;
        const { id, ...payload } = recordWithoutMeta;

        // Check if ID is a phantom or missing (which means it's a new record)
        let isPhantom = id ? id.startsWith('phantom-') : true;
        let finalId = id;

        // If it's a phantom, check if a record already exists for this slot to avoid race conditions/409s
        if (isPhantom) {
            try {
                const { data: existing } = await supabase
                    .from('analysis_records')
                    .select('id')
                    .eq('sample_definition_id', payload.sample_definition_id)
                    .eq('scheduled_time', payload.scheduled_time)
                    .maybeSingle();

                if (existing?.id) {
                    isPhantom = false;
                    finalId = existing.id;
                }
            } catch (err) {
                console.error('Error checking for existing record:', err);
            }
        }

        const finalPayload = {
            ...payload,
            production_values: payload.production_values || {},
            direction_values: payload.direction_values || {}
        };

        // For phantom records: omit the phantom id so Supabase auto-generates a UUID
        // For real records: include the id so upsert matches the existing row (primary key)
        const upsertData = isPhantom ? { ...finalPayload } : { id: finalId, ...finalPayload };

        const { data, error } = await supabase
            .from('analysis_records')
            .upsert(upsertData)
            .select()
            .single();

        if (error) throw error;

        // Save selected abnormalities if provided
        if (_abnormalityIds && _abnormalityIds.length > 0) {
            await supabase
                .from('analysis_abnormalities')
                .delete()
                .eq('analysis_record_id', data.id);

            const insertData = _abnormalityIds.map(abnormalityId => ({
                analysis_record_id: data.id,
                abnormality_record_id: abnormalityId
            }));

            const { error: insertError } = await supabase
                .from('analysis_abnormalities')
                .insert(insertData);

            if (insertError) console.error('Failed to save abnormalities:', insertError);
        }

        return data as AnalysisRecord;
    }
};
