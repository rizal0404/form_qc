import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { http, tokenManager, authEmitter } from '../../services/providers/rest/httpClient';
import { requireSupabaseUser } from '../../services/supabaseSession';
import { useAuthStore } from '../../stores/authStore';

const session = (id: string, token = id) => ({ user: { id }, access_token: token });

function mockAuth(overrides: Record<string, unknown> = {}): SupabaseClient['auth'] {
    return {
        getSession: async () => ({ data: { session: session('admin') }, error: null }),
        getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }),
        signOut: async () => ({ error: null }),
        ...overrides,
    } as unknown as SupabaseClient['auth'];
}

test('lost Supabase session removes the displayed role and clears the current actor', async () => {
    useAuthStore.getState().setSession(session('admin'));
    useAuthStore.getState().setUserProfile({ id: 'admin', role: 'admin' });
    const auth = mockAuth({
        getSession: async () => ({ data: { session: null }, error: null }),
    });

    await assert.rejects(requireSupabaseUser(auth), /login ulang/);
    assert.equal(useAuthStore.getState().session, null);
    assert.equal(useAuthStore.getState().userProfile, null);
});

test('session replacement clears cached role while token rotation preserves current profile', () => {
    useAuthStore.getState().setSession(session('admin'));
    useAuthStore.getState().setUserProfile({ id: 'admin', role: 'admin' });
    const version = useAuthStore.getState().sessionVersion;
    useAuthStore.getState().setSession(session('admin', 'rotated'));
    assert.equal(useAuthStore.getState().sessionVersion, version);
    assert.equal(useAuthStore.getState().userProfile?.role, 'admin');

    useAuthStore.getState().setSession(session('analyst'));
    useAuthStore.getState().setUserProfile({ id: 'admin', role: 'admin' });
    assert.equal(useAuthStore.getState().userProfile, null);
    assert.equal(useAuthStore.getState().loading, true);
    useAuthStore.getState().logout();
});

test('late invalid-session reply cannot sign out a new session', async () => {
    useAuthStore.getState().setSession(session('admin'));
    let finish!: () => void;
    const auth = mockAuth({
        getUser: () => new Promise(resolve => {
            finish = () => resolve({ data: { user: null }, error: { status: 401 } });
        }),
        signOut: async () => assert.fail('Must not sign out a newer session'),
    });
    const pending = requireSupabaseUser(auth);
    await Promise.resolve();
    useAuthStore.getState().setSession(session('admin', 'newer'));
    finish();
    await assert.rejects(pending, /login ulang/);
    assert.equal(useAuthStore.getState().session?.access_token, 'newer');
    useAuthStore.getState().logout();
});

test('temporary Supabase network failure preserves the session for retry', async () => {
    useAuthStore.getState().setSession(session('admin'));
    const error = Object.assign(new Error('Temporary upstream failure'), { status: 503 });
    const auth = mockAuth({ getUser: async () => ({ data: { user: null }, error }) });
    await assert.rejects(requireSupabaseUser(auth), error);
    assert.equal(useAuthStore.getState().session?.user.id, 'admin');
    useAuthStore.getState().logout();
});

test('REST 401 invalidates only the bearer used by the current protected request', async (context) => {
    const originalFetch = globalThis.fetch;
    const storageBackup = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const data = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (key: string) => data.get(key) ?? null, setItem: data.set.bind(data), removeItem: data.delete.bind(data) },
    });
    let signOuts = 0;
    const { data: { subscription } } = authEmitter.subscribe(() => { signOuts++; });
    context.after(() => {
        globalThis.fetch = originalFetch;
        if (storageBackup) Object.defineProperty(globalThis, 'localStorage', storageBackup);
        else Reflect.deleteProperty(globalThis, 'localStorage');
        subscription.unsubscribe();
    });

    tokenManager.setToken('old');
    let finish!: () => void;
    globalThis.fetch = () => new Promise(resolve => {
        finish = () => resolve(new Response(null, { status: 401 }));
    });
    const request = http.get('/records');
    tokenManager.setToken('current');
    finish();
    await assert.rejects(request, /login ulang/);
    assert.equal(tokenManager.getToken(), 'current');

    globalThis.fetch = async () => Response.json({ error: 'Wrong password' }, { status: 401 });
    await assert.rejects(http.postPublic('/auth/login'), /Wrong password/);
    assert.equal(signOuts, 0);
    await assert.rejects(http.get('/records'), /login ulang/);
    assert.equal(tokenManager.getToken(), null);
    assert.equal(signOuts, 1);
});
