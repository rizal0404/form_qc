/**
 * REPORTS ROUTES
 * 
 * Category: Laporan & Notifikasi
 * 
 * GET/POST        /api/reports/hourly/templates
 * PATCH/DELETE     /api/reports/hourly/templates/:id
 * GET/PUT          /api/reports/hourly/templates/:id/items
 * GET/POST         /api/reports/hourly/recipients
 * PATCH/DELETE     /api/reports/hourly/recipients/:id
 * POST             /api/reports/hourly/send-whatsapp
 * GET              /api/reports/executive/config
 * PUT              /api/reports/executive/config
 * GET              /api/reports/executive/notes
 * PUT              /api/reports/executive/notes
 * POST             /api/reports/executive/record-notes
 * POST             /api/reports/export-daily
 */

import { Router } from 'express';
import { queryAll, queryOne, insertReturning, query } from '../config/database';
import { auditSecurityEvent, requireAuth, requireRoleForMethods } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();
router.use(requireRoleForMethods(['admin', 'manager'], ['POST', 'PUT', 'PATCH', 'DELETE'], ['/reports/executive/record-notes']));

// ====================================================================
// HOURLY REPORT TEMPLATES
// ====================================================================
router.get('/reports/hourly/templates', requireAuth, asyncHandler(async (req, res) => {
    const { plant_id } = req.query;
    const sql = plant_id
        ? 'SELECT * FROM hourly_report_templates WHERE plant_id = $1 ORDER BY name'
        : 'SELECT * FROM hourly_report_templates ORDER BY name';
    res.json(await queryAll(sql, plant_id ? [plant_id] : []));
}));

router.post('/reports/hourly/templates', requireAuth, asyncHandler(async (req, res) => {
    const { name, plant_id, is_active } = req.body;
    const t = await insertReturning(
        'INSERT INTO hourly_report_templates (name, plant_id, is_active) VALUES ($1, $2, $3) RETURNING *',
        [name, plant_id, is_active !== false]
    );
    res.status(201).json(t);
}));

router.patch('/reports/hourly/templates/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, is_active } = req.body;
    await query('UPDATE hourly_report_templates SET name=COALESCE($1,name), is_active=COALESCE($2,is_active) WHERE id=$3',
        [name, is_active, req.params.id]);
    res.json({ success: true });
}));

router.delete('/reports/hourly/templates/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM hourly_report_items WHERE template_id = $1', [req.params.id]);
    await query('DELETE FROM hourly_report_templates WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Template Items
router.get('/reports/hourly/templates/:id/items', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryAll(
        'SELECT * FROM hourly_report_items WHERE template_id = $1 ORDER BY order_index',
        [req.params.id]
    ));
}));

router.put('/reports/hourly/templates/:id/items', requireAuth, asyncHandler(async (req, res) => {
    const { items } = req.body;
    const templateId = req.params.id;
    // Clear existing items
    await query('DELETE FROM hourly_report_items WHERE template_id = $1', [templateId]);
    // Insert new items
    for (const item of items || []) {
        await insertReturning(
            `INSERT INTO hourly_report_items (template_id, sample_id, display_name, section_header, order_index, parameters, parameter_labels, show_estimasi_indeks, show_setpoint, setpoint_parameters, setpoint_labels)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [templateId, item.sample_id, item.display_name, item.section_header, item.order_index,
                JSON.stringify(item.parameters || []), item.parameter_labels, item.show_estimasi_indeks || false,
                item.show_setpoint || false, JSON.stringify(item.setpoint_parameters || []), item.setpoint_labels]
        );
    }
    res.json({ success: true });
}));

// ====================================================================
// HOURLY REPORT RECIPIENTS
// ====================================================================
router.get('/reports/hourly/recipients', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM lims_hourly_recipients ORDER BY id'));
}));

router.post('/reports/hourly/recipients', requireAuth, asyncHandler(async (req, res) => {
    const { phone_e164, description, plant_ids } = req.body;
    const r = await insertReturning(
        'INSERT INTO lims_hourly_recipients (phone_e164, description, plant_ids) VALUES ($1, $2, $3) RETURNING *',
        [phone_e164, description, JSON.stringify(plant_ids || [])]
    );
    res.status(201).json(r);
}));

router.patch('/reports/hourly/recipients/:id', requireAuth, asyncHandler(async (req, res) => {
    const { phone_e164, description, plant_ids, is_active } = req.body;
    await query(
        'UPDATE lims_hourly_recipients SET phone_e164=COALESCE($1,phone_e164), description=COALESCE($2,description), plant_ids=COALESCE($3,plant_ids), is_active=COALESCE($4,is_active) WHERE id=$5',
        [phone_e164, description, plant_ids ? JSON.stringify(plant_ids) : null, is_active, req.params.id]
    );
    res.json({ success: true });
}));

router.delete('/reports/hourly/recipients/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM lims_hourly_recipients WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Send WhatsApp
router.post('/reports/hourly/send-whatsapp', requireAuth, asyncHandler(async (req, res) => {
    const { templateId, targetHour, targetDate, reportText } = req.body;
    const wuzapiUrl = process.env.WUZAPI_URL;
    const wuzapiToken = process.env.WUZAPI_TOKEN;

    if (!wuzapiUrl) throw new ApiError('WuzAPI not configured', 500);

    // Get recipients
    const recipients = await queryAll('SELECT * FROM lims_hourly_recipients WHERE is_active = true');

    const results = [];
    for (const r of recipients) {
        try {
            const resp = await fetch(`${wuzapiUrl}/chat/send/text`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${wuzapiToken}` },
                body: JSON.stringify({ Phone: r.phone_e164, Body: reportText }),
            });
            results.push({ phone: r.phone_e164, status: resp.ok ? 'sent' : 'failed' });
        } catch (err: any) {
            results.push({ phone: r.phone_e164, status: 'error', error: err.message });
        }
    }
    await auditSecurityEvent(req, 'report.whatsapp.send', 'hourly_report', templateId || null, {
        targetHour,
        targetDate,
        recipient_count: recipients.length,
    });
    res.json({ results });
}));

