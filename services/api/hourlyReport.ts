import { supabase } from '../supabaseClient';
import { HourlyReportTemplate, HourlyReportItem } from '../../types';

// Recipient type
export type HourlyReportRecipient = {
    id: number;
    phone_e164: string;
    enabled: boolean;
    description?: string;
    plant_ids?: string[] | null; // Array of plant IDs or null for all
    created_at?: string;
    updated_at?: string;
};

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
    },

    // Recipients CRUD
    getRecipients: async () => {
        const { data, error } = await supabase
            .from('lims_hourly_recipients')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return data as HourlyReportRecipient[];
    },

    addRecipient: async (phone_e164: string, description?: string, plant_ids?: string[]) => {
        const { data, error } = await supabase
            .from('lims_hourly_recipients')
            .insert({ phone_e164, description, plant_ids, enabled: true })
            .select()
            .single();
        if (error) throw error;
        return data as HourlyReportRecipient;
    },

    updateRecipient: async (id: number, updates: Partial<HourlyReportRecipient>) => {
        const { error } = await supabase
            .from('lims_hourly_recipients')
            .update(updates)
            .eq('id', id);
        if (error) throw error;
    },

    deleteRecipient: async (id: number) => {
        const { error } = await supabase
            .from('lims_hourly_recipients')
            .delete()
            .eq('id', id);
        if (error) throw error;
    },

    // Send report to WhatsApp via edge function
    sendToWhatsApp: async (params: {
        templateId: string;
        targetHour: string;
        targetDate: string;
        reportText: string;
    }) => {
        const { data, error } = await supabase.functions.invoke('send-hourly-report', {
            body: {
                template_id: params.templateId,
                target_hour: params.targetHour,
                target_date: params.targetDate,
                report_text: params.reportText
            }
        });
        if (error) throw error;
        return data;
    }
};
