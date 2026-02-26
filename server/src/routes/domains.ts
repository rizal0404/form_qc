/**
 * DOMAIN-SPECIFIC ROUTES
 * 
 * Category: Fitur Analisis Spesifik
 * 
 * Silo & Dust Destinations
 * Quality Targets
 * Moisture Block Config
 * Control Samples (types, params, records, config, true values)
 * Abnormality Records
 * Functions proxy (Edge Function replacement)
 */

import { Router } from 'express';
import { queryAll, queryOne, insertReturning, query } from '../config/database';
import { requireAuth } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();

// ====================================================================
// SILO & DUST DESTINATIONS
// ====================================================================
router.get('/silo/destinations', requireAuth, asyncHandler(async (req, res) => {
    const { silo_type } = req.query;
    let sql = 'SELECT * FROM silo_destinations WHERE is_active = true ORDER BY display_order';
    let params: any[] = [];
    if (silo_type) {
        sql = 'SELECT * FROM silo_destinations WHERE is_active = true AND silo_type = $1 ORDER BY display_order';
        params = [silo_type];
    }
    res.json(await queryAll(sql, params));
}));

router.get('/silo/destinations/all', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM silo_destinations ORDER BY silo_type, display_order'));
}));

router.post('/silo/destinations', requireAuth, asyncHandler(async (req, res) => {
    const s = req.body;
    const r = await insertReturning(
        'INSERT INTO silo_destinations (name, silo_type, is_active, display_order) VALUES ($1,$2,$3,$4) RETURNING *',
        [s.name, s.silo_type, s.is_active !== false, s.display_order || 0]
    );
    res.status(201).json(r);
}));

router.patch('/silo/destinations/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, silo_type, is_active, display_order } = req.body;
    await query('UPDATE silo_destinations SET name=COALESCE($1,name), silo_type=COALESCE($2,silo_type), is_active=COALESCE($3,is_active), display_order=COALESCE($4,display_order) WHERE id=$5',
        [name, silo_type, is_active, display_order, req.params.id]);
    res.json({ success: true });
}));

router.delete('/silo/destinations/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM silo_destinations WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Dust
router.get('/silo/dust-destinations', requireAuth, asyncHandler(async (req, res) => {
    const { is_active } = req.query;
    const sql = is_active ? 'SELECT * FROM dust_destinations WHERE is_active = true ORDER BY display_order'
        : 'SELECT * FROM dust_destinations ORDER BY display_order';
    res.json(await queryAll(sql));
}));

router.get('/silo/dust-destinations/all', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM dust_destinations ORDER BY display_order'));
}));

router.post('/silo/dust-destinations', requireAuth, asyncHandler(async (req, res) => {
    const d = req.body;
    const r = await insertReturning(
        'INSERT INTO dust_destinations (name, is_active, display_order) VALUES ($1,$2,$3) RETURNING *',
        [d.name, d.is_active !== false, d.display_order || 0]
    );
    res.status(201).json(r);
}));

router.patch('/silo/dust-destinations/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, is_active, display_order } = req.body;
    await query('UPDATE dust_destinations SET name=COALESCE($1,name), is_active=COALESCE($2,is_active), display_order=COALESCE($3,display_order) WHERE id=$4',
        [name, is_active, display_order, req.params.id]);
    res.json({ success: true });
}));

router.delete('/silo/dust-destinations/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM dust_destinations WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// QUALITY TARGETS
// ====================================================================
router.get('/quality-targets', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM quality_targets'));
}));

router.post('/quality-targets/by-parameter-ids', requireAuth, asyncHandler(async (req, res) => {
    const { parameter_ids, category } = req.body;
    if (!parameter_ids?.length) return res.json([]);
    const ph = parameter_ids.map((_: any, i: number) => `$${i + 1}`).join(',');
    let sql = `SELECT * FROM quality_targets WHERE parameter_id IN (${ph})`;
    let params = [...parameter_ids];
    if (category) {
        sql += ` AND target_category = $${params.length + 1}`;
        params.push(category);
    }
    res.json(await queryAll(sql, params));
}));

