// Deploy with: supabase functions deploy restore-data --no-verify-jwt
// Set Secrets: supabase secrets set NEON_DB_URL=... SUPABASE_SERVICE_ROLE_KEY=...
//
// ADMIN ONLY: This function checks user role before execution
// Creates snapshot before restore for undo capability

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"

declare const Deno: any;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const NEON_DB_URL = Deno.env.get('NEON_DB_URL')!;

const BATCH_SIZE = 500;

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function checkAdminRole(supabase: any, authHeader: string | null): Promise<{ isAdmin: boolean, userId: string | null }> {
    if (!authHeader) return { isAdmin: false, userId: null };

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) return { isAdmin: false, userId: null };

    const { data: profile } = await supabase
        .from('user_profiles')
        .select('role')
        .eq('id', user.id)
        .single();

    return { isAdmin: profile?.role === 'admin', userId: user.id };
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    const startTime = Date.now();

    try {
        const body = await req.json().catch(() => ({}));
        const mode = body.mode || 'preview'; // 'preview' or 'execute'
        const startDate = body.start_date || null;
        const endDate = body.end_date || null;
        const sampleIds = body.sample_ids || null; // optional: filter by sample IDs

        console.log(`📊 Starting Data Restore (mode: ${mode})...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !NEON_DB_URL) {
            throw new Error("Missing Environment Variables");
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

        // Check admin role
        const authHeader = req.headers.get('authorization');
        const { isAdmin, userId } = await checkAdminRole(supabase, authHeader);

        if (!isAdmin) {
            return new Response(JSON.stringify({
                error: 'Unauthorized: Admin role required for restore operations'
            }), {
                status: 403,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        const neonClient = new Client(NEON_DB_URL);
        await neonClient.connect();

        let records: any[] = [];
        let snapshotId: string | null = null;

        try {
            // Build query with filters
            let query = `SELECT * FROM analysis_records_backup`;
            const conditions: string[] = [];
            const params: any[] = [];
            let paramIndex = 1;

            if (startDate) {
                conditions.push(`scheduled_time >= $${paramIndex}`);
                params.push(startDate);
                paramIndex++;
            }
            if (endDate) {
                conditions.push(`scheduled_time <= $${paramIndex}`);
                params.push(endDate);
                paramIndex++;
            }
            if (sampleIds && sampleIds.length > 0) {
                conditions.push(`sample_definition_id = ANY($${paramIndex})`);
                params.push(sampleIds);
                paramIndex++;
            }

            if (conditions.length > 0) {
                query += ` WHERE ${conditions.join(' AND ')}`;
            }
            query += ` ORDER BY scheduled_time DESC LIMIT ${BATCH_SIZE}`;

            const result = await neonClient.queryObject(query, params);
            records = result.rows as any[];

            console.log(`📦 Found ${records.length} records in backup`);

            if (mode === 'preview') {
                await neonClient.end();
                return new Response(JSON.stringify({
                    success: true,
                    mode: 'preview',
                    totalRecords: records.length,
                    dateRange: {
                        start: startDate,
                        end: endDate
                    },
                    sampleIds,
                    records: records.slice(0, 100) // Return first 100 for preview
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" }
                });
            }

            // EXECUTE MODE: Create snapshot of affected data first
            if (records.length > 0) {
                console.log('📸 Creating snapshot before restore...');

                // Get IDs of records we're about to restore
                const idsToRestore = records.map(r => r.id);

                // Fetch current state of these records (if they exist)
                const { data: currentRecords } = await supabase
                    .from('analysis_records')
                    .select('*')
                    .in('id', idsToRestore);

                const { data: snapshot, error: snapshotError } = await supabase
                    .from('restore_snapshots')
                    .insert({
                        snapshot_type: 'data',
                        created_by: userId,
                        data: { analysis_records: currentRecords || [] },
                        tables_affected: ['analysis_records'],
                        record_count: currentRecords?.length || 0
                    })
                    .select('id')
                    .single();

                if (snapshotError) {
                    console.error('Snapshot creation failed:', snapshotError);
                } else {
                    snapshotId = snapshot.id;
                    console.log(`✅ Snapshot created: ${snapshotId}`);
                }

                // Restore data using MERGE strategy (upsert)
                console.log('🔄 Restoring data records...');

                let restoredCount = 0;
                for (const record of records) {
                    const { error } = await supabase
                        .from('analysis_records')
                        .upsert({
                            id: record.id,
                            sample_definition_id: record.sample_definition_id,
                            scheduled_time: record.scheduled_time,
                            collected_time: record.collected_time,
                            status: record.status,
                            shift: record.shift,
                            operator: record.operator,
                            values: record.values,
                            notes: record.notes,
                            created_at: record.created_at
                        }, { onConflict: 'id' });

                    if (!error) restoredCount++;
                }

                // Log restore operation
                await supabase.from('restore_logs').insert({
                    restore_type: 'data',
                    source: 'cloud',
                    status: 'success',
                    records_restored: restoredCount,
                    snapshot_id: snapshotId,
                    message: `Restored ${restoredCount} data records`,
                    restored_by: userId,
                    duration_ms: Date.now() - startTime
                });

                return new Response(JSON.stringify({
                    success: true,
                    mode: 'execute',
                    type: 'data',
                    totalRecords: restoredCount,
                    snapshotId,
                    duration_ms: Date.now() - startTime,
                    message: `Successfully restored ${restoredCount} data records. Snapshot ID: ${snapshotId}`
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" }
                });
            }

        } finally {
            await neonClient.end();
        }

        return new Response(JSON.stringify({
            success: true,
            mode: 'execute',
            totalRecords: 0,
            message: 'No records found to restore'
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Data Restore Failed:", error);

        try {
            const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
            await supabase.from('restore_logs').insert({
                restore_type: 'data',
                source: 'cloud',
                status: 'error',
                records_restored: 0,
                message: error.message,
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
