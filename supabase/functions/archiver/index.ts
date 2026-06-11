
// Deploy with: supabase functions deploy archiver
// Set Secrets: supabase secrets set NEON_DB_URL=... SUPABASE_SERVICE_ROLE_KEY=...

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"
import { DateTime } from "https://esm.sh/luxon@3.2.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const HOT_DB_URL = (Deno as any).env.get('SUPABASE_URL')!;
// CRITICAL: Must use Service Role Key to bypass RLS and allow deletions
const HOT_DB_KEY = (Deno as any).env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const COLD_DB_CONNECTION_STRING = (Deno as any).env.get('NEON_DB_URL')!;

const DEFAULT_RETENTION_DAYS = 30;
// Keep batch size smaller for Edge Functions to avoid timeouts (Limits: usually 10-60s)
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
        console.log(`🚀 Starting Archiver Job via Edge Function...`);

        if (!HOT_DB_URL || !HOT_DB_KEY || !COLD_DB_CONNECTION_STRING) {
            throw new Error("Missing Environment Variables (NEON_DB_URL or Service Role Key)");
        }

        const supabase = createClient(HOT_DB_URL, HOT_DB_KEY);

        // Helper to log status
        const logStatus = async (status: 'success' | 'error', message: string, moved: number, deleted: number) => {
            try {
                await supabase.from('archiving_logs').insert({
                    status,
                    message,
                    records_moved: moved,
                    records_deleted: deleted,
                    duration_ms: Date.now() - startTime
                });
            } catch (e) {
                console.error("Failed to log status:", e);
            }
        };

        // 1. Fetch Dynamic Retention Setting
        let retentionDays = DEFAULT_RETENTION_DAYS;
        const { data: setting } = await supabase.from('app_settings').select('value').eq('key', 'retention_days').maybeSingle();
        if (setting) {
            retentionDays = parseInt(setting.value) || DEFAULT_RETENTION_DAYS;
        }

        const archiveClient = new Client(COLD_DB_CONNECTION_STRING);

        // Calculate Cutoff using Asia/Makassar timezone for accurate local date handling
        const timezone = 'Asia/Makassar';
        const now = DateTime.now().setZone(timezone);
        const cutoffDate = now.minus({ days: retentionDays }).startOf('day');
        const cutoffISO = cutoffDate.toISO();

        // 2. Fetch Old Data from Hot DB
        const { data: records, error } = await supabase
            .from('analysis_records')
            .select('*')
            .lt('scheduled_time', cutoffISO)
            .limit(BATCH_SIZE);

        if (error) throw new Error(`Supabase Fetch Error: ${error.message}`);

        if (!records || records.length === 0) {
            await logStatus('success', 'No records to archive', 0, 0);
            return new Response(JSON.stringify({ message: "No old records to archive." }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        // 3. Connect to Cold DB & Insert
        await archiveClient.connect();
        let insertedCount = 0;

        try {
            const transaction = await archiveClient.createTransaction("archiver_tx");
            await transaction.begin();

            for (const record of records) {
                const queryText = `
                INSERT INTO analysis_records_archive 
                (id, sample_definition_id, scheduled_time, collected_time, status, shift, operator, values, notes, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                ON CONFLICT (id) DO NOTHING
            `;
                const values = [
                    record.id, record.sample_definition_id, record.scheduled_time,
                    record.collected_time, record.status, record.shift,
                    record.operator, record.values, record.notes, record.created_at
                ];
                await transaction.queryObject(queryText, values);
                insertedCount++;
            }

            await transaction.commit();
        } catch (e) {
            // Only close if error, otherwise end() handles it
            await archiveClient.end();
            throw e;
        }

        await archiveClient.end();

        // 4. Delete from Hot DB
        const idsToDelete = records.map((r: any) => r.id);
        const { error: deleteError } = await supabase
            .from('analysis_records')
            .delete()
            .in('id', idsToDelete);

        if (deleteError) throw new Error(`Supabase Delete Error: ${deleteError.message}`);

        const msg = `Successfully moved ${insertedCount} records (older than ${retentionDays} days) to Cold Storage.`;
        await logStatus('success', msg, insertedCount, idsToDelete.length);

        return new Response(JSON.stringify({
            success: true,
            archived: insertedCount,
            deleted: idsToDelete.length,
            message: msg
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Archiver Failed:", error);

        // Attempt to log error if possible, though we might not have the supabase client initialized if vars are missing
        try {
            if (HOT_DB_URL && HOT_DB_KEY) {
                const supabase = createClient(HOT_DB_URL, HOT_DB_KEY);
                await supabase.from('archiving_logs').insert({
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
