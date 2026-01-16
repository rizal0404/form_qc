// Deploy with: supabase functions deploy import-backup --no-verify-jwt
// Set Secrets: supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...
//
// ADMIN ONLY: Imports data from JSON file uploaded by user
// Creates snapshot before import for undo capability

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"

declare const Deno: any;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Tables that can be imported with their primary keys
const IMPORTABLE_TABLES: Record<string, string> = {
    'plants': 'id',
    'units': 'id',
    'sub_units': 'id',
    'sample_definitions': 'id',
    'parameters': 'id',
    'parameter_templates': 'id',
    'shifts': 'id',
    'operators': 'id',
    'sample_categories': 'id',
    'product_types': 'id',
    'app_settings': 'key',
    'quality_targets': 'id',
    'hourly_report_items': 'id',
    'analysis_records': 'id'
};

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

function validateBackupFile(data: any): { valid: boolean, errors: string[] } {
    const errors: string[] = [];

    if (!data.metadata) {
        errors.push('Missing metadata section');
    } else {
        if (!data.metadata.version) errors.push('Missing version in metadata');
        if (!data.metadata.type) errors.push('Missing type in metadata');
        if (!data.metadata.exported_at) errors.push('Missing exported_at in metadata');
    }

    if (!data.config && !data.data) {
        errors.push('Backup file must contain either config or data section');
    }

    return { valid: errors.length === 0, errors };
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    const startTime = Date.now();

    try {
        const body = await req.json();
        const mode = body.mode || 'preview'; // 'preview' or 'execute'
        const backupData = body.backup_data; // The parsed JSON from the uploaded file
        const selectedTables = body.tables || null; // Optional: specific tables to import

        console.log(`📤 Starting Import from Local File (mode: ${mode})...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
            throw new Error("Missing Environment Variables");
        }

        if (!backupData) {
            throw new Error("No backup data provided");
        }

        // Validate backup file structure
        const validation = validateBackupFile(backupData);
        if (!validation.valid) {
            return new Response(JSON.stringify({
                success: false,
                error: 'Invalid backup file format',
                details: validation.errors
            }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

        // Check admin role
        const authHeader = req.headers.get('authorization');
        const { isAdmin, userId } = await checkAdminRole(supabase, authHeader);

        if (!isAdmin) {
            return new Response(JSON.stringify({
                error: 'Unauthorized: Admin role required for import operations'
            }), {
                status: 403,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        // Build import summary
        const importSummary: Record<string, number> = {};
        const tablesToImport: string[] = [];

        // Process config tables
        if (backupData.config) {
            for (const [tableName, records] of Object.entries(backupData.config)) {
                if (!IMPORTABLE_TABLES[tableName]) continue;
                if (selectedTables && !selectedTables.includes(tableName)) continue;

                const recordArray = records as any[];
                if (recordArray && recordArray.length > 0) {
                    importSummary[tableName] = recordArray.length;
                    tablesToImport.push(tableName);
                }
            }
        }

        // Process data tables
        if (backupData.data) {
            for (const [tableName, records] of Object.entries(backupData.data)) {
                if (!IMPORTABLE_TABLES[tableName]) continue;
                if (selectedTables && !selectedTables.includes(tableName)) continue;

                const recordArray = records as any[];
                if (recordArray && recordArray.length > 0) {
                    importSummary[tableName] = recordArray.length;
                    tablesToImport.push(tableName);
                }
            }
        }

        const totalRecords = Object.values(importSummary).reduce((a, b) => a + b, 0);

        if (mode === 'preview') {
            return new Response(JSON.stringify({
                success: true,
                mode: 'preview',
                metadata: backupData.metadata,
                summary: importSummary,
                totalRecords,
                tablesToImport
            }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        // EXECUTE MODE: Create snapshot first
        console.log('📸 Creating snapshot before import...');

        const snapshotData: Record<string, any[]> = {};
        for (const tableName of tablesToImport) {
            const { data } = await supabase.from(tableName).select('*');
            snapshotData[tableName] = data || [];
        }

        const snapshotType = backupData.metadata.type === 'data' ? 'data' : 'config';
        const { data: snapshot, error: snapshotError } = await supabase
            .from('restore_snapshots')
            .insert({
                snapshot_type: snapshotType,
                created_by: userId,
                data: snapshotData,
                tables_affected: tablesToImport,
                record_count: Object.values(snapshotData).reduce((a, b) => a + b.length, 0)
            })
            .select('id')
            .single();

        let snapshotId: string | null = null;
        if (snapshotError) {
            console.error('Snapshot creation failed:', snapshotError);
        } else {
            snapshotId = snapshot.id;
            console.log(`✅ Snapshot created: ${snapshotId}`);
        }

        // Import data using MERGE strategy
        console.log('🔄 Importing data...');
        let importedCount = 0;
        const importResults: Record<string, { success: number, errors: number }> = {};

        const allData = { ...backupData.config, ...backupData.data };

        for (const tableName of tablesToImport) {
            const records = allData[tableName] as any[];
            if (!records || records.length === 0) continue;

            const primaryKey = IMPORTABLE_TABLES[tableName];
            importResults[tableName] = { success: 0, errors: 0 };

            for (const record of records) {
                const { error } = await supabase
                    .from(tableName)
                    .upsert(record, { onConflict: primaryKey });

                if (error) {
                    console.error(`Error importing to ${tableName}:`, error);
                    importResults[tableName].errors++;
                } else {
                    importResults[tableName].success++;
                    importedCount++;
                }
            }
        }

        // Log import operation
        await supabase.from('restore_logs').insert({
            restore_type: snapshotType,
            source: 'local',
            status: 'success',
            records_restored: importedCount,
            snapshot_id: snapshotId,
            message: `Imported ${importedCount} records from local file`,
            restored_by: userId,
            duration_ms: Date.now() - startTime
        });

        return new Response(JSON.stringify({
            success: true,
            mode: 'execute',
            snapshotId,
            totalRecords: importedCount,
            results: importResults,
            duration_ms: Date.now() - startTime,
            message: `Successfully imported ${importedCount} records. Snapshot ID: ${snapshotId}`
        }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });

    } catch (error: any) {
        console.error("Import Failed:", error);

        try {
            const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
            await supabase.from('restore_logs').insert({
                restore_type: 'config',
                source: 'local',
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
