import { supabase } from '../supabaseClient';
import { SiloDestination, DustDestination } from '../../types';

/**
 * SILO & DUST SERVICE
 * Manages silo destinations and dust destinations for routing info
 */
export const siloService = {
    // ==== SILO DESTINATIONS ====
    getSiloDestinations: async (type?: 'cement' | 'rawmeal') => {
        let query = supabase.from('silo_destinations')
            .select('*')
            .eq('is_active', true)
            .order('display_order');

        if (type) query = query.eq('silo_type', type);

        const { data, error } = await query;
        if (error) throw error;
        return data as SiloDestination[];
    },

    getAllSiloDestinations: async () => {
        const { data, error } = await supabase
            .from('silo_destinations')
            .select('*')
            .order('silo_type')
            .order('display_order');

        if (error) throw error;
        return data as SiloDestination[];
    },

    createSilo: async (silo: Partial<SiloDestination>) => {
        const { data, error } = await supabase
            .from('silo_destinations')
            .insert(silo)
            .select()
            .single();

        if (error) throw error;
        return data as SiloDestination;
    },

    updateSilo: async (id: string, updates: Partial<SiloDestination>) => {
        const { error } = await supabase
            .from('silo_destinations')
            .update(updates)
            .eq('id', id);

        if (error) throw error;
    },

    deleteSilo: async (id: string) => {
        const { error } = await supabase
            .from('silo_destinations')
            .delete()
            .eq('id', id);

        if (error) throw error;
    },

    // ==== DUST DESTINATIONS ====
    getDustDestinations: async () => {
        const { data, error } = await supabase
            .from('dust_destinations')
            .select('*')
            .eq('is_active', true)
            .order('display_order');

        if (error) throw error;
        return data as DustDestination[];
    },

    getAllDustDestinations: async () => {
        const { data, error } = await supabase
            .from('dust_destinations')
            .select('*')
            .order('display_order');

        if (error) throw error;
        return data as DustDestination[];
    },

    createDust: async (dust: Partial<DustDestination>) => {
        const { data, error } = await supabase
            .from('dust_destinations')
            .insert(dust)
            .select()
            .single();

        if (error) throw error;
        return data as DustDestination;
    },

    updateDust: async (id: string, updates: Partial<DustDestination>) => {
        const { error } = await supabase
            .from('dust_destinations')
            .update(updates)
            .eq('id', id);

        if (error) throw error;
    },

    deleteDust: async (id: string) => {
        const { error } = await supabase
            .from('dust_destinations')
            .delete()
            .eq('id', id);

        if (error) throw error;
    }
};
