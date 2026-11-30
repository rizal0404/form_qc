import { createAssistantHttpClient } from '../../../shared/smartAssistant/httpClient.ts';
import { tokenManager } from './httpClient';
const base = (import.meta as unknown as {
    env?: {
        VITE_API_BASE_URL?: string;
    };
}).env?.VITE_API_BASE_URL || 'http://localhost:3001/api';
export const restSmartAssistant = createAssistantHttpClient({ baseUrl: base + '/smart-assistant', token: async () => tokenManager.getToken(), fetch: (input, init) => fetch(input, init) });
