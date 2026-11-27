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
import { runArchiverJob, runReplicatorJob } from './functions';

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

// Manual backup — runs incremental replicator sync
router.post('/system/backup-sync', requireAuth, asyncHandler(async (req, res) => {
    const result = await runReplicatorJob();
    await auditSecurityEvent(req, 'system.backup.sync', 'backup_sync_logs', null, { synced: result.synced });
    res.json(result);
}));

router.get('/system/archiving-logs', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM archiving_logs ORDER BY executed_at DESC LIMIT 100'));
}));

router.post('/system/archiver', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
    const result = await runArchiverJob();
    await auditSecurityEvent(req, 'system.archiver.run', 'archiving_logs', null, { archived: result.archived });
    res.json(result);
}));

router.get('/system/backup-metadata', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    const [lastConfigBackup, lastDataBackup, restoreLogs, snapshots] = await Promise.all([
        getSetting('last_config_backup'),
        getSetting('last_data_backup_sync'),
        queryAll('SELECT * FROM restore_logs ORDER BY executed_at DESC LIMIT 20'),
        queryAll('SELECT id, snapshot_type, created_at, tables_affected, record_count, is_used FROM restore_snapshots ORDER BY created_at DESC LIMIT 10'),
    ]);
    res.json({
        lastConfigBackup,
        lastDataBackup,
        restoreLogs: restoreLogs || [],
        snapshots: snapshots || [],
    });
}));

// ──────────────────────────────────────────────
// DATA CLEANUP
// ──────────────────────────────────────────────
router.post('/system/records-to-delete-count', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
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

router.post('/system/delete-old-records', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
    const { before_date, sample_id } = req.body;
    const result = await queryOne<{ deleted_count: number }>(
        `SELECT (public.delete_old_records($1::timestamptz, $2::uuid)->>'deleted_count')::int AS deleted_count`,
        [before_date, sample_id || null]
    );
    const deletedCount = result?.deleted_count ?? 0;

    await auditSecurityEvent(req, 'system.records.delete_old', 'analysis_records', sample_id || null, {
        before_date,
        sample_id,
        deleted: deletedCount,
    });
    res.json({ deleted: deletedCount, deleted_count: deletedCount });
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
