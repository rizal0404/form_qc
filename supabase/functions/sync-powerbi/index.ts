// Edge Function: sync-powerbi
// Deploy: supabase functions deploy sync-powerbi
// Purpose: Fetch data from Power BI Semantic Model and sync to lab_results

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

// Azure AD & Power BI Config (stored in Supabase Secrets)
const TENANT_ID = Deno.env.get("AZURE_TENANT_ID");
const CLIENT_ID = Deno.env.get("AZURE_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("AZURE_CLIENT_SECRET");
const DATASET_ID = Deno.env.get("POWERBI_DATASET_ID");
const GROUP_ID = Deno.env.get("POWERBI_GROUP_ID");

interface LabResultRow {
    date: string;
    day: number | null;
    unit: string;
    parameter_uji: string;
    value: number | null;
}

Deno.serve(async (req: Request) => {
    const corsHeaders = buildCorsHeaders(req);

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
    if (!access.ok) return access.response;

    try {
        // 1. Get Azure AD Access Token
        console.log("Getting Azure AD token...");
        const tokenResponse = await fetch(
            `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: CLIENT_ID!,
                    client_secret: CLIENT_SECRET!,
                    scope: 'https://analysis.windows.net/powerbi/api/.default',
                    grant_type: 'client_credentials',
                }),
            }
        );

        const tokenData = await tokenResponse.json();
        if (!tokenData.access_token) {
            throw new Error(`Azure auth failed: ${JSON.stringify(tokenData)}`);
        }
        console.log("Azure AD token obtained");

        // 2. Execute DAX Query against Power BI Semantic Model
        console.log("Executing DAX query...");
        const daxQuery = {
            queries: [{
                query: "EVALUATE 'OPC_PCC_QA'"
            }],
            serializerSettings: {
                includeNulls: true
            }
        };

        const pbiResponse = await fetch(
            `https://api.powerbi.com/v1.0/myorg/groups/${GROUP_ID}/datasets/${DATASET_ID}/executeQueries`,
            {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${tokenData.access_token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(daxQuery),
            }
        );

        const pbiData = await pbiResponse.json();
        if (pbiData.error) {
            throw new Error(`Power BI query failed: ${JSON.stringify(pbiData.error)}`);
        }

        console.log(`Power BI returned ${pbiData.results?.[0]?.tables?.[0]?.rows?.length || 0} rows`);

        // 3. Transform Power BI results to lab_results format
        // Column names from semantic model: Date, day, Unit, Parameter Uji, Value
        const rawRows = pbiData.results?.[0]?.tables?.[0]?.rows || [];

        const rows: LabResultRow[] = rawRows.map((r: any) => {
            // Power BI returns columns as 'TableName[ColumnName]'
            const dateVal = r['OPC_PCC_QA[Date]'];
            const dayVal = r['OPC_PCC_QA[day]'];
            const unitVal = r['OPC_PCC_QA[Unit]'];
            const paramVal = r['OPC_PCC_QA[Parameter Uji]'];  // Note: space, not underscore!
            const valueVal = r['OPC_PCC_QA[Value]'];

            // Format date to YYYY-MM-DD
            let dateStr = '';
            if (dateVal) {
                if (typeof dateVal === 'string') {
                    dateStr = dateVal.slice(0, 10);
                } else if (dateVal instanceof Date) {
                    dateStr = dateVal.toISOString().slice(0, 10);
                }
            }

            return {
                date: dateStr,
                day: dayVal != null ? Number(dayVal) : null,
                unit: String(unitVal ?? '').trim(),
                parameter_uji: String(paramVal ?? '').trim(),
                value: valueVal != null ? Number(valueVal) : null,
            };
        }).filter((r: LabResultRow) => {
            // Validate required fields and date format
            if (!r.date || !r.unit || !r.parameter_uji) return false;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return false;
            return true;
        });

        // Deduplicate rows - keep last occurrence for each (date, unit, parameter_uji)
        const dedupeMap = new Map<string, LabResultRow>();
        for (const row of rows) {
            const key = `${row.date}|${row.unit}|${row.parameter_uji}`;
            dedupeMap.set(key, row);  // Later entries overwrite earlier ones
        }
        const uniqueRows = Array.from(dedupeMap.values());

        console.log(`Transformed ${rows.length} valid rows, deduplicated to ${uniqueRows.length}`);

        if (uniqueRows.length === 0) {
            return new Response(JSON.stringify({
                ok: true,
                synced: 0,
                message: "No valid rows to sync",
                raw_count: rawRows.length,
                timestamp: new Date().toISOString()
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // 4. Upsert to Supabase
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const supabaseAdmin = createClient(supabaseUrl, serviceKey);

        const { error } = await supabaseAdmin
            .from("lab_results")
            .upsert(uniqueRows, {
                onConflict: "date,unit,parameter_uji",
                ignoreDuplicates: false
            });

        if (error) throw error;

        console.log(`Successfully synced ${uniqueRows.length} rows`);

        return new Response(JSON.stringify({
            ok: true,
            synced: uniqueRows.length,
            duplicates_removed: rows.length - uniqueRows.length,
            timestamp: new Date().toISOString()
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (e: any) {
        console.error("Sync error:", e);
        return new Response(JSON.stringify({
            ok: false,
            error: e.message
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
