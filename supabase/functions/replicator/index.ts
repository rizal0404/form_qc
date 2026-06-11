
// Deploy with: supabase functions deploy replicator
// Set Secrets: supabase secrets set NEON_DB_URL=... SUPABASE_SERVICE_ROLE_KEY=...

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"
import { DateTime } from "https://esm.sh/luxon@3.2.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const SUPABASE_URL = (Deno as any).env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = (Deno as any).env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const NEON_DB_URL = (Deno as any).env.get('NEON_DB_URL')!;

// Batch size for Edge Functions (keep small to avoid timeouts)
const BATCH_SIZE = 500;

serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

    // Handle CORS preflight request
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
    if (!access.ok) return access.response;

    const startTime = Date.now();

    try {
        console.log(`🔄 Starting Replicator Job (Redundant Backup Sync)...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !NEON_DB_URL) {
            throw new Error("Missing Environment Variables (NEON_DB_URL or Service Role Key)");
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

        // Helper to log status
        const logStatus = async (status: 'success' | 'error', message: string, synced: number) => {
            try {
                await supabase.from('backup_sync_logs').insert({
                    status,
                    message,
                    records_moved: synced,
                    records_deleted: 0, // No deletion in redundant mode
                    duration_ms: Date.now() - startTime
                });
            } catch (e) {
                console.error("Failed to log status:", e);
            }
        };

        // 1. Get last sync timestamp
        const { data: lastSyncSetting } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'last_backup_sync')
            .maybeSingle();

        const lastSyncTime = lastSyncSetting?.value || '1970-01-01T00:00:00Z';
        console.log(`📅 Last sync: ${lastSyncTime}`);

        const neonClient = new Client(NEON_DB_URL);
        await neonClient.connect();

        let totalSynced = 0;

        try {
            // ========== SYNC SAMPLE_DEFINITIONS ==========
            // Note: sample_definitions only has updated_at, not created_at
            const { data: sampleDefs, error: sampleError } = await supabase
                .from('sample_definitions')
                .select('*')
                .gt('updated_at', lastSyncTime)
                .limit(BATCH_SIZE);

            if (sampleError) throw new Error(`Sample Definitions Fetch Error: ${sampleError.message}`);

            if (sampleDefs && sampleDefs.length > 0) {
                console.log(`📦 Syncing ${sampleDefs.length} sample definitions...`);

                for (const sample of sampleDefs) {
                    await neonClient.queryObject(`
                        INSERT INTO sample_definitions_backup 
                        (id, sub_unit_id, name, category, product_type, schedule_interval_hours, is_active, updated_at)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                        ON CONFLICT (id) DO UPDATE SET
                            sub_unit_id = EXCLUDED.sub_unit_id,
                            name = EXCLUDED.name,
                            category = EXCLUDED.category,
                            product_type = EXCLUDED.product_type,
                            schedule_interval_hours = EXCLUDED.schedule_interval_hours,
                            is_active = EXCLUDED.is_active,
                            updated_at = EXCLUDED.updated_at
                    `, [
                        sample.id, sample.sub_unit_id, sample.name, sample.category,
                        sample.product_type, sample.schedule_interval_hours, sample.is_active,
                        sample.updated_at || new Date().toISOString()
                    ]);
                }
                totalSynced += sampleDefs.length;
            }

            // ========== SYNC PARAMETERS ==========
            // Note: parameters only has updated_at, not created_at
            const { data: params, error: paramsError } = await supabase
                .from('parameters')
                .select('*')
                .gt('updated_at', lastSyncTime)
                .limit(BATCH_SIZE);

            if (paramsError) throw new Error(`Parameters Fetch Error: ${paramsError.message}`);

            if (params && params.length > 0) {
                console.log(`📊 Syncing ${params.length} parameters...`);

                for (const param of params) {
                    await neonClient.queryObject(`
                        INSERT INTO parameters_backup 
                        (id, sample_definition_id, name, code, unit, is_calculated, formula, 
                         order_index, min_valid, max_valid, is_displayed_on_card, parameter_type, updated_at)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
                        ON CONFLICT (id) DO UPDATE SET
                            sample_definition_id = EXCLUDED.sample_definition_id,
                            name = EXCLUDED.name,
                            code = EXCLUDED.code,
                            unit = EXCLUDED.unit,
                            is_calculated = EXCLUDED.is_calculated,
                            formula = EXCLUDED.formula,
                            order_index = EXCLUDED.order_index,
                            min_valid = EXCLUDED.min_valid,
                            max_valid = EXCLUDED.max_valid,
                            is_displayed_on_card = EXCLUDED.is_displayed_on_card,
                            parameter_type = EXCLUDED.parameter_type,
                            updated_at = EXCLUDED.updated_at
                    `, [
                        param.id, param.sample_definition_id, param.name, param.code, param.unit,
                        param.is_calculated, param.formula, param.order_index, param.min_valid,
                        param.max_valid, param.is_displayed_on_card, param.parameter_type,
                        param.updated_at || new Date().toISOString()
                    ]);
                }
                totalSynced += params.length;
            }

            // ========== SYNC ANALYSIS_RECORDS ==========
            const { data: records, error: recordsError } = await supabase
                .from('analysis_records')
                .select('*')
                .or(`created_at.gt.${lastSyncTime},updated_at.gt.${lastSyncTime}`)
                .limit(BATCH_SIZE);

            if (recordsError) throw new Error(`Analysis Records Fetch Error: ${recordsError.message}`);

            if (records && records.length > 0) {
                console.log(`📝 Syncing ${records.length} analysis records...`);

                const transaction = await neonClient.createTransaction("replicator_tx");
                await transaction.begin();

                for (const record of records) {
                    await transaction.queryObject(`
                        INSERT INTO analysis_records_backup 
                        (id, sample_definition_id, scheduled_time, collected_time, status, shift, operator, values, notes, created_at)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                        ON CONFLICT (id) DO UPDATE SET
                            sample_definition_id = EXCLUDED.sample_definition_id,
                            scheduled_time = EXCLUDED.scheduled_time,
                            collected_time = EXCLUDED.collected_time,
                            status = EXCLUDED.status,
                            shift = EXCLUDED.shift,
                            operator = EXCLUDED.operator,
                            values = EXCLUDED.values,
                            notes = EXCLUDED.notes
                    `, [
                        record.id, record.sample_definition_id, record.scheduled_time,
                        record.collected_time, record.status, record.shift,
                        record.operator, record.values, record.notes, record.created_at
                    ]);
                }

                await transaction.commit();
                totalSynced += records.length;
            }

        } finally {
            await neonClient.end();
        }

        // Update last sync timestamp (NO DELETE!)
        const newSyncTime = new Date().toISOString();
        await supabase.from('app_settings')
            .upsert({ key: 'last_backup_sync', value: newSyncTime });

        const msg = totalSynced > 0
            ? `Successfully synced ${totalSynced} records to backup storage.`
            : `No new records to sync since ${lastSyncTime}.`;

        await logStatus('success', msg, totalSynced);

        return new Response(JSON.stringify({
            success: true,
            synced: totalSynced,
            lastSync: newSyncTime,
            message: msg
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Replicator Failed:", error);

        try {
            if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
                const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
                await supabase.from('backup_sync_logs').insert({
                    status: 'error',
                    message: error.message,
                    records_moved: 0,
                    records_deleted: 0,
                    duration_ms: Date.now() - startTime
                });
            }
        } catch (e) { console.error('Failed to log error to DB', e) }

        return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
    }
})
