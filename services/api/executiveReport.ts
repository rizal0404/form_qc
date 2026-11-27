import { supabase } from '../supabaseClient';
import { http } from '../providers/rest/httpClient';

// Report period type
export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

// Layout configuration for executive report
export interface LayoutConfig {
    columns: 1 | 2 | 3;
    chart_size: 'small' | 'medium' | 'large';
    show_qaf: boolean;
    show_summary: boolean;
    show_trend: boolean;
    show_histogram: boolean;
    show_abnormality: boolean;
    section_order: string[];
}

// Default layout configuration
export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
    columns: 2,
    chart_size: 'medium',
    show_qaf: true,
    show_summary: true,
    show_trend: true,
    show_histogram: false,
    show_abnormality: true,
    section_order: ['qaf', 'summary', 'trend', 'histogram', 'notes']
};

export interface ExecutiveReportConfigItem {
    id: string;
    plant_id: string;
    section: 'rawmeal' | 'kilnfeed' | 'clinker' | 'cement';
    chart_parameter_ids: string[];
    summary_parameter_ids: string[];
    qaf_parameter_ids: string[];
    // NEW: Histogram parameters
    histogram_parameter_ids?: string[];
    // NEW: Layout configuration
    layout_config?: LayoutConfig;
}

export interface ExecutiveReportNote {
    id?: string;
    date: string;
    section: string;
    plant_id: string;
    content: string;
    updated_by?: string;
    updated_at?: string;
}

export const executiveReport = {
    // Fetch config for a plant
    getConfig: async (plantId: string): Promise<ExecutiveReportConfigItem[]> => {
        if (!supabase) {
            return http.get<ExecutiveReportConfigItem[]>('/reports/executive/config', { plant_id: plantId });
        }

        const { data, error } = await supabase
            .from('executive_report_config')
            .select('*')
            .eq('plant_id', plantId);

        if (error) throw error;
        return data || [];
    },

    // Save config (upsert)
    saveConfig: async (config: Partial<ExecutiveReportConfigItem>) => {
        if (!supabase) {
            return http.put<ExecutiveReportConfigItem>('/reports/executive/config', config);
        }

        // We match on plant_id and section as unique constraint
        const { data, error } = await supabase
            .from('executive_report_config')
            .upsert(config, { onConflict: 'plant_id, section' })
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    // Fetch notes for a plant and date range
    getNotes: async (plantId: string, startDate: string, endDate: string): Promise<ExecutiveReportNote[]> => {
        if (!supabase) {
            return http.get<ExecutiveReportNote[]>('/reports/executive/notes', {
                plant_id: plantId, start_date: startDate, end_date: endDate,
            });
        }

        const { data, error } = await supabase
            .from('executive_report_notes')
            .select('*')
            .eq('plant_id', plantId)
            .gte('date', startDate)
            .lte('date', endDate);

        if (error) throw error;
        return data || [];
    },

    // Upsert note
    saveNote: async (note: { plant_id: string; date: string; section: string; content: string }) => {
        if (!supabase) {
            return http.put<ExecutiveReportNote>('/reports/executive/notes', note);
        }

        const { data, error } = await supabase
            .from('executive_report_notes')
            .upsert(
                {
                    plant_id: note.plant_id,
                    date: note.date,
                    section: note.section,
                    content: note.content,
                    updated_at: new Date().toISOString(),
                    updated_by: (await supabase.auth.getUser()).data.user?.id
                },
                { onConflict: 'plant_id, date, section' }
            )
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    /**
     * Fetch notes from analysis_records for a specific date range
     * Returns notes grouped by sample_definition_id
     */
    getRecordNotes: async (sampleIds: string[], date: Date, dayChangeover: string): Promise<Record<string, string[]>> => {
        if (sampleIds.length === 0) return {};

        if (!supabase) {
            return http.post<Record<string, string[]>>('/reports/executive/record-notes', {
                sample_ids: sampleIds,
                date: date.toISOString(),
                day_changeover: dayChangeover,
            });
        }

        const [coH, coM] = (dayChangeover || '00:00').split(':').map(Number);

        const dayStart = new Date(date);
        dayStart.setHours(coH, coM, 0, 0);

        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);

        const { data, error } = await supabase
            .from('analysis_records')
            .select('sample_definition_id, notes, scheduled_time')
            .in('sample_definition_id', sampleIds)
            .gte('scheduled_time', dayStart.toISOString())
            .lt('scheduled_time', dayEnd.toISOString())
            .not('notes', 'is', null)
            .neq('notes', '')
            .order('scheduled_time', { ascending: true });

        if (error) throw error;

        // Group notes by sample_definition_id
        const grouped: Record<string, string[]> = {};
        (data || []).forEach(record => {
            if (!grouped[record.sample_definition_id]) {
                grouped[record.sample_definition_id] = [];
            }
            if (record.notes && record.notes.trim()) {
                // Avoid duplicate notes
                if (!grouped[record.sample_definition_id].includes(record.notes.trim())) {
                    grouped[record.sample_definition_id].push(record.notes.trim());
                }
            }
        });

        return grouped;
    }
};
