/**
 * USERS & VALIDATION ROUTES
 * 
 * Category: Manajemen User & Validasi Data
 * 
 * GET    /api/users
 * PATCH  /api/users/:id/role
 * PATCH  /api/users/:id/access
 * GET    /api/users/:id/login-history
 * DELETE /api/users/:id
 * 
 * GET    /api/validations/pending
 * GET    /api/validations/pending-count
 * POST   /api/validations/:id/submit
 * POST   /api/validations/:id/validate
 */

import { Router } from 'express';
import { queryAll, queryOne, query } from '../config/database';
import { auditSecurityEvent, isValidRole, requireAuth, requireRole, requireSelfOrRole } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();

// ====================================================================
// USER MANAGEMENT
// ====================================================================
router.get('/users', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (_req, res) => {
    const users = await queryAll(
        `SELECT up.*, u.email FROM user_profiles up
     LEFT JOIN users u ON u.id = up.id
     ORDER BY up.full_name`
    );
    res.json(users);
}));

router.patch('/users/:id/role', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
    const { role } = req.body;
    if (!role) throw new ApiError('role required', 400);
    if (!isValidRole(role)) throw new ApiError('Invalid role', 400);
    await query('UPDATE user_profiles SET role = $1, updated_at = NOW() WHERE id = $2', [role, req.params.id]);
    await auditSecurityEvent(req, 'user.role.update', 'user', String(req.params.id), { role });
    res.json({ success: true });
}));

router.patch('/users/:id/access', requireAuth, requireRole('admin', 'manager'), asyncHandler(async (req, res) => {
    const { access_rules } = req.body;
    await query('UPDATE user_profiles SET access_rules = $1, updated_at = NOW() WHERE id = $2',
        [JSON.stringify(access_rules), req.params.id]);
    await auditSecurityEvent(req, 'user.access.update', 'user', String(req.params.id), { access_rules });
    res.json({ success: true });
}));

router.get('/users/:id/login-history', requireAuth, requireSelfOrRole('id', ['admin', 'manager']), asyncHandler(async (req, res) => {
    const limit = parseInt(req.query.limit as string) || 20;
    const data = await queryAll(
        'SELECT * FROM user_login_history WHERE user_id = $1 ORDER BY signed_in_at DESC LIMIT $2',
        [req.params.id, limit]
    );
    res.json(data);
}));

router.delete('/users/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
    await query('DELETE FROM user_profiles WHERE id = $1', [req.params.id]);
    await query('DELETE FROM users WHERE id = $1', [req.params.id]);
    await auditSecurityEvent(req, 'user.delete', 'user', String(req.params.id));
    res.json({ success: true });
}));

// ====================================================================
// VALIDATION WORKFLOW
// ====================================================================
router.get('/validations/pending', requireAuth, requireRole('admin', 'manager', 'analyst'), asyncHandler(async (req, res) => {
    const { operator_id } = req.query;
    let sql = `SELECT * FROM analysis_records WHERE validation_status = 'pending' ORDER BY scheduled_time DESC`;
    let params: any[] = [];
    if (operator_id) {
        sql = `SELECT * FROM analysis_records WHERE validation_status = 'pending' AND entered_by = $1 ORDER BY scheduled_time DESC`;
        params = [operator_id];
    }
    res.json(await queryAll(sql, params));
}));

router.get('/validations/pending-count', requireAuth, requireRole('admin', 'manager', 'analyst'), asyncHandler(async (req, res) => {
    const { operator_id } = req.query;
    let sql = `SELECT COUNT(*)::int as count FROM analysis_records WHERE validation_status = 'pending'`;
    let params: any[] = [];
    if (operator_id) {
        sql += ' AND entered_by = $1';
        params = [operator_id];
    }
    const r = await queryOne<{ count: number }>(sql, params);
    res.json({ count: r?.count || 0 });
}));

router.post('/validations/:id/submit', requireAuth, requireRole('admin', 'manager', 'operator', 'analyst'), asyncHandler(async (req, res) => {
    const { analyst_id } = req.body;
    await query(
        `UPDATE analysis_records SET validation_status = 'pending', entered_by = $1 WHERE id = $2`,
        [analyst_id, req.params.id]
    );
    res.json({ success: true });
}));

router.post('/validations/:id/validate', requireAuth, requireRole('admin', 'manager', 'analyst'), asyncHandler(async (req, res) => {
    const { approved, validator_id, notes } = req.body;
    const status = approved ? 'validated' : 'rejected';
    await query(
        `UPDATE analysis_records 
     SET validation_status = $1, validated_by = $2, validation_notes = $3, validated_at = NOW(), 
         status = CASE WHEN $1 = 'validated' THEN 'validated' ELSE status END
     WHERE id = $4`,
        [status, validator_id, notes, req.params.id]
    );
    res.json({ success: true });
}));

export default router;
