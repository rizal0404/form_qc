// Edge Function: import-labhar
// Deploy: supabase functions deploy import-labhar
// Purpose: Receive CSV rows, validate, and upsert to lab_results table

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

interface LabResultRow {
    date: string;
    day: number | null;
    unit: string;
    parameter_uji: string;
    value: number | null;
    source_file?: string;
    batch_id?: string;
}

Deno.serve(async (req: Request) => {
    const corsHeaders = buildCorsHeaders(req);

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
    if (!access.ok) return access.response;

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
        const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const supabaseAdmin = createClient(supabaseUrl, serviceKey);

        const { rows } = await req.json();

        if (!Array.isArray(rows) || rows.length === 0) {
            return new Response(JSON.stringify({
                ok: false,
                message: "rows kosong atau tidak valid"
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // Validate and normalize each row
        const cleaned: LabResultRow[] = rows
            .map((r: any) => ({
                date: String(r.date ?? "").slice(0, 10),
                day: r.day == null || r.day === "" ? null : Number(r.day),
                unit: String(r.unit ?? "").trim(),
                parameter_uji: String(r.parameter_uji ?? "").trim(),
                value: r.value == null || r.value === "" ? null : Number(r.value),
                source_file: r.source_file ?? null,
                batch_id: r.batch_id ?? null,
            }))
            .filter((r: LabResultRow) => {
                // Validate required fields
                if (!r.date || !r.unit || !r.parameter_uji) return false;
                // Validate date format (YYYY-MM-DD)
                if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return false;
                return true;
            });

        if (cleaned.length === 0) {
            return new Response(JSON.stringify({
                ok: false,
                message: "Tidak ada data valid setelah validasi",
                received: rows.length,
                valid: 0
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // Upsert with conflict handling on unique constraint
        const { error } = await supabaseAdmin
            .from("lab_results")
            .upsert(cleaned, {
                onConflict: "date,unit,parameter_uji",
                ignoreDuplicates: false  // Update on conflict
            });

        if (error) {
            console.error("Upsert error:", error);
            throw error;
        }

        return new Response(JSON.stringify({
            ok: true,
            inserted_or_updated: cleaned.length,
            received: rows.length,
            skipped: rows.length - cleaned.length
        }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

    } catch (e: any) {
        console.error("Import error:", e);
        return new Response(JSON.stringify({
            ok: false,
            error: String(e.message || e)
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
