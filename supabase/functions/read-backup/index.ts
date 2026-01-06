
// Deploy with: supabase functions deploy read-backup
// Set Secrets: supabase secrets set NEON_DB_URL=postgres://...
// 
// This function reads from the Neon backup database for failover scenarios
// when Supabase primary database is unavailable.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"

declare const Deno: any;

const NEON_DB_URL = (Deno as any).env.get('NEON_DB_URL')!;

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    try {
        const body = await req.json();
        const { table, sample_definition_id, start_date, end_date } = body;

        if (!NEON_DB_URL) {
            throw new Error("NEON_DB_URL is not set in Edge Function Secrets");
        }

        const client = new Client(NEON_DB_URL);
        await client.connect();

        let result;

        switch (table) {
            case 'analysis_records':
            case undefined: // Default to analysis_records for backward compatibility
                result = await client.queryObject(
                    `SELECT 
                        id, sample_definition_id, scheduled_time, collected_time, 
                        status, shift, operator, "values", notes 
                     FROM analysis_records_backup 
                     WHERE sample_definition_id = $1 
                     AND scheduled_time >= $2 
                     AND scheduled_time <= $3
                     ORDER BY scheduled_time DESC`,
                    [sample_definition_id, start_date, end_date]
                );
                break;

            case 'sample_definitions':
                result = await client.queryObject(
                    `SELECT * FROM sample_definitions_backup 
                     WHERE is_active = true
                     ORDER BY name`
                );
                break;

            case 'parameters':
                if (sample_definition_id) {
                    result = await client.queryObject(
                        `SELECT * FROM parameters_backup 
                         WHERE sample_definition_id = $1
                         ORDER BY order_index`,
                        [sample_definition_id]
                    );
                } else {
                    result = await client.queryObject(
                        `SELECT * FROM parameters_backup ORDER BY order_index`
                    );
                }
                break;

            default:
                throw new Error(`Unknown table: ${table}`);
        }

        await client.end();

        return new Response(JSON.stringify(result.rows), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

    } catch (error: any) {
        console.error(error);
        return new Response(JSON.stringify({ error: error.message }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 400,
        });
    }
})
