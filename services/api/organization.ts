import { supabase } from '../supabaseClient';
import {
    Plant, ProductionUnit, SubUnit, Shift, Operator,
    SampleCategoryDefinition, ProductType
} from '../../types';

/**
 * PLANT SERVICE
 * Manages plant/factory entities
 */
export const plantService = {
    getAll: async () => {
        const { data, error } = await supabase.from('plants').select('*').order('display_order', { ascending: true });
        if (error) throw error;
        return data as Plant[];
    },
    create: async (name: string) => {
        const { data, error } = await supabase.from('plants').insert({ name }).select().single();
        if (error) throw error;
        return data as Plant;
    },
    update: async (id: string, updates: Partial<Plant>) => {
        const { error } = await supabase.from('plants').update(updates).eq('id', id);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('plants').delete().eq('id', id);
        if (error) throw error;
    }
};

/**
 * UNIT SERVICE
 * Manages production units within plants
 */
export const unitService = {
    getAll: async () => {
        const { data, error } = await supabase.from('units').select('*').order('display_order', { ascending: true });
        if (error) throw error;
        return data as ProductionUnit[];
    },
    getByPlant: async (plantId: string) => {
        const { data, error } = await supabase.from('units').select('*').eq('plant_id', plantId).order('display_order');
        if (error) throw error;
        return data as ProductionUnit[];
    },
    create: async (plantId: string, name: string) => {
        const { data, error } = await supabase.from('units').insert({ plant_id: plantId, name }).select().single();
        if (error) throw error;
        return data as ProductionUnit;
    },
    update: async (id: string, updates: Partial<ProductionUnit>) => {
        const { error } = await supabase.from('units').update(updates).eq('id', id);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('units').delete().eq('id', id);
        if (error) throw error;
    }
};

/**
 * SUB-UNIT SERVICE
 * Manages sub-units within production units
 */
export const subUnitService = {
    getAll: async () => {
        const { data, error } = await supabase.from('sub_units').select('*').order('display_order', { ascending: true });
        if (error) throw error;
        return data as SubUnit[];
    },
    getByUnit: async (unitId: string) => {
        const { data, error } = await supabase.from('sub_units').select('*').eq('unit_id', unitId).order('display_order');
        if (error) throw error;
        return data as SubUnit[];
    },
    create: async (unitId: string, name: string) => {
        const { data, error } = await supabase.from('sub_units').insert({ unit_id: unitId, name }).select().single();
        if (error) throw error;
        return data as SubUnit;
    },
    update: async (id: string, updates: Partial<SubUnit>) => {
        const { error } = await supabase.from('sub_units').update(updates).eq('id', id);
        if (error) throw error;
    },
    delete: async (id: string) => {
        const { error } = await supabase.from('sub_units').delete().eq('id', id);
        if (error) throw error;
    }
};

/**
 * ORGANIZATION SERVICE
 * Manages shifts, operators, sample categories, and product types
 */
export const orgService = {
    // --- Shifts ---
    getShifts: async () => {
        const { data, error } = await supabase.from('shifts').select('*').order('code');
        if (error) throw error;
        return data as Shift[];
    },
    createShift: async (shift: Partial<Shift>) => {
        const { data, error } = await supabase.from('shifts').insert(shift).select().single();
        if (error) throw error;
        return data;
    },
    updateShift: async (id: string, updates: Partial<Shift>) => {
        const { error } = await supabase.from('shifts').update(updates).eq('id', id);
        if (error) throw error;
    },
    deleteShift: async (id: string) => {
        const { error } = await supabase.from('shifts').delete().eq('id', id);
        if (error) throw error;
    },

    // --- Operators ---
    getOperators: async () => {
        const { data, error } = await supabase.from('operators').select('*').order('name');
        if (error) throw error;
        return data as Operator[];
    },
    getActiveOperators: async () => {
        const { data, error } = await supabase.from('operators').select('*').eq('is_active', true).order('name');
        if (error) throw error;
        return data as Operator[];
    },
    createOperator: async (op: Partial<Operator>) => {
        const { data, error } = await supabase.from('operators').insert(op).select().single();
        if (error) throw error;
        return data;
    },
    updateOperator: async (id: string, updates: Partial<Operator>) => {
        const { error } = await supabase.from('operators').update(updates).eq('id', id);
        if (error) throw error;
    },
    deleteOperator: async (id: string) => {
        const { error } = await supabase.from('operators').delete().eq('id', id);
        if (error) throw error;
    },

    // --- Sample Categories ---
    getSampleCategories: async () => {
        const { data, error } = await supabase.from('sample_categories').select('*').order('name');
        if (error) throw error;
        return data as SampleCategoryDefinition[];
    },
    createSampleCategory: async (name: string) => {
        const { data, error } = await supabase.from('sample_categories').insert({ name }).select().single();
        if (error) throw error;
        return data;
    },
    updateSampleCategory: async (id: string, name: string) => {
        const { error } = await supabase.from('sample_categories').update({ name }).eq('id', id);
        if (error) throw error;
    },
    deleteSampleCategory: async (id: string) => {
        const { error } = await supabase.from('sample_categories').delete().eq('id', id);
        if (error) throw error;
    },

    // --- Product Types ---
    getProductTypes: async () => {
        const { data, error } = await supabase.from('product_types').select('*').order('name');
        if (error) throw error;
        return data as ProductType[];
    },
    createProductType: async (name: string) => {
        const { data, error } = await supabase.from('product_types').insert({ name }).select().single();
        if (error) throw error;
        return data;
    },
    updateProductType: async (id: string, name: string) => {
        const { error } = await supabase.from('product_types').update({ name }).eq('id', id);
        if (error) throw error;
    },
    deleteProductType: async (id: string) => {
        const { error } = await supabase.from('product_types').delete().eq('id', id);
        if (error) throw error;
    },
};