router.put('/quality-targets', requireAuth, asyncHandler(async (req, res) => {
    const t = req.body;
    const r = await insertReturning(
        `INSERT INTO quality_targets (parameter_id, min_value, max_value, target_category)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (parameter_id, target_category) DO UPDATE SET min_value=$2, max_value=$3, updated_at=NOW()
     RETURNING *`,
        [t.parameter_id, t.min_value, t.max_value, t.target_category || 'standard']
    );
    res.json(r);
}));

router.delete('/quality-targets/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM quality_targets WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

router.post('/quality-targets/delete-by-parameter', requireAuth, asyncHandler(async (req, res) => {
    const { parameter_id, category } = req.body;
    await query('DELETE FROM quality_targets WHERE parameter_id = $1 AND target_category = $2',
        [parameter_id, category || 'standard']);
    res.json({ success: true });
}));

// ====================================================================
// MOISTURE BLOCK CONFIG
// ====================================================================
router.get('/moisture/block-configs', requireAuth, asyncHandler(async (_req, res) => {
    const data = await queryAll(
        `SELECT mbm.*, 
            bs.id as block_id, bs.name as block_name, bs.product_type as block_product_type,
            ms.id as material_id, ms.name as material_name
     FROM moisture_block_materials mbm
     JOIN sample_definitions bs ON mbm.block_sample_id = bs.id
     JOIN sample_definitions ms ON mbm.material_sample_id = ms.id
     ORDER BY mbm.display_order`
    );
    res.json(data);
}));

router.post('/moisture/data', requireAuth, asyncHandler(async (req, res) => {
    const { block_configs, year, month } = req.body;
    // Return raw records — let frontend do the aggregation
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    // Collect all sample IDs from block configs
    const sampleIds: string[] = [];
    if (Array.isArray(block_configs)) {
        for (const bc of block_configs) {
            if (bc.blockSample?.id) sampleIds.push(bc.blockSample.id);
            if (bc.materials) {
                for (const m of bc.materials) {
                    if (m.sample?.id) sampleIds.push(m.sample.id);
                    if (m.linkedSamples) {
                        for (const ls of m.linkedSamples) {
                            if (ls.id) sampleIds.push(ls.id);
                        }
                    }
                }
            }
        }
    }

    if (sampleIds.length === 0) return res.json([]);

    const uniqueIds = [...new Set(sampleIds)];
    const ph = uniqueIds.map((_: any, i: number) => `$${i + 3}`).join(',');
    const records = await queryAll(
        `SELECT sample_definition_id, scheduled_time, values FROM analysis_records
     WHERE sample_definition_id IN (${ph})
     AND scheduled_time >= $1 AND scheduled_time <= $2
     ORDER BY scheduled_time ASC`,
        [startDate.toISOString(), endDate.toISOString(), ...uniqueIds]
    );
    res.json(records);
}));

router.get('/moisture/block-materials', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM moisture_block_materials ORDER BY display_order'));
}));

router.post('/moisture/block-materials', requireAuth, asyncHandler(async (req, res) => {
    const m = req.body;
    const r = await insertReturning(
        `INSERT INTO moisture_block_materials (block_sample_id, material_sample_id, display_label, display_order, block_display_label)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *`,
        [m.block_sample_id, m.material_sample_id, m.display_label, m.display_order || 0, m.block_display_label]
    );
    res.status(201).json(r);
}));

router.patch('/moisture/block-materials/:id', requireAuth, asyncHandler(async (req, res) => {
    const { display_label, display_order, block_display_label } = req.body;
    const r = await insertReturning(
        'UPDATE moisture_block_materials SET display_label=COALESCE($1,display_label), display_order=COALESCE($2,display_order), block_display_label=COALESCE($3,block_display_label) WHERE id=$4 RETURNING *',
        [display_label, display_order, block_display_label, req.params.id]
    );
    res.json(r);
}));

