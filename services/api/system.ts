import { supabase } from '../supabaseClient';
import { ArchivingLog, ExportLog, GoogleSettings, TimeSettings } from '../../types';

// Default retention days fallback
const DEFAULT_RETENTION_DAYS = 30;

/**
 * SYSTEM SERVICE (SETTINGS & ARCHIVING)
 * Manages app settings, time configuration, archiving, and Google integration
 */
export const systemService = {
    // --- Retention Settings ---
    getRetentionDays: async () => {
        const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
        if (error) return DEFAULT_RETENTION_DAYS;
        return data ? parseInt(data.value) : DEFAULT_RETENTION_DAYS;
    },
    updateRetentionDays: async (days: number) => {
        const { error } = await supabase.from('app_settings').upsert({
            key: 'retention_days',
            value: days.toString(),
            description: 'Days to keep data in Hot Storage before archiving'
        });
        if (error) throw error;
    },

    // --- Time Settings ---
    getTimeSettings: async (): Promise<TimeSettings> => {
        const { data, error } = await supabase.from('app_settings').select('key, value').in('key', ['timezone', 'day_changeover_time']);
        if (error) throw error;
        const settings = data.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);
        return {
            timezone: settings['timezone'] || 'UTC',
            day_changeover_time: settings['day_changeover_time'] || '00:00',
        };
    },
    updateTimeSettings: async (settings: TimeSettings) => {
        const updates = [
            { key: 'timezone', value: settings.timezone },
            { key: 'day_changeover_time', value: settings.day_changeover_time },
        ];
        const { error } = await supabase.from('app_settings').upsert(updates);
        if (error) throw error;
    },

    // --- Backup Sync (formerly Archiving) ---
    getBackupSyncLogs: async () => {
        const { data, error } = await supabase.from('backup_sync_logs').select('*').order('executed_at', { ascending: false }).limit(5);
        if (error) {
            // Fallback to old table name if migration hasn't run yet
            const { data: fallbackData, error: fallbackError } = await supabase.from('archiving_logs').select('*').order('executed_at', { ascending: false }).limit(5);
            if (fallbackError) throw fallbackError;
            return fallbackData as ArchivingLog[];
        }
        return data as ArchivingLog[];
    },
    getExportLogs: async (): Promise<ExportLog[]> => {
        const { data, error } = await supabase.from('export_logs').select('*').order('executed_at', { ascending: false }).limit(5);
        if (error) throw error;
        return data as ExportLog[];
    },
    getLastBackupSync: async (): Promise<string | null> => {
        const { data } = await supabase.from('app_settings').select('value').eq('key', 'last_backup_sync').maybeSingle();
        return data?.value || null;
    },
    runManualBackupSync: async () => {
        const { data, error } = await supabase.functions.invoke('replicator', {
            body: { manual: true }
        });
        if (error) throw error;
        return data;
    },
    // Legacy alias for compatibility
    getArchivingLogs: async () => {
        return systemService.getBackupSyncLogs();
    },
    runManualArchiver: async () => {
        return systemService.runManualBackupSync();
    },

    // --- Data Cleanup (Manual deletion) ---
    getRecordsToDeleteCount: async (beforeDate: Date, sampleId?: string): Promise<{ count: number; oldestDate: string | null }> => {
        let query = supabase
            .from('analysis_records')
            .select('*', { count: 'exact', head: true })
            .lt('scheduled_time', beforeDate.toISOString());

        if (sampleId) {
            query = query.eq('sample_definition_id', sampleId);
        }

        const { count, error } = await query;
        if (error) throw error;

        // Get oldest record date for preview
        let oldestQuery = supabase
            .from('analysis_records')
            .select('scheduled_time')
            .lt('scheduled_time', beforeDate.toISOString())
            .order('scheduled_time', { ascending: true })
            .limit(1);

        if (sampleId) {
            oldestQuery = oldestQuery.eq('sample_definition_id', sampleId);
        }

        const { data: oldestData } = await oldestQuery;

        return {
            count: count || 0,
            oldestDate: oldestData?.[0]?.scheduled_time || null
        };
    },
    deleteOldRecords: async (beforeDate: Date, sampleId?: string) => {
        const { data, error } = await supabase.rpc('delete_old_records', {
            p_before_date: beforeDate.toISOString(),
            p_sample_id: sampleId || null
        });
        if (error) throw error;
        return data;
    },


    // --- Google Integration ---
    getGoogleSettings: async (): Promise<GoogleSettings> => {
        const { data, error } = await supabase.from('app_settings').select('key, value').in('key', ['google_drive_folder_id', 'google_refresh_token', 'google_auth_email']);
        if (error) throw error;

        const settings = data.reduce((acc, { key, value }) => ({ ...acc, [key]: value }), {} as any);

        return {
            folderId: settings['google_drive_folder_id'] || '',
            email: settings['google_auth_email'] || '',
            connected: !!settings['google_refresh_token'],
        };
    },
    updateGoogleFolderId: async (folderId: string) => {
        const { error } = await supabase.from('app_settings').upsert({
            key: 'google_drive_folder_id',
            value: folderId,
            description: 'The ID of the Google Drive folder for monthly reports.'
        });
        if (error) throw error;
    },
    saveGoogleToken: async (refreshToken: string, session: any) => {
        // IMPORTANT: Session must be passed from caller to avoid calling getSession()
        // which can trigger auth recovery/refresh and cause event loops
        if (!session?.access_token) {
            throw new Error('Valid session with access_token is required');
        }

        const { error } = await supabase.functions.invoke('set-google-token', {
            body: {
                refreshToken,
                accessToken: session.access_token,
                email: session.user?.email
            }
        });
        if (error) throw error;
    },
    disconnectGoogleAccount: async () => {
        const { error } = await supabase.from('app_settings').delete().in('key', ['google_refresh_token', 'google_auth_email']);
        if (error) throw error;
    },

    // --- Daily Report Export ---
    exportDailyReport: async (options?: {
        forDate?: string;
        plantIds?: string[];
        includeToday?: boolean;
    }) => {
        const { data, error } = await supabase.functions.invoke('export-daily-report', {
            body: options || {}
        });
        if (error) throw error;
        return data;
    },

    // --- Data Entry Control ---
    getDataEntryStatus: async (): Promise<boolean> => {
        const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'data_entry_active').maybeSingle();
        if (error) return true; // Default to active if error
        // Default to 'true' if not set
        return data ? data.value === 'true' : true;
    },
    updateDataEntryStatus: async (isActive: boolean) => {
        const { error } = await supabase.from('app_settings').upsert({
            key: 'data_entry_active',
            value: isActive.toString(),
            description: 'Global switch to enable/disable data entry in Spreadsheet View'
        });
        if (error) throw error;
    }
};
