
// Follow this guide to deploy: https://supabase.com/docs/guides/functions/deploy
// 1. supabase functions new read-archive
// 2. Paste this code
// 3. supabase secrets set NEON_DB_URL=postgres://...
// 4. supabase functions deploy read-archive

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

// Get connection string from Supabase Vault/Secrets
const NEON_DB_URL = (Deno as any).env.get('NEON_DB_URL')!

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders })
  }

  const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'] });
  if (!access.ok) return access.response;

  try {
    const { sample_definition_id, start_date, end_date } = await req.json()

    if (!NEON_DB_URL) {
        throw new Error("NEON_DB_URL is not set in Edge Function Secrets");
    }

    // Connect to Neon
    const client = new Client(NEON_DB_URL)
    await client.connect()

    // Query Data
    const result = await client.queryObject(
      `SELECT 
        id, sample_definition_id, scheduled_time, collected_time, 
        status, shift, operator, "values", notes 
       FROM analysis_records_archive 
       WHERE sample_definition_id = $1 
       AND scheduled_time >= $2 
       AND scheduled_time <= $3
       ORDER BY scheduled_time DESC`,
      [sample_definition_id, start_date, end_date]
    )

    await client.end()

    return new Response(JSON.stringify(result.rows), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error(error)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
