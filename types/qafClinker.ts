/**
 * QAF Clinker Report Types
 * Types for Quality Assurance Factor reporting for Clinker samples
 */

// Configuration for clinker sample tracking
export interface ClinkerSampleConfig {
    sampleId: string;
    sampleName: string;  // Main clinker samples only (e.g., "CL 4", "CL 5")
}

// Daily QAF row data
export interface QAFClinkerDayRow {
    day: number;           // 1-31
    sig: number | null;    // SIG: C3S >=60 & FCaO >=0.5 & FCaO <=2
    export: number | null; // Export: C3S >=58 & FCaO <=1.5
    qisi: number | null;   // QISI ratio calculation
    c3sLt58: number | null;   // Count C3S < 58
    c3sLt60: number | null;   // Count C3S < 60
    fcaoGt15: number | null;  // Count FCaO > 1.5
    fcaoGt2: number | null;   // Count FCaO > 2
    avgC3S: number | null;    // Average of raw C3S values
    avgFCaO: number | null;   // Average of raw FCaO values
    avgLSF: number | null;    // Average of raw LSF values
    qafC3S: number | null;    // % of C3S within target
    qafFCaO: number | null;   // % of FCaO within target
}

// Statistics row (same structure without day)
export interface QAFClinkerStats {
    sig: number | null;
    export: number | null;
    qisi: number | null;
    c3sLt58: number | null;
    c3sLt60: number | null;
    fcaoGt15: number | null;
    fcaoGt2: number | null;
    avgC3S: number | null;
    avgFCaO: number | null;
    avgLSF: number | null;
    qafC3S: number | null;
    qafFCaO: number | null;
}

// Block data for one clinker sample
export interface QAFClinkerBlockData {
    sampleId: string;
    sampleName: string;
    days: QAFClinkerDayRow[];
    statistics: {
        average: QAFClinkerStats;
        stdDev: QAFClinkerStats;
    };
}

// Column definition for the table
export interface QAFClinkerColumn {
    key: keyof Omit<QAFClinkerDayRow, 'day'>;
    label: string;
    shortLabel: string;
}

// All columns configuration
export const QAF_CLINKER_COLUMNS: QAFClinkerColumn[] = [
    { key: 'sig', label: 'SIG', shortLabel: 'SIG' },
    { key: 'export', label: 'Export', shortLabel: 'Export' },
    { key: 'qisi', label: 'QISI', shortLabel: 'QISI' },
    { key: 'c3sLt58', label: 'C3S <58', shortLabel: 'C3S<58' },
    { key: 'fcaoGt15', label: 'FCaO >1.5', shortLabel: 'FCaO>1.5' },
    { key: 'c3sLt60', label: 'C3S <60', shortLabel: 'C3S<60' },
    { key: 'fcaoGt2', label: 'FCaO >2', shortLabel: 'FCaO>2' }
];
