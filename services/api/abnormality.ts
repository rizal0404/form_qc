import { supabase } from '../supabaseClient';
import {
    AbnormalityCategory,
    NoteAbnormality,
    StartStopData,
    StopEvent,
    ControlSampleValidation,
    ControlSampleOutlierRecord,
    SpiderChartConfig,
    SpiderChartData,
    ParetoDataPoint,
    AbnormalityFilter,
    AbnormalityRecord,
    AnalysisAbnormality,
    AbnormalitySummary
} from '../../types/abnormality';
import { qafClinkerService } from './qafClinker';

export const abnormalityService = {
    /**
     * Get abnormality categories
     */
    getCategories: async (): Promise<AbnormalityCategory[]> => {
        const { data, error } = await supabase
            .from('abnormality_categories')
            .select('*')
            .eq('is_active', true)
            .order('display_order');

        if (error) throw error;
        return data || [];
    },

    /**
     * Get abnormalities from analysis_abnormalities junction table
     * Returns structured abnormality data with kategori and abnormal_desc
     */
    getNotesAbnormalities: async (filter: AbnormalityFilter): Promise<NoteAbnormality[]> => {
        // Query analysis_abnormalities with joins to get full data
        let query = supabase
            .from('analysis_abnormalities')
            .select(`
                id,
                analysis_record_id,
                abnormality_record_id,
                notes,
                analysis_record:analysis_records (
                    id,
                    scheduled_time,
                    notes,
                    sample_definition:sample_definitions (
                        id,
                        name,
                        sub_unit:sub_units (
                            id,
                            name,
                            unit:units (
                                id,
                                name,
                                plant_id
                            )
                        )
                    )
                ),
                abnormality:abnormality_records (
                    id,
                    kategori,
                    abnormal_desc
                )
            `)
            .order('created_at', { ascending: false });

        const { data, error } = await query;
        if (error) throw error;

        // Map to NoteAbnormality format and filter by date/hierarchy
        let results = (data || [])
            .filter((r: any) => {
                const scheduledTime = r.analysis_record?.scheduled_time;
                if (!scheduledTime) return false;
                // Filter by date range
                return scheduledTime >= filter.dateFrom && scheduledTime <= filter.dateTo;
            })
            .map((r: any) => ({
                recordId: r.analysis_record?.id || r.analysis_record_id,
                sampleName: r.analysis_record?.sample_definition?.name || 'Unknown',
                subUnitName: r.analysis_record?.sample_definition?.sub_unit?.name || 'Unknown',
                unitName: r.analysis_record?.sample_definition?.sub_unit?.unit?.name || 'Unknown',
                plantId: r.analysis_record?.sample_definition?.sub_unit?.unit?.plant_id,
                unitId: r.analysis_record?.sample_definition?.sub_unit?.unit?.id,
                subUnitId: r.analysis_record?.sample_definition?.sub_unit?.id,
                sampleId: r.analysis_record?.sample_definition?.id,
                scheduledTime: r.analysis_record?.scheduled_time,
                notes: r.notes || r.analysis_record?.notes, // Junction notes or record notes
                abnormalDesc: r.abnormality?.abnormal_desc || '',
                kategori: r.abnormality?.kategori || '',
                abnormalityRecordId: r.abnormality?.id,
                category: 'ABNORMALITY'
            }));

        // Filter by hierarchy
        if (filter.sampleId) results = results.filter(r => r.sampleId === filter.sampleId);
        else if (filter.subUnitId) results = results.filter(r => r.subUnitId === filter.subUnitId);
        else if (filter.unitId) results = results.filter(r => r.unitId === filter.unitId);

        // Sort by scheduled time descending
        results.sort((a, b) => new Date(b.scheduledTime).getTime() - new Date(a.scheduledTime).getTime());

        return results;
    },

    /**
     * Calculate Start-Stop frequency and duration based on data gaps
     * Using gap detection logic from TrendsView
     */
    getStartStopData: async (entityType: 'unit' | 'sub_unit' | 'sample', entityId: string, startDate: string, endDate: string): Promise<StartStopData> => {
        // 1. Identify which samples belong to this entity to fetch data
        let sampleIds: string[] = [];
        let entityName = '';

        if (entityType === 'sample') {
            sampleIds = [entityId];
            const { data } = await supabase.from('sample_definitions').select('name').eq('id', entityId).single();
            entityName = data?.name || '';
        } else if (entityType === 'sub_unit') {
            const { data } = await supabase.from('sample_definitions').select('id').eq('sub_unit_id', entityId).eq('is_active', true);
            sampleIds = data?.map(d => d.id) || [];
            const { data: su } = await supabase.from('sub_units').select('name').eq('id', entityId).single();
            entityName = su?.name || '';
        } else if (entityType === 'unit') {
            // For unit, maybe pick a representative sample? Or aggregate?
            // Usually start-stop is best tracked on main equipment (Kiln, Mill)
            // We will fetch samples for the unit and maybe combine or pick significant one.
            // For simplicity, let's pick samples attached to this unit's sub-units.
            const { data } = await supabase.from('sample_definitions')
                .select('id, sub_units!inner(unit_id)')
                .eq('sub_units.unit_id', entityId)
                .eq('is_active', true);
            sampleIds = data?.map(d => d.id) || [];
            const { data: u } = await supabase.from('units').select('name').eq('id', entityId).single();
            entityName = u?.name || '';
        }

        if (sampleIds.length === 0) {
            return {
                entityType, entityId, entityName,
                stopCount: 0, startCount: 0, totalStopDurationHours: 0, avgStopDurationHours: 0, stops: []
            };
        }

        // 2. Fetch records
        // We need to look for gaps in "Production" type parameters or just time gaps in general?
        // TrendsView looks for time difference between records.
        const { data: records, error } = await supabase
            .from('analysis_records')
            .select('scheduled_time')
            .in('sample_definition_id', sampleIds)
            .gte('scheduled_time', startDate)
            .lte('scheduled_time', endDate)
            .order('scheduled_time', { ascending: true });

        if (error || !records || records.length < 2) {
            return {
                entityType, entityId, entityName,
                stopCount: 0, startCount: 0, totalStopDurationHours: 0, avgStopDurationHours: 0, stops: []
            };
        }

        // 3. Detect gaps
        const stops: StopEvent[] = [];
        const timestamps = records.map(r => new Date(r.scheduled_time).getTime());

        // Calculate intervals
        const intervals: number[] = [];
        for (let i = 1; i < timestamps.length; i++) {
            intervals.push(timestamps[i] - timestamps[i - 1]);
        }

        // Determine threshold (median * 2.5)
        // If too few points, use default 2 hours
        let gapThreshold = 2 * 60 * 60 * 1000;
        if (intervals.length > 0) {
            const sortedIntervals = [...intervals].sort((a, b) => a - b);
            const median = sortedIntervals[Math.floor(sortedIntervals.length / 2)];
            gapThreshold = Math.max(median * 2.5, 2 * 60 * 60 * 1000); // Minimum 2 hours to be safe
        }

        // Identify stops
        for (let i = 1; i < timestamps.length; i++) {
            const diff = timestamps[i] - timestamps[i - 1];
            if (diff > gapThreshold) {
                const durationHours = diff / (1000 * 60 * 60);

                // Format duration
                const h = Math.floor(durationHours);
                const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

                stops.push({
                    startTime: new Date(timestamps[i - 1]).toISOString(),
                    endTime: new Date(timestamps[i]).toISOString(),
                    durationHours,
                    durationText: `${h}h ${m}m`
                });
            }
        }

        const totalStopDurationHours = stops.reduce((sum, s) => sum + s.durationHours, 0);

        return {
            entityType, entityId, entityName,
            stopCount: stops.length,
            startCount: stops.length, // Assuming 1 start per stop
            totalStopDurationHours,
            avgStopDurationHours: stops.length > 0 ? totalStopDurationHours / stops.length : 0,
            stops
        };
    },

    /**
     * Get Control Sample Validation Outliers
     */
    getControlSampleValidation: async (filter: AbnormalityFilter): Promise<ControlSampleValidation[]> => {
        // Fetch control sample types relevant to filter
        // If unitId is provided, we need to find control samples mapped to that unit (if mapped)
        // Currently control_sample_types has plant_id. Mapping to unit might be via naming convention or category.
        // We will fetch all active control samples for the plant.

        let q = supabase
            .from('control_sample_types')
            .select(`
                id, name, code, plant_id,
                parameters:control_sample_parameters(id, name, code)
            `)
            .eq('is_active', true);

        if (filter.plantId) {
            q = q.eq('plant_id', filter.plantId);
        }

        const { data: csTypes, error: csError } = await q;
        if (csError) throw csError;

        if (!csTypes || csTypes.length === 0) return [];

        const validations: ControlSampleValidation[] = [];

        // For each control sample type, fetch records and config
        for (const cs of csTypes) {
            // Fetch config (for limits)
            const { data: configs } = await supabase
                .from('control_sample_config')
                .select('*')
                .eq('control_sample_type_id', cs.id);

            // Map configs by parameter code
            const configMap = new Map(configs?.map(c => [c.parameter_code, c]) || []);

            // Fetch True Values valid for the period
            // Simplifying: use the latest true value for outlier check or fetch specific true value linked to record

            // Fetch Records
            const { data: records } = await supabase
                .from('control_sample_records')
                .select(`
                    id,
                    analysis_date,
                    values,
                    true_value:control_sample_true_values(id, values)
                `)
                .eq('control_sample_type_id', cs.id)
                .gte('analysis_date', filter.dateFrom)
                .lte('analysis_date', filter.dateTo);

            if (!records || records.length === 0) continue;

            // Analyze per parameter
            for (const param of cs.parameters) {
                const outlierRecords: ControlSampleOutlierRecord[] = [];
                let totalRecords = 0;
                let warningCount = 0;
                let sumDeviation = 0;
                let countDeviation = 0;

                const config = configMap.get(param.code);
                // We need precision (standard deviation * 3) to determine outlier
                // If config has limits, use them. If not, maybe use precision_multiplier?
                // Standard outlier definition in this context: > 3 sigma (or > limit)

                // If no config or limits, skip? Or try to use true value?
                // We really need the sigma/limits to detect outliers.
                if (!config) continue;

                records.forEach(r => {
                    const val = r.values?.[param.code];
                    if (val === null || val === undefined) return;

                    // Determine True Value for this record
                    // Either from relation or we need logic to find correct true value by date
                    // Here we used the joined relation `true_value` which is set on the record
                    // This relies on `true_value_id` being correctly set on record creation
                    const trueVal = r.true_value?.values?.[param.code];

                    if (trueVal === undefined || trueVal === null) return;

                    totalRecords++;
                    const dev = Math.abs(val - trueVal);
                    sumDeviation += dev;
                    countDeviation++;

                    // Determine Outlier / Warning
                    // If we have upper/lower limits in config, use them as absolute boundaries?
                    // Typically: Target = True Value. Limits = Target +/- 3 Sigma.
                    // If config has explicit lower_limit/upper_limit for CHART, that might be fixed limits.
                    // But usually for Control Sample, limits move with True Value. 
                    // Let's assume outlier is |val - trueVal| > precision_multiplier * sigma
                    // But we don't have sigma stored on config, we might have it implied by limits?
                    // Or we calculate sigma from historical data?

                    // Let's check `control_sample_config`: `lower_limit`, `upper_limit`.
                    // If these are set, they are usually relative to a reference, or absolute marks?
                    // Given the content of `types/controlSample.ts`:
                    // precision_multiplier: number; // Default: 3 (3-sigma)

                    // If we don't have explicit sigma stored, we can't easily check outlier vs dynamic true value
                    // UNLESS `lower_limit` and `upper_limit` are fixed values used for valid range?
                    // OR we compute SD from the data itself?

                    // Approach: 
                    // If config has `precision` (which might be stored somewhere else or implied), we use it. 
                    // If not, we might calculate SD of the current batch?

                    // Fallback: Use config.upper_limit / lower_limit as ABSOLUTE limits if provided (e.g. for fixed range parameters)
                    // If not provided, we can't determine outlier without SD.
                    // Let's assume for now valid limits are provided in config or we skip.

                    let isOutlier = false;
                    let isWarning = false;

                    // If we have stored limits in config, check if value is outside
                    // Note: This assumes limits are absolute. If they are relative to True Value, we'd need that info.
                    if (config.upper_limit !== null && val > config.upper_limit) isOutlier = true;
                    if (config.lower_limit !== null && val < config.lower_limit) isOutlier = true;

                    if (isOutlier) {
                        outlierRecords.push({
                            recordId: r.id,
                            analysisDate: r.analysis_date,
                            parameterCode: param.code,
                            value: val,
                            trueValue: trueVal,
                            deviation: dev,
                            isOutlier: true,
                            isWarning: false
                        });
                    }
                });

                if (totalRecords > 0) {
                    validations.push({
                        controlSampleTypeId: cs.id,
                        controlSampleName: cs.name,
                        parameterCode: param.code,
                        parameterName: param.name,
                        totalRecords,
                        outlierCount: outlierRecords.length,
                        outlierPercent: (outlierRecords.length / totalRecords) * 100,
                        warningCount,
                        averageDeviation: countDeviation > 0 ? sumDeviation / countDeviation : 0,
                        records: outlierRecords
                    });
                }
            }
        }

        return validations;
    },

    /**
     * Calculate QAF (Quality Assurance Factor) for selected parameters
     * QAF = (count of values within target / total values) * 100
     */
    calculateQAF: async (
        sampleId: string,
        parameterCodes: string[],
        startDate: string,
        endDate: string
    ): Promise<{ qaf: number; totalRecords: number; inSpecCount: number }> => {
        if (parameterCodes.length === 0) {
            return { qaf: 0, totalRecords: 0, inSpecCount: 0 };
        }

        // 1. Fetch records for this sample in date range
        // Ensure end date includes full day (23:59:59)
        const endDateWithTime = endDate.includes('T') ? endDate : `${endDate}T23:59:59`;
        const { data: records, error: recError } = await supabase
            .from('analysis_records')
            .select('values')
            .eq('sample_definition_id', sampleId)
            .gte('scheduled_time', startDate)
            .lte('scheduled_time', endDateWithTime);

        if (recError) throw recError;
        if (!records || records.length === 0) {
            return { qaf: 0, totalRecords: 0, inSpecCount: 0 };
        }

        // 2. Fetch parameters to get their IDs
        const { data: params, error: paramError } = await supabase
            .from('parameters')
            .select('id, code')
            .eq('sample_definition_id', sampleId)
            .in('code', parameterCodes);

        if (paramError) throw paramError;
        if (!params || params.length === 0) {
            return { qaf: 0, totalRecords: 0, inSpecCount: 0 };
        }

        // 3. Fetch quality targets for these parameters (standard category)
        const paramIds = params.map(p => p.id);
        const { data: targets, error: targetError } = await supabase
            .from('quality_targets')
            .select('parameter_id, min_value, max_value')
            .in('parameter_id', paramIds)
            .eq('target_category', 'standard');

        if (targetError) throw targetError;

        // Create target map by parameter code
        const targetMap = new Map<string, { min: number | null; max: number | null }>();
        for (const t of targets || []) {
            const param = params.find(p => p.id === t.parameter_id);
            if (param) {
                targetMap.set(param.code, { min: t.min_value, max: t.max_value });
            }
        }

        // 4. Calculate QAF: for each parameter, count values within target
        let totalValues = 0;
        let inSpecValues = 0;

        for (const record of records) {
            const values = record.values || {};
            for (const code of parameterCodes) {
                const val = values[code];
                if (val === null || val === undefined) continue;

                const target = targetMap.get(code);
                if (!target) continue;

                totalValues++;
                const numVal = typeof val === 'number' ? val : parseFloat(val);
                if (isNaN(numVal)) continue;

                // Check if within target
                const minOk = target.min === null || numVal >= target.min;
                const maxOk = target.max === null || numVal <= target.max;
                if (minOk && maxOk) {
                    inSpecValues++;
                }
            }
        }

        const qaf = totalValues > 0 ? (inSpecValues / totalValues) * 100 : 0;
        return { qaf: parseFloat(qaf.toFixed(2)), totalRecords: totalValues, inSpecCount: inSpecValues };
    },

    /**
     * Calculate Standard Deviation for selected parameters
     */
    calculateStdDev: async (
        sampleId: string,
        parameterCodes: string[],
        startDate: string,
        endDate: string
    ): Promise<{ avgStdDev: number; stdDevByParam: Record<string, number> }> => {
        if (parameterCodes.length === 0) {
            return { avgStdDev: 0, stdDevByParam: {} };
        }

        // 1. Fetch records for this sample in date range
        // Ensure end date includes full day (23:59:59)
        const endDateWithTime = endDate.includes('T') ? endDate : `${endDate}T23:59:59`;
        const { data: records, error } = await supabase
            .from('analysis_records')
            .select('values')
            .eq('sample_definition_id', sampleId)
            .gte('scheduled_time', startDate)
            .lte('scheduled_time', endDateWithTime);

        if (error) throw error;
        if (!records || records.length === 0) {
            return { avgStdDev: 0, stdDevByParam: {} };
        }

        // 2. Collect values per parameter
        const valuesByParam: Record<string, number[]> = {};
        for (const code of parameterCodes) {
            valuesByParam[code] = [];
        }

        for (const record of records) {
            const values = record.values || {};
            for (const code of parameterCodes) {
                const val = values[code];
                if (val !== null && val !== undefined) {
                    const numVal = typeof val === 'number' ? val : parseFloat(val);
                    if (!isNaN(numVal)) {
                        valuesByParam[code].push(numVal);
                    }
                }
            }
        }

        // 3. Calculate StdDev for each parameter
        const stdDevByParam: Record<string, number> = {};
        let totalStdDev = 0;
        let paramCount = 0;

        for (const code of parameterCodes) {
            const vals = valuesByParam[code];
            if (vals.length < 2) {
                stdDevByParam[code] = 0;
                continue;
            }

            const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
            const variance = vals.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (vals.length - 1);
            const stdDev = Math.sqrt(variance);
            stdDevByParam[code] = parseFloat(stdDev.toFixed(4));
            totalStdDev += stdDev;
            paramCount++;
        }

        const avgStdDev = paramCount > 0 ? totalStdDev / paramCount : 0;
        return { avgStdDev: parseFloat(avgStdDev.toFixed(4)), stdDevByParam };
    },

    /**
     * Get Spider Chart Configuration
     */
    getSpiderConfig: async (entityType: string, entityId: string): Promise<SpiderChartConfig[]> => {
        const { data, error } = await supabase
            .from('abnormality_spider_config')
            .select('*')
            .eq('entity_type', entityType)
            .eq('entity_id', entityId)
            .eq('is_active', true)
            .order('display_order');

        if (error) throw error;

        // Map snake_case to camelCase
        return (data || []).map((d: any) => ({
            id: d.id,
            entityType: d.entity_type,
            entityId: d.entity_id,
            parameterCode: d.parameter_code,
            parameterName: d.parameter_name,
            weight: d.weight,
            targetValue: d.target_value,
            displayOrder: d.display_order,
            isActive: d.is_active,
            qualityParameters: d.quality_parameters || [],
            targetPerDay: d.target_per_day,
            minQaf: d.min_qaf,
            maxStddev: d.max_stddev
        }));
    },

    /**
     * Update Spider Chart Configuration
     */
    upsertSpiderConfig: async (configs: Partial<SpiderChartConfig>[]): Promise<void> => {
        // Separate new configs (no ID) from existing configs (with ID)
        const newConfigs = configs.filter(c => !c.id);
        const existingConfigs = configs.filter(c => c.id);

        // Insert new configs
        if (newConfigs.length > 0) {
            const insertPayload = newConfigs.map(c => ({
                entity_type: c.entityType,
                entity_id: c.entityId,
                parameter_code: c.parameterCode,
                parameter_name: c.parameterName,
                weight: c.weight,
                target_value: c.targetValue,
                display_order: c.displayOrder,
                is_active: c.isActive ?? true,
                quality_parameters: c.qualityParameters || [],
                target_per_day: c.targetPerDay,
                min_qaf: c.minQaf,
                max_stddev: c.maxStddev
            }));

            const { error: insertError } = await supabase
                .from('abnormality_spider_config')
                .insert(insertPayload);

            if (insertError) throw insertError;
        }

        // Update existing configs
        for (const c of existingConfigs) {
            const { error: updateError } = await supabase
                .from('abnormality_spider_config')
                .update({
                    parameter_code: c.parameterCode,
                    parameter_name: c.parameterName,
                    weight: c.weight,
                    target_value: c.targetValue,
                    display_order: c.displayOrder,
                    is_active: c.isActive,
                    quality_parameters: c.qualityParameters || [],
                    target_per_day: c.targetPerDay,
                    min_qaf: c.minQaf,
                    max_stddev: c.maxStddev
                })
                .eq('id', c.id);

            if (updateError) throw updateError;
        }
    },

    // ==========================================
    // ABNORMALITY RECORDS API METHODS
    // ==========================================

    /**
     * Get all abnormality records, optionally filtered by sample category
     */
    getAbnormalityRecords: async (sampleCategory?: string): Promise<AbnormalityRecord[]> => {
        let query = supabase
            .from('abnormality_records')
            .select('*')
            .eq('is_active', true)
            .order('display_order');

        if (sampleCategory) {
            // Include both specific category and 'All' category
            query = query.or(`sample_category.eq.${sampleCategory},sample_category.eq.All`);
        }

        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    /**
     * Get unique kategori list for a sample category
     */
    getKategoriList: async (sampleCategory: string): Promise<string[]> => {
        const { data, error } = await supabase
            .from('abnormality_records')
            .select('kategori')
            .or(`sample_category.eq.${sampleCategory},sample_category.eq.All`)
            .eq('is_active', true)
            .order('display_order');

        if (error) throw error;

        // Return unique kategori values
        const uniqueKategori = [...new Set((data || []).map(d => d.kategori))];
        return uniqueKategori;
    },

    /**
     * Get abnormal descriptions for a given kategori
     */
    getAbnormalDescList: async (sampleCategory: string, kategori: string): Promise<AbnormalityRecord[]> => {
        const { data, error } = await supabase
            .from('abnormality_records')
            .select('*')
            .or(`sample_category.eq.${sampleCategory},sample_category.eq.All`)
            .eq('kategori', kategori)
            .eq('is_active', true)
            .order('display_order');

        if (error) throw error;
        return data || [];
    },

    /**
     * Get abnormalities linked to an analysis record
     */
    getAnalysisAbnormalities: async (analysisRecordId: string): Promise<AnalysisAbnormality[]> => {
        const { data, error } = await supabase
            .from('analysis_abnormalities')
            .select(`
                *,
                abnormality:abnormality_records(*)
            `)
            .eq('analysis_record_id', analysisRecordId);

        if (error) throw error;

        return (data || []).map((d: any) => ({
            id: d.id,
            analysis_record_id: d.analysis_record_id,
            abnormality_record_id: d.abnormality_record_id,
            abnormality: d.abnormality,
            notes: d.notes,
            created_at: d.created_at
        }));
    },

    /**
     * Get abnormality descriptions for multiple analysis records in batches.
     * Returns a map keyed by analysis_record_id with joined abnormal_desc text.
     */
    getAnalysisAbnormalityDescriptionsMap: async (analysisRecordIds: string[]): Promise<Record<string, string>> => {
        const uniqueIds = Array.from(new Set(analysisRecordIds.filter(Boolean)));
        if (uniqueIds.length === 0) return {};

        const chunkSize = 200;
        const result: Record<string, string[]> = {};

        for (let i = 0; i < uniqueIds.length; i += chunkSize) {
            const chunk = uniqueIds.slice(i, i + chunkSize);

            const { data, error } = await supabase
                .from('analysis_abnormalities')
                .select(`
                    analysis_record_id,
                    abnormality:abnormality_records(
                        abnormal_desc
                    )
                `)
                .in('analysis_record_id', chunk);

            if (error) throw error;

            (data || []).forEach((row: any) => {
                const recordId = row.analysis_record_id;
                const desc = row.abnormality?.abnormal_desc;

                if (!recordId || !desc) return;

                if (!result[recordId]) {
                    result[recordId] = [];
                }

                result[recordId].push(desc);
            });
        }

        return Object.fromEntries(
            Object.entries(result).map(([recordId, descs]) => [recordId, descs.join('; ')])
        );
    },

    /**
     * Get abnormality counts by kategori for Pareto chart
     * Fetches analysis_abnormalities linked to analysis_records filtered by sample and date range
     */
    getAbnormalityCountsByKategori: async (
        sampleId: string,
        dateFrom: string,
        dateTo: string
    ): Promise<{ kategori: string; count: number }[]> => {
        // First get analysis_records for the sample in date range
        const { data: records, error: recordsError } = await supabase
            .from('analysis_records')
            .select('id')
            .eq('sample_definition_id', sampleId)
            .gte('scheduled_time', dateFrom)
            .lte('scheduled_time', dateTo);

        if (recordsError) throw recordsError;
        if (!records || records.length === 0) return [];

        const recordIds = records.map(r => r.id);

        // Get all abnormalities for these records with kategori info
        const { data: abnormalities, error: abnError } = await supabase
            .from('analysis_abnormalities')
            .select(`
                abnormality:abnormality_records(kategori)
            `)
            .in('analysis_record_id', recordIds);

        if (abnError) throw abnError;
        if (!abnormalities || abnormalities.length === 0) return [];

        // Count by kategori
        const counts: Record<string, number> = {};
        abnormalities.forEach((a: any) => {
            const kategori = a.abnormality?.kategori;
            if (kategori) {
                counts[kategori] = (counts[kategori] || 0) + 1;
            }
        });

        // Convert to array and sort by count descending
        return Object.entries(counts)
            .map(([kategori, count]) => ({ kategori, count }))
            .sort((a, b) => b.count - a.count);
    },

    /**
     * Save abnormalities for an analysis record
     * This replaces all existing abnormalities with the new set
     */
    saveAnalysisAbnormalities: async (analysisRecordId: string, abnormalityRecordIds: string[]): Promise<void> => {
        // Delete existing abnormalities for this analysis
        const { error: deleteError } = await supabase
            .from('analysis_abnormalities')
            .delete()
            .eq('analysis_record_id', analysisRecordId);

        if (deleteError) throw deleteError;

        // Insert new abnormalities
        if (abnormalityRecordIds.length > 0) {
            const insertData = abnormalityRecordIds.map(abnormalityId => ({
                analysis_record_id: analysisRecordId,
                abnormality_record_id: abnormalityId
            }));

            const { error: insertError } = await supabase
                .from('analysis_abnormalities')
                .insert(insertData);

            if (insertError) throw insertError;
        }
    },

    /**
     * Create a new abnormality record
     */
    createAbnormalityRecord: async (record: Omit<AbnormalityRecord, 'id' | 'created_at' | 'updated_at'>): Promise<AbnormalityRecord> => {
        const { data, error } = await supabase
            .from('abnormality_records')
            .insert({
                sample_category: record.sample_category,
                kategori: record.kategori,
                abnormal_desc: record.abnormal_desc,
                is_active: record.is_active ?? true,
                display_order: record.display_order ?? 0
            })
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    /**
     * Update an existing abnormality record
     */
    updateAbnormalityRecord: async (id: string, record: Partial<AbnormalityRecord>): Promise<AbnormalityRecord> => {
        const { data, error } = await supabase
            .from('abnormality_records')
            .update({
                sample_category: record.sample_category,
                kategori: record.kategori,
                abnormal_desc: record.abnormal_desc,
                is_active: record.is_active,
                display_order: record.display_order,
                updated_at: new Date().toISOString()
            })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return data;
    },

    /**
     * Soft delete an abnormality record (set is_active to false)
     */
    deleteAbnormalityRecord: async (id: string): Promise<void> => {
        const { error } = await supabase
            .from('abnormality_records')
            .update({ is_active: false, updated_at: new Date().toISOString() })
            .eq('id', id);

        if (error) throw error;
    },

    /**
     * Get aggregated abnormality summary for executive report
     * Supports daily, weekly, and monthly periods
     */
    getAbnormalitySummaryForReport: async (
        sampleIds: string[],
        dateFrom: string,
        dateTo: string,
        period: 'daily' | 'weekly' | 'monthly' = 'daily'
    ): Promise<AbnormalitySummary> => {
        if (sampleIds.length === 0) {
            return {
                period,
                dateFrom,
                dateTo,
                totalCount: 0,
                byKategori: [],
                bySample: [],
                topAbnormalities: []
            };
        }

        // Get analysis_records for the sample IDs in date range
        const { data: records, error: recordsError } = await supabase
            .from('analysis_records')
            .select(`
                id,
                sample_definition_id,
                sample_definition:sample_definitions(name)
            `)
            .in('sample_definition_id', sampleIds)
            .gte('scheduled_time', dateFrom)
            .lte('scheduled_time', dateTo + 'T23:59:59');

        if (recordsError) throw recordsError;
        if (!records || records.length === 0) {
            return {
                period,
                dateFrom,
                dateTo,
                totalCount: 0,
                byKategori: [],
                bySample: [],
                topAbnormalities: []
            };
        }

        const recordIds = records.map(r => r.id);

        // Get all abnormalities for these records - batch to avoid URL length limits
        const BATCH_SIZE = 100;
        const allAbnormalities: any[] = [];

        for (let i = 0; i < recordIds.length; i += BATCH_SIZE) {
            const batchIds = recordIds.slice(i, i + BATCH_SIZE);
            const { data: batchAbnormalities, error: abnError } = await supabase
                .from('analysis_abnormalities')
                .select(`
                    analysis_record_id,
                    abnormality_records(kategori, abnormal_desc)
                `)
                .in('analysis_record_id', batchIds);

            if (abnError) {
                console.error('Error fetching abnormalities batch:', abnError);
                continue; // Skip failed batch but continue with others
            }

            if (batchAbnormalities) {
                allAbnormalities.push(...batchAbnormalities);
            }
        }

        const abnormalities = allAbnormalities;

        if (abnormalities.length === 0) {
            return {
                period,
                dateFrom,
                dateTo,
                totalCount: 0,
                byKategori: [],
                bySample: [],
                topAbnormalities: []
            };
        }

        // Build lookup for sample names
        const sampleNameMap: Record<string, string> = {};
        records.forEach((r: any) => {
            sampleNameMap[r.id] = r.sample_definition?.name || 'Unknown';
        });

        // Aggregate by kategori
        const kategoriCounts: Record<string, number> = {};
        // Aggregate by sample
        const sampleCounts: Record<string, number> = {};
        // Aggregate by abnormal_desc
        const descCounts: Record<string, { kategori: string; count: number }> = {};

        abnormalities.forEach((a: any) => {
            const kategori = a.abnormality_records?.kategori || 'Unknown';
            const desc = a.abnormality_records?.abnormal_desc || 'Unknown';
            const sampleName = sampleNameMap[a.analysis_record_id] || 'Unknown';

            // Count by kategori
            kategoriCounts[kategori] = (kategoriCounts[kategori] || 0) + 1;

            // Count by sample
            sampleCounts[sampleName] = (sampleCounts[sampleName] || 0) + 1;

            // Count by description
            if (!descCounts[desc]) {
                descCounts[desc] = { kategori, count: 0 };
            }
            descCounts[desc].count++;
        });

        const totalCount = abnormalities.length;

        // Convert to arrays and sort
        const byKategori = Object.entries(kategoriCounts)
            .map(([kategori, count]) => ({
                kategori,
                count,
                percentage: Math.round((count / totalCount) * 100)
            }))
            .sort((a, b) => b.count - a.count);

        const bySample = Object.entries(sampleCounts)
            .map(([sampleName, count]) => ({ sampleName, count }))
            .sort((a, b) => b.count - a.count);

        const topAbnormalities = Object.entries(descCounts)
            .map(([abnormal_desc, data]) => ({
                abnormal_desc,
                kategori: data.kategori,
                count: data.count
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 10); // Top 10

        return {
            period,
            dateFrom,
            dateTo,
            totalCount,
            byKategori,
            bySample,
            topAbnormalities
        };
    }
};