// ====================================================================
// EXECUTIVE REPORT
// ====================================================================
router.get('/reports/executive/config', requireAuth, asyncHandler(async (req, res) => {
    const { plant_id } = req.query;
    const sql = plant_id
        ? 'SELECT * FROM executive_report_config WHERE plant_id = $1 ORDER BY display_order'
        : 'SELECT * FROM executive_report_config ORDER BY display_order';
    res.json(await queryAll(sql, plant_id ? [plant_id] : []));
}));

router.put('/reports/executive/config', requireAuth, asyncHandler(async (req, res) => {
    const config = req.body;
    const result = await insertReturning(
        `INSERT INTO executive_report_config (id, plant_id, sample_id, display_name, display_order, parameters, is_active)
     VALUES (COALESCE($1, gen_random_uuid()), $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET plant_id=$2, sample_id=$3, display_name=$4, display_order=$5, parameters=$6, is_active=$7
     RETURNING *`,
        [config.id, config.plant_id, config.sample_id, config.display_name, config.display_order,
        JSON.stringify(config.parameters || []), config.is_active !== false]
    );
    res.json(result);
}));

router.get('/reports/executive/notes', requireAuth, asyncHandler(async (req, res) => {
    const { plant_id, start_date, end_date } = req.query;
    res.json(await queryAll(
        `SELECT * FROM executive_report_notes 
     WHERE plant_id = $1 AND report_date >= $2 AND report_date <= $3
     ORDER BY report_date DESC`,
        [plant_id, start_date, end_date]
    ));
}));

router.put('/reports/executive/notes', requireAuth, asyncHandler(async (req, res) => {
    const note = req.body;
    const result = await insertReturning(
        `INSERT INTO executive_report_notes (id, plant_id, report_date, shift, content, author)
     VALUES (COALESCE($1, gen_random_uuid()), $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET content=$5, author=$6
     RETURNING *`,
        [note.id, note.plant_id, note.report_date, note.shift, note.content, note.author]
    );
    res.json(result);
}));

router.post('/reports/executive/record-notes', requireAuth, asyncHandler(async (req, res) => {
    const { sample_ids, date, day_changeover } = req.body;
    if (!sample_ids?.length) return res.json({});

    const changeover = day_changeover || '07:00';
    const startDate = new Date(date);
    const endDate = new Date(date);
    const [h, m] = changeover.split(':').map(Number);
    startDate.setHours(h, m, 0, 0);
    endDate.setDate(endDate.getDate() + 1);
    endDate.setHours(h, m, 0, 0);

    const placeholders = sample_ids.map((_: any, i: number) => `$${i + 3}`).join(',');
    const data = await queryAll(
        `SELECT sample_definition_id, notes FROM analysis_records
     WHERE sample_definition_id IN (${placeholders})
     AND scheduled_time >= $1 AND scheduled_time < $2
     AND notes IS NOT NULL AND notes != ''`,
        [startDate.toISOString(), endDate.toISOString(), ...sample_ids]
    );

    // Group by sample_definition_id
    const result: Record<string, string[]> = {};
    for (const row of data) {
        if (!result[row.sample_definition_id]) result[row.sample_definition_id] = [];
        result[row.sample_definition_id].push(row.notes);
    }
    res.json(result);
}));

// Export daily report
router.post('/reports/export-daily', requireAuth, asyncHandler(async (req, res) => {
    // Placeholder — generates a summary of today's data
    const today = new Date().toISOString().split('T')[0];
    const recordCount = await queryOne<{ count: number }>(
        `SELECT COUNT(*)::int as count FROM analysis_records WHERE scheduled_time::date = $1`,
        [today]
    );
    res.json({ date: today, records_count: recordCount?.count || 0, message: 'Daily report generated' });
}));

export default router;
