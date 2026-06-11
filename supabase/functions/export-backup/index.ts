// Deploy with: supabase functions deploy export-backup
// Set Secrets: supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...
//
// Exports data to JSON format for download to local storage

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.7.1"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Configuration tables to export
const CONFIG_TABLES = [
    'plants', 'units', 'sub_units', 'sample_definitions', 'parameters',
    'parameter_templates', 'shifts', 'operators', 'sample_categories',
    'product_types', 'app_settings', 'quality_targets', 'hourly_report_items',
    'cement_report_configurations', 'whatsapp_recipients'
];

serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'] });
    if (!access.ok) return access.response;

    const startTime = Date.now();

    try {
        const body = await req.json().catch(() => ({}));
        const exportType = body.type || 'config'; // 'config' | 'data' | 'full'
        const startDate = body.start_date || null;
        const endDate = body.end_date || null;
        const sampleIds = body.sample_ids || null;

        console.log(`📥 Starting Export (type: ${exportType})...`);

        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
            throw new Error("Missing Environment Variables");
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

        const exportData: Record<string, any> = {
            metadata: {
                exported_at: new Date().toISOString(),
                type: exportType,
                version: '1.0',
                source: 'CemLabQC'
            },
            config: {},
            data: {}
        };

        // Export Configuration
        if (exportType === 'config' || exportType === 'full') {
            console.log('📦 Exporting configuration tables...');

            for (const tableName of CONFIG_TABLES) {
                const { data, error } = await supabase
                    .from(tableName)
                    .select('*');

                if (error) {
                    console.error(`Error exporting ${tableName}:`, error);
                    continue;
                }

                exportData.config[tableName] = data || [];
            }
        }

        // Export Data (analysis_records)
        if (exportType === 'data' || exportType === 'full') {
            console.log('📊 Exporting data records...');

            let query = supabase.from('analysis_records').select('*');

            if (startDate) {
                query = query.gte('scheduled_time', startDate);
            }
            if (endDate) {
                query = query.lte('scheduled_time', endDate);
            }
            if (sampleIds && sampleIds.length > 0) {
                query = query.in('sample_definition_id', sampleIds);
            }

            const { data, error } = await query.order('scheduled_time', { ascending: false });

            if (error) {
                throw new Error(`Error exporting data: ${error.message}`);
            }

            exportData.data.analysis_records = data || [];
        }

        // Calculate statistics
        const configCount = Object.values(exportData.config)
            .reduce((sum: number, arr: any) => sum + (arr?.length || 0), 0);
        const dataCount = exportData.data.analysis_records?.length || 0;

        exportData.metadata.statistics = {
            config_tables: Object.keys(exportData.config).length,
            config_records: configCount,
            data_records: dataCount,
            total_records: configCount + dataCount
        };

        // Generate filename
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = `backup_${exportType}_${timestamp}.json`;

        return new Response(JSON.stringify(exportData, null, 2), {
            headers: {
                ...corsHeaders,
                'Content-Type': 'application/json',
                'Content-Disposition': `attachment; filename="${filename}"`
            }
        });

    } catch (error: any) {
        console.error("Export Failed:", error);

        return new Response(JSON.stringify({
            success: false,
            error: error.message
        }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
    }
})
