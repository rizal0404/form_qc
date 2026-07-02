/**
 * SAMPLES & PARAMETERS ROUTES
 * 
 * Category: Definisi Sampel & Parameter Analisis
 * 
 * GET/POST       /api/samples
 * POST           /api/samples/by-ids
 * PATCH/DELETE    /api/samples/:id
 * GET/POST       /api/parameters
 * POST           /api/parameters/bulk
 * PUT            /api/parameters/bulk
 * POST           /api/parameters/delete-bulk
 * PATCH/DELETE    /api/parameters/:id
 * GET/POST       /api/templates
 * POST           /api/templates/delete-batch
 * PATCH/DELETE    /api/templates/:id
 */

import { Router } from 'express';
import { queryAll, queryOne, insertReturning, query } from '../config/database';
import { auditSecurityEvent, requireAuth, requireRoleForMethods } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();
router.use(requireRoleForMethods(['admin', 'manager'], ['POST', 'PUT', 'PATCH', 'DELETE'], ['/samples/by-ids']));

// ====================================================================
// SAMPLE DEFINITIONS
// ====================================================================
router.get('/samples', requireAuth, asyncHandler(async (req, res) => {
    const { sub_unit_id, unit_id } = req.query;
    if (unit_id) {
        // Join via sub_units to filter by unit
        const data = await queryAll(
            `SELECT sd.* FROM sample_definitions sd
       JOIN sub_units su ON sd.sub_unit_id = su.id
       WHERE su.unit_id = $1
       ORDER BY sd.display_order ASC, sd.name ASC`,
            [unit_id]
        );
        return res.json(data);
    }
    if (sub_unit_id) {
        const data = await queryAll(
            'SELECT * FROM sample_definitions WHERE sub_unit_id = $1 ORDER BY display_order ASC, name ASC',
            [sub_unit_id]
        );
        return res.json(data);
    }
    res.json(await queryAll('SELECT * FROM sample_definitions ORDER BY display_order ASC, name ASC'));
}));

router.post('/samples/by-ids', requireAuth, asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!ids?.length) return res.json([]);
    const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
    res.json(await queryAll(`SELECT * FROM sample_definitions WHERE id IN (${placeholders})`, ids));
}));

router.post('/samples', requireAuth, asyncHandler(async (req, res) => {
    const { sub_unit_id, name, category, product_type, schedule_interval_hours, schedule_start_time, is_active, display_order, sample_type } = req.body;
    if (!sub_unit_id || !name) throw new ApiError('sub_unit_id and name required', 400);
    const s = await insertReturning(
        `INSERT INTO sample_definitions (sub_unit_id, name, category, product_type, schedule_interval_hours, schedule_start_time, is_active, display_order, sample_type)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [sub_unit_id, name, category, product_type, schedule_interval_hours, schedule_start_time, is_active !== false, display_order || 0, sample_type || 'hourly']
    );
    res.status(201).json(s);
}));

router.patch('/samples/:id', requireAuth, asyncHandler(async (req, res) => {
    const fields = ['name', 'category', 'product_type', 'schedule_interval_hours', 'schedule_start_time', 'is_active', 'display_order', 'sample_type', 'sub_unit_id'];
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;
    for (const f of fields) {
        if (req.body[f] !== undefined) {
            updates.push(`${f} = $${idx}`);
            values.push(req.body[f]);
            idx++;
        }
    }
    if (updates.length === 0) throw new ApiError('No fields to update', 400);
    values.push(req.params.id);
    await query(`UPDATE sample_definitions SET ${updates.join(', ')} WHERE id = $${idx}`, values);
    res.json({ success: true });
}));

router.delete('/samples/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM sample_definitions WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// PARAMETERS (analysis parameters per sample)
// ====================================================================
router.get('/parameters', requireAuth, asyncHandler(async (req, res) => {
    const { sample_definition_id } = req.query;
    if (sample_definition_id) {
        return res.json(await queryAll(
            'SELECT * FROM parameters WHERE sample_definition_id = $1 ORDER BY order_index ASC',
            [sample_definition_id]
        ));
    }
    res.json(await queryAll('SELECT * FROM parameters ORDER BY sample_definition_id, order_index ASC'));
}));

router.post('/parameters', requireAuth, asyncHandler(async (req, res) => {
    const p = req.body;
    const param = await insertReturning(
        `INSERT INTO parameters (sample_definition_id, name, code, unit, is_calculated, formula, min_valid, max_valid, order_index, parameter_type, category)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [p.sample_definition_id, p.name, p.code, p.unit, p.is_calculated || false, p.formula, p.min_valid, p.max_valid, p.order_index || 0, p.parameter_type || 'quality', p.category]
    );
    await auditSecurityEvent(req, 'parameter.create', 'parameter', param.id, {
        sample_definition_id: p.sample_definition_id,
        code: p.code,
        is_calculated: p.is_calculated || false,
        has_formula: Boolean(p.formula),
    });
    res.status(201).json(param);
}));

