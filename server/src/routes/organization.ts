/**
 * ORGANIZATION ROUTES
 * 
 * Category: Struktur Organisasi
 * 
 * GET/POST       /api/plants
 * PATCH/DELETE    /api/plants/:id
 * GET/POST       /api/units
 * PATCH/DELETE    /api/units/:id
 * GET/POST       /api/sub-units
 * PATCH/DELETE    /api/sub-units/:id
 * GET/POST       /api/org/shifts
 * PATCH/DELETE    /api/org/shifts/:id
 * GET/POST       /api/org/operators
 * PATCH/DELETE    /api/org/operators/:id
 * GET/POST       /api/org/sample-categories
 * PATCH/DELETE    /api/org/sample-categories/:id
 * GET/POST       /api/org/product-types
 * PATCH/DELETE    /api/org/product-types/:id
 */

import { Router } from 'express';
import { queryAll, queryOne, insertReturning, query } from '../config/database';
import { requireAuth, requireRoleForMethods } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();
router.use(requireRoleForMethods(['admin', 'manager']));

// ====================================================================
// PLANTS
// ====================================================================
router.get('/plants', requireAuth, asyncHandler(async (_req, res) => {
    const data = await queryAll('SELECT * FROM plants ORDER BY display_order ASC, name ASC');
    res.json(data);
}));

router.post('/plants', requireAuth, asyncHandler(async (req, res) => {
    const { name, display_order } = req.body;
    if (!name) throw new ApiError('Name required', 400);
    const plant = await insertReturning(
        'INSERT INTO plants (name, display_order) VALUES ($1, $2) RETURNING *',
        [name, display_order || 0]
    );
    res.status(201).json(plant);
}));

router.patch('/plants/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, display_order } = req.body;
    await query('UPDATE plants SET name = COALESCE($1, name), display_order = COALESCE($2, display_order) WHERE id = $3',
        [name, display_order, req.params.id]);
    res.json({ success: true });
}));

router.delete('/plants/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM plants WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// UNITS
// ====================================================================
router.get('/units', requireAuth, asyncHandler(async (req, res) => {
    const plantId = req.query.plant_id;
    let sql = 'SELECT * FROM units ORDER BY display_order ASC, name ASC';
    let params: any[] = [];
    if (plantId) {
        sql = 'SELECT * FROM units WHERE plant_id = $1 ORDER BY display_order ASC, name ASC';
        params = [plantId];
    }
    res.json(await queryAll(sql, params));
}));

router.post('/units', requireAuth, asyncHandler(async (req, res) => {
    const { plant_id, name, display_order } = req.body;
    if (!plant_id || !name) throw new ApiError('plant_id and name required', 400);
    const unit = await insertReturning(
        'INSERT INTO units (plant_id, name, display_order) VALUES ($1, $2, $3) RETURNING *',
        [plant_id, name, display_order || 0]
    );
    res.status(201).json(unit);
}));

router.patch('/units/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, display_order } = req.body;
    await query('UPDATE units SET name = COALESCE($1, name), display_order = COALESCE($2, display_order) WHERE id = $3',
        [name, display_order, req.params.id]);
    res.json({ success: true });
}));

router.delete('/units/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM units WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// SUB-UNITS
// ====================================================================
router.get('/sub-units', requireAuth, asyncHandler(async (req, res) => {
    const unitId = req.query.unit_id;
    let sql = 'SELECT * FROM sub_units ORDER BY display_order ASC, name ASC';
    let params: any[] = [];
    if (unitId) {
        sql = 'SELECT * FROM sub_units WHERE unit_id = $1 ORDER BY display_order ASC, name ASC';
        params = [unitId];
    }
    res.json(await queryAll(sql, params));
}));

router.post('/sub-units', requireAuth, asyncHandler(async (req, res) => {
    const { unit_id, name, display_order } = req.body;
    if (!unit_id || !name) throw new ApiError('unit_id and name required', 400);
    const su = await insertReturning(
        'INSERT INTO sub_units (unit_id, name, display_order) VALUES ($1, $2, $3) RETURNING *',
        [unit_id, name, display_order || 0]
    );
    res.status(201).json(su);
}));

router.patch('/sub-units/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, display_order } = req.body;
    await query('UPDATE sub_units SET name = COALESCE($1, name), display_order = COALESCE($2, display_order) WHERE id = $3',
        [name, display_order, req.params.id]);
    res.json({ success: true });
}));

