import { supabase } from '../supabaseClient';
import { HourlyReportTemplate, HourlyReportItem } from '../../types';

export const hourlyReportService = {
    // Templates
    getTemplates: async (plantId: string) => {
        const { data, error } = await supabase
            .from('hourly_report_templates')
            .select('*')
            .eq('plant_id', plantId)
            .order('name');
        if (error) throw error;
        return data as HourlyReportTemplate[];
    },

    createTemplate: async (template: Partial<HourlyReportTemplate>) => {
        const { data, error } = await supabase
            .from('hourly_report_templates')
            .insert(template)
            .select()
            .single();
        if (error) throw error;
        return data as HourlyReportTemplate;
    },

    updateTemplate: async (id: string, updates: Partial<HourlyReportTemplate>) => {
        const { error } = await supabase
            .from('hourly_report_templates')
            .update(updates)
            .eq('id', id);
        if (error) throw error;
    },

    deleteTemplate: async (id: string) => {
        const { error } = await supabase
            .from('hourly_report_templates')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    // Items
    getItems: async (templateId: string) => {
        const { data, error } = await supabase
            .from('hourly_report_items')
            .select('*')
            .eq('template_id', templateId)
            .order('order_index');
        if (error) throw error;
        return data as HourlyReportItem[];
    },

    // Save full configuration for a template (Replace all items)
    saveTemplateItems: async (templateId: string, items: Omit<HourlyReportItem, 'id' | 'created_at'>[]) => {
        // 1. Delete existing items
        const { error: deleteError } = await supabase
            .from('hourly_report_items')
            .delete()
            .eq('template_id', templateId);

        if (deleteError) throw deleteError;

        // 2. Insert new items
        if (items.length > 0) {
            const { error: insertError } = await supabase
                .from('hourly_report_items')
                .insert(items.map(item => ({ ...item, template_id: templateId })));

            if (insertError) throw insertError;
        }
    }
};
