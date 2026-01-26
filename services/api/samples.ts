import { supabase } from '../supabaseClient';
import { SampleDefinition, AnalysisParameter } from '../../types';

/**
 * SAMPLE DEFINITION SERVICE
 * Manages sample definitions (e.g., raw materials, products)
 */
export const sampleService = {
    getAll: async () => {
        const { data, error } = await supabase.from('sample_definitions').select('*').order('display_order', { ascending: true });
        if (error) throw error;
        return data as SampleDefinition[];
    },
    getBySubUnit: async (subUnitId: string) => {
        const { data, error } = await supabase.from('sample_definitions').select('*').eq('sub_unit_id', subUnitId).order('display_order');
        if (error) throw error;
        return data as SampleDefinition[];
    },
    getByUnit: async (unitId: string) => {
        // Get all samples belonging to sub-units of this unit
        const { data, error } = await supabase
            .from('sample_definitions')
            .select('*, sub_unit:sub_units!inner(id, name, unit_id)')
            .eq('sub_unit.unit_id', unitId)
            .order('display_order');
        if (error) throw error;
        return data as SampleDefinition[];
    },
    getByIds: async (ids: string[]) => {
        if (ids.length === 0) return [];
        const { data, error } = await supabase.from('sample_definitions').select('*').in('id', ids);
        if (error) throw error;
        return data as SampleDefinition[];
    },
    create: async (sample: Partial<SampleDefinition>) => {
        const { data, error } = await supabase.from('sample_definitions').insert(sample).select().single();
        if (error) throw error;
        return data as SampleDefinition;
    },
    update: async (id: string, updates: Partial<SampleDefinition>) => {
        const { error } = await supabase.from('sample_definitions').update(updates).eq('id', id);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('sample_definitions').delete().eq('id', id);
        if (error) throw error;
    }
};

/**
 * PARAMETER SERVICE
 * Manages analysis parameters associated with samples
 */
export const parameterService = {
    getAll: async () => {
        const { data, error } = await supabase.from('parameters').select('*').order('order_index');
        if (error) throw error;
        return data as AnalysisParameter[];
    },
    getBySampleId: async (sampleId: string) => {
        const { data, error } = await supabase.from('parameters').select('*').eq('sample_definition_id', sampleId).order('order_index');
        if (error) throw error;
        return data as AnalysisParameter[];
    },
    create: async (param: Partial<AnalysisParameter>) => {
        const { data, error } = await supabase.from('parameters').insert(param).select().single();
        if (error) throw error;
        return data as AnalysisParameter;
    },
    createBulk: async (params: Partial<AnalysisParameter>[]) => {
        const { data, error } = await supabase.from('parameters').insert(params).select();
        if (error) throw error;
        return data as AnalysisParameter[];
    },
    update: async (id: string, updates: Partial<AnalysisParameter>) => {
        const { error } = await supabase.from('parameters').update(updates).eq('id', id);
        if (error) throw error;
    },
    upsertBulk: async (params: Partial<AnalysisParameter>[]) => {
        const { error } = await supabase.from('parameters').upsert(params);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('parameters').delete().eq('id', id);
        if (error) throw error;
    },
    deleteBulk: async (ids: string[]) => {
        if (ids.length === 0) return;
        const { error } = await supabase.from('parameters').delete().in('id', ids);
        if (error) throw error;
    },
};
