/**
 * AUTH SERVICE
 *
 * Purpose : Handles authentication, sessions, profile management, and password operations.
 * Caller  : services/apiProvider.ts (via api.auth), components/Sidebar.tsx (change password),
 *           pages/Login.tsx (sign in, sign up, forgot password)
 * Deps    : supabaseClient.ts, types/users.ts
 * Exports : authService
 * Side-effects: Supabase Auth API calls, sessionStorage read/write (profile cache)
 */
import { supabase } from '../supabaseClient';
import { UserProfile } from '../../types';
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

    /**
     * Send a password reset email to the user.
     * Supabase will email a magic link that redirects to `redirectTo` URL
     * with a PASSWORD_RECOVERY session.
     */
    resetPassword: async (email: string): Promise<{ error: any }> => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/login?type=recovery`,
        });
        return { error };
    },

    /**
     * Update the currently authenticated user's password.
     * Requires an active session (user must be logged in).
     */
    updatePassword: async (newPassword: string): Promise<{ error: any }> => {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        return { error };
    },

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

        // Ensure supabase auth session is ready before querying (RLS needs auth.uid())
        try {
            const { data: sessionData } = await supabase.auth.getSession();
            console.log(`🔑 Auth session status: ${sessionData?.session ? 'active' : 'none'}, uid: ${sessionData?.session?.user?.id || 'null'}`);

            if (!sessionData?.session) {
                console.warn('⚠️ No active Supabase session — RLS will block profile query');
                // Return a fallback immediately instead of making a doomed query
                const fallback: UserProfile = {
                    id: userId,
                    role: 'guest',
                    full_name: 'Unknown User',
                };
                return fallback;
            }
        } catch (sessionErr) {
            console.warn('⚠️ Could not verify session:', sessionErr);
        }

        // Create a timeout promise (15 seconds - more realistic for slow networks/VPN)
        const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Profile fetch timeout after 15 seconds')), 15000)
        );

        // Use .maybeSingle() instead of .single() to avoid 406 when user has no profile row
        const fetchPromise = supabase.from('user_profiles').select('*').eq('id', userId).maybeSingle();

        try {
            // Race between fetch and timeout
            const { data, error } = await Promise.race([fetchPromise, timeoutPromise]) as any;

            if (error) {
                console.warn("⚠️ Profile fetch error:", error.message);
                throw new Error(`Profile fetch failed: ${error.message}`);
            }

            // maybeSingle() returns null data when no row found — create a guest fallback
            if (!data) {
                console.warn(`⚠️ No profile found for user ${userId}, using guest fallback`);
                const fallback: UserProfile = {
                    id: userId,
                    role: 'guest',
                    full_name: 'Unknown User',
                };
                return fallback;
            }

            // Cache the profile on success
            try {
                sessionStorage.setItem(cacheKey, JSON.stringify(data));
            } catch (e) { }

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
