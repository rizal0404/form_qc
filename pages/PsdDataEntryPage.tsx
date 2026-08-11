import React from 'react';
import { Loader2 } from 'lucide-react';
import { PsdDataEntry } from '../components/dashboard/PsdDataEntry';
import { useToast } from '../components/Toast';
import { useQueryMetadata } from '../hooks/useQueryMetadata';
import { api } from '../services/apiProvider';
import { usePermissions } from '../services/permissions';
import { useAuthStore } from '../stores/authStore';

export const PsdDataEntryPage: React.FC = () => {
    const metadata = useQueryMetadata();
    const userProfile = useAuthStore(state => state.userProfile);
    const permissions = usePermissions(userProfile);
    const { showToast } = useToast();

    if (!permissions.hasAnyRole(['admin', 'manager'])) {
        return (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300">
                PSD Data Entry hanya tersedia untuk admin dan manager.
            </div>
        );
    }

    if (metadata.isLoading) {
        return (
            <div role="status" className="flex min-h-[320px] items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 size={18} className="animate-spin" /> Memuat metadata PSD…
            </div>
        );
    }

    if (metadata.isError) {
        return (
            <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                Metadata plant dan sample gagal dimuat. Muat ulang halaman sebelum entry PSD.
            </div>
        );
    }

    return (
        <PsdDataEntry
            plants={metadata.plants}
            units={metadata.units}
            subUnits={metadata.subUnits}
            samples={metadata.samples}
            canAccessPlant={plantId => permissions.canAccessScope('plants', plantId)}
            dryRunImport={input => api.psdCementAnalysis.dryRunImport(input)}
            commitImport={input => api.psdCementAnalysis.commitImport(input)}
            showMessage={(type, message) => showToast(type, message)}
        />
    );
};
