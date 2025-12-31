import { supabase } from '../supabaseClient';
import { UserProfile } from '../../types';

/**
 * AUTH SERVICE
 * Handles authentication, sessions, and profile management
 */
export const authService = {
    getSession: () => supabase.auth.getSession(),
    onAuthStateChange: (callback: (event: any, session: any) => void) =>
        supabase.auth.onAuthStateChange(callback),
    signIn: (email: string, password: string) =>
        supabase.auth.signInWithPassword({ email, password }),
    signUp: (email: string, password: string, options?: { data?: any }) =>
        supabase.auth.signUp({ email, password, options }),
    signOut: () => supabase.auth.signOut(),
    signInWithGoogle: () => supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: window.location.origin
        }
    }),

    // Profile Management with timeout protection and caching
    getUserProfile: async (userId: string, forceRefresh = false): Promise<UserProfile> => {
        const cacheKey = `cemlab_profile_${userId}`;

        // Return cached profile if available and not forcing refresh
        if (!forceRefresh) {
            try {
                const cached = sessionStorage.getItem(cacheKey);
                if (cached) {
                    const profile = JSON.parse(cached) as UserProfile;
                    console.log(`📋 Profile loaded from cache: ${profile.full_name} (${profile.role})`);
                    return profile;
                }
            } catch (e) {
                // Cache read error, proceed with fetch
            }
        }

        console.log(`📋 Fetching profile from database for user: ${userId}`);

        // Create a timeout promise (15 seconds - more realistic for slow networks/VPN)
        const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Profile fetch timeout after 15 seconds')), 15000)
        );

        // Create the actual fetch promise
        const fetchPromise = supabase.from('user_profiles').select('*').eq('id', userId).single();

        try {
            // Race between fetch and timeout
            const { data, error } = await Promise.race([fetchPromise, timeoutPromise]) as any;

            if (error) {
                console.warn("⚠️ Profile fetch error:", error.message);
                // Throw error instead of returning guest - let caller decide fallback
                throw new Error(`Profile fetch failed: ${error.message}`);
            }

            // Cache the profile on success
            try {
                sessionStorage.setItem(cacheKey, JSON.stringify(data));
            } catch (e) {
                // Cache write error, continue without caching
            }

            console.log(`✅ Profile loaded: ${data.full_name} (${data.role})`);
            return data as UserProfile;
        } catch (err: any) {
            console.error("❌ Profile fetch failed:", err.message);
            // Throw error - caller should preserve existing profile or fallback
            throw err;
        }
    },

    // Clear profile cache (call on sign out)
    clearProfileCache: () => {
        const keys = Object.keys(sessionStorage).filter(k => k.startsWith('cemlab_profile_'));
        keys.forEach(k => sessionStorage.removeItem(k));
        console.log('🗑️ Profile cache cleared');
    }
};
