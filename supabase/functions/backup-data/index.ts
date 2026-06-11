// Deploy with: supabase functions deploy backup-data
// Set Secrets: supabase secrets set NEON_DB_URL=... SUPABASE_SERVICE_ROLE_KEY=...

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const NEON_DB_URL = Deno.env.get('NEON_DB_URL')!;

const BATCH_SIZE = 500;

serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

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
        console.log(`📊 Starting Data Backup (analysis_records)...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !NEON_DB_URL) {
            throw new Error("Missing Environment Variables");
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

        // Get last sync timestamp
        const { data: lastSyncSetting } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'last_data_backup_sync')
            .maybeSingle();

        const lastSyncTime = lastSyncSetting?.value || '1970-01-01T00:00:00Z';
        console.log(`📅 Last data sync: ${lastSyncTime}`);

        const neonClient = new Client(NEON_DB_URL);
        await neonClient.connect();

        let totalSynced = 0;

        try {
            // Fetch records that have been created or updated since last sync
            const { data: records, error } = await supabase
                .from('analysis_records')
                .select('*')
                .or(`created_at.gt.${lastSyncTime},updated_at.gt.${lastSyncTime}`)
                .limit(BATCH_SIZE);

            if (error) throw new Error(`Fetch Error: ${error.message}`);

            if (records && records.length > 0) {
                console.log(`📝 Syncing ${records.length} analysis records...`);

                const transaction = await neonClient.createTransaction("data_backup_tx");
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
                totalSynced = records.length;
            }

        } finally {
            await neonClient.end();
        }

        // Update last sync timestamp
        const newSyncTime = new Date().toISOString();
        await supabase.from('app_settings')
            .upsert({
                key: 'last_data_backup_sync',
                value: newSyncTime,
                description: 'Last data backup sync timestamp'
            });

        // Log success
        await supabase.from('backup_sync_logs').insert({
            status: 'success',
            message: totalSynced > 0
                ? `Data backup completed: ${totalSynced} records synced`
                : `No new records since ${lastSyncTime}`,
            records_moved: totalSynced,
            records_deleted: 0,
            duration_ms: Date.now() - startTime
        });

        return new Response(JSON.stringify({
            success: true,
            type: 'data',
            synced: totalSynced,
            lastSync: newSyncTime,
            duration_ms: Date.now() - startTime,
            message: totalSynced > 0
                ? `Successfully backed up ${totalSynced} records`
                : `No new records to backup`
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Data Backup Failed:", error);

        try {
            const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
            await supabase.from('backup_sync_logs').insert({
                status: 'error',
                message: error.message,
                records_moved: 0,
                records_deleted: 0,
                duration_ms: Date.now() - startTime
            });
        } catch (e) { console.error('Failed to log error', e) }

        return new Response(JSON.stringify({
            success: false,
            error: error.message
        }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
    }
})
