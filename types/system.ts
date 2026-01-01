// System Settings
export type AppSetting = {
    key: string;
    value: string;
    description?: string;
    updated_at?: string;
};

export type TimeSettings = {
    timezone: string;
    day_changeover_time: string;
};

export type GoogleSettings = {
    folderId: string;
    email: string;
    connected: boolean;
};

export type ArchivingLog = {
    id: string;
    executed_at: string;
    status: 'success' | 'error';
    records_moved: number;
    records_deleted: number;
    message: string;
    duration_ms?: number;
};

export type ExportLog = {
    id: string;
    executed_at: string;
    status: 'success' | 'error';
    records_exported: number;
    spreadsheet_name: string;
    message: string;
};
