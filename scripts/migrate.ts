/**
 * ============================================================================
 * CEMLAB QC — DATA MIGRATION SCRIPT
 * ============================================================================
 * Migrasi data dari Supabase ke local PostgreSQL.
 *
 * Cara pakai:
 *   cd scripts
 *   npm install
 *   cp .env.example .env   # Isi Supabase URL, Service Key, dan DATABASE_URL
 *   npm run migrate         # Export + Import
 *   npm run export-only     # Hanya export ke file JSON
 *   npm run import-only     # Hanya import dari file JSON
 * ============================================================================
 */

import 'dotenv/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

// ──────────────────────────────────────────────
// CONFIG
// ──────────────────────────────────────────────

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY!;
const DATABASE_URL = process.env.DATABASE_URL!;
const DEFAULT_PASSWORD = process.env.DEFAULT_USER_PASSWORD || 'CemLab2026!';

const EXPORT_DIR = path.join(__dirname, 'export_data');

// Tables to migrate, in dependency order (parents first)
const TABLES: TableConfig[] = [
    // Organisasi
    { name: 'plants', orderBy: 'name' },
    { name: 'units', orderBy: 'name' },
    { name: 'sub_units', orderBy: 'name' },
    { name: 'shifts', orderBy: 'code' },
    { name: 'operators', orderBy: 'name' },
    { name: 'sample_categories', orderBy: 'name' },
    { name: 'product_types', orderBy: 'name' },

    // Sampel & Parameter
    { name: 'sample_definitions', orderBy: 'name' },
    { name: 'parameters', orderBy: 'order_index' },
    { name: 'parameter_templates', orderBy: 'name' },

    // User Profiles (from Supabase — no password, will recreate)
    { name: 'user_profiles', orderBy: 'full_name', isUserData: true },

    // Data Analisis
    { name: 'analysis_records', orderBy: 'scheduled_time', batchSize: 500 },

    // Quality Targets
    { name: 'quality_targets', orderBy: 'id' },

    // Pengaturan
    { name: 'app_settings', orderBy: 'key', primaryKey: 'key' },

    // Logs
    { name: 'backup_sync_logs', orderBy: 'executed_at' },
    { name: 'export_logs', orderBy: 'executed_at' },

    // Reports
    { name: 'hourly_report_templates', orderBy: 'name' },
    { name: 'hourly_report_items', orderBy: 'order_index' },
    { name: 'lims_hourly_recipients', orderBy: 'id' },
    { name: 'executive_report_config', orderBy: 'id' },
    { name: 'executive_report_notes', orderBy: 'id' },

    // Silo & Dust
    { name: 'silo_destinations', orderBy: 'display_order' },
    { name: 'dust_destinations', orderBy: 'display_order' },

    // Moisture
    { name: 'moisture_block_materials', orderBy: 'display_order' },

    // Control Samples
    { name: 'control_sample_types', orderBy: 'display_order' },
    { name: 'control_sample_parameters', orderBy: 'order_index' },
    { name: 'control_sample_true_values', orderBy: 'effective_date' },
    { name: 'control_sample_records', orderBy: 'analysis_date' },
    { name: 'control_sample_config', orderBy: 'id' },

    // Abnormality
    { name: 'abnormality_categories', orderBy: 'display_order' },
    { name: 'abnormality_records', orderBy: 'display_order' },
    { name: 'analysis_abnormalities', orderBy: 'created_at' },
    { name: 'abnormality_spider_config', orderBy: 'display_order' },

    // Others
    { name: 'cement_report_conf', orderBy: 'id' },
    { name: 'lab_results', orderBy: 'date' },
    { name: 'database_storage_history', orderBy: 'recorded_date' },
];

interface TableConfig {
    name: string;
    orderBy: string;
    batchSize?: number;
    primaryKey?: string;
    isUserData?: boolean;
}

// ──────────────────────────────────────────────
// PHASE 1: EXPORT FROM SUPABASE
// ──────────────────────────────────────────────