router.delete('/moisture/block-materials/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM moisture_block_materials WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

router.put('/moisture/block-materials/reorder', requireAuth, asyncHandler(async (req, res) => {
    const { updates } = req.body;
    for (const u of updates || []) {
        await query('UPDATE moisture_block_materials SET display_order = $1 WHERE id = $2', [u.display_order, u.id]);
    }
    res.json({ success: true });
}));

// ====================================================================
// CONTROL SAMPLES — all sub-routes
// ====================================================================

// Types
router.get('/control-samples/types', requireAuth, asyncHandler(async (req, res) => {
    const { plant_id } = req.query;
    const sql = plant_id
        ? 'SELECT * FROM control_sample_types WHERE plant_id = $1 AND is_active = true ORDER BY display_order'
        : 'SELECT * FROM control_sample_types ORDER BY display_order';
    res.json(await queryAll(sql, plant_id ? [plant_id] : []));
}));

router.get('/control-samples/types/:id', requireAuth, asyncHandler(async (req, res) => {
    const t = await queryOne('SELECT * FROM control_sample_types WHERE id = $1', [req.params.id]);
    res.json(t);
}));

router.post('/control-samples/types', requireAuth, asyncHandler(async (req, res) => {
    const t = req.body;
    const r = await insertReturning(
        `INSERT INTO control_sample_types (name, code, plant_id, is_active, display_order)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [t.name, t.code, t.plant_id, t.is_active !== false, t.display_order || 0]
    );
    res.status(201).json(r);
}));

router.patch('/control-samples/types/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, code, is_active, display_order } = req.body;
    const r = await insertReturning(
        'UPDATE control_sample_types SET name=COALESCE($1,name), code=COALESCE($2,code), is_active=COALESCE($3,is_active), display_order=COALESCE($4,display_order), updated_at=NOW() WHERE id=$5 RETURNING *',
        [name, code, is_active, display_order, req.params.id]
    );
    res.json(r);
}));

router.delete('/control-samples/types/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM control_sample_types WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Parameters
router.get('/control-samples/types/:typeId/parameters', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryAll(
        'SELECT * FROM control_sample_parameters WHERE control_sample_type_id = $1 AND is_active = true ORDER BY order_index',
        [req.params.typeId]
    ));
}));

router.post('/control-samples/parameters', requireAuth, asyncHandler(async (req, res) => {
    const p = req.body;
    const r = await insertReturning(
        `INSERT INTO control_sample_parameters (control_sample_type_id, name, code, unit, is_active, order_index)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [p.control_sample_type_id, p.name, p.code, p.unit, p.is_active !== false, p.order_index || 0]
    );
    res.status(201).json(r);
}));

router.post('/control-samples/parameters/bulk', requireAuth, asyncHandler(async (req, res) => {
    const { params } = req.body;
    const results = [];
    for (const p of params || []) {
        const r = await insertReturning(
            `INSERT INTO control_sample_parameters (control_sample_type_id, name, code, unit, is_active, order_index)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
            [p.control_sample_type_id, p.name, p.code, p.unit, p.is_active !== false, p.order_index || 0]
        );
        results.push(r);
    }
    res.status(201).json(results);
}));

router.patch('/control-samples/parameters/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, code, unit, is_active, order_index } = req.body;
    const r = await insertReturning(
        'UPDATE control_sample_parameters SET name=COALESCE($1,name), code=COALESCE($2,code), unit=COALESCE($3,unit), is_active=COALESCE($4,is_active), order_index=COALESCE($5,order_index) WHERE id=$6 RETURNING *',
        [name, code, unit, is_active, order_index, req.params.id]
    );
    res.json(r);
}));

router.delete('/control-samples/parameters/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM control_sample_parameters WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// True Values
router.get('/control-samples/types/:typeId/true-values', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryAll(
        'SELECT * FROM control_sample_true_values WHERE control_sample_type_id = $1 ORDER BY effective_date DESC',
        [req.params.typeId]
    ));
}));

router.get('/control-samples/types/:typeId/true-values/active', requireAuth, asyncHandler(async (req, res) => {
    const targetDate = (req.query.date as string) || new Date().toISOString().split('T')[0];
    const r = await queryOne(
        `SELECT * FROM control_sample_true_values 
     WHERE control_sample_type_id = $1 AND effective_date <= $2 AND (end_date IS NULL OR end_date >= $2)
     ORDER BY effective_date DESC LIMIT 1`,
        [req.params.typeId, targetDate]
    );
    res.json(r);
}));

router.post('/control-samples/true-values', requireAuth, asyncHandler(async (req, res) => {
    const tv = req.body;
    const r = await insertReturning(
        `INSERT INTO control_sample_true_values (control_sample_type_id, effective_date, end_date, values, notes)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [tv.control_sample_type_id, tv.effective_date, tv.end_date, JSON.stringify(tv.values || {}), tv.notes]
    );
    res.status(201).json(r);
}));

router.patch('/control-samples/true-values/:id', requireAuth, asyncHandler(async (req, res) => {
    const { effective_date, end_date, values, notes } = req.body;
    const r = await insertReturning(
        'UPDATE control_sample_true_values SET effective_date=COALESCE($1,effective_date), end_date=COALESCE($2,end_date), values=COALESCE($3,values), notes=COALESCE($4,notes), updated_at=NOW() WHERE id=$5 RETURNING *',
        [effective_date, end_date, values ? JSON.stringify(values) : null, notes, req.params.id]
    );
    res.json(r);
}));

router.delete('/control-samples/true-values/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM control_sample_true_values WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Records
router.get('/control-samples/types/:typeId/records', requireAuth, asyncHandler(async (req, res) => {
    const { start_date, end_date } = req.query;
    let sql = 'SELECT * FROM control_sample_records WHERE control_sample_type_id = $1';
    const params: any[] = [req.params.typeId];
    if (start_date && end_date) {
        sql += ' AND analysis_date >= $2 AND analysis_date <= $3';
        params.push(start_date, end_date);
    }
    sql += ' ORDER BY analysis_date DESC';
    res.json(await queryAll(sql, params));
}));

router.get('/control-samples/records/:id', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryOne('SELECT * FROM control_sample_records WHERE id = $1', [req.params.id]));
}));

