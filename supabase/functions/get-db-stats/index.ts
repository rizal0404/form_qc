// Deploy with: supabase functions deploy get-db-stats
// Set secrets: supabase secrets set SUPABASE_DB_URL=postgres://...
// This function returns database size statistics for both Supabase and Neon

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { Client } from "https://deno.land/x/postgres@v0.17.0/mod.ts"

declare const Deno: any;

const NEON_DB_URL = (Deno as any).env.get('NEON_DB_URL');
const SUPABASE_DB_URL = (Deno as any).env.get('SUPABASE_DB_URL');

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface DbStats {
    supabase_bytes: number | null;
    supabase_size: string | null;
    neon_bytes: number | null;
    neon_size: string | null;
    supabase_online: boolean;
    neon_online: boolean;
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

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders })
    }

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
    } else {
        console.warn("SUPABASE_DB_URL not set");
    }

    // Query Neon database size
    if (NEON_DB_URL) {
        const result = await getDbSize(NEON_DB_URL);
        stats.neon_online = result.online;
        if (result.online && result.bytes > 0) {
            stats.neon_bytes = result.bytes;
            stats.neon_size = formatBytes(result.bytes);
        }
    } else {
        console.warn("NEON_DB_URL not set");
    }

    return new Response(JSON.stringify(stats), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
})
