import { createAssistantHttpClient } from '../../shared/smartAssistant/httpClient.ts';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../constants';
import { supabase } from '../supabaseClient';
export const smartAssistantService = createAssistantHttpClient({ baseUrl: SUPABASE_URL + '/functions/v1/smart-assistant',
    token: async () => { const { data, error } = await supabase.auth.getSession(); return error ? null : data.session?.access_token ?? null; },
    fetch: (input, init) => fetch(input, { ...init, headers: { ...init?.headers, apikey: SUPABASE_ANON_KEY } }), });
