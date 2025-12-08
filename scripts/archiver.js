
/**
 * ARCHIVER SCRIPT
 * 
 * Usage: node scripts/archiver.js
 * 
 * Flow:
 * 1. Connect to Hot DB (Supabase)
 * 2. Connect to Cold DB (Postgres)
 * 3. Select records older than 30 days
 * 4. Batch Insert to Cold DB
 * 5. If Insert Success -> Delete from Hot DB
 */

// NOTE: You need to install 'pg' and '@supabase/supabase-js' to run this script locally
// npm install pg @supabase/supabase-js

const { createClient } = require('@supabase/supabase-js');
const { Pool } = require('pg');

// --- CONFIGURATION ---
const HOT_DB_URL = process.env.SUPABASE_URL;
const HOT_DB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY; // Must use Service Role to bypass RLS/policies if needed
const COLD_DB_CONNECTION_STRING = process.env.ARCHIVE_DB_URL; // e.g., postgres://user:pass@host:5432/db
const RETENTION_DAYS = 30;
const BATCH_SIZE = 1000;

async function runArchiver() {
    console.log(`🚀 Starting Archiver Job... Cutoff: ${RETENTION_DAYS} days`);

    // 1. Init Clients
    const supabase = createClient(HOT_DB_URL, HOT_DB_KEY);
    const archivePool = new Pool({ connectionString: COLD_DB_CONNECTION_STRING });

    try {
        // Calculate Cutoff Date
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
        const cutoffISO = cutoffDate.toISOString();

        console.log(`📅 Archiving records older than: ${cutoffISO}`);

        // 2. Fetch Old Data from Hot DB
        // Using basic pagination or just limit for the job
        const { data: records, error } = await supabase
            .from('analysis_records')
            .select('*')
            .lt('scheduled_time', cutoffISO)
            .limit(BATCH_SIZE);

        if (error) throw new Error(`Supabase Fetch Error: ${error.message}`);
        
        if (!records || records.length === 0) {
            console.log("✅ No old records found to archive.");
            return;
        }

        console.log(`📦 Found ${records.length} records to archive.`);

        // 3. Insert into Cold DB (Transactional)
        const client = await archivePool.connect();
        try {
            await client.query('BEGIN');

            for (const record of records) {
                const queryText = `
                    INSERT INTO analysis_records_archive 
                    (id, sample_definition_id, scheduled_time, collected_time, status, shift, operator, values, notes, created_at)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                    ON CONFLICT (id) DO NOTHING
                `;
                const values = [
                    record.id, record.sample_definition_id, record.scheduled_time, 
                    record.collected_time, record.status, record.shift, 
                    record.operator, record.values, record.notes, record.created_at
                ];
                await client.query(queryText, values);
            }

            await client.query('COMMIT');
            console.log(`💾 Successfully inserted ${records.length} records to Archive DB.`);

        } catch (e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }

        // 4. Delete from Hot DB
        const idsToDelete = records.map(r => r.id);
        const { error: deleteError } = await supabase
            .from('analysis_records')
            .delete()
            .in('id', idsToDelete);

        if (deleteError) throw new Error(`Supabase Delete Error: ${deleteError.message}`);

        console.log(`🗑️  Deleted ${records.length} records from Hot DB.`);
        console.log(`✨ Archiving Cycle Complete.`);

    } catch (err) {
        console.error("❌ Archiver Failed:", err);
        process.exit(1);
    } finally {
        await archivePool.end();
    }
}

// Check environment variables before running
if (!HOT_DB_URL || !HOT_DB_KEY || !COLD_DB_CONNECTION_STRING) {
    console.error("Please set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and ARCHIVE_DB_URL env vars.");
} else {
    runArchiver();
}
