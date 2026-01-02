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

// Quality Target for QAF calculation
export type TargetCategory = 'standard' | 'clinker_export';

export interface QualityTarget {
    id: string;
    parameter_id: string;
    min_value: number | null;
    max_value: number | null;
    target_category: TargetCategory;
    created_at?: string;
    updated_at?: string;
}

