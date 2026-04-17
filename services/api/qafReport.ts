/**
 * QAF Report Service — Supabase Provider
 * Direct database access for QAF Report CRUD and calculation.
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
        // Delete existing
        await supabase
            .from('qaf_unit_samples')
            .delete()
            .eq('business_unit_id', unitId);
        // Insert new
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
};

// ─── QAF Calculation ──────────────────────────────────────────────────

async function calculate(year: number, plantId: string) {
    // 1) Get business units
    const bus = await businessUnits.getAll(plantId);

    const results: any[] = [];

    for (const bu of bus) {
        // 2) Get samples for this unit
        const uSamples = await unitSamples.getByUnit(bu.id);

        // 3) Get tonnage for the year
        const sampleIds = uSamples.map((us: any) => us.sample_definition_id);
        let tonnageData: any[] = [];
        if (sampleIds.length > 0) {
            const { data } = await supabase
                .from('qaf_production_tonnage')
                .select('*')
                .eq('year', year)
                .in('sample_definition_id', sampleIds);
            tonnageData = data || [];
        }

        // 4) Calculate per sample
        const sampleResults: any[] = [];
        for (const us of uSamples) {
            const targets = await attributeTargets.getBySample(us.sample_definition_id);

            // 5) Per attribute
            const attrResults: any[] = [];
            for (const target of targets) {
                const monthlyValues: (number | null)[] = [];
                let ytdMeet = 0, ytdTotal = 0;

                for (let m = 1; m <= 12; m++) {
                    const startDate = new Date(year, m - 1, 1).toISOString();
                    const endDate = new Date(year, m, 0, 23, 59, 59, 999).toISOString();

                    const { data: records } = await supabase
                        .from('analysis_records')
                        .select('values')
                        .eq('sample_definition_id', us.sample_definition_id)
                        .gte('scheduled_time', startDate)
                        .lte('scheduled_time', endDate);

                    if (!records || records.length === 0) {
                        monthlyValues.push(null);
                        continue;
                    }

                    let meetCount = 0, totalCount = 0;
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

                    if (totalCount === 0) {
                        monthlyValues.push(null);
                    } else {
                        monthlyValues.push(Number(((meetCount / totalCount) * 100).toFixed(2)));
                        ytdMeet += meetCount;
                        ytdTotal += totalCount;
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

            // 6) Sub-total = average of attribute QAFs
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

        // 7) Tonnage rows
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

        // 8) QAF Proporsional per month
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

        // YTD
        let ytdWeightedSum = 0, ytdTotalTon = 0;
        for (const sr of sampleResults) {
            const totalTon = tonnageRows.find((t: any) => t.sample_id === sr.sample_id)?.total_tonnage || 0;
            if (sr.ytd_subtotal !== null && totalTon > 0) {
                ytdWeightedSum += sr.ytd_subtotal * totalTon;
                ytdTotalTon += totalTon;
            }
        }
        const ytdQafProp = ytdTotalTon > 0 ? Number((ytdWeightedSum / ytdTotalTon).toFixed(2)) : null;

        // 9) Fulfillment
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
    };
}

// ─── Export ───────────────────────────────────────────────────────────

export const qafReportService = {
    businessUnits,
    unitSamples,
    attributeTargets,
    tonnage,
    calculate,
};
