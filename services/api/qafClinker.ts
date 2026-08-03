import { supabase } from '../supabaseClient';
import {
    ClinkerSampleConfig,
    QAFClinkerBlockData,
    QAFClinkerDayRow,
    QAFClinkerStats
} from '../../types/qafClinker';

/**
 * QAF CLINKER REPORT SERVICE
 * Manages QAF (Quality Assurance Factor) calculations for Clinker samples
 * 
 * Requirements:
 * - Only samples with name containing "CL" from unit/sub-unit containing "kiln"
 * - All metrics are percentages (0-100%)
 */
export const qafClinkerService = {
    /**
     * Get all clinker sample definitions
     * Clinker samples must:
     * - Have name containing "CL"
     * - Be from a unit or sub-unit containing "kiln"
     */
    getClinkerSamples: async (): Promise<ClinkerSampleConfig[]> => {
        let samples: any[], subUnits: any[], units: any[];

        if (!supabase) {
            // REST mode
            const { restApiProvider } = await import('../providers/rest/index');
            samples = await restApiProvider.samples.getAll();
            samples = samples.filter((s: any) => s.is_active !== false); // fallback filter
            subUnits = await restApiProvider.subUnits.getAll();
            units = await restApiProvider.units.getAll();
        } else {
            // Supabase mode
            const { data: sData, error: sErr } = await supabase
                .from('sample_definitions')
                .select('id, name, category, sub_unit_id')
                .eq('is_active', true)
                .order('name');
            if (sErr) throw sErr;
            samples = sData || [];

            const { data: suData, error: suErr } = await supabase
                .from('sub_units').select('id, name, unit_id');
            if (suErr) throw suErr;
            subUnits = suData || [];

            const { data: uData, error: uErr } = await supabase
                .from('units').select('id, name');
            if (uErr) throw uErr;
            units = uData || [];
        }

        if (!samples || samples.length === 0) return [];

        // Create lookup maps
        const subUnitMap = new Map(subUnits?.map(su => [su.id, su]) || []);
        const unitMap = new Map(units?.map(u => [u.id, u]) || []);

        // Filter: name contains "CL" AND (unit or sub-unit contains "kiln")
        // AND exclude sample sub-types such as XRD, XRF, (D), showing only main clinker tables ("CL 4", "CL 5")
        const filteredSamples = samples.filter((sample: any) => {
            const rawName = sample.name?.trim() || '';
            const nameUpper = rawName.toUpperCase();

            const nameHasCL = /\bCL\b/i.test(rawName) || nameUpper.includes('CL');
            const isSubSample = /XRD|XRF|\(D\)|DAILY|COMPOSITE/i.test(rawName);
            const isMainClinker = nameHasCL && !isSubSample;

            const subUnit = subUnitMap.get(sample.sub_unit_id);
            const unit = subUnit ? unitMap.get(subUnit.unit_id) : null;

            const subUnitIsKiln = subUnit?.name?.toLowerCase().includes('kiln');
            const unitIsKiln = unit?.name?.toLowerCase().includes('kiln');

            return isMainClinker && (subUnitIsKiln || unitIsKiln);
        });

        return filteredSamples.map((sample: any) => ({
            sampleId: sample.id,
            sampleName: sample.name
        }));
    },

    /**
     * Get QAF Clinker data for specified samples in a given month
     * All values are percentages (0-100%)
     */
    getQAFClinkerData: async (
        samples: ClinkerSampleConfig[],
        year: number,
        month: number
    ): Promise<QAFClinkerBlockData[]> => {
        const results: QAFClinkerBlockData[] = [];

        // Calculate date range for the month
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0); // Last day of month
        endDate.setHours(23, 59, 59, 999);

        for (const sample of samples) {
            let records: any[] = [];
            let c3sTargetMin: number | null = null;
            let c3sTargetMax: number | null = null;
            let fcaoTargetMin: number | null = null;
            let fcaoTargetMax: number | null = null;

            if (!supabase) {
                // REST mode fallback
                const { restApiProvider } = await import('../providers/rest/index');
                try {
                    records = await restApiProvider.records.getRawByDateRange(sample.sampleId, startDate, endDate);

                    const params = await restApiProvider.parameters.getBySampleId(sample.sampleId);
                    const c3sParam = params.find((p: any) => p.name.toUpperCase() === 'C3S');
                    const fcaoParam = params.find((p: any) => p.name.toUpperCase() === 'FCAO' || p.name.toUpperCase() === 'FCAO');

                    const paramIds = [];
                    if (c3sParam) paramIds.push(c3sParam.id);
                    if (fcaoParam) paramIds.push(fcaoParam.id);

                    if (paramIds.length > 0) {
                        const targets = await restApiProvider.qualityTargets.getByParameterIdsAndCategory(paramIds, 'clinker_export');
                        for (const target of targets) {
                            if (c3sParam && target.parameter_id === c3sParam.id) {
                                c3sTargetMin = target.min_value ?? null;
                                c3sTargetMax = target.max_value ?? null;
                            }
                            if (fcaoParam && target.parameter_id === fcaoParam.id) {
                                fcaoTargetMin = target.min_value ?? null;
                                fcaoTargetMax = target.max_value ?? null;
                            }
                        }
                    }
                } catch (err) {
                    console.error('REST API error fetching clinker data:', err);
                    continue;
                }
            } else {
                // Supabase flow
                const { data: recs, error } = await supabase
                    .from('analysis_records')
                    .select('scheduled_time, values')
                    .eq('sample_definition_id', sample.sampleId)
                    .gte('scheduled_time', startDate.toISOString())
                    .lte('scheduled_time', endDate.toISOString())
                    .order('scheduled_time', { ascending: true });

                if (error) {
                    console.error('Error fetching clinker records:', error);
                    continue;
                }
                records = recs || [];

                const c3sParams = await supabase.from('parameters')
                    .select('id').eq('sample_definition_id', sample.sampleId).or('name.ilike.C3S,name.eq.C3S');
                const fcaoParams = await supabase.from('parameters')
                    .select('id').eq('sample_definition_id', sample.sampleId).or('name.ilike.FCaO,name.eq.FCAO');

                const c3sParamId = c3sParams.data?.[0]?.id;
                const fcaoParamId = fcaoParams.data?.[0]?.id;

                if (c3sParamId) {
                    const t = await supabase.from('quality_targets')
                        .select('min_value, max_value').eq('parameter_id', c3sParamId).eq('target_category', 'clinker_export').maybeSingle();
                    if (t.data) { c3sTargetMin = t.data.min_value; c3sTargetMax = t.data.max_value; }
                }
                if (fcaoParamId) {
                    const t = await supabase.from('quality_targets')
                        .select('min_value, max_value').eq('parameter_id', fcaoParamId).eq('target_category', 'clinker_export').maybeSingle();
                    if (t.data) { fcaoTargetMin = t.data.min_value; fcaoTargetMax = t.data.max_value; }
                }
            }

            // Initialize day data
            const dayData = new Map<number, QAFClinkerDayRow>();
            for (let day = 1; day <= 31; day++) {
                dayData.set(day, {
                    day,
                    sig: null,
                    export: null,
                    qisi: null,
                    c3sLt58: null,
                    c3sLt60: null,
                    fcaoGt15: null,
                    fcaoGt2: null,
                    avgC3S: null,
                    avgFCaO: null,
                    avgLSF: null,
                    qafC3S: null,
                    qafFCaO: null
                });
            }

            // Group records by day
            const recordsByDay = new Map<number, Array<{ c3s: number | null; fcao: number | null; lsf: number | null }>>();

            for (const record of records || []) {
                const recordDate = new Date(record.scheduled_time);
                const day = recordDate.getDate();

                if (!recordsByDay.has(day)) {
                    recordsByDay.set(day, []);
                }

                // Extract values (case-insensitive search)
                const values = record.values || {};
                const c3s = getNumericValue(values, ['C3S', 'c3s']);
                const fcao = getNumericValue(values, ['FCaO', 'FCAO', 'fcao', 'Fcao']);
                const lsf = getNumericValue(values, ['LSF', 'lsf']);

                recordsByDay.get(day)!.push({ c3s, fcao, lsf });
            }

            // Helper to check target compliance
            const isWithinTarget = (val: number | null, min: number | null, max: number | null): boolean => {
                if (val === null) return false;
                if (min !== null && val < min) return false;
                if (max !== null && val > max) return false;
                return true;
            };

            // Calculate QAF metrics and Statistics for each day
            for (const [day, dayRecords] of recordsByDay.entries()) {
                if (dayRecords.length === 0) continue;

                const dayRow = dayData.get(day)!;

                // Total data count for C3S & FCaO (both must be present)
                const totalC3sFcao = dayRecords.filter(r =>
                    r.c3s !== null && r.fcao !== null
                ).length;

                // Total data count for C3S only
                const totalC3s = dayRecords.filter(r => r.c3s !== null).length;

                // Total data count for FCaO only
                const totalFcao = dayRecords.filter(r => r.fcao !== null).length;

                // SIG: (count C3S >= 60 AND FCaO >= 0.5 AND FCaO <= 2) / total C3S&FCaO * 100%
                const sigCount = dayRecords.filter(r =>
                    r.c3s !== null && r.fcao !== null &&
                    r.c3s >= 60 && r.fcao >= 0.5 && r.fcao <= 2
                ).length;
                dayRow.sig = totalC3sFcao > 0
                    ? parseFloat(((sigCount / totalC3sFcao) * 100).toFixed(2))
                    : null;

                // Export: (count C3S >= 58 AND FCaO <= 1.5) / total C3S&FCaO * 100%
                const exportCount = dayRecords.filter(r =>
                    r.c3s !== null && r.fcao !== null &&
                    r.c3s >= 58 && r.fcao <= 1.5
                ).length;
                dayRow.export = totalC3sFcao > 0
                    ? parseFloat(((exportCount / totalC3sFcao) * 100).toFixed(2))
                    : null;

                // QISI: countifs(LSF 94.5-99.5 & FCaO 0.5-2.0) / countifs(LSF > 0 & FCaO > 0) * 100%
                const qisiNumerator = dayRecords.filter(r =>
                    r.lsf !== null && r.fcao !== null &&
                    r.lsf >= 94.5 && r.lsf <= 99.5 &&
                    r.fcao > 0.5 && r.fcao < 2.0
                ).length;

                const qisiDenominator = dayRecords.filter(r =>
                    r.lsf !== null && r.fcao !== null &&
                    r.lsf > 0 && r.fcao > 0
                ).length;

                dayRow.qisi = qisiDenominator > 0
                    ? parseFloat(((qisiNumerator / qisiDenominator) * 100).toFixed(2))
                    : null;

                // C3S < 58: (count C3S < 58) / total C3S * 100%
                const c3sLt58Count = dayRecords.filter(r =>
                    r.c3s !== null && r.c3s < 58
                ).length;
                dayRow.c3sLt58 = totalC3s > 0
                    ? parseFloat(((c3sLt58Count / totalC3s) * 100).toFixed(2))
                    : null;

                // C3S < 60: (count C3S < 60) / total C3S * 100%
                const c3sLt60Count = dayRecords.filter(r =>
                    r.c3s !== null && r.c3s < 60
                ).length;
                dayRow.c3sLt60 = totalC3s > 0
                    ? parseFloat(((c3sLt60Count / totalC3s) * 100).toFixed(2))
                    : null;

                // FCaO > 1.5: (count FCaO > 1.5) / total FCaO * 100%
                const fcaoGt15Count = dayRecords.filter(r =>
                    r.fcao !== null && r.fcao > 1.5
                ).length;
                dayRow.fcaoGt15 = totalFcao > 0
                    ? parseFloat(((fcaoGt15Count / totalFcao) * 100).toFixed(2))
                    : null;

                // FCaO > 2: (count FCaO > 2) / total FCaO * 100%
                const fcaoGt2Count = dayRecords.filter(r =>
                    r.fcao !== null && r.fcao > 2
                ).length;
                dayRow.fcaoGt2 = totalFcao > 0
                    ? parseFloat(((fcaoGt2Count / totalFcao) * 100).toFixed(2))
                    : null;

                // --- Daily Averages for Scatter Plots ---

                // Average C3S
                const validC3S = dayRecords.map(r => r.c3s).filter((v): v is number => v !== null);
                dayRow.avgC3S = validC3S.length > 0
                    ? parseFloat((validC3S.reduce((a, b) => a + b, 0) / validC3S.length).toFixed(2))
                    : null;

                // Average FCaO
                const validFCaO = dayRecords.map(r => r.fcao).filter((v): v is number => v !== null);
                dayRow.avgFCaO = validFCaO.length > 0
                    ? parseFloat((validFCaO.reduce((a, b) => a + b, 0) / validFCaO.length).toFixed(2))
                    : null;

                // Average LSF
                const validLSF = dayRecords.map(r => r.lsf).filter((v): v is number => v !== null);
                dayRow.avgLSF = validLSF.length > 0
                    ? parseFloat((validLSF.reduce((a, b) => a + b, 0) / validLSF.length).toFixed(2))
                    : null;

                // --- NEW: Calculate QAF Percentages based on Targets ---

                // QAF C3S: % of values within clinker_export target
                if (totalC3s > 0 && (c3sTargetMin !== null || c3sTargetMax !== null)) {
                    const inSpecCount = dayRecords.filter(r => isWithinTarget(r.c3s, c3sTargetMin, c3sTargetMax)).length;
                    dayRow.qafC3S = parseFloat(((inSpecCount / totalC3s) * 100).toFixed(2));
                } else {
                    // If no target, default to null or 0? 
                    // User request implies these are "QAF" scores, checking compliance. 
                    // If no target is set, compliance is undefined. 
                    dayRow.qafC3S = null;
                }

                // QAF FCaO: % of values within clinker_export target
                if (totalFcao > 0 && (fcaoTargetMin !== null || fcaoTargetMax !== null)) {
                    const inSpecCount = dayRecords.filter(r => isWithinTarget(r.fcao, fcaoTargetMin, fcaoTargetMax)).length;
                    dayRow.qafFCaO = parseFloat(((inSpecCount / totalFcao) * 100).toFixed(2));
                } else {
                    dayRow.qafFCaO = null;
                }
            }

            // Calculate statistics
            const daysWithData = Array.from(dayData.values()).filter(d =>
                d.sig !== null || d.export !== null || d.qisi !== null || d.qafC3S !== null || d.qafFCaO !== null
            );

            const statistics = calculateStatistics(daysWithData);

            results.push({
                sampleId: sample.sampleId,
                sampleName: sample.sampleName,
                days: Array.from(dayData.values()),
                statistics
            });
        }

        return results;
    }
};