async function exportFromSupabase() {
    console.log('\n📤 PHASE 1: EXPORT FROM SUPABASE');
    console.log('━'.repeat(50));

    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
        console.error('❌ Set SUPABASE_URL and SUPABASE_SERVICE_KEY in .env');
        process.exit(1);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
        auth: { persistSession: false },
    });

    // Create export directory
    if (!fs.existsSync(EXPORT_DIR)) {
        fs.mkdirSync(EXPORT_DIR, { recursive: true });
    }

    const summary: Record<string, number> = {};

    for (const table of TABLES) {
        try {
            const rows = await fetchAllRows(supabase, table);
            const filePath = path.join(EXPORT_DIR, `${table.name}.json`);
            fs.writeFileSync(filePath, JSON.stringify(rows, null, 2));
            summary[table.name] = rows.length;
            console.log(`  ✅ ${table.name}: ${rows.length} rows`);
        } catch (err: any) {
            // Table might not exist if migration was never run
            if (err.message?.includes('does not exist') || err.code === '42P01') {
                console.log(`  ⏭️  ${table.name}: table not found, skipping`);
                summary[table.name] = 0;
            } else {
                console.error(`  ❌ ${table.name}: ${err.message}`);
                summary[table.name] = -1;
            }
        }
    }

    // Also export user list from Supabase Auth
    try {
        const { data: authUsers, error } = await supabase.auth.admin.listUsers();
        if (error) throw error;
        const filePath = path.join(EXPORT_DIR, '_auth_users.json');
        fs.writeFileSync(filePath, JSON.stringify(authUsers.users, null, 2));
        console.log(`  ✅ _auth_users (Supabase Auth): ${authUsers.users.length} users`);
        summary['_auth_users'] = authUsers.users.length;
    } catch (err: any) {
        console.log(`  ⚠️  Cannot export auth users: ${err.message}`);
        console.log('     (Expected if using anon key instead of service key)');
    }

    // Write summary
    fs.writeFileSync(
        path.join(EXPORT_DIR, '_summary.json'),
        JSON.stringify({ exportedAt: new Date().toISOString(), tables: summary }, null, 2)
    );

    console.log(`\n📦 Export selesai! Data tersimpan di: ${EXPORT_DIR}`);
    return summary;
}

async function fetchAllRows(supabase: SupabaseClient, table: TableConfig): Promise<any[]> {
    const batchSize = table.batchSize || 1000;
    const allRows: any[] = [];
    let offset = 0;

    while (true) {
        const { data, error } = await supabase
            .from(table.name)
            .select('*')
            .order(table.orderBy)
            .range(offset, offset + batchSize - 1);

        if (error) throw error;
        if (!data || data.length === 0) break;

        allRows.push(...data);
        offset += batchSize;
        if (data.length < batchSize) break;
    }

    return allRows;
}

// ──────────────────────────────────────────────
// PHASE 2: IMPORT TO LOCAL POSTGRESQL
// ──────────────────────────────────────────────

async function importToLocal() {
    console.log('\n📥 PHASE 2: IMPORT TO LOCAL POSTGRESQL');
    console.log('━'.repeat(50));

    if (!DATABASE_URL) {
        console.error('❌ Set DATABASE_URL in .env');
        process.exit(1);
    }

    if (!fs.existsSync(EXPORT_DIR)) {
        console.error(`❌ Export directory not found: ${EXPORT_DIR}`);
        console.error('   Run export first: npm run export-only');
        process.exit(1);
    }

    const pool = new Pool({ connectionString: DATABASE_URL });

    try {
        // Test connection
        await pool.query('SELECT NOW()');
        console.log('  ✅ Database connected\n');

        // Import auth users first (create local users with default password)
        await importAuthUsers(pool);

        // Import each table
        for (const table of TABLES) {
            await importTable(pool, table);
        }

        // Update sequences
        await updateSequences(pool);

        console.log('\n✅ Import selesai!');
    } finally {
        await pool.end();
    }
}

