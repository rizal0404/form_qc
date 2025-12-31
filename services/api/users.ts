import { supabase } from '../supabaseClient';
import { UserProfile, UserRole, AccessRules } from '../../types';

/**
 * USER MANAGEMENT SERVICE (ADMIN)
 * Handles user CRUD operations and access control
 */
export const userService = {
    getAll: async () => {
        const { data, error } = await supabase.from('user_profiles').select('*').order('full_name');
        if (error) throw error;
        return data as UserProfile[];
    },
    updateRole: async (userId: string, newRole: UserRole) => {
        const { error } = await supabase.from('user_profiles').update({ role: newRole }).eq('id', userId);
        if (error) throw error;
    },
    // Update granular access rules
    updateAccess: async (userId: string, rules: AccessRules) => {
        const { error } = await supabase.from('user_profiles').update({ access_rules: rules }).eq('id', userId);
        if (error) throw error;
    }
};
