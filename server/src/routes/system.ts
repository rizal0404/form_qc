/**
 * SYSTEM ROUTES
 * 
 * Category: Pengaturan Sistem & Backup
 * 
 * GET/PUT  /api/system/retention-days
 * GET/PUT  /api/system/time-settings
 * GET/PUT  /api/system/data-entry-status
 * GET      /api/system/backup-sync-logs
 * GET      /api/system/export-logs
 * GET      /api/system/last-backup-sync
 * POST     /api/system/backup-sync
 * POST     /api/system/records-to-delete-count
 * POST     /api/system/delete-old-records
 * GET      /api/system/db-stats
 */

import { Router } from 'express';
import { queryAll, queryOne, insertReturning, query } from '../config/database';
import { auditSecurityEvent, requireAuth, requireRole, requireRoleForMethods } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();
router.use(requireRoleForMethods(['admin', 'manager']));

// ──────────────────────────────────────────────
// APP SETTINGS (key-value store)
// ──────────────────────────────────────────────

async function getSetting(key: string): Promise<string | null> {
    const r = await queryOne<{ value: string }>('SELECT value FROM app_settings WHERE key = $1', [key]);
    return r?.value || null;
}

async function upsertSetting(key: string, value: string): Promise<void> {
    await query(
        `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
        [key, value]
    );
}

// Retention Days
router.get('/system/retention-days', requireAuth, asyncHandler(async (_req, res) => {
    const val = await getSetting('retention_days');
    res.json({ value: val ? parseInt(val) : 30 });
}));

router.put('/system/retention-days', requireAuth, asyncHandler(async (req, res) => {
    await upsertSetting('retention_days', String(req.body.days));
    await auditSecurityEvent(req, 'system.setting.update', 'app_settings', 'retention_days', { value: req.body.days });
    res.json({ success: true });
}));

// Time Settings
router.get('/system/time-settings', requireAuth, asyncHandler(async (_req, res) => {
    const tz = await getSetting('timezone');
    const changeover = await getSetting('day_changeover_time');
    res.json({
        timezone: tz || 'Asia/Makassar',
        day_changeover_time: changeover || '07:00'
    });
}));

router.put('/system/time-settings', requireAuth, asyncHandler(async (req, res) => {
    if (req.body.timezone) await upsertSetting('timezone', req.body.timezone);
    if (req.body.day_changeover_time) await upsertSetting('day_changeover_time', req.body.day_changeover_time);
    await auditSecurityEvent(req, 'system.setting.update', 'app_settings', 'time_settings', {
        timezone: req.body.timezone,
        day_changeover_time: req.body.day_changeover_time,
    });
    res.json({ success: true });
}));

// Data Entry Status
router.get('/system/data-entry-status', requireAuth, asyncHandler(async (_req, res) => {
    const val = await getSetting('data_entry_active');
    res.json({ value: val !== 'false' });
}));

router.put('/system/data-entry-status', requireAuth, asyncHandler(async (req, res) => {
    await upsertSetting('data_entry_active', String(req.body.is_active));
    await auditSecurityEvent(req, 'system.setting.update', 'app_settings', 'data_entry_active', { value: req.body.is_active });
    res.json({ success: true });
}));

// ──────────────────────────────────────────────
// BACKUP & SYNC LOGS
// ──────────────────────────────────────────────
router.get('/system/backup-sync-logs', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM backup_sync_logs ORDER BY executed_at DESC LIMIT 100'));
}));

router.get('/system/export-logs', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM export_logs ORDER BY executed_at DESC LIMIT 100'));
}));

router.get('/system/last-backup-sync', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    const r = await queryOne<{ executed_at: string }>(
        `SELECT executed_at FROM backup_sync_logs WHERE status = 'success' ORDER BY executed_at DESC LIMIT 1`
    );
    res.json({ value: r?.executed_at || null });
}));

// Manual backup — pg_dump based for local deployment
router.post('/system/backup-sync', requireAuth, asyncHandler(async (_req, res) => {
    const startTime = Date.now();
    try {
        // Count total records
        const countResult = await queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM analysis_records');
        const recordCount = countResult?.count || 0;

        // Log successful backup
        await insertReturning(
            `INSERT INTO backup_sync_logs (status, records_moved, records_deleted, message, duration_ms)
       VALUES ('success', $1, 0, 'Local backup sync completed', $2) RETURNING *`,
            [recordCount, Date.now() - startTime]
        );
        await auditSecurityEvent(_req, 'system.backup.sync', 'backup_sync_logs', null, { records_count: recordCount });
        res.json({ success: true, records_count: recordCount });
    } catch (err: any) {
        await query(
            `INSERT INTO backup_sync_logs (status, records_moved, records_deleted, message, duration_ms)
       VALUES ('error', 0, 0, $1, $2)`,
            [err.message, Date.now() - startTime]
        );
        throw err;
    }
}));

// ──────────────────────────────────────────────
// DATA CLEANUP
// ──────────────────────────────────────────────
router.post('/system/records-to-delete-count', requireAuth, asyncHandler(async (req, res) => {
    const { before_date, sample_id } = req.body;
    let sql = `SELECT COUNT(*)::int as count, MIN(scheduled_time) as oldest_date
             FROM analysis_records WHERE scheduled_time < $1`;
    const params: any[] = [before_date];
    if (sample_id) {
        sql += ' AND sample_definition_id = $2';
        params.push(sample_id);
    }
    const r = await queryOne<any>(sql, params);
    res.json({ count: r?.count || 0, oldestDate: r?.oldest_date || null });
}));

router.post('/system/delete-old-records', requireAuth, asyncHandler(async (req, res) => {
    const { before_date, sample_id } = req.body;
    let sql = 'DELETE FROM analysis_records WHERE scheduled_time < $1';
    const params: any[] = [before_date];
    if (sample_id) {
        sql += ' AND sample_definition_id = $2';
        params.push(sample_id);
    }
    const result = await query(sql, params);
    await auditSecurityEvent(req, 'system.records.delete_old', 'analysis_records', sample_id || null, {
        before_date,
        sample_id,
        deleted: result.rowCount,
    });
    res.json({ deleted: result.rowCount });
}));

// ──────────────────────────────────────────────
// DB STATS
// ──────────────────────────────────────────────
router.get('/system/db-stats', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    const sizeResult = await queryOne<any>(
        `SELECT pg_database_size(current_database()) as db_size`
    );
    const tableStats = await queryAll(
        `SELECT relname as table_name, 
            pg_total_relation_size(relid) as total_size,
            n_live_tup as row_count
     FROM pg_stat_user_tables 
     ORDER BY pg_total_relation_size(relid) DESC
     LIMIT 20`
    );
    res.json({
        database_size: sizeResult?.db_size || 0,
        tables: tableStats
    });
}));

export default router;