router.delete('/sub-units/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM sub_units WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// SHIFTS
// ====================================================================
router.get('/org/shifts', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM shifts ORDER BY code'));
}));

router.post('/org/shifts', requireAuth, asyncHandler(async (req, res) => {
    const { name, code, start_time, end_time } = req.body;
    const shift = await insertReturning(
        'INSERT INTO shifts (name, code, start_time, end_time) VALUES ($1, $2, $3, $4) RETURNING *',
        [name, code, start_time, end_time]
    );
    res.status(201).json(shift);
}));

router.patch('/org/shifts/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, code, start_time, end_time } = req.body;
    await query(
        'UPDATE shifts SET name=COALESCE($1,name), code=COALESCE($2,code), start_time=COALESCE($3,start_time), end_time=COALESCE($4,end_time) WHERE id=$5',
        [name, code, start_time, end_time, req.params.id]
    );
    res.json({ success: true });
}));

router.delete('/org/shifts/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM shifts WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// OPERATORS
// ====================================================================
router.get('/org/operators', requireAuth, asyncHandler(async (req, res) => {
    const active = req.query.is_active;
    let sql = 'SELECT * FROM operators ORDER BY name';
    let params: any[] = [];
    if (active === 'true') {
        sql = 'SELECT * FROM operators WHERE is_active = true ORDER BY name';
    }
    res.json(await queryAll(sql, params));
}));

router.post('/org/operators', requireAuth, asyncHandler(async (req, res) => {
    const { name, employee_code, is_active } = req.body;
    const op = await insertReturning(
        'INSERT INTO operators (name, employee_code, is_active) VALUES ($1, $2, $3) RETURNING *',
        [name, employee_code, is_active !== false]
    );
    res.status(201).json(op);
}));

router.patch('/org/operators/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name, employee_code, is_active } = req.body;
    await query(
        'UPDATE operators SET name=COALESCE($1,name), employee_code=COALESCE($2,employee_code), is_active=COALESCE($3,is_active) WHERE id=$4',
        [name, employee_code, is_active, req.params.id]
    );
    res.json({ success: true });
}));

router.delete('/org/operators/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM operators WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// SAMPLE CATEGORIES
// ====================================================================
router.get('/org/sample-categories', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM sample_categories ORDER BY name'));
}));

router.post('/org/sample-categories', requireAuth, asyncHandler(async (req, res) => {
    const { name } = req.body;
    const cat = await insertReturning('INSERT INTO sample_categories (name) VALUES ($1) RETURNING *', [name]);
    res.status(201).json(cat);
}));

router.patch('/org/sample-categories/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name } = req.body;
    await query('UPDATE sample_categories SET name = $1 WHERE id = $2', [name, req.params.id]);
    res.json({ success: true });
}));

router.delete('/org/sample-categories/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM sample_categories WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

// ====================================================================
// PRODUCT TYPES
// ====================================================================
router.get('/org/product-types', requireAuth, asyncHandler(async (_req, res) => {
    res.json(await queryAll('SELECT * FROM product_types ORDER BY name'));
}));

router.post('/org/product-types', requireAuth, asyncHandler(async (req, res) => {
    const { name } = req.body;
    const pt = await insertReturning('INSERT INTO product_types (name) VALUES ($1) RETURNING *', [name]);
    res.status(201).json(pt);
}));

router.patch('/org/product-types/:id', requireAuth, asyncHandler(async (req, res) => {
    const { name } = req.body;
    await query('UPDATE product_types SET name = $1 WHERE id = $2', [name, req.params.id]);
    res.json({ success: true });
}));

router.delete('/org/product-types/:id', requireAuth, asyncHandler(async (req, res) => {
    await query('DELETE FROM product_types WHERE id = $1', [req.params.id]);
    res.json({ success: true });
}));

export default router;
