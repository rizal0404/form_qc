/**
 * REST API HTTP Client
 * 
 * Fetch wrapper with automatic JWT token injection, error handling,
 * and base URL configuration. Used by RestApiProvider.
 */

const getBaseUrl = (): string => {
    const env = typeof import.meta !== 'undefined' ? (import.meta as any).env : (typeof process !== 'undefined' ? process.env : {});
    return env?.VITE_API_BASE_URL || 'http://localhost:3001/api';
};

const AUTH_TOKEN_KEY = 'cemlab_auth_token';
const AUTH_SESSION_KEY = 'cemlab_auth_session';

// ============================================================================
// TOKEN MANAGEMENT
// ============================================================================

export const tokenManager = {
    getToken(): string | null {
        try {
            return localStorage.getItem(AUTH_TOKEN_KEY);
        } catch {
            return null;
        }
    },

    setToken(token: string): void {
        try {
            localStorage.setItem(AUTH_TOKEN_KEY, token);
        } catch { /* silent */ }
    },

    removeToken(): void {
        try {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_SESSION_KEY);
        } catch { /* silent */ }
    },

    getSession(): any | null {
        try {
            const raw = localStorage.getItem(AUTH_SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    },

    setSession(session: any): void {
        try {
            localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
        } catch { /* silent */ }
    }
};

// ============================================================================
// AUTH STATE CHANGE EMITTER
// ============================================================================

type AuthChangeCallback = (event: string, session: any) => void;
const authListeners: Set<AuthChangeCallback> = new Set();

export const authEmitter = {
    subscribe(cb: AuthChangeCallback) {
        authListeners.add(cb);
        return {
            data: {
                subscription: {
                    unsubscribe: () => authListeners.delete(cb)
                }
            }
        };
    },

    emit(event: string, session: any) {
        authListeners.forEach(cb => {
            try { cb(event, session); } catch (e) { console.error('Auth listener error:', e); }
        });
    }
};

// ============================================================================
// HTTP CLIENT
// ============================================================================

export class HttpClientError extends Error {
    status: number;
    data: any;

    constructor(message: string, status: number, data?: any) {
        super(message);
        this.name = 'HttpClientError';
        this.status = status;
        this.data = data;
    }
}

type RequestOptions = {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: any;
    params?: Record<string, string | number | boolean | undefined>;
    headers?: Record<string, string>;
    skipAuth?: boolean;
};

async function request<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = 'GET', body, params, headers = {}, skipAuth = false } = options;

    // Build URL with query params
    const base = getBaseUrl();
    // Handle both absolute URLs (http://...) and relative paths (/api)
    const fullUrl = base.startsWith('http') ? `${base}${path}` : `${window.location.origin}${base}${path}`;
    const url = new URL(fullUrl);
    if (params) {
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
                url.searchParams.set(key, String(value));
            }
        });
    }

    // Build headers
    const finalHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...headers,
    };

    const token = skipAuth ? null : tokenManager.getToken();
    if (token) finalHeaders['Authorization'] = `Bearer ${token}`;

    // Execute request
    const response = await fetch(url.toString(), {
        method,
        headers: finalHeaders,
        body: body ? JSON.stringify(body) : undefined,
    });

    // Handle 401 — token expired
    if (response.status === 401) {
        if (!skipAuth && token === tokenManager.getToken()) {
            tokenManager.removeToken();
            authEmitter.emit('SIGNED_OUT', null);
        }
        if (!skipAuth) throw new HttpClientError('Sesi tidak aktif. Silakan login ulang.', 401);
    }

    // Parse response
    let data: any;
    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
        data = await response.json();
    } else {
        data = await response.text();
    }

    if (!response.ok) {
        const message = typeof data === 'object' ? (data.error || data.message || 'Request failed') : data;
        throw new HttpClientError(message, response.status, data);
    }

    return data as T;
}

// ============================================================================
// CONVENIENCE METHODS
// ============================================================================

export const http = {
    get: <T = any>(path: string, params?: Record<string, any>) =>
        request<T>(path, { method: 'GET', params }),

    post: <T = any>(path: string, body?: any) =>
        request<T>(path, { method: 'POST', body }),

    put: <T = any>(path: string, body?: any) =>
        request<T>(path, { method: 'PUT', body }),

    patch: <T = any>(path: string, body?: any) =>
        request<T>(path, { method: 'PATCH', body }),

    delete: <T = any>(path: string, body?: any) =>
        request<T>(path, { method: 'DELETE', body }),

    /** For auth endpoints that don't need JWT */
    postPublic: <T = any>(path: string, body?: any) =>
        request<T>(path, { method: 'POST', body, skipAuth: true }),
};