async function importAuthUsers(pool: Pool) {
    const authFile = path.join(EXPORT_DIR, '_auth_users.json');
    const profileFile = path.join(EXPORT_DIR, 'user_profiles.json');

    // Try auth users file first
    if (fs.existsSync(authFile)) {
        const authUsers = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
        console.log(`  👤 Importing ${authUsers.length} auth users...`);

        // Hash the default password once
        const bcrypt = await import('bcryptjs' as string).catch(() => null);
        let passwordHash: string;

        if (bcrypt) {
            passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 12);
        } else {
            // Fallback: use Node crypto (less secure but works without bcrypt)
            passwordHash = crypto.createHash('sha256').update(DEFAULT_PASSWORD).digest('hex');
            console.log('  ⚠️  bcrypt not found, using SHA256 hash (install bcryptjs for proper hashing)');
        }

        for (const user of authUsers) {
            try {
                await pool.query(
                    `INSERT INTO users (id, email, password_hash, created_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
                    [user.id, user.email, passwordHash, user.created_at || new Date().toISOString()]
                );
            } catch (err: any) {
                if (err.code !== '23505') { // Skip duplicates
                    console.error(`    ⚠️  User ${user.email}: ${err.message}`);
                }
            }
        }
        console.log(`  ✅ _auth_users: ${authUsers.length} users imported (password: ${DEFAULT_PASSWORD})`);
        return;
    }

    // Fallback: create users from user_profiles
    if (fs.existsSync(profileFile)) {
        const profiles = JSON.parse(fs.readFileSync(profileFile, 'utf-8'));
        console.log(`  👤 Creating ${profiles.length} users from profiles (no auth data available)...`);

        const bcrypt = await import('bcryptjs' as string).catch(() => null);
        let passwordHash: string;
        if (bcrypt) {
            passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 12);
        } else {
            passwordHash = crypto.createHash('sha256').update(DEFAULT_PASSWORD).digest('hex');
        }

        for (const profile of profiles) {
            try {
                // Create user entry
                const email = profile.email || `${profile.id}@cemlab.local`;
                await pool.query(
                    `INSERT INTO users (id, email, password_hash)
           VALUES ($1, $2, $3)
           ON CONFLICT (id) DO NOTHING`,
                    [profile.id, email, passwordHash]
                );
            } catch (err: any) {
                if (err.code !== '23505') {
                    console.error(`    ⚠️  Profile ${profile.full_name}: ${err.message}`);
                }
            }
        }
        console.log(`  ✅ Users created from profiles (password: ${DEFAULT_PASSWORD})`);
    }
}

async function importTable(pool: Pool, table: TableConfig) {
    const filePath = path.join(EXPORT_DIR, `${table.name}.json`);

    if (!fs.existsSync(filePath)) {
        console.log(`  ⏭️  ${table.name}: no export file, skipping`);
        return;
    }

    const rows: any[] = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (rows.length === 0) {
        console.log(`  ⏭️  ${table.name}: 0 rows, skipping`);
        return;
    }

    // Skip user_profiles if already handled in importAuthUsers
    if (table.isUserData) {
        await importUserProfiles(pool, rows);
        return;
    }

    // Get columns from first row
    const columns = Object.keys(rows[0]);
    const pk = table.primaryKey || 'id';

    let imported = 0;
    let skipped = 0;

    for (const row of rows) {
        const values = columns.map(col => {
            const val = row[col];
            // Convert objects/arrays to JSON strings for jsonb columns
            if (val !== null && typeof val === 'object') {
                return JSON.stringify(val);
            }
            return val;
        });

        const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
        const colNames = columns.map(c => `"${c}"`).join(', ');

        try {
            await pool.query(
                `INSERT INTO "${table.name}" (${colNames}) VALUES (${placeholders})
         ON CONFLICT (${pk}) DO NOTHING`,
                values
            );
            imported++;
        } catch (err: any) {
            if (err.code === '23503') {
                // Foreign key error — skip record
                skipped++;
            } else if (err.code === '23505') {
                skipped++; // Duplicate
            } else if (err.code === '42703') {
                // Column doesn't exist — remove it and retry
                const badCol = err.message.match(/column "(\w+)"/)?.[1];
                if (badCol) {
                    const filteredCols = columns.filter(c => c !== badCol);
                    const filteredVals = filteredCols.map(c => {
                        const val = row[c];
                        return val !== null && typeof val === 'object' ? JSON.stringify(val) : val;
                    });
                    const ph = filteredCols.map((_, i) => `$${i + 1}`).join(', ');
                    const cn = filteredCols.map(c => `"${c}"`).join(', ');
                    try {
                        await pool.query(
                            `INSERT INTO "${table.name}" (${cn}) VALUES (${ph}) ON CONFLICT (${pk}) DO NOTHING`,
                            filteredVals
                        );
                        imported++;
                    } catch { skipped++; }
                } else {
                    skipped++;
                }
            } else {
                console.error(`    ❌ ${table.name} row error: ${err.message}`);
                skipped++;
            }
        }
    }

    const icon = skipped > 0 ? '⚠️' : '✅';
    console.log(`  ${icon} ${table.name}: ${imported}/${rows.length} imported${skipped > 0 ? ` (${skipped} skipped)` : ''}`);
}

async function importUserProfiles(pool: Pool, profiles: any[]) {
    let imported = 0;

    // Remove columns that don't exist in local schema
    const skipCols = new Set(['updated_by']);

    for (const profile of profiles) {
        const columns = Object.keys(profile).filter(c => !skipCols.has(c));
        const values = columns.map(col => {
            const val = profile[col];
            return val !== null && typeof val === 'object' ? JSON.stringify(val) : val;
        });
        const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
        const colNames = columns.map(c => `"${c}"`).join(', ');

        try {
            await pool.query(
                `INSERT INTO user_profiles (${colNames}) VALUES (${placeholders})
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           access_rules = EXCLUDED.access_rules`,
                values
            );
            imported++;
        } catch (err: any) {
            if (err.code === '23503') {
                // User doesn't exist in users table — skip
                console.log(`    ⚠️  Profile ${profile.full_name}: user not found in users table`);
            } else {
                console.error(`    ❌ Profile ${profile.full_name}: ${err.message}`);
            }
        }
    }

    console.log(`  ✅ user_profiles: ${imported}/${profiles.length} imported`);
}

async function updateSequences(pool: Pool) {
    // Update serial sequences (e.g., lab_results, lims_hourly_recipients)
    try {
        await pool.query(`
      SELECT setval(pg_get_serial_sequence('lab_results', 'id'),
             COALESCE((SELECT MAX(id) FROM lab_results), 1));
    `);
    } catch { /* table might not have data */ }

    try {
        await pool.query(`
      SELECT setval(pg_get_serial_sequence('lims_hourly_recipients', 'id'),
             COALESCE((SELECT MAX(id) FROM lims_hourly_recipients), 1));
    `);
    } catch { /* table might not have data */ }
}

// ──────────────────────────────────────────────
// MAIN
// ──────────────────────────────────────────────

async function main() {
    const args = process.argv.slice(2);
    const exportOnly = args.includes('--export-only');
    const importOnly = args.includes('--import-only');

    console.log('╔══════════════════════════════════════════════════╗');
    console.log('║     CEMLAB QC — DATA MIGRATION                  ║');
    console.log('║     Supabase → Local PostgreSQL                 ║');
    console.log('╚══════════════════════════════════════════════════╝');

    if (!importOnly) {
        await exportFromSupabase();
    }

    if (!exportOnly) {
        await importToLocal();
    }

    console.log('\n🎉 Migrasi selesai!\n');

    if (!exportOnly) {
        console.log('📝 CATATAN PENTING:');
        console.log(`   • Semua user di-set password: "${DEFAULT_PASSWORD}"`);
        console.log('   • Minta user ganti password setelah login pertama');
        console.log('   • Verifikasi data di aplikasi sebelum production\n');
    }
}

main().catch(err => {
    console.error('\n💥 Migration failed:', err.message);
    process.exit(1);
});
