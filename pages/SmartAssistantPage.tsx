import React from 'react';
import { useAuthStore } from '../stores/authStore';
import { api } from '../services/apiProvider';
import { assistantAccessKey } from '../services/domain/smartAssistant';
import { SmartAssistantWorkspace } from '../components/smartAssistant/SmartAssistantWorkspace';

export function SmartAssistantPage() {
    const { session, userProfile } = useAuthStore();
    const accessKey = assistantAccessKey(userProfile, session?.user?.id ?? null);
    // Changing actor/status/permission version/scope remounts and aborts the old workspace.
    if (!accessKey) return <main className="p-6"><h1 className="text-xl font-semibold">Smart Assistant</h1><p role="alert" className="mt-3 text-sm">Akses hanya untuk Manager atau Admin aktif dengan grant dan scope yang terverifikasi.</p></main>;
    return <SmartAssistantWorkspace key={accessKey} api={api.smartAssistant} />;
}
