import React from 'react';
import { useAuthStore } from '../stores/authStore';
import { api } from '../services/apiProvider';
import { assistantAccessKey } from '../services/domain/smartAssistant';
import { SmartAssistantConfigWorkspace } from '../components/smartAssistant/SmartAssistantConfigWorkspace';

export function SmartAssistantConfigPage() {
    const { session, userProfile } = useAuthStore();
    const key = assistantAccessKey(userProfile, session?.user?.id ?? null, 'configure');
    if (!key) return <main className="p-6"><h1 className="text-xl font-semibold">Konfigurasi Smart Assistant</h1><p role="alert" className="mt-3 text-sm">Manager atau Admin aktif dengan izin use/configure dan scope yang terverifikasi diperlukan.</p></main>;
    return <SmartAssistantConfigWorkspace key={key} api={api.smartAssistant} />;
}
