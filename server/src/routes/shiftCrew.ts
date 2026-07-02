/**
 * SHIFT CREW ROUTES — REST API
 *
 * Purpose:
 *   REST endpoints untuk manajemen regu shift (CRUD regu, anggota, jadwal,
 *   override/substitusi, dan query tim efektif).
 * Caller:
 *   server/src/index.ts mounts di /api
 *   services/providers/rest/index.ts (restShiftCrew)
 * Dependencies:
 *   pool (pg), authenticateToken middleware.
 * Main exports:
 *   Default Router.
 * Side effects:
 *   DB read/write via pg pool.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { pool } from '../config/database';
import { authenticateToken, requireRoleForMethods } from '../middleware/auth';

const router = Router();

// All routes require auth
router.use(authenticateToken);
router.use(requireRoleForMethods(['admin', 'manager']));

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------
const ok = (res: Response, data: any) => res.json(data);
const err = (res: Response, e: any, code = 500) =>
    res.status(code).json({ error: e?.message || String(e) });

// ---------------------------------------------------------------------------
// CREWS
// ---------------------------------------------------------------------------

/** GET /api/shift-crews?plant_id=... */
router.get('/shift-crews', async (req: Request, res: Response) => {
    try {
        const { plant_id } = req.query;
        const q = plant_id
            ? 'SELECT * FROM shift_crews WHERE plant_id = $1 AND is_active = true ORDER BY display_order'
            : 'SELECT * FROM shift_crews WHERE is_active = true ORDER BY display_order';
        const params = plant_id ? [plant_id] : [];
        const { rows } = await pool.query(q, params);
        ok(res, rows);
    } catch (e) { err(res, e); }
});

