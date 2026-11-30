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
import { supabaseApiProvider } from './providers/supabase/index';
import { restApiProvider } from './providers/rest/index';

const env = typeof import.meta !== 'undefined' ? (import.meta as any).env : {};
export const usesSupabase = env?.VITE_API_PROVIDER === 'supabase';

/**
 * The main API object — use this throughout the app.
 * 
 * import { api } from '../services/apiProvider';
 */
export const api: ApiProvider = usesSupabase ? supabaseApiProvider : restApiProvider;

// Re-export types for convenience
export type { ApiProvider } from './providers/types';