/**
 * Helper: Get numeric value from record values object (case-insensitive)
 */
function getNumericValue(values: Record<string, any>, keys: string[]): number | null {
    for (const key of keys) {
        if (values[key] !== undefined && values[key] !== null) {
            const val = parseFloat(values[key]);
            if (!isNaN(val)) return val;
        }
    }

    // Try case-insensitive match
    const lowerKeys = keys.map(k => k.toLowerCase());
    for (const [key, value] of Object.entries(values)) {
        if (lowerKeys.includes(key.toLowerCase())) {
            const val = parseFloat(value);
            if (!isNaN(val)) return val;
        }
    }

    return null;
}

/**
 * Helper: Calculate average and standard deviation for QAF metrics
 */
function calculateStatistics(days: QAFClinkerDayRow[]): {
    average: QAFClinkerStats;
    stdDev: QAFClinkerStats;
} {
    const keys: (keyof QAFClinkerStats)[] = [
        'sig', 'export', 'qisi', 'c3sLt58', 'c3sLt60', 'fcaoGt15', 'fcaoGt2',
        'avgC3S', 'avgFCaO', 'avgLSF', 'qafC3S', 'qafFCaO'
    ];

    const average: QAFClinkerStats = {
        sig: null, export: null, qisi: null,
        c3sLt58: null, c3sLt60: null, fcaoGt15: null, fcaoGt2: null,
        avgC3S: null, avgFCaO: null, avgLSF: null, qafC3S: null, qafFCaO: null
    };

    const stdDev: QAFClinkerStats = {
        sig: null, export: null, qisi: null,
        c3sLt58: null, c3sLt60: null, fcaoGt15: null, fcaoGt2: null,
        avgC3S: null, avgFCaO: null, avgLSF: null, qafC3S: null, qafFCaO: null
    };

    for (const key of keys) {
        const values = days
            .map(d => d[key])
            .filter((v): v is number => v !== null && !isNaN(v));

        if (values.length > 0) {
            // Average
            const sum = values.reduce((a, b) => a + b, 0);
            const avg = sum / values.length;
            average[key] = parseFloat(avg.toFixed(2));

            // Standard Deviation
            const squareDiffs = values.map(v => Math.pow(v - avg, 2));
            const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / values.length;
            stdDev[key] = parseFloat(Math.sqrt(avgSquareDiff).toFixed(2));
        }
    }

    return { average, stdDev };
}
