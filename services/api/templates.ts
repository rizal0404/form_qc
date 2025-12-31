import { supabase } from '../supabaseClient';
import { ParameterTemplate } from '../../types';

/**
 * TEMPLATE LIBRARY SERVICE
 * Manages reusable parameter templates
 */
export const templateService = {
    getAll: async () => {
        const { data, error } = await supabase.from('parameter_templates').select('*').order('name');
        if (error) throw error;
        return data as ParameterTemplate[];
    },
    create: async (template: Partial<ParameterTemplate>) => {
        const { error } = await supabase.from('parameter_templates').insert(template);
        if (error) throw error;
    },
    update: async (id: string, updates: Partial<ParameterTemplate>) => {
        const { error } = await supabase.from('parameter_templates').update(updates).eq('id', id);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('parameter_templates').delete().eq('id', id);
        if (error) throw error;
    },
    deleteBatch: async (ids: string[]) => {
        const { error } = await supabase.from('parameter_templates').delete().in('id', ids);
        if (error) throw error;
    }
};
