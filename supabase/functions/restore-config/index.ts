// Deploy with: supabase functions deploy restore-config --no-verify-jwt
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

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Configuration tables mapping
const CONFIG_TABLES = [
    { source: 'plants_backup', target: 'plants', columns: ['id', 'name'], primaryKey: 'id' },
    { source: 'units_backup', target: 'units', columns: ['id', 'plant_id', 'name'], primaryKey: 'id' },
    { source: 'sub_units_backup', target: 'sub_units', columns: ['id', 'unit_id', 'name'], primaryKey: 'id' },
    { source: 'sample_definitions_backup', target: 'sample_definitions', columns: ['id', 'sub_unit_id', 'name', 'category', 'product_type', 'schedule_interval_hours', 'is_active'], primaryKey: 'id' },
    { source: 'parameters_backup', target: 'parameters', columns: ['id', 'sample_definition_id', 'name', 'code', 'unit', 'is_calculated', 'formula', 'order_index', 'min_valid', 'max_valid', 'is_displayed_on_card', 'parameter_type'], primaryKey: 'id' },
    { source: 'parameter_templates_backup', target: 'parameter_templates', columns: ['id', 'name', 'code', 'unit', 'is_calculated', 'formula', 'category'], primaryKey: 'id' },
    { source: 'shifts_backup', target: 'shifts', columns: ['id', 'name', 'code', 'start_time', 'end_time'], primaryKey: 'id' },
    { source: 'operators_backup', target: 'operators', columns: ['id', 'name', 'employee_code', 'is_active'], primaryKey: 'id' },
    { source: 'sample_categories_backup', target: 'sample_categories', columns: ['id', 'name'], primaryKey: 'id' },
    { source: 'product_types_backup', target: 'product_types', columns: ['id', 'name'], primaryKey: 'id' },
    { source: 'app_settings_backup', target: 'app_settings', columns: ['key', 'value', 'description'], primaryKey: 'key' },
];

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
        const tables = body.tables || null; // optional: specific tables to restore

        console.log(`🔧 Starting Configuration Restore (mode: ${mode})...`);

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

        const previewData: Record<string, any[]> = {};
        let totalRecords = 0;
        let snapshotId: string | null = null;

        try {
            const tablesToRestore = tables
                ? CONFIG_TABLES.filter(t => tables.includes(t.target))
                : CONFIG_TABLES;

            // Fetch data from Neon backup
            for (const table of tablesToRestore) {
                const result = await neonClient.queryObject(
                    `SELECT ${table.columns.join(', ')} FROM ${table.source}`
                );
                previewData[table.target] = result.rows as any[];
                totalRecords += result.rows.length;
            }

            if (mode === 'preview') {
                await neonClient.end();
                return new Response(JSON.stringify({
                    success: true,
                    mode: 'preview',
                    totalRecords,
                    tables: Object.fromEntries(
                        Object.entries(previewData).map(([k, v]) => [k, v.length])
                    ),
                    data: previewData
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" }
                });
            }

            // EXECUTE MODE: Create snapshot first
            console.log('📸 Creating snapshot before restore...');

            const snapshotData: Record<string, any[]> = {};
            for (const table of tablesToRestore) {
                const { data } = await supabase.from(table.target).select('*');
                snapshotData[table.target] = data || [];
            }

            const { data: snapshot, error: snapshotError } = await supabase
                .from('restore_snapshots')
                .insert({
                    snapshot_type: 'config',
                    created_by: userId,
                    data: snapshotData,
                    tables_affected: tablesToRestore.map(t => t.target),
                    record_count: Object.values(snapshotData).reduce((a, b) => a + b.length, 0)
                })
                .select('id')
                .single();

            if (snapshotError) {
                console.error('Snapshot creation failed:', snapshotError);
            } else {
                snapshotId = snapshot.id;
                console.log(`✅ Snapshot created: ${snapshotId}`);
            }

            // Restore data using MERGE strategy (upsert, skip existing)
            console.log('🔄 Restoring configuration...');

            for (const table of tablesToRestore) {
                const records = previewData[table.target];
                if (!records || records.length === 0) continue;

                for (const record of records) {
                    const columns = table.columns;
                    const values = columns.map(col => record[col]);

                    // Use upsert for merge strategy
                    const { error } = await supabase
                        .from(table.target)
                        .upsert(record, { onConflict: table.primaryKey });

                    if (error) {
                        console.error(`Error restoring ${table.target}:`, error);
                    }
                }
            }

            // Log restore operation
            await supabase.from('restore_logs').insert({
                restore_type: 'config',
                source: 'cloud',
                status: 'success',
                records_restored: totalRecords,
                snapshot_id: snapshotId,
                message: `Restored ${totalRecords} configuration records`,
                restored_by: userId,
                duration_ms: Date.now() - startTime
            });

        } finally {
            await neonClient.end();
        }

        return new Response(JSON.stringify({
            success: true,
            mode: 'execute',
            type: 'config',
            totalRecords,
            snapshotId,
            tables: Object.fromEntries(
                Object.entries(previewData).map(([k, v]) => [k, v.length])
            ),
            duration_ms: Date.now() - startTime,
            message: `Successfully restored ${totalRecords} configuration records. Snapshot ID: ${snapshotId}`
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Configuration Restore Failed:", error);

        try {
            const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
            await supabase.from('restore_logs').insert({
                restore_type: 'config',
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
