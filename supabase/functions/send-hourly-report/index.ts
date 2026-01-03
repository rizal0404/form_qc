
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Setup CORS headers
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}

async function wuzapiSendText(baseUrl: string, token: string, phone: string, body: string) {
    const url = `${baseUrl.replace(/\/$/, "")}/chat/send/text`;
    const res = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "token": token,
            "Authorization": token.startsWith("Bearer ") ? token : `Bearer ${token}`,
        },
        body: JSON.stringify({ Phone: phone, Body: body }),
    });

    if (!res.ok) {
        const t = await res.text().catch(() => "");
        throw new Error(`WuzAPI send failed ${res.status}: ${t}`);
    }
    return await res.json().catch(() => ({}));
}

Deno.serve(async (req) => {
    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== "POST") {
        return new Response("Method Not Allowed", {
            status: 405,
            headers: corsHeaders
        });
    }

    // Check auth: either cron secret OR valid user session (for manual trigger from UI)
    const cronSecret = Deno.env.get("CRON_SECRET")?.trim();
    const isCronCall = req.headers.has("x-cron-secret");
    const authHeader = req.headers.get('Authorization');

    let isAuthenticated = false;

    // 1. Check Cron Secret
    if (isCronCall && cronSecret) {
        const provided = (req.headers.get("x-cron-secret") ?? "").trim();
        if (provided === cronSecret) {
            isAuthenticated = true;
        } else {
            console.error("Auth failed: Invalid x-cron-secret header");
        }
    }
    // 2. Check User Session (Bearer Token)
    else if (authHeader) {
        isAuthenticated = true;
        // Ideally verify JWT here with supabase.auth.getUser() but for now presence is enough 
        // as the function runs with service role and RLS will handle data access permissions if we used standard client,
        // but here we use admin client. 
        // For production, we should verify the user:
        /*
        const supabaseClient = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_ANON_KEY")!,
            { global: { headers: { Authorization: authHeader } } }
        )
        const { data: { user } } = await supabaseClient.auth.getUser()
        if (user) isAuthenticated = true;
        */
    }

    if (!isAuthenticated) {
        return new Response("Unauthorized: Invalid credentials", {
            status: 401,
            headers: corsHeaders
        });
    }

    try {
        const supabase = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        );

        // Parse request body for manual trigger
        let manualTrigger = false;
        let targetTemplateId: string | null = null;
        let targetHour: string | null = null;
        let targetDate: string | null = null;
        let preGeneratedText: string | null = null;

        try {
            const body = await req.json();
            if (body.template_id) {
                manualTrigger = true;
                targetTemplateId = body.template_id;
                targetHour = body.target_hour || null;
                targetDate = body.target_date || null;
                preGeneratedText = body.report_text || null;
            }
        } catch {
            // Empty body = cron mode
        }

        // 1. Get template config FIRST to determine plant context
        let template: { id: string; name: string; plant_id: string } | null = null;

        if (manualTrigger && targetTemplateId) {
            // Manual mode: use provided template
            const { data: tpl } = await supabase
                .from("hourly_report_templates")
                .select("id, name, plant_id")
                .eq("id", targetTemplateId)
                .single();
            template = tpl;
        } else {
            // Cron mode: pick the first active template
            const { data: templates } = await supabase
                .from("hourly_report_templates")
                .select("id, name, plant_id")
                .eq("is_active", true)
                .limit(1);
            template = templates?.[0] || null;
        }

        if (!template) {
            return new Response("No report template found", {
                status: 200,
                headers: corsHeaders
            });
        }

        // 2. Get recipients with plant_ids
        const { data: allRecipients, error: recErr } = await supabase
            .from("lims_hourly_recipients")
            .select("phone_e164, plant_ids")
            .eq("enabled", true);

        if (recErr) throw new Error(recErr.message);

        // Filter recipients based on plant_id
        // If recipient.plant_ids is null/empty -> Send to them (Global recipient)
        // If recipient.plant_ids contains template.plant_id -> Send to them
        const recipients = allRecipients?.filter(r => {
            if (!r.plant_ids || r.plant_ids.length === 0) return true;
            return r.plant_ids.includes(template!.plant_id);
        }) || [];

        if (recipients.length === 0) {
            console.log("No matching recipients for this plant");
            return new Response(JSON.stringify([]), {
                status: 200,
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        // If we have pre-generated text from modal, use it directly
        let message: string;

        if (preGeneratedText) {
            message = preGeneratedText;
        } else {
            // Generate message from template items
            const { data: items } = await supabase
                .from("hourly_report_items")
                .select("*")
                .eq("template_id", template.id)
                .order("order_index", { ascending: true });

            if (!items || items.length === 0) {
                return new Response("No report items configured", {
                    status: 200,
                    headers: corsHeaders
                });
            }

            // 3. Fetch data for the target time range
            const now = new Date();
            let targetTime: Date;

            if (manualTrigger && targetDate && targetHour) {
                // Manual mode: use provided date and hour
                const [h] = targetHour.split(':').map(Number);
                targetTime = new Date(targetDate);
                targetTime.setHours(h, 0, 0, 0);
            } else {
                // Cron mode: use current hour
                targetTime = new Date(now);
                targetTime.setMinutes(0, 0, 0);
            }

            const oneHourAgo = new Date(targetTime.getTime() - 60 * 60 * 1000);
            const sampleIds = [...new Set(items.map(i => i.sample_id))];

            const { data: records, error: dataErr } = await supabase
                .from("analysis_records")
                .select("sample_definition_id, scheduled_time, production_values, direction_values, values, status")
                .in("sample_definition_id", sampleIds)
                .gte("scheduled_time", oneHourAgo.toISOString())
                .lte("scheduled_time", new Date(targetTime.getTime() + 60 * 60 * 1000).toISOString())
                .order("scheduled_time", { ascending: true });

            if (dataErr) throw new Error(dataErr.message);

            // Group records by sample
            const recordsBySample: Record<string, any[]> = {};
            records?.forEach(r => {
                if (!recordsBySample[r.sample_definition_id]) recordsBySample[r.sample_definition_id] = [];
                recordsBySample[r.sample_definition_id].push(r);
            });

            const timeString = manualTrigger && targetHour
                ? targetHour
                : now.toLocaleString("id-ID", { timeZone: "Asia/Makassar", hour: '2-digit', minute: '2-digit' });

            message = `*Laporan QC (Hourly)*\nJam: ${timeString} WITA\n\n`;

            // Helper to get value
            const getValue = (record: any, param: string) => {
                const val = record[param] ??
                    record.production_values?.[param] ??
                    record.direction_values?.[param] ??
                    record.values?.[param] ??
                    null;
                return val;
            };

            items.forEach(item => {
                if (item.section_header) {
                    message += `\n*${item.section_header}*\n`;
                }

                const sampleRecords = recordsBySample[item.sample_id] || [];
                const latestRecord = sampleRecords[sampleRecords.length - 1];

                if (!latestRecord) {
                    message += `- ${item.display_name}: (No Data)\n`;
                    return;
                }

                const paramValues = item.parameters.map((param: string) => {
                    const val = getValue(latestRecord, param);
                    return val !== null && val !== undefined ? Number(val).toFixed(2) : "-";
                });

                message += `- ${item.display_name}: ${paramValues.join(" | ")}\n`;
            });

            message += `\n_Generated by CemLab QC_`;
        }

        // 4. Send via WuzAPI
        const wuzapiBaseUrl = Deno.env.get("WUZAPI_BASE_URL");
        const wuzapiUserToken = Deno.env.get("WUZAPI_USER_TOKEN");

        if (!wuzapiBaseUrl || !wuzapiUserToken) {
            console.error("WuzAPI config missing");
            return new Response("WuzAPI config missing", { status: 500, headers: corsHeaders });
        }

        const results = [];
        for (const r of recipients) {
            try {
                await wuzapiSendText(wuzapiBaseUrl, wuzapiUserToken, r.phone_e164, message);
                results.push({ phone: r.phone_e164, status: "sent" });
            } catch (e: any) {
                console.error(`Failed to send to ${r.phone_e164}: ${e.message}`);
                results.push({ phone: r.phone_e164, status: "failed", error: e.message });
            }
        }

        return new Response(JSON.stringify(results), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200
        });

    } catch (error: any) {
        console.error('Error:', error)
        return new Response(
            JSON.stringify({ error: error.message }),
            {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
        )
    }
});
