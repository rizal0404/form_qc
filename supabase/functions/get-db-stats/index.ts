// Deploy with: supabase functions deploy get-db-stats
// Set secrets: supabase secrets set SUPABASE_DB_URL=postgres://...
// This function returns database size statistics for both Supabase and Neon

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"
import { buildCorsHeaders, requirePrivilegedAccess } from "../_shared/security.ts";

declare const Deno: any;

const NEON_DB_URL = (Deno as any).env.get('NEON_DB_URL');
const SUPABASE_DB_URL = (Deno as any).env.get('SUPABASE_DB_URL');

interface DbStats {
    supabase_bytes: number | null;
    supabase_size: string | null;
    neon_bytes: number | null;
    neon_size: string | null;
    supabase_online: boolean;
    neon_online: boolean;
    history?: {
        date: string;
        supabase_bytes: number;
        neon_bytes: number;
    }[];
}

// Helper function to format bytes
function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// Query database size using direct Postgres connection
async function getDbSize(dbUrl: string): Promise<{ bytes: number; online: boolean }> {
    const client = new Client(dbUrl);
    try {
        await client.connect();

        // Try pg_database_size first
        try {
            const result = await client.queryObject(`
                SELECT pg_database_size(current_database())::bigint as size_bytes
            `);
            if (result.rows.length > 0) {
                const row = result.rows[0] as { size_bytes: string };
                await client.end();
                return { bytes: parseInt(row.size_bytes), online: true };
            }
        } catch {
            // Fallback to table size estimation if pg_database_size fails
            const result = await client.queryObject(`
                SELECT COALESCE(SUM(pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(tablename))), 0)::bigint as total_bytes
                FROM pg_tables 
                WHERE schemaname = 'public'
            `);
            if (result.rows.length > 0) {
                const row = result.rows[0] as { total_bytes: string };
                await client.end();
                return { bytes: parseInt(row.total_bytes) || 0, online: true };
            }
        }

        await client.end();
        return { bytes: 0, online: true };
    } catch (error) {
        console.error("DB query error:", error);
        try { await client.end(); } catch { }
        return { bytes: 0, online: false };
    }
}

// Record history and fetch stats
async function recordAndFetchHistory(supabaseUrl: string, stats: DbStats) {
    const client = new Client(supabaseUrl);
    try {
        await client.connect();

        // 1. Record today's stats for Supabase
        if (stats.supabase_bytes !== null) {
            await client.queryArray(`
                INSERT INTO public.database_storage_history (service, size_bytes, recorded_date)
                VALUES ($1, $2, CURRENT_DATE)
                ON CONFLICT (service, recorded_date) 
                DO UPDATE SET size_bytes = EXCLUDED.size_bytes, created_at = now()
            `, ['supabase', stats.supabase_bytes]);
        }

        // 2. Record today's stats for Neon
        if (stats.neon_bytes !== null) {
            await client.queryArray(`
                INSERT INTO public.database_storage_history (service, size_bytes, recorded_date)
                VALUES ($1, $2, CURRENT_DATE)
                ON CONFLICT (service, recorded_date) 
                DO UPDATE SET size_bytes = EXCLUDED.size_bytes, created_at = now()
            `, ['neon', stats.neon_bytes]);
        }

        // 3. Fetch last 30 days history
        const result = await client.queryObject(`
            WITH dates AS (
                SELECT DISTINCT recorded_date 
                FROM public.database_storage_history 
                ORDER BY recorded_date DESC 
                LIMIT 30
            )
            SELECT 
                d.recorded_date as date,
                COALESCE((SELECT size_bytes FROM public.database_storage_history WHERE service = 'supabase' AND recorded_date = d.recorded_date), 0)::bigint as supabase_bytes,
                COALESCE((SELECT size_bytes FROM public.database_storage_history WHERE service = 'neon' AND recorded_date = d.recorded_date), 0)::bigint as neon_bytes
            FROM dates d
            ORDER BY d.recorded_date ASC
        `);

        stats.history = (result.rows as any[]).map(row => ({
            date: row.date,
            supabase_bytes: parseInt(row.supabase_bytes),
            neon_bytes: parseInt(row.neon_bytes)
        }));

        await client.end();
    } catch (error) {
        console.error("Error recording/fetching history:", error);
        try { await client.end(); } catch { }
    }
}

serve(async (req) => {
    const corsHeaders = buildCorsHeaders(req);

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
    }

    const access = await requirePrivilegedAccess(req, { roles: ['admin', 'manager'], allowCron: true });
    if (!access.ok) return access.response;

    const stats: DbStats = {
        supabase_bytes: null,
        supabase_size: null,
        neon_bytes: null,
        neon_size: null,
        supabase_online: false,
        neon_online: false,
    };

    // Query Supabase database size
    if (SUPABASE_DB_URL) {
        const result = await getDbSize(SUPABASE_DB_URL);
        stats.supabase_online = result.online;
        if (result.online && result.bytes > 0) {
            stats.supabase_bytes = result.bytes;
            stats.supabase_size = formatBytes(result.bytes);
        }
    }

    // Query Neon database size
    if (NEON_DB_URL) {
        const result = await getDbSize(NEON_DB_URL);
        stats.neon_online = result.online;
        if (result.online && result.bytes > 0) {
            stats.neon_bytes = result.bytes;
            stats.neon_size = formatBytes(result.bytes);
        }
    }

    // Record history and fetch last 30 days if Supabase is connected
    if (SUPABASE_DB_URL) {
        await recordAndFetchHistory(SUPABASE_DB_URL, stats);
    }

    return new Response(JSON.stringify(stats), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
})
