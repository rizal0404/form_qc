/**
 * RECORDS ROUTES
 * 
 * Category: Data Analisis
 * 
 * POST   /api/records           — Save/upsert record
 * POST   /api/records/recent    — Get recent records for samples
 * POST   /api/records/by-date-range — Get records by date range
 * POST   /api/records/aggregated — RPC: get_aggregated_report
 */

import { Router } from 'express';
import { queryAll, insertReturning, query } from '../config/database';
import { requireAuth, requireSampleAccess } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();

// ──────────────────────────────────────────────
// POST /records — Save/upsert analysis record
// ──────────────────────────────────────────────
router.post('/records', requireAuth, requireSampleAccess((req) => req.body?.sample_definition_id), asyncHandler(async (req, res) => {
    const r = req.body;
    if (!r.sample_definition_id || !r.scheduled_time) {
        throw new ApiError('sample_definition_id and scheduled_time required', 400);
    }

    let recordId = (r.id && !r.id.startsWith('phantom-')) ? r.id : null;

    if (!recordId) {
        // Query to check if a record already exists for this slot
        const existing = await query(
            'SELECT id FROM analysis_records WHERE sample_definition_id = $1 AND scheduled_time = $2',
            [r.sample_definition_id, r.scheduled_time]
        );
        if (existing.rows.length > 0) {
            recordId = existing.rows[0].id;
        }
    }

    const result: any = await insertReturning(
        `INSERT INTO analysis_records 
      (id, sample_definition_id, scheduled_time, collected_time, status, shift, operator, values, production_values, direction_values, notes, entered_by, validation_status)
      VALUES (COALESCE($1, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      ON CONFLICT (id) DO UPDATE SET
        collected_time = EXCLUDED.collected_time,
        status = EXCLUDED.status,
        shift = EXCLUDED.shift,
        operator = EXCLUDED.operator,
        values = EXCLUDED.values,
        production_values = EXCLUDED.production_values,
        direction_values = EXCLUDED.direction_values,
        notes = EXCLUDED.notes,
        entered_by = EXCLUDED.entered_by,
        validation_status = EXCLUDED.validation_status
      RETURNING *`,
        [recordId, r.sample_definition_id, r.scheduled_time, r.collected_time, r.status || 'scheduled',
        r.shift, r.operator, JSON.stringify(r.values || {}), JSON.stringify(r.production_values || {}),
        JSON.stringify(r.direction_values || {}), r.notes, r.entered_by, r.validation_status || 'none']
    );

    // Save abnormalities if provided
    if (Array.isArray(r._abnormalityIds) && r._abnormalityIds.length > 0) {
        // Delete existing abnormalities
        await query('DELETE FROM analysis_abnormalities WHERE analysis_record_id = $1', [result.id]);

        // Insert new ones
        for (const abnormalityId of r._abnormalityIds) {
            await query(
                'INSERT INTO analysis_abnormalities (analysis_record_id, abnormality_record_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                [result.id, abnormalityId]
            );
        }
    }

    res.json(result);
}));

// ──────────────────────────────────────────────
// POST /records/recent — Get recent records
// ──────────────────────────────────────────────
router.post('/records/recent', requireAuth, asyncHandler(async (req, res) => {
    const { sample_ids, days = 1 } = req.body;
    if (!sample_ids?.length) return res.json([]);

    const placeholders = sample_ids.map((_: any, i: number) => `$${i + 1}`).join(',');
    const data = await queryAll(
        `SELECT * FROM analysis_records 
     WHERE sample_definition_id IN (${placeholders})
     AND scheduled_time >= NOW() - INTERVAL '${parseInt(days)} days'
     ORDER BY scheduled_time DESC`,
        sample_ids
    );
    res.json(data);
}));

// ──────────────────────────────────────────────
// POST /records/by-date-range
// ──────────────────────────────────────────────
router.post('/records/by-date-range', requireAuth, asyncHandler(async (req, res) => {
    const { sample_definition_id, start_date, end_date } = req.body;
    if (!sample_definition_id) throw new ApiError('sample_definition_id required', 400);

    const data = await queryAll(
        `SELECT * FROM analysis_records 
     WHERE sample_definition_id = $1
     AND scheduled_time >= $2 AND scheduled_time < $3
     ORDER BY scheduled_time DESC`,
        [sample_definition_id, start_date, end_date]
    );
    res.json(data);
}));

// ──────────────────────────────────────────────
// POST /records/aggregated — Replaces RPC get_aggregated_report
// ──────────────────────────────────────────────
router.post('/records/aggregated', requireAuth, asyncHandler(async (req, res) => {
    const { sample_id, start_date, end_date, interval, changeover_time } = req.body;
    if (!sample_id) throw new ApiError('sample_id required', 400);

    // Try calling the stored function if it exists
    try {
        const data = await queryAll(
            `SELECT * FROM get_aggregated_report($1, $2::timestamptz, $3::timestamptz, $4, $5)`,
            [sample_id, start_date, end_date, interval || 'hourly', changeover_time || '07:00']
        );
        return res.json(data);
    } catch (err: any) {
        // If function doesn't exist, return raw records grouped by interval
        if (err.code === '42883') { // undefined_function
            const data = await queryAll(
                `SELECT * FROM analysis_records 
         WHERE sample_definition_id = $1
         AND scheduled_time >= $2 AND scheduled_time < $3
         ORDER BY scheduled_time ASC`,
                [sample_id, start_date, end_date]
            );
            return res.json(data);
        }
        throw err;
    }
}));

export default router;
