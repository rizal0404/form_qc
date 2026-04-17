/**
 * QAF Report Service — Supabase Provider
 * Optimized: uses qaf_monthly_cache for fast reads, selective recalculation.
 */

import { supabase } from '../supabaseClient';

// ─── Business Units ───────────────────────────────────────────────────

const businessUnits = {
    async getAll(plantId?: string) {
        let q = supabase
            .from('qaf_business_units')
            .select('*')
            .eq('is_active', true)
            .order('display_order')
            .order('name');
        if (plantId) q = q.eq('plant_id', plantId);
        const { data, error } = await q;
        if (error) throw error;
        return data || [];
    },

    async create(item: any) {
        const { data, error } = await supabase
            .from('qaf_business_units')
            .insert(item)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    async update(id: string, updates: any) {
        const { data, error } = await supabase
            .from('qaf_business_units')
            .update(updates)
            .eq('id', id)
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    async delete(id: string) {
        const { error } = await supabase
            .from('qaf_business_units')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return { success: true };
    },
};

// ─── Unit Samples ─────────────────────────────────────────────────────

const unitSamples = {
    async getByUnit(unitId: string) {
        const { data, error } = await supabase
            .from('qaf_unit_samples')
            .select('*, sample_definitions(name)')
            .eq('business_unit_id', unitId)
            .order('display_order');
        if (error) throw error;
        return (data || []).map((d: any) => ({
            ...d,
            sample_name: d.sample_definitions?.name || '',
        }));
    },

    async saveMappings(unitId: string, sampleIds: string[]) {
        await supabase
            .from('qaf_unit_samples')
            .delete()
            .eq('business_unit_id', unitId);
        if (sampleIds.length > 0) {
            const rows = sampleIds.map((sid, i) => ({
                business_unit_id: unitId,
                sample_definition_id: sid,
                display_order: i,
            }));
            const { error } = await supabase
                .from('qaf_unit_samples')
                .insert(rows);
            if (error) throw error;
        }
        return { success: true };
    },
};

// ─── Attribute Targets ────────────────────────────────────────────────

const attributeTargets = {
    async getBySample(sampleId: string) {
        const { data, error } = await supabase
            .from('qaf_attribute_targets')
            .select('*')
            .eq('sample_definition_id', sampleId)
            .eq('is_active', true)
            .order('display_order');
        if (error) throw error;
        return data || [];
    },

    async getAll() {
        const { data, error } = await supabase
            .from('qaf_attribute_targets')
            .select('*')
            .eq('is_active', true)
            .order('display_order');
        if (error) throw error;
        return data || [];
    },

    async upsert(item: any) {
        const { data, error } = await supabase
            .from('qaf_attribute_targets')
            .upsert(item, { onConflict: 'sample_definition_id,parameter_code' })
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    async delete(id: string) {
        const { error } = await supabase
            .from('qaf_attribute_targets')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return { success: true };
    },
};

// ─── Tonnage ──────────────────────────────────────────────────────────

const tonnage = {
    async getByYear(year: number) {
        const { data, error } = await supabase
            .from('qaf_production_tonnage')
            .select('*, sample_definitions(name)')
            .eq('year', year)
            .order('month')
            .order('sample_definition_id');
        if (error) throw error;
        return (data || []).map((d: any) => ({
            ...d,
            sample_name: d.sample_definitions?.name || '',
        }));
    },

    async upsert(item: any) {
        const { data, error } = await supabase
            .from('qaf_production_tonnage')
            .upsert(item, { onConflict: 'sample_definition_id,year,month' })
            .select()
            .single();
        if (error) throw error;
        return data;
    },

    async bulkUpsert(items: any[]) {
        if (!items.length) return [];
        const { data, error } = await supabase
            .from('qaf_production_tonnage')
            .upsert(items, { onConflict: 'sample_definition_id,year,month' })
            .select();
        if (error) throw error;
        return data || [];
    },

    async deleteByYearSampleMonth(year: number, sampleId: string, month: number) {
        const { error } = await supabase
            .from('qaf_production_tonnage')
            .delete()
            .eq('sample_definition_id', sampleId)
            .eq('year', year)
            .eq('month', month);
        if (error) throw error;
        return { success: true };
    },
};

// ═══════════════════════════════════════════════════════════════════════
// OPTIMIZED CALCULATION: Cache-based architecture
// ═══════════════════════════════════════════════════════════════════════

/**
 * Recalculate QAF for specific months, store results in qaf_monthly_cache.
 * Only queries analysis_records for the specified months.
 */
async function recalculateMonths(year: number, plantId: string, months: number[]) {
    const bus = await businessUnits.getAll(plantId);

    let totalUpdated = 0;

    for (const bu of bus) {
        const uSamples = await unitSamples.getByUnit(bu.id);

        for (const us of uSamples) {
            const targets = await attributeTargets.getBySample(us.sample_definition_id);

            for (const target of targets) {
                for (const month of months) {
                    const startDate = new Date(year, month - 1, 1).toISOString();
                    const endDate = new Date(year, month, 0, 23, 59, 59, 999).toISOString();

                    const { data: records } = await supabase
                        .from('analysis_records')
                        .select('values')
                        .eq('sample_definition_id', us.sample_definition_id)
                        .gte('scheduled_time', startDate)
                        .lte('scheduled_time', endDate);

                    let meetCount = 0, totalCount = 0;
                    if (records && records.length > 0) {
                        for (const rec of records) {
                            const vals = typeof rec.values === 'string' ? JSON.parse(rec.values) : rec.values;
                            const val = vals?.[target.parameter_code];
                            if (val === null || val === undefined || isNaN(Number(val))) continue;
                            totalCount++;
                            const numVal = Number(val);
                            let meets = true;
                            if (target.min_value !== null && numVal < Number(target.min_value)) meets = false;
                            if (target.max_value !== null && numVal > Number(target.max_value)) meets = false;
                            if (meets) meetCount++;
                        }
                    }

                    const qafValue = totalCount > 0 ? Number(((meetCount / totalCount) * 100).toFixed(2)) : null;

                    // Upsert to cache
                    await supabase
                        .from('qaf_monthly_cache')
                        .upsert({
                            business_unit_id: bu.id,
                            sample_definition_id: us.sample_definition_id,
                            parameter_code: target.parameter_code,
                            year,
                            month,
                            meet_count: meetCount,
                            total_count: totalCount,
                            qaf_value: qafValue,
                            calculated_at: new Date().toISOString(),
                        }, {
                            onConflict: 'business_unit_id,sample_definition_id,parameter_code,year,month',
                        });

                    totalUpdated++;
                }
            }
        }
    }

    return { success: true, updated_count: totalUpdated, months_refreshed: months };
}

/**
 * Get QAF Report from cache. Fast — reads from qaf_monthly_cache, aggregates in memory.
 */
async function getReport(year: number, plantId: string) {
    const bus = await businessUnits.getAll(plantId);
    if (bus.length === 0) return { plant_id: plantId, year, business_units: [], last_calculated_at: null };

    const buIds = bus.map((b: any) => b.id);

    // 1) Read ALL cache for this year + these units in ONE query
    const { data: cacheData } = await supabase
        .from('qaf_monthly_cache')
        .select('*')
        .eq('year', year)
        .in('business_unit_id', buIds);

    const cache = cacheData || [];

    // 2) Find last_calculated_at
    let lastCalc: string | null = null;
    for (const c of cache) {
        if (!lastCalc || c.calculated_at > lastCalc) lastCalc = c.calculated_at;
    }

    // 3) Read all tonnage data in one batch
    const allSampleIds: string[] = [];
    const buSamplesMap: Record<string, any[]> = {};
    for (const bu of bus) {
        const uSamples = await unitSamples.getByUnit(bu.id);
        buSamplesMap[bu.id] = uSamples;
        for (const us of uSamples) {
            if (!allSampleIds.includes(us.sample_definition_id)) {
                allSampleIds.push(us.sample_definition_id);
            }
        }
    }

    let tonnageData: any[] = [];
    if (allSampleIds.length > 0) {
        const { data } = await supabase
            .from('qaf_production_tonnage')
            .select('*')
            .eq('year', year)
            .in('sample_definition_id', allSampleIds);
        tonnageData = data || [];
    }

    // 4) Get all attribute targets for all samples in one batch
    const allTargetsMap: Record<string, any[]> = {};
    for (const sid of allSampleIds) {
        if (!allTargetsMap[sid]) {
            allTargetsMap[sid] = await attributeTargets.getBySample(sid);
        }
    }

    // 5) Build report from cache
    const results: any[] = [];

    for (const bu of bus) {
        const uSamples = buSamplesMap[bu.id] || [];
        const buCache = cache.filter((c: any) => c.business_unit_id === bu.id);

        const sampleResults: any[] = [];

        for (const us of uSamples) {
            const targets = allTargetsMap[us.sample_definition_id] || [];
            const sampleCache = buCache.filter((c: any) => c.sample_definition_id === us.sample_definition_id);

            const attrResults: any[] = [];

            for (const target of targets) {
                const monthlyValues: (number | null)[] = [];
                let ytdMeet = 0, ytdTotal = 0;

                for (let m = 1; m <= 12; m++) {
                    const hit = sampleCache.find(
                        (c: any) => c.parameter_code === target.parameter_code && c.month === m
                    );
                    if (hit && hit.total_count > 0) {
                        monthlyValues.push(Number(hit.qaf_value));
                        ytdMeet += Number(hit.meet_count);
                        ytdTotal += Number(hit.total_count);
                    } else {
                        monthlyValues.push(null);
                    }
                }

                attrResults.push({
                    parameter_code: target.parameter_code,
                    parameter_name: target.parameter_name || target.parameter_code,
                    target_description: target.target_description || '',
                    monthly_values: monthlyValues,
                    ytd_value: ytdTotal > 0 ? Number(((ytdMeet / ytdTotal) * 100).toFixed(2)) : null,
                });
            }

            // Sub-total: average of attribute QAFs per month
            const monthlySubtotal: (number | null)[] = [];
            for (let m = 0; m < 12; m++) {
                const vals = attrResults.map((a: any) => a.monthly_values[m]).filter((v: any): v is number => v !== null);
                monthlySubtotal.push(vals.length > 0 ? Number((vals.reduce((a: number, b: number) => a + b, 0) / vals.length).toFixed(2)) : null);
            }
            const ytdVals = attrResults.map((a: any) => a.ytd_value).filter((v: any): v is number => v !== null);
            const ytdSubtotal = ytdVals.length > 0 ? Number((ytdVals.reduce((a: number, b: number) => a + b, 0) / ytdVals.length).toFixed(2)) : null;

            sampleResults.push({
                sample_id: us.sample_definition_id,
                sample_name: us.sample_name,
                attributes: attrResults,
                monthly_subtotal: monthlySubtotal,
                ytd_subtotal: ytdSubtotal,
            });
        }

        // Tonnage rows
        const tonnageRows = uSamples.map((us: any) => {
            const monthlyTonnage = Array(12).fill(0);
            for (const td of tonnageData) {
                if (td.sample_definition_id === us.sample_definition_id) {
                    monthlyTonnage[td.month - 1] = Number(td.tonnage) || 0;
                }
            }
            return {
                sample_id: us.sample_definition_id,
                sample_name: us.sample_name,
                monthly_tonnage: monthlyTonnage,
                total_tonnage: monthlyTonnage.reduce((a: number, b: number) => a + b, 0),
            };
        });

        // QAF Proporsional per month
        const monthlyQafProp: (number | null)[] = [];
        for (let m = 0; m < 12; m++) {
            let weightedSum = 0, totalTon = 0;
            for (const sr of sampleResults) {
                const ton = tonnageRows.find((t: any) => t.sample_id === sr.sample_id)?.monthly_tonnage[m] || 0;
                const qaf = sr.monthly_subtotal[m];
                if (qaf !== null && ton > 0) {
                    weightedSum += qaf * ton;
                    totalTon += ton;
                }
            }
            monthlyQafProp.push(totalTon > 0 ? Number((weightedSum / totalTon).toFixed(2)) : null);
        }

        // YTD proporsional
        let ytdWeightedSum = 0, ytdTotalTon = 0;
        for (const sr of sampleResults) {
            const totalTon = tonnageRows.find((t: any) => t.sample_id === sr.sample_id)?.total_tonnage || 0;
            if (sr.ytd_subtotal !== null && totalTon > 0) {
                ytdWeightedSum += sr.ytd_subtotal * totalTon;
                ytdTotalTon += totalTon;
            }
        }
        const ytdQafProp = ytdTotalTon > 0 ? Number((ytdWeightedSum / ytdTotalTon).toFixed(2)) : null;

        // Fulfillment
        const targetQaf = Number(bu.target_qaf) || 90;
        const monthlyFulfillment = monthlyQafProp.map((q: number | null) => q !== null ? Number(((q / targetQaf) * 100).toFixed(2)) : null);
        const ytdFulfillment = ytdQafProp !== null ? Number(((ytdQafProp / targetQaf) * 100).toFixed(2)) : null;

        results.push({
            business_unit_id: bu.id,
            business_unit_name: bu.name,
            target_qaf: targetQaf,
            samples: sampleResults,
            tonnage: tonnageRows,
            monthly_qaf_prop: monthlyQafProp,
            ytd_qaf_prop: ytdQafProp,
            monthly_fulfillment: monthlyFulfillment,
            ytd_fulfillment: ytdFulfillment,
        });
    }

    return {
        plant_id: plantId,
        year,
        business_units: results,
        last_calculated_at: lastCalc,
    };
}

/**
 * Legacy calculate — kept for backward compatibility with REST provider.
 * Calls recalculateMonths for all 12 months, then getReport.
 */
async function calculate(year: number, plantId: string) {
    await recalculateMonths(year, plantId, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    return getReport(year, plantId);
}

// ─── Export ───────────────────────────────────────────────────────────

export const qafReportService = {
    businessUnits,
    unitSamples,
    attributeTargets,
    tonnage,
    calculate,
    recalculateMonths,
    getReport,
};
