/**
 * AUTH ROUTES
 * POST /api/auth/login
 * POST /api/auth/register
 * GET  /api/auth/me
 * GET  /api/auth/profile/:userId
 */

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { queryOne, queryAll, insertReturning } from '../config/database';
import { generateToken, requireAuth } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();

// ──────────────────────────────────────────────
// POST /login
// ──────────────────────────────────────────────
router.post('/login', asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) throw new ApiError('Email and password required', 400);

    const user = await queryOne<any>(
        'SELECT id, email, password_hash FROM users WHERE email = $1',
        [email.toLowerCase()]
    );
    if (!user) throw new ApiError('Invalid email or password', 401);

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new ApiError('Invalid email or password', 401);

    // Record login
    await insertReturning(
        `INSERT INTO user_login_history (user_id, ip_address, user_agent, provider)
     VALUES ($1, $2, $3, 'email') RETURNING id`,
        [user.id, req.ip, req.headers['user-agent']]
    );

    // Fetch profile
    const profile = await queryOne(
        'SELECT * FROM user_profiles WHERE id = $1',
        [user.id]
    );

    const token = generateToken({ id: user.id, email: user.email });
    res.json({ token, user: { id: user.id, email: user.email }, profile });
}));

// ──────────────────────────────────────────────
// POST /register
// ──────────────────────────────────────────────
router.post('/register', asyncHandler(async (req, res) => {
    const { email, password, full_name } = req.body;
    if (!email || !password) throw new ApiError('Email and password required', 400);

    const existing = await queryOne('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing) throw new ApiError('Email already registered', 409);

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await insertReturning<any>(
        `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email`,
        [email.toLowerCase(), passwordHash]
    );

    // Create profile
    await insertReturning(
        `INSERT INTO user_profiles (id, full_name, role) VALUES ($1, $2, 'guest') RETURNING *`,
        [user.id, full_name || email.split('@')[0]]
    );

    const token = generateToken({ id: user.id, email: user.email });
    const profile = await queryOne('SELECT * FROM user_profiles WHERE id = $1', [user.id]);

    res.status(201).json({ token, user: { id: user.id, email: user.email }, profile });
}));

// ──────────────────────────────────────────────
// GET /me — current user info
// ──────────────────────────────────────────────
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
    res.json({ id: req.user!.id, email: req.user!.email });
}));

// ──────────────────────────────────────────────
// GET /profile/:userId
// ──────────────────────────────────────────────
router.get('/profile/:userId', requireAuth, asyncHandler(async (req, res) => {
    const profile = await queryOne(
        'SELECT * FROM user_profiles WHERE id = $1',
        [req.params.userId]
    );
    if (!profile) throw new ApiError('Profile not found', 404);
    res.json(profile);
}));

export default router;