router.post('/parameters/bulk', requireAuth, asyncHandler(async (req, res) => {
    const { params } = req.body;
    if (!params?.length) return res.json([]);
    const results = [];
    for (const p of params) {
        const r = await insertReturning(
            `INSERT INTO parameters (sample_definition_id, name, code, unit, is_calculated, formula, min_valid, max_valid, order_index, parameter_type, category)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
            [p.sample_definition_id, p.name, p.code, p.unit, p.is_calculated || false, p.formula, p.min_valid, p.max_valid, p.order_index || 0, p.parameter_type || 'quality', p.category]
        );
        results.push(r);
    }
    res.status(201).json(results);
}));

router.put('/parameters/bulk', requireAuth, asyncHandler(async (req, res) => {
    const { params } = req.body;
    if (!params?.length) return res.json({ success: true });
    for (const p of params) {
        if (p.id) {
            await query(
                `UPDATE parameters SET name=$1, code=$2, unit=$3, is_calculated=$4, formula=$5, min_valid=$6, max_valid=$7, order_index=$8, parameter_type=$9, category=$10,
         spreadsheetview_order=$11, is_visible_in_spreadsheet=$12, is_displayed_on_card=$13
         WHERE id=$14`,
                [p.name, p.code, p.unit, p.is_calculated, p.formula, p.min_valid, p.max_valid, p.order_index, p.parameter_type, p.category,
                p.spreadsheetview_order, p.is_visible_in_spreadsheet, p.is_displayed_on_card, p.id]
            );
        } else {
            await insertReturning(
                `INSERT INTO parameters (sample_definition_id, name, code, unit, is_calculated, formula, min_valid, max_valid, order_index, parameter_type, category)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (sample_definition_id, code) DO UPDATE SET name=$2, unit=$3, is_calculated=$4, formula=$5, min_valid=$6, max_valid=$7, order_index=$8
         RETURNING *`,
                [p.sample_definition_id, p.name, p.code, p.unit, p.is_calculated, p.formula, p.min_valid, p.max_valid, p.order_index, p.parameter_type, p.category]
            );
        }
    }
    await auditSecurityEvent(req, 'parameter.bulk.update', 'parameter', null, { count: params.length });
    res.json({ success: true });
}));

router.post('/parameters/delete-bulk', requireAuth, asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!ids?.length) return res.json({ success: true });
    const placeholders = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
    await query(`DELETE FROM parameters WHERE id IN (${placeholders})`, ids);
    res.json({ success: true });
}));

router.patch('/parameters/:id', requireAuth, asyncHandler(async (req, res) => {
    const fields = ['name', 'code', 'unit', 'is_calculated', 'formula', 'min_valid', 'max_valid', 'order_index', 'parameter_type', 'category',
        'spreadsheetview_order', 'is_visible_in_spreadsheet', 'is_displayed_on_card'];
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;
    for (const f of fields) {
        if (req.body[f] !== undefined) { updates.push(`${f}=$${idx}`); values.push(req.body[f]); idx++; }
    }
    if (updates.length === 0) throw new ApiError('No fields to update', 400);
    values.push(req.params.id);
    await query(`UPDATE parameters SET ${updates.join(',')} WHERE id=$${idx}`, values);
    await auditSecurityEvent(req, 'parameter.update', 'parameter', String(req.params.id), {
        fields: fields.filter((field) => req.body[field] !== undefined),
        has_formula: req.body.formula !== undefined,
    });
    res.json({ success: true });
}));

router.delete('/parameters/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM parameters WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// PARAMETER TEMPLATES
// ====================================================================
router.get('/templates', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM parameter_templates ORDER BY name'));
}));

router.post('/templates', requireAuth, asyncHandler(async (req, res) => {
    const t = req.body;
    const tpl = await insertReturning(
        `INSERT INTO parameter_templates (name, code, unit, is_calculated, formula, category, main_category)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [t.name, t.code, t.unit, t.is_calculated || false, t.formula, t.category, t.main_category]
    );
    await auditSecurityEvent(req, 'template.create', 'parameter_template', tpl.id, {
        code: t.code,
        has_formula: Boolean(t.formula),
    });
    res.status(201).json(tpl);
}));

router.patch('/templates/:id', requireAuth, asyncHandler(async (req, res) => {
    const fields = ['name', 'code', 'unit', 'is_calculated', 'formula', 'category', 'main_category'];
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;
    for (const f of fields) {
        if (req.body[f] !== undefined) { updates.push(`${f}=$${idx}`); values.push(req.body[f]); idx++; }
    }
    values.push(req.params.id);
    await query(`UPDATE parameter_templates SET ${updates.join(',')} WHERE id=$${idx}`, values);
    await auditSecurityEvent(req, 'template.update', 'parameter_template', String(req.params.id), {
        fields: fields.filter((field) => req.body[field] !== undefined),
        has_formula: req.body.formula !== undefined,
    });
    res.json({ success: true });
}));

router.delete('/templates/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM parameter_templates WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

router.post('/templates/delete-batch', requireAuth, asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!ids?.length) return res.json({ success: true });
    const ph = ids.map((_: any, i: number) => `$${i + 1}`).join(',');
    await query(`DELETE FROM parameter_templates WHERE id IN (${ph})`, ids);
    res.json({ success: true });
}));

export default router;
