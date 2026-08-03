/**
 * AUTH SERVICE
 *
 * Purpose : Handles authentication, sessions, profile management, password
 *           operations, and login-time shift session setup.
 * Caller  : services/apiProvider.ts (via api.auth), components/Sidebar.tsx (change password),
 *           pages/Login.tsx (sign in, sign up, shift setup, forgot password)
 * Deps    : supabaseClient.ts, shared types barrel
 * Exports : authService
 * Side-effects: Supabase Auth API calls, sessionStorage read/write (profile cache),
 *               database reads/writes for user shift setup tables
 */
import { supabase } from '../supabaseClient';
import { ShiftSession, ShiftSessionInput, ShiftSetupOptions, UserProfile } from '../../types';
import { APP_URL } from '../../constants';

const getAuthRedirectUrl = (path: string) => {
    const baseUrl = APP_URL || window.location.origin;
    return new URL(path, baseUrl).toString();
};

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
            redirectTo: getAuthRedirectUrl('/')
        }
    }),

    getShiftSetupOptions: async (): Promise<ShiftSetupOptions> => {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;

        const userId = authData.user?.id;
        if (!userId) throw new Error('Authenticated user not found');

        const { data: profile, error: profileError } = await supabase
            .from('user_profiles')
            .select('role')
            .eq('id', userId)
            .single();

        if (profileError) throw profileError;

        if (!profile || !['operator', 'analyst'].includes(profile.role)) {
            return { required: false, assigned_shift_id: null, shifts: [], analysts: [] };
        }

        const today = new Date().toISOString().slice(0, 10);

        const [
            { data: shifts, error: shiftsError },
            { data: analysts, error: analystsError },
            { data: defaultCrewMember, error: crewError },
            { data: overrideMember, error: overrideError }
        ] = await Promise.all([
            supabase.from('shifts').select('*').order('code'),
            supabase.from('user_profiles').select('id, full_name').eq('role', 'analyst').order('full_name'),
            supabase.from('shift_crew_members').select('crew_id').eq('user_id', userId).maybeSingle(),
            supabase.from('shift_crew_overrides').select('crew_id, shift_id').eq('schedule_date', today).eq('replacement_user_id', userId).maybeSingle(),
        ]);

        if (shiftsError) throw shiftsError;
        if (analystsError) throw analystsError;
        if (crewError) throw crewError;
        if (overrideError) throw overrideError;

        let assigned_shift_id = null;

        // 1. Cek override dulu (substitusi)
        if (overrideMember?.shift_id) {
            assigned_shift_id = overrideMember.shift_id;
        } 
        // 2. Cek jadwal regu default
        else if (defaultCrewMember?.crew_id) {
            const { data: schedData } = await supabase
                .from('shift_crew_schedule')
                .select('shift_id')
                .eq('schedule_date', today)
                .eq('crew_id', defaultCrewMember.crew_id)
                .maybeSingle();
            if (schedData) {
                assigned_shift_id = schedData.shift_id;
            }
        }

        return {
            required: true,
            assigned_shift_id: assigned_shift_id,
            shifts: (shifts || []) as any,
            analysts: (analysts || []) as any,
        };
    },

    createShiftSession: async (input: ShiftSessionInput): Promise<ShiftSession> => {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;

        const userId = authData.user?.id;
        if (!userId) throw new Error('Authenticated user not found');

        const [
            { data: profile, error: profileError },
            { data: shift, error: shiftError },
        ] = await Promise.all([
            supabase.from('user_profiles').select('full_name, role').eq('id', userId).single(),
            supabase.from('shifts').select('id, name, code, start_time, end_time').eq('id', input.shift_id).single(),
        ]);

        if (profileError) throw profileError;
        if (shiftError) throw shiftError;

        if (!profile || !['operator', 'analyst'].includes(profile.role)) {
            throw new Error('Shift session is only available for operator and analyst roles');
        }

        const analystIds = [input.analyst_1_user_id, input.analyst_2_user_id].filter(Boolean) as string[];
        const analystNameMap = new Map<string, string>();

        if (analystIds.length > 0) {
            const { data: selectedAnalysts, error: selectedAnalystsError } = await supabase
                .from('user_profiles')
                .select('id, full_name')
                .in('id', analystIds);

            if (selectedAnalystsError) throw selectedAnalystsError;

            (selectedAnalysts || []).forEach((analyst) => {
                analystNameMap.set(analyst.id, analyst.full_name);
            });
        }

        const { data: created, error: createError } = await supabase
            .from('user_shift_sessions')
            .insert({
                user_id: userId,
                shift_id: shift.id,
                selection_mode: input.selection_mode,
                operator_name: profile.full_name,
                analyst_1_user_id: input.analyst_1_user_id || null,
                analyst_1_name: input.analyst_1_user_id ? analystNameMap.get(input.analyst_1_user_id) || null : null,
                analyst_2_user_id: input.analyst_2_user_id || null,
                analyst_2_name: input.analyst_2_user_id ? analystNameMap.get(input.analyst_2_user_id) || null : null,
                other_team_member: input.other_team_member || null,
            })
            .select('*')
            .single();

        if (createError) throw createError;

        return {
            id: created.id,
            user_id: created.user_id,
            shift_id: shift.id,
            shift_name: shift.name,
            shift_code: shift.code,
            shift_start_time: shift.start_time,
            shift_end_time: shift.end_time,
            selection_mode: created.selection_mode,
            operator_name: created.operator_name,
            analyst_1_user_id: created.analyst_1_user_id,
            analyst_1_name: created.analyst_1_name,
            analyst_2_user_id: created.analyst_2_user_id,
            analyst_2_name: created.analyst_2_name,
            other_team_member: created.other_team_member,
            created_at: created.created_at,
        };
    },

    /**
     * Send a password reset email to the user.
     * Supabase will email a magic link that redirects to `redirectTo` URL
     * with a PASSWORD_RECOVERY session.
     */
    resetPassword: async (email: string): Promise<{ error: any }> => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: getAuthRedirectUrl('/login?type=recovery'),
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

        if (forceRefresh) {
            try {
                sessionStorage.removeItem(cacheKey);
            } catch {
                // Cache cleanup is best-effort; the database fetch remains authoritative.
            }
        }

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

            const authenticatedUserId = sessionData?.session?.user?.id;
            if (!authenticatedUserId) {
                throw new Error('Sesi Supabase tidak aktif. Silakan login ulang.');
            }
            if (authenticatedUserId !== userId) {
                throw new Error(
                    'Identitas profile tidak cocok dengan sesi Supabase. Silakan login ulang.',
                );
            }
        } catch (sessionErr) {
            console.warn('⚠️ Could not verify session:', sessionErr);
            throw sessionErr;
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
