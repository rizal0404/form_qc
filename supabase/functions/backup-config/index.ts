// Deploy with: supabase functions deploy backup-config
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

// Configuration tables to backup
const CONFIG_TABLES = [
    { source: 'plants', backup: 'plants_backup', columns: ['id', 'name'] },
    { source: 'units', backup: 'units_backup', columns: ['id', 'plant_id', 'name'] },
    { source: 'sub_units', backup: 'sub_units_backup', columns: ['id', 'unit_id', 'name'] },
    { source: 'sample_definitions', backup: 'sample_definitions_backup', columns: ['id', 'sub_unit_id', 'name', 'category', 'product_type', 'schedule_interval_hours', 'is_active'] },
    { source: 'parameters', backup: 'parameters_backup', columns: ['id', 'sample_definition_id', 'name', 'code', 'unit', 'is_calculated', 'formula', 'order_index', 'min_valid', 'max_valid', 'is_displayed_on_card', 'parameter_type'] },
    { source: 'parameter_templates', backup: 'parameter_templates_backup', columns: ['id', 'name', 'code', 'unit', 'is_calculated', 'formula', 'category'] },
    { source: 'shifts', backup: 'shifts_backup', columns: ['id', 'name', 'code', 'start_time', 'end_time'] },
    { source: 'operators', backup: 'operators_backup', columns: ['id', 'name', 'employee_code', 'is_active'] },
    { source: 'sample_categories', backup: 'sample_categories_backup', columns: ['id', 'name'] },
    { source: 'product_types', backup: 'product_types_backup', columns: ['id', 'name'] },
    { source: 'app_settings', backup: 'app_settings_backup', columns: ['key', 'value', 'description'], primaryKey: 'key' },
    { source: 'quality_targets', backup: 'quality_targets_backup', columns: ['id', 'sample_definition_id', 'parameter_code', 'target_value', 'min_value', 'max_value', 'target_category'] },
];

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
    let totalSynced = 0;
    const tableResults: Record<string, number> = {};

    try {
        console.log(`🔧 Starting Configuration Backup...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !NEON_DB_URL) {
            throw new Error("Missing Environment Variables");
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
        const neonClient = new Client(NEON_DB_URL);
        await neonClient.connect();

        try {
            for (const table of CONFIG_TABLES) {
                console.log(`📦 Backing up ${table.source}...`);

                // Fetch all data from source table
                const { data, error } = await supabase
                    .from(table.source)
                    .select(table.columns.join(','))
                    .limit(BATCH_SIZE);

                if (error) {
                    console.error(`Error fetching ${table.source}:`, error);
                    continue;
                }

                if (!data || data.length === 0) {
                    tableResults[table.source] = 0;
                    continue;
                }

                // Build upsert query for each record
                const primaryKey = (table as any).primaryKey || 'id';

                for (const record of data) {
                    const columns = table.columns.join(', ');
                    const placeholders = table.columns.map((_, i) => `$${i + 1}`).join(', ');
                    const updateSet = table.columns
                        .filter(col => col !== primaryKey)
                        .map(col => `${col} = EXCLUDED.${col}`)
                        .join(', ');

                    const values = table.columns.map(col => record[col]);

                    await neonClient.queryObject(`
                        INSERT INTO ${table.backup} (${columns}, updated_at)
                        VALUES (${placeholders}, NOW())
                        ON CONFLICT (${primaryKey}) DO UPDATE SET
                            ${updateSet},
                            updated_at = NOW()
                    `, values);
                }

                tableResults[table.source] = data.length;
                totalSynced += data.length;
            }

            // Update last backup timestamp
            await supabase.from('app_settings')
                .upsert({
                    key: 'last_config_backup',
                    value: new Date().toISOString(),
                    description: 'Last configuration backup timestamp'
                });

            // Log to backup_sync_logs
            await supabase.from('backup_sync_logs').insert({
                status: 'success',
                message: `Configuration backup completed: ${totalSynced} records`,
                records_moved: totalSynced,
                records_deleted: 0,
                duration_ms: Date.now() - startTime
            });

        } finally {
            await neonClient.end();
        }

        return new Response(JSON.stringify({
            success: true,
            type: 'config',
            totalRecords: totalSynced,
            tables: tableResults,
            duration_ms: Date.now() - startTime,
            message: `Successfully backed up ${totalSynced} configuration records`
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Configuration Backup Failed:", error);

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
