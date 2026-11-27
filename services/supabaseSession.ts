import type { SupabaseClient } from '@supabase/supabase-js';
import { useAuthStore } from '../stores/authStore';

const invalidSessionCodes = new Set([
    'bad_jwt', 'session_not_found', 'session_expired', 'user_not_found',
    'refresh_token_not_found', 'refresh_token_already_used',
]);

function isInvalidSession(error: { name?: string; status?: number; code?: string }) {
    return error.name === 'AuthSessionMissingError'
        || error.status === 401
        || Boolean(error.code && invalidSessionCodes.has(error.code));
}

export async function requireSupabaseUser(auth: SupabaseClient['auth']) {
    const current = useAuthStore.getState();
    const expectedToken: string | undefined = current.session?.access_token;
    const invalid = (rejectedToken?: string) => {
        const latest = useAuthStore.getState();
        if (expectedToken && latest.sessionVersion === current.sessionVersion
            && [expectedToken, rejectedToken].includes(latest.session?.access_token)) {
            latest.logout();
            if (rejectedToken) void auth.signOut({ scope: 'local' }).catch(console.error);
        }
        return new Error('Sesi Supabase tidak aktif atau sudah kedaluwarsa. Silakan login ulang.');
    };

    const { data: { session }, error: sessionError } = await auth.getSession();
    if (sessionError && !isInvalidSession(sessionError)) throw sessionError;
    if (!session || sessionError) throw invalid();

    // An explicit token binds the verification to the session we just read.
    const { data: { user }, error } = await auth.getUser(session.access_token);
    if (error && !isInvalidSession(error)) throw error;
    if (!user || error) throw invalid(session.access_token);
    if (user.id !== session.user.id || (current.session && current.session.user.id !== user.id)
        || useAuthStore.getState().sessionVersion !== current.sessionVersion) {
        throw new Error('Identitas sesi Supabase berubah. Silakan coba lagi.');
    }
    return user;
}
