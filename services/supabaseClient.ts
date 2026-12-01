import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../constants';
import { supabaseAuthLock } from './supabaseAuthLock';
import { requireSupabaseUser } from './supabaseSession';
import { useAuthStore } from '../stores/authStore';

// Initialize the Supabase client ONLY when VITE_API_PROVIDER === 'supabase' and credentials are available.
// In REST deployments (default VITE_API_PROVIDER='rest'), we skip initialization so that
// no background requests or WebSocket connections are made to Supabase even if SUPABASE_URL is still in .env.
function initSupabase(): SupabaseClient | null {
    const providerType = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_PROVIDER) || 'rest';
    if (providerType !== 'supabase') {
        return null;
    }
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        console.warn('[supabaseClient] SUPABASE_URL not set — Supabase client disabled (using REST API)');
        return null;
    }
    const dataApi = new URL('/rest/v1/', SUPABASE_URL);
    const client: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            storageKey: 'cemlab-auth',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            lock: typeof window !== 'undefined' && window.navigator.locks ? supabaseAuthLock : undefined,
        },
        global: {
            fetch: async (input, init) => {
                const state = useAuthStore.getState();
                const url = new URL(input instanceof Request ? input.url : input);
                const isDataRequest = url.origin === dataApi.origin && url.pathname.startsWith(dataApi.pathname);
                if (isDataRequest && state.session) {
                    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
                    const bearer = headers.get('Authorization');
                    if (!bearer || bearer === `Bearer ${SUPABASE_ANON_KEY}`) {
                        await requireSupabaseUser(client.auth);
                        throw new Error('Sesi berubah sebelum data dimuat. Silakan coba lagi.');
                    }
                }
                const response = await fetch(input, init);
                if (response.status === 401 && isDataRequest && state.session
                    && useAuthStore.getState().sessionVersion === state.sessionVersion
                    && useAuthStore.getState().session?.access_token === state.session.access_token) {
                    void requireSupabaseUser(client.auth).catch(() => {});
                }
                return response;
            },
        },
    });
    return client;
}

export const supabase = initSupabase() as SupabaseClient;
