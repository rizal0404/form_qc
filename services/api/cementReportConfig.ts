import { supabase } from '../supabaseClient';

export interface FeederConfigItem {
    sampleId: string;
    paramCodes: string[];
}

export interface CementReportConfig {
    id?: string;
    sample_id: string;
    hidden_param_codes: string[];
    moisture_sample_ids: string[]; // Deprecated but kept for type compat if needed, prefer feeder_config
    feeder_config?: FeederConfigItem[]; // New flexible config
    chart_configs?: Record<string, { min?: number; max?: number; auto: boolean; color?: string; }>; // New chart config
    parameter_selected?: string[]; // New: Persist selected parameters
}

export const cementReportConfig = {
    getConfig: async (sampleId: string): Promise<CementReportConfig | null> => {
        const { data, error } = await supabase
            .from('cement_report_conf')
            .select('*')
            .eq('sample_id', sampleId)
            .single();

        if (error) {
            if (error.code === 'PGRST116') return null; // Not found
            console.error('Error fetching config:', error);
            throw error;
        }

        return data;
    },

    saveConfig: async (sampleId: string, config: { hidden_param_codes: string[], moisture_sample_ids: string[], feeder_config?: FeederConfigItem[], chart_configs?: Record<string, any>, parameter_selected?: string[] }): Promise<CementReportConfig> => {
        const { data, error } = await supabase
            .from('cement_report_conf')
            .upsert({
                sample_id: sampleId,
                hidden_param_codes: config.hidden_param_codes,
                moisture_sample_ids: config.moisture_sample_ids,
                feeder_config: config.feeder_config || [],
                chart_configs: config.chart_configs || {},
                parameter_selected: config.parameter_selected || []
                // updated_by triggers automatically or handle manually if auth needed explicitly
            }, { onConflict: 'sample_id' })
            .select()
            .single();

        if (error) {
            console.error('Error saving config:', error);
            throw error;
        }

        return data;
    }
};
