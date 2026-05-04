import { supabase } from '../supabaseClient';

/**
 * LAB COMPARISON SERVICE
 * 
 * Compares QA (lab_results from Unit QA) vs QC (analysis_records from lab)
 * Join key: lab_results.unit = sample_definitions.name
 */

export interface LabResult {
    id: number;
    date: string;
    day: number | null;
    unit: string;
    parameter_uji: string;
    value: number | null;
    source_file?: string;
    imported_at?: string;
    batch_id?: string;
}

export interface ComparisonRow {
    date: string;
    parameter: string;
    qaValue: number | null;     // From lab_results (QA)
    qcValue: number | null;     // From analysis_records (QC) - daily average
    difference: number | null;
    percentDiff: number | null;
}

export interface ComparisonData {
    sampleName: string;
    sampleId: string;
    dateRange: { start: string; end: string };
    rows: ComparisonRow[];
    parameters: string[];
    parameterMetadata?: Record<string, { unit: string; group: string }>;
}

export const labComparisonService = {
    /**
     * Fetch lab_results for a given unit and date range
     */
    fetchLabResults: async (unit: string, startDate: string, endDate: string): Promise<LabResult[]> => {
        const { data, error } = await supabase
            .from('lab_results')
            .select('*')
            .eq('unit', unit)
            .gte('date', startDate)
            .lte('date', endDate)
            .order('date', { ascending: true });

        if (error) throw error;
        return data as LabResult[];
    },

    /**
     * Fetch analysis_records for a sample and aggregate to daily averages.
     * 
     * Uses Asia/Makassar (WITA, UTC+8) timezone for date boundaries and grouping,
     * matching the behavior of the statistics calculation in Report.tsx.
     * Each production day runs from 00:00 to 23:59 WITA.
     */
    fetchDailyAverages: async (
        sampleDefinitionId: string,
        startDate: string,
        endDate: string
    ): Promise<{ date: string; paramCode: string; avgValue: number }[]> => {
        // WITA offset is UTC+8 = 480 minutes
        const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

        // Build query boundaries in UTC, representing 00:00 WITA on startDate
        // and 23:59:59.999 WITA on endDate
        const startDateTime = new Date(`${startDate}T00:00:00+08:00`);
        const endDateTime = new Date(`${endDate}T23:59:59.999+08:00`);

        const { data: records, error } = await supabase
            .from('analysis_records')
            .select('scheduled_time, values')
            .eq('sample_definition_id', sampleDefinitionId)
            .gte('scheduled_time', startDateTime.toISOString())
            .lte('scheduled_time', endDateTime.toISOString())
            .not('values', 'is', null);

        if (error) throw error;
        if (!records || records.length === 0) return [];

        // Group by date (in Asia/Makassar timezone) and parameter, calculate averages
        const grouped: Record<string, Record<string, number[]>> = {};

        for (const record of records) {
            // Convert scheduled_time to WITA to extract the correct local date
            const utcMs = new Date(record.scheduled_time).getTime();
            const witaDate = new Date(utcMs + WITA_OFFSET_MS);
            const dateKey = witaDate.toISOString().slice(0, 10); // YYYY-MM-DD in WITA

            if (!grouped[dateKey]) grouped[dateKey] = {};

            const values = record.values as Record<string, number | null>;
            for (const [paramCode, value] of Object.entries(values)) {
                if (value !== null && !isNaN(value)) {
                    if (!grouped[dateKey][paramCode]) grouped[dateKey][paramCode] = [];
                    grouped[dateKey][paramCode].push(value);
                }
            }
        }

        // Calculate averages
        const result: { date: string; paramCode: string; avgValue: number }[] = [];
        for (const [date, params] of Object.entries(grouped)) {
            for (const [paramCode, values] of Object.entries(params)) {
                const avg = values.reduce((a, b) => a + b, 0) / values.length;
                result.push({ date, paramCode, avgValue: avg });
            }
        }

        return result;
    },

    /**
     * Fetch parameters for a sample definition
     */
    fetchParameters: async (sampleDefinitionId: string): Promise<{ id: string; name: string; code: string; unit?: string; category?: string }[]> => {
        const { data, error } = await supabase
            .from('parameters')
            .select('id, name, code, unit, category')
            .eq('sample_definition_id', sampleDefinitionId)
            .order('order_index', { ascending: true });

        if (error) throw error;
        return data || [];
    },

    /**
     * Find sample definitions that have matching data in lab_results
     */
    findMatchingSamples: async (): Promise<{ id: string; name: string; unit: string }[]> => {
        // Get distinct units from lab_results
        const { data: labUnits, error: labError } = await supabase
            .from('lab_results')
            .select('unit')
            .limit(1000);

        if (labError) throw labError;

        const uniqueUnits = [...new Set(labUnits?.map(l => l.unit) || [])];

        if (uniqueUnits.length === 0) return [];

        // Find sample_definitions with matching names
        const { data: samples, error: sampleError } = await supabase
            .from('sample_definitions')
            .select('id, name')
            .in('name', uniqueUnits);

        if (sampleError) throw sampleError;

        return (samples || []).map(s => ({
            id: s.id,
            name: s.name,
            unit: s.name // unit in lab_results = name in sample_definitions
        }));
    },

    /**
     * Build complete comparison data for a sample
     */
    buildComparison: async (
        sampleId: string,
        sampleName: string,
        startDate: string,
        endDate: string
    ): Promise<ComparisonData & { parameterMetadata: Record<string, { unit: string; group: string }> }> => {
        // Fetch data in parallel
        const [labResults, dailyAverages, parameters] = await Promise.all([
            labComparisonService.fetchLabResults(sampleName, startDate, endDate),
            labComparisonService.fetchDailyAverages(sampleId, startDate, endDate),
            labComparisonService.fetchParameters(sampleId)
        ]);

        // Build parameter name mapping (parameter_uji -> code)
        // First try exact match, then try fuzzy matching
        const paramNameToCode: Record<string, string> = {};
        const paramCodeToName: Record<string, string> = {};
        const parameterMetadata: Record<string, { unit: string; group: string }> = {};

        // Helper to map category to group
        const mapCategoryToGroup = (cat?: string): string => {
            if (!cat) return 'Other';
            const lower = cat.toLowerCase();
            if (lower === 'xrf' || lower === 'wetanalysis' || lower === 'kimia' || lower === 'calculated') return 'Kimia';
            if (lower === 'physics' || lower === 'fisik' || lower === 'manual' || lower === 'visual') return 'Fisik';
            return cat;
        };

        for (const param of parameters) {
            paramNameToCode[param.name.toLowerCase()] = param.code;
            paramCodeToName[param.code] = param.name;
            // Store metadata
            parameterMetadata[param.name] = {
                unit: param.unit || '',
                group: mapCategoryToGroup(param.category)
            };
        }

        // Index QA data by date+param
        const qaIndex: Record<string, number | null> = {};
        for (const lr of labResults) {
            const key = `${lr.date}|${lr.parameter_uji.toLowerCase()}`;
            qaIndex[key] = lr.value;
        }

        // Index QC data by date+param
        const qcIndex: Record<string, number> = {};
        for (const da of dailyAverages) {
            const key = `${da.date}|${da.paramCode}`;
            qcIndex[key] = da.avgValue;
        }

        // Collect all unique dates and parameters
        const allDates = new Set<string>();
        const allParams = new Set<string>();

        labResults.forEach(lr => {
            allDates.add(lr.date);
            allParams.add(lr.parameter_uji);
        });
        dailyAverages.forEach(da => {
            allDates.add(da.date);
            // Map code back to name if possible
            const name = paramCodeToName[da.paramCode] || da.paramCode;
            allParams.add(name);
        });

        const sortedDates = [...allDates].sort();
        const sortedParams = [...allParams].sort();

        // Build comparison rows
        const rows: ComparisonRow[] = [];
        for (const date of sortedDates) {
            for (const param of sortedParams) {
                const paramLower = param.toLowerCase();
                const paramCode = paramNameToCode[paramLower] || param;

                const qaKey = `${date}|${paramLower}`;
                const qcKey = `${date}|${paramCode}`;

                const qaValue = qaIndex[qaKey] ?? null;
                const qcValue = qcIndex[qcKey] ?? null;

                let difference: number | null = null;
                let percentDiff: number | null = null;

                if (qaValue !== null && qcValue !== null) {
                    difference = qcValue - qaValue;
                    if (qaValue !== 0) {
                        percentDiff = (difference / Math.abs(qaValue)) * 100;
                    }
                }

                rows.push({
                    date,
                    parameter: param,
                    qaValue,
                    qcValue: qcValue !== undefined ? qcValue : null,
                    difference,
                    percentDiff
                });
            }
        }

        return {
            sampleName,
            sampleId,
            dateRange: { start: startDate, end: endDate },
            rows,
            parameters: sortedParams,
            parameterMetadata
        };
    }
};