router.get('/control-samples/types/:typeId/records/by-date', requireAuth, asyncHandler(async (req, res) => {
    const { date } = req.query;
    res.json(await queryOne(
        'SELECT * FROM control_sample_records WHERE control_sample_type_id = $1 AND analysis_date = $2',
        [req.params.typeId, date]
    ));
}));

router.post('/control-samples/records', requireAuth, asyncHandler(async (req, res) => {
    const r = req.body;
    const result = await insertReturning(
        `INSERT INTO control_sample_records (control_sample_type_id, analysis_date, values, true_value_id, analyst, notes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [r.control_sample_type_id, r.analysis_date, JSON.stringify(r.values || {}), r.true_value_id, r.analyst, r.notes]
    );
    res.status(201).json(result);
}));

router.put('/control-samples/records', requireAuth, asyncHandler(async (req, res) => {
    const r = req.body;
    const result = await insertReturning(
        `INSERT INTO control_sample_records (control_sample_type_id, analysis_date, values, true_value_id, analyst, notes)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (control_sample_type_id, analysis_date) DO UPDATE SET values=$3, true_value_id=$4, analyst=$5, notes=$6, updated_at=NOW()
     RETURNING *`,
        [r.control_sample_type_id, r.analysis_date, JSON.stringify(r.values || {}), r.true_value_id, r.analyst, r.notes]
    );
    res.json(result);
}));

router.patch('/control-samples/records/:id', requireAuth, asyncHandler(async (req, res) => {
    const { values, true_value_id, analyst, notes } = req.body;
    const r = await insertReturning(
        'UPDATE control_sample_records SET values=COALESCE($1,values), true_value_id=COALESCE($2,true_value_id), analyst=COALESCE($3,analyst), notes=COALESCE($4,notes), updated_at=NOW() WHERE id=$5 RETURNING *',
        [values ? JSON.stringify(values) : null, true_value_id, analyst, notes, req.params.id]
    );
    res.json(r);
}));

router.delete('/control-samples/records/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM control_sample_records WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// Config
router.get('/control-samples/types/:typeId/config', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryAll(
        'SELECT * FROM control_sample_config WHERE control_sample_type_id = $1',
        [req.params.typeId]
    ));
}));

router.get('/control-samples/types/:typeId/config/:parameterCode', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryOne(
        'SELECT * FROM control_sample_config WHERE control_sample_type_id = $1 AND parameter_code = $2',
        [req.params.typeId, req.params.parameterCode]
    ));
}));

router.put('/control-samples/config', requireAuth, asyncHandler(async (req, res) => {
    const c = req.body;
    const r = await insertReturning(
        `INSERT INTO control_sample_config (control_sample_type_id, parameter_code, lower_limit, upper_limit, precision_multiplier, updated_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT (control_sample_type_id, parameter_code) DO UPDATE SET lower_limit=$3, upper_limit=$4, precision_multiplier=$5, updated_at=NOW()
     RETURNING *`,
        [c.control_sample_type_id, c.parameter_code, c.lower_limit, c.upper_limit, c.precision_multiplier || 3]
    );
    res.json(r);
}));

router.put('/control-samples/config/bulk', requireAuth, asyncHandler(async (req, res) => {
    const { configs } = req.body;
    const results = [];
    for (const c of configs || []) {
        const r = await insertReturning(
            `INSERT INTO control_sample_config (control_sample_type_id, parameter_code, lower_limit, upper_limit, precision_multiplier, updated_at)
       VALUES ($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (control_sample_type_id, parameter_code) DO UPDATE SET lower_limit=$3, upper_limit=$4, precision_multiplier=$5, updated_at=NOW()
       RETURNING *`,
            [c.control_sample_type_id, c.parameter_code, c.lower_limit, c.upper_limit, c.precision_multiplier || 3]
        );
        results.push(r);
    }
    res.json(results);
}));

router.delete('/control-samples/config/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM control_sample_config WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// ABNORMALITY
// ====================================================================
router.get('/abnormality', requireAuth, asyncHandler(async (req, res) => {
    const { start_date, end_date, plant_id } = req.query;
    let sql = `SELECT aa.*, ar.scheduled_time, ar.sample_definition_id, 
             ab.kategori, ab.abnormal_desc
             FROM analysis_abnormalities aa
             JOIN analysis_records ar ON aa.analysis_record_id = ar.id
             JOIN abnormality_records ab ON aa.abnormality_record_id = ab.id
             WHERE 1=1`;
    const params: any[] = [];
    let idx = 1;
    if (start_date) { sql += ` AND ar.scheduled_time >= $${idx}`; params.push(start_date); idx++; }
    if (end_date) { sql += ` AND ar.scheduled_time <= $${idx}`; params.push(end_date); idx++; }
    sql += ' ORDER BY ar.scheduled_time DESC LIMIT 500';
    res.json(await queryAll(sql, params));
}));

router.get('/abnormality/categories', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM abnormality_categories WHERE is_active = true ORDER BY display_order'));
}));

router.get('/abnormality/:id', requireAuth, asyncHandler(async (req, res) => {
    res.json(await queryOne('SELECT * FROM abnormality_records WHERE id = $1', [req.params.id]));
}));

router.post('/abnormality', requireAuth, asyncHandler(async (req, res) => {
    const a = req.body;
    const r = await insertReturning(
        `INSERT INTO abnormality_records (sample_category, kategori, abnormal_desc, is_active, display_order)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [a.sample_category, a.kategori, a.abnormal_desc, a.is_active !== false, a.display_order || 0]
    );
    res.status(201).json(r);
}));

router.patch('/abnormality/:id', requireAuth, asyncHandler(async (req, res) => {
    const { sample_category, kategori, abnormal_desc, is_active, display_order } = req.body;
    const r = await insertReturning(
        'UPDATE abnormality_records SET sample_category=COALESCE($1,sample_category), kategori=COALESCE($2,kategori), abnormal_desc=COALESCE($3,abnormal_desc), is_active=COALESCE($4,is_active), display_order=COALESCE($5,display_order), updated_at=NOW() WHERE id=$6 RETURNING *',
        [sample_category, kategori, abnormal_desc, is_active, display_order, req.params.id]
    );
    res.json(r);
}));

router.delete('/abnormality/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM abnormality_records WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// FUNCTIONS PROXY (replaces supabase.functions.invoke)
// ====================================================================
router.post('/functions/:name', requireAuth, asyncHandler(async (req, res) => {
    // This is a catch-all for edge function replacements
    // In a real deployment, each function would have dedicated logic
    const functionName = req.params.name;

    switch (functionName) {
        case 'send-hourly-report':
            // Forward to WhatsApp route
            return res.json({ message: 'Use /api/reports/hourly/send-whatsapp instead' });
        case 'export-daily-report':
            return res.json({ message: 'Use /api/reports/export-daily instead' });
        case 'get-db-stats':
            return res.json({ message: 'Use /api/system/db-stats instead' });
        default:
            return res.json({ message: `Function '${functionName}' not implemented in local deployment` });
    }
}));

export default router;