/** POST /api/shift-crews */
router.post('/shift-crews', async (req: Request, res: Response) => {
    try {
        const { plant_id, name, code, display_order = 0 } = req.body;
        const { rows } = await pool.query(
            `INSERT INTO shift_crews (plant_id, name, code, display_order)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [plant_id, name, code, display_order]
        );
        ok(res, rows[0]);
    } catch (e) { err(res, e); }
});

/** PATCH /api/shift-crews/:id */
router.patch('/shift-crews/:id', async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const fields: string[] = [];
        const values: any[] = [];
        let idx = 1;
        for (const [key, val] of Object.entries(req.body)) {
            if (['name', 'code', 'is_active', 'display_order'].includes(key)) {
                fields.push(`${key} = $${idx++}`);
                values.push(val);
            }
        }
        if (fields.length === 0) return ok(res, { message: 'No fields to update' });
        values.push(id);
        await pool.query(
            `UPDATE shift_crews SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${idx}`,
            values
        );
        ok(res, { success: true });
    } catch (e) { err(res, e); }
});

/** DELETE /api/shift-crews/:id */
router.delete('/shift-crews/:id', async (req: Request, res: Response) => {
    try {
        await pool.query('DELETE FROM shift_crews WHERE id = $1', [req.params.id]);
        ok(res, { success: true });
    } catch (e) { err(res, e); }
});

// ---------------------------------------------------------------------------
// CREW MEMBERS
// ---------------------------------------------------------------------------

/** GET /api/shift-crews/:crewId/members */
router.get('/shift-crews/:crewId/members', async (req: Request, res: Response) => {
    try {
        const { rows } = await pool.query(
            `SELECT m.*, u.full_name
             FROM shift_crew_members m
             LEFT JOIN user_profiles u ON u.id = m.user_id
             WHERE m.crew_id = $1
             ORDER BY m.display_order`,
            [req.params.crewId]
        );
        ok(res, rows);
    } catch (e) { err(res, e); }
});

/** PUT /api/shift-crews/:crewId/members — replace all members */
router.put('/shift-crews/:crewId/members', async (req: Request, res: Response) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM shift_crew_members WHERE crew_id = $1', [req.params.crewId]);
        const members: any[] = req.body.members ?? [];
        for (let i = 0; i < members.length; i++) {
            const m = members[i];
            await client.query(
                `INSERT INTO shift_crew_members
                    (crew_id, user_id, role_in_crew, name_manual, display_order)
                 VALUES ($1, $2, $3, $4, $5)`,
                [req.params.crewId, m.user_id ?? null, m.role_in_crew, m.name_manual ?? null, i]
            );
        }
        await client.query('COMMIT');
        ok(res, { success: true });
    } catch (e) {
        await client.query('ROLLBACK');
        err(res, e);
    } finally {
        client.release();
    }
});

// ---------------------------------------------------------------------------
// SCHEDULE
// ---------------------------------------------------------------------------

/** GET /api/shift-crew-schedule?date=YYYY-MM-DD&shift_id=... */
router.get('/shift-crew-schedule', async (req: Request, res: Response) => {
    try {
        const { date, shift_id } = req.query;
        const params: any[] = [date];
        let q = `
            SELECT s.*, c.name AS crew_name, c.code AS crew_code,
                   sh.name AS shift_name, sh.start_time AS shift_start_time, sh.end_time AS shift_end_time
            FROM shift_crew_schedule s
            JOIN shift_crews c ON c.id = s.crew_id
            JOIN shifts sh ON sh.id = s.shift_id
            WHERE s.schedule_date = $1`;
        if (shift_id) {
            params.push(shift_id);
            q += ` AND s.shift_id = $${params.length}`;
        }
        const { rows } = await pool.query(q, params);
        ok(res, rows);
    } catch (e) { err(res, e); }
});

/** GET /api/shift-crew-schedule/range?start_date=...&end_date=... */
router.get('/shift-crew-schedule/range', async (req: Request, res: Response) => {
    try {
        const { start_date, end_date } = req.query;
        const { rows } = await pool.query(
            `SELECT s.*, c.name AS crew_name, c.code AS crew_code,
                    sh.name AS shift_name, sh.start_time AS shift_start_time, sh.end_time AS shift_end_time
             FROM shift_crew_schedule s
             JOIN shift_crews c ON c.id = s.crew_id
             JOIN shifts sh ON sh.id = s.shift_id
             WHERE s.schedule_date BETWEEN $1 AND $2
             ORDER BY s.schedule_date`,
            [start_date, end_date]
        );
        ok(res, rows);
    } catch (e) { err(res, e); }
});

/** POST /api/shift-crew-schedule — bulk upsert */
router.post('/shift-crew-schedule', async (req: Request, res: Response) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const schedules: any[] = req.body.schedules ?? [];
        for (const s of schedules) {
            await client.query(
                `INSERT INTO shift_crew_schedule (schedule_date, shift_id, crew_id, notes)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (schedule_date, shift_id)
                 DO UPDATE SET crew_id = EXCLUDED.crew_id, notes = EXCLUDED.notes, updated_at = NOW()`,
                [s.schedule_date, s.shift_id, s.crew_id, s.notes ?? null]
            );
        }
        await client.query('COMMIT');
        ok(res, { success: true });
    } catch (e) {
        await client.query('ROLLBACK');
        err(res, e);
    } finally {
        client.release();
    }
});

/** DELETE /api/shift-crew-schedule */
router.delete('/shift-crew-schedule', async (req: Request, res: Response) => {
    try {
        const { schedule_date, shift_id } = req.body;
        await pool.query(
            'DELETE FROM shift_crew_schedule WHERE schedule_date = $1 AND shift_id = $2',
            [schedule_date, shift_id]
        );
        ok(res, { success: true });
    } catch (e) { err(res, e); }
});

// ---------------------------------------------------------------------------
// OVERRIDES
// ---------------------------------------------------------------------------

/** GET /api/shift-crew-overrides?date=...&shift_id=... */
router.get('/shift-crew-overrides', async (req: Request, res: Response) => {
    try {
        const { date, shift_id } = req.query;
        const { rows } = await pool.query(
            'SELECT * FROM shift_crew_overrides WHERE schedule_date = $1 AND shift_id = $2',
            [date, shift_id]
        );
        ok(res, rows);
    } catch (e) { err(res, e); }
});

/** POST /api/shift-crew-overrides */
router.post('/shift-crew-overrides', async (req: Request, res: Response) => {
    try {
        const r = req.body;
        const { rows } = await pool.query(
            `INSERT INTO shift_crew_overrides
                (schedule_date, shift_id, crew_id, role_in_crew,
                 original_user_id, original_name_manual,
                 replacement_user_id, replacement_name, reason)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             ON CONFLICT (schedule_date, shift_id, crew_id, role_in_crew)
             DO UPDATE SET
                original_user_id = EXCLUDED.original_user_id,
                original_name_manual = EXCLUDED.original_name_manual,
                replacement_user_id = EXCLUDED.replacement_user_id,
                replacement_name = EXCLUDED.replacement_name,
                reason = EXCLUDED.reason
             RETURNING *`,
            [
                r.schedule_date, r.shift_id, r.crew_id, r.role_in_crew,
                r.original_user_id ?? null, r.original_name_manual ?? null,
                r.replacement_user_id ?? null, r.replacement_name ?? null,
                r.reason ?? null,
            ]
        );
        ok(res, rows[0]);
    } catch (e) { err(res, e); }
});

/** DELETE /api/shift-crew-overrides/:id */
router.delete('/shift-crew-overrides/:id', async (req: Request, res: Response) => {
    try {
        await pool.query('DELETE FROM shift_crew_overrides WHERE id = $1', [req.params.id]);
        ok(res, { success: true });
    } catch (e) { err(res, e); }
});

// ---------------------------------------------------------------------------
// EFFECTIVE TEAM (computed)
// ---------------------------------------------------------------------------

/**
 * GET /api/shift-crew-effective?date=YYYY-MM-DD&shift_id=...
 *
 * Menggabungkan anggota default regu dengan override untuk tanggal dan shift.
 * Logika sama dengan shiftCrewSupabaseProvider.getEffectiveTeam.
 */
router.get('/shift-crew-effective', async (req: Request, res: Response) => {
    try {
        const { date, shift_id } = req.query;

        // 1. Jadwal
        const { rows: schedRows } = await pool.query(
            `SELECT s.*, c.id AS crew_real_id, c.plant_id, c.name AS crew_name,
                    c.code AS crew_code, c.is_active, c.display_order,
                    sh.name AS shift_name, sh.start_time, sh.end_time
             FROM shift_crew_schedule s
             JOIN shift_crews c ON c.id = s.crew_id
             JOIN shifts sh ON sh.id = s.shift_id
             WHERE s.schedule_date = $1 AND s.shift_id = $2`,
            [date, shift_id]
        );
        if (schedRows.length === 0) return ok(res, null);

        const sched = schedRows[0];
        const crewId = sched.crew_id;

        // 2. Anggota default
        const { rows: memberRows } = await pool.query(
            `SELECT m.*, u.full_name
             FROM shift_crew_members m
             LEFT JOIN user_profiles u ON u.id = m.user_id
             WHERE m.crew_id = $1
             ORDER BY m.display_order`,
            [crewId]
        );

        // 3. Override
        const { rows: ovRows } = await pool.query(
            `SELECT * FROM shift_crew_overrides
             WHERE schedule_date = $1 AND shift_id = $2 AND crew_id = $3`,
            [date, shift_id, crewId]
        );

        // 4. Merge
        const overrideByRole = new Map(ovRows.map((o: any) => [o.role_in_crew, o]));
        const members = memberRows.map((m: any) => {
            const ov = overrideByRole.get(m.role_in_crew);
            const defaultName = m.full_name ?? m.name_manual ?? '(tidak diset)';
            if (ov) {
                return {
                    role_in_crew: m.role_in_crew,
                    user_id: ov.replacement_user_id ?? null,
                    display_name: ov.replacement_name ?? ov.replacement_user_id ?? defaultName,
                    is_substitute: true,
                    substitute_reason: ov.reason,
                    original_display_name: defaultName,
                };
            }
            return {
                role_in_crew: m.role_in_crew,
                user_id: m.user_id ?? null,
                display_name: defaultName,
                is_substitute: false,
            };
        });

        ok(res, {
            crew: {
                id: sched.crew_real_id,
                plant_id: sched.plant_id,
                name: sched.crew_name,
                code: sched.crew_code,
                is_active: sched.is_active,
                display_order: sched.display_order,
            },
            schedule: {
                id: sched.id,
                schedule_date: sched.schedule_date,
                shift_id: sched.shift_id,
                crew_id: sched.crew_id,
                notes: sched.notes,
                crew_name: sched.crew_name,
                crew_code: sched.crew_code,
                shift_name: sched.shift_name,
                shift_start_time: sched.start_time,
                shift_end_time: sched.end_time,
            },
            members,
        });
    } catch (e) { err(res, e); }
});

export default router;
