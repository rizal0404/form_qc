/**
 * API PROVIDER FACTORY
 * 
 * Selects the API provider based on environment variable:
 *   VITE_API_PROVIDER=supabase  → Use Supabase (existing behavior)
 *   VITE_API_PROVIDER=rest      → Use REST API (new Express backend)
 * 
 * Default: 'rest' (for VPS deployment)
 * 
 * Usage in components:
 *   import { api } from '../services/apiProvider';
 *   const plants = await api.plants.getAll();
 */

import type { ApiProvider } from './providers/types';

// Lazy load providers to avoid importing both bundles
let _provider: ApiProvider | null = null;

function getProviderType(): string {
    const env = typeof import.meta !== 'undefined' ? (import.meta as any).env : {};
    return env?.VITE_API_PROVIDER || 'rest';
}

async function loadProvider(): Promise<ApiProvider> {
    const type = getProviderType();

    if (type === 'supabase') {
        const { supabaseApiProvider } = await import('./providers/supabase/index');
        return supabaseApiProvider;
    }

    const { restApiProvider } = await import('./providers/rest/index');
    return restApiProvider;
}

/**
 * Get the initialized API provider.
 * First call will load the provider module; subsequent calls return cached instance.
 */
export async function getApi(): Promise<ApiProvider> {
    if (!_provider) {
        _provider = await loadProvider();
    }
    return _provider;
}

/**
 * Synchronous proxy for the API provider.
 * 
 * Uses a Proxy to lazily load the provider on first access.
 * This allows `import { api } from './apiProvider'` syntax
 * while still supporting async module loading.
 */
function createSyncProxy(): ApiProvider {
    // Pre-load the provider immediately
    const providerPromise = loadProvider().then(p => { _provider = p; return p; });

    // For synchronous access, load eagerly
    const type = getProviderType();
    if (type === 'supabase') {
        // Supabase can be loaded synchronously since it's always bundled
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const mod = require('./providers/supabase/index');
            _provider = mod.supabaseApiProvider;
            return _provider;
        } catch {
            // Dynamic import fallback for ESM
        }
    } else {
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const mod = require('./providers/rest/index');
            _provider = mod.restApiProvider;
            return _provider;
        } catch {
            // Dynamic import fallback for ESM
        }
    }

    // ESM fallback: use proxy that awaits the async load
    return new Proxy({} as ApiProvider, {
        get(_target, prop) {
            if (_provider) {
                return (_provider as any)[prop];
            }
            // Return a proxy that wraps each method call with await
            return new Proxy({}, {
                get(_t, methodName) {
                    return async (...args: any[]) => {
                        const p = await providerPromise;
                        return (p as any)[prop][methodName](...args);
                    };
                }
            });
        }
    });
}

/**
 * The main API object — use this throughout the app.
 * 
 * import { api } from '../services/apiProvider';
 */
export const api: ApiProvider = createSyncProxy();

// Re-export types for convenience
export type { ApiProvider } from './providers/types';
