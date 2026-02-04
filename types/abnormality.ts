/**
 * Abnormality Types
 * Types for abnormality tracking, categorization, and visualization
 */

// Kategori abnormalitas
export interface AbnormalityCategory {
    id: string;
    name: string;
    code: string;
    description?: string;
    color?: string;
    display_order: number;
    is_active: boolean;
}

// Data abnormalitas dari analysis_abnormalities (structured) atau notes (legacy)
export interface NoteAbnormality {
    recordId: string;
    sampleName: string;
    subUnitName: string;
    unitName: string;
    scheduledTime: string;
    notes?: string;              // Legacy notes field (optional)
    abnormalDesc?: string;       // Deskripsi dari abnormality_records
    category?: string;           // Kategori yang di-assign (e.g., 'NOTES')
    kategori?: string;           // Kategori dari abnormality_records
    abnormalityRecordId?: string; // ID of the abnormality_record
}

// Data start-stop (dari gap detection seperti di TrendsView)
export interface StartStopData {
    entityType: 'unit' | 'sub_unit' | 'sample';
    entityId: string;
    entityName: string;
    stopCount: number;           // Frekuensi stop
    startCount: number;          // Frekuensi start
    totalStopDurationHours: number; // Total durasi stop (jam)
    avgStopDurationHours: number; // Rata-rata durasi per stop
    stops: StopEvent[];          // Detail event
}

export interface StopEvent {
    startTime: string;           // Waktu mulai stop
    endTime: string;             // Waktu selesai stop (start lagi)
    durationHours: number;       // Durasi dalam jam
    durationText: string;        // Format display (e.g., "4h 30m")
}

// Validasi sampel kontrol (outlier)
export interface ControlSampleValidation {
    controlSampleTypeId: string;
    controlSampleName: string;
    parameterCode: string;
    parameterName: string;
    totalRecords: number;
    outlierCount: number;
    outlierPercent: number;
    warningCount: number;        // Nilai dalam warning zone (2-3 sigma)
    averageDeviation: number;    // Rata-rata selisih absolut dari true value
    records: ControlSampleOutlierRecord[];
}

export interface ControlSampleOutlierRecord {
    recordId: string;
    analysisDate: string;
    parameterCode: string;
    value: number;
    trueValue: number;
    deviation: number;           // Selisih dari true value
    isOutlier: boolean;
    isWarning: boolean;
}

// Konfigurasi spider chart per entity
export interface SpiderChartConfig {
    id: string;
    entityType: 'unit' | 'sub_unit' | 'sample';
    entityId: string;
    parameterCode: string;       // START_STOP_PCT, START_STOP_FREQ, OUTLIER_PCT, QAF, STDDEV
    parameterName: string;
    weight: number;
    targetValue?: number;
    displayOrder: number;
    isActive: boolean;
    qualityParameters?: string[]; // Parameter codes for QAF/STDDEV calculation (e.g., ['LSF', 'SM', 'AM'])
    targetPerDay?: number;       // For START_STOP: max hours/frequency per day
    minQaf?: number;             // For QAF: minimum acceptable QAF percentage (e.g., 90)
    maxStddev?: number;          // For STDDEV: maximum acceptable standard deviation
}

// Data untuk Pareto chart
export interface ParetoDataPoint {
    category: string;
    categoryCode: string;
    count: number;
    percentage: number;          // Persentase dari total
    cumulativePercentage: number;
    color: string;
}

// Data untuk Spider/Radar chart
export interface SpiderChartDataPoint {
    axis: string;                // Label axis (parameterName)
    value: number;               // Nilai aktual (scaled/normalized jika perlu, atau raw)
    normalizedValue: number;     // Nilai 0-100 untuk plotting
    displayValue: string;        // Nilai untuk tooltip (e.g., "5.2%")
    target?: number;             // Target value (jika ada)
}

export interface SpiderChartData {
    entityName: string;
    entityId: string;
    dataPoints: SpiderChartDataPoint[];
}

// Filter untuk halaman
export interface AbnormalityFilter {
    plantId?: string;
    unitId?: string;
    subUnitId?: string;
    sampleId?: string;
    dateFrom: string;
    dateTo: string;
    categoryCode?: string;
}

// Abnormality record from database (hierarchical structure)
export interface AbnormalityRecord {
    id: string;
    sample_category: string;  // 'Rawmeal' | 'Clinker' | 'Cement' | 'All'
    kategori: string;
    abnormal_desc: string;
    is_active: boolean;
    display_order: number;
    created_at?: string;
    updated_at?: string;
}

// Link between analysis_records and abnormality_records
export interface AnalysisAbnormality {
    id: string;
    analysis_record_id: string;
    abnormality_record_id: string;
    abnormality?: AbnormalityRecord;  // Joined data
    notes?: string;
    created_at?: string;
}

// For cascading dropdown selections
export interface AbnormalitySelection {
    kategori: string;
    abnormal_desc: string;
    abnormality_id: string;
}

// Executive Report Abnormality Summary
export interface AbnormalitySummary {
    period: 'daily' | 'weekly' | 'monthly';
    dateFrom: string;
    dateTo: string;
    totalCount: number;
    byKategori: { kategori: string; count: number; percentage: number }[];
    bySample: { sampleName: string; count: number }[];
    topAbnormalities: {
        abnormal_desc: string;
        kategori: string;
        count: number;
    }[];
}
