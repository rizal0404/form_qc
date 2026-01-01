import { supabase } from '../supabaseClient';
import { archiveClient } from '../archiveClient';
import { AnalysisRecord } from '../../types';

// Configuration: Data older than this stays in Supabase, older moves to Archive
// Note: This is now a fallback, actual value comes from app_settings DB
const DEFAULT_RETENTION_DAYS = 30;

/**
 * ANALYSIS RECORD SERVICE (HYBRID HOT/COLD)
 * Manages analysis records with tiered storage support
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

    getRawByDateRange: async (sampleDefinitionId: string, startDate: Date, endDate: Date) => {
        let retentionDays = DEFAULT_RETENTION_DAYS;
        try {
            const { data } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
            if (data) retentionDays = parseInt(data.value);
        } catch (e) {
            console.warn('Using default retention');
        }

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

        let hotRecords: AnalysisRecord[] = [];
        let coldRecords: AnalysisRecord[] = [];

        const needsCold = startDate < cutoffDate;
        const needsHot = endDate > cutoffDate;

        try {
            const promises = [];

            if (needsHot) {
                const hotStart = startDate > cutoffDate ? startDate : cutoffDate;
                promises.push(
                    supabase
                        .from('analysis_records')
                        .select('*')
                        .eq('sample_definition_id', sampleDefinitionId)
                        .gte('scheduled_time', hotStart.toISOString())
                        .lt('scheduled_time', endDate.toISOString())
                        .order('scheduled_time', { ascending: false })
                        .then(res => {
                            if (res.error) throw res.error;
                            hotRecords = res.data as AnalysisRecord[];
                        })
                );
            }

            if (needsCold) {
                const coldEnd = endDate < cutoffDate ? endDate : cutoffDate;
                promises.push(
                    archiveClient.getRecords(sampleDefinitionId, startDate, coldEnd)
                        .then(data => {
                            coldRecords = data;
                        })
                );
            }

            await Promise.all(promises);

            const combined = [...hotRecords, ...coldRecords];
            return combined.sort((a, b) =>
                new Date(b.scheduled_time).getTime() - new Date(a.scheduled_time).getTime()
            );

        } catch (error) {
            console.error("Hybrid Fetch Error:", error);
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
