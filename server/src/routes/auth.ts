/**
 * AUTH ROUTES
 * POST /api/auth/login
 * POST /api/auth/register
 * GET  /api/auth/me
 * GET  /api/auth/profile/:userId
 * GET  /api/auth/shift-setup
 * POST /api/auth/shift-session
 */

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { queryOne, queryAll, insertReturning } from '../config/database';
import { generateToken, requireAuth, requireSelfOrRole } from '../middleware/auth';
import { asyncHandler, ApiError } from '../middleware/errorHandler';

const router = Router();

type ShiftRow = {
    id: string;
    name: string;
    code: string;
    start_time: string;
    end_time: string;
};

type ShiftSessionRow = {
    id: string;
    user_id: string;
    shift_id: string;
    selection_mode: 'auto' | 'manual';
    operator_name: string;
    analyst_1_user_id: string | null;
    analyst_1_name: string | null;
    analyst_2_user_id: string | null;
    analyst_2_name: string | null;
    other_team_member: string | null;
    created_at: string;
};

function toShiftSessionResponse(row: ShiftSessionRow, shift: ShiftRow) {
    return {
        id: row.id,
        user_id: row.user_id,
        shift_id: row.shift_id,
        shift_name: shift.name,
        shift_code: shift.code,
        shift_start_time: shift.start_time,
        shift_end_time: shift.end_time,
        selection_mode: row.selection_mode,
        operator_name: row.operator_name,
        analyst_1_user_id: row.analyst_1_user_id,
        analyst_1_name: row.analyst_1_name,
        analyst_2_user_id: row.analyst_2_user_id,
        analyst_2_name: row.analyst_2_name,
        other_team_member: row.other_team_member,
        created_at: row.created_at,
    };
}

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
router.get('/profile/:userId', requireAuth, requireSelfOrRole('userId', ['admin', 'manager']), asyncHandler(async (req, res) => {
    const profile = await queryOne(
        'SELECT * FROM user_profiles WHERE id = $1',
        [req.params.userId]
    );
    if (!profile) throw new ApiError('Profile not found', 404);
    res.json(profile);
}));

router.get('/shift-setup', requireAuth, asyncHandler(async (req, res) => {
    const userId = req.user!.id;

    const profile = await queryOne<{ role: string }>(
        'SELECT role FROM user_profiles WHERE id = $1',
        [userId]
    );

    if (!profile) throw new ApiError('Profile not found', 404);

    if (!['operator', 'analyst'].includes(profile.role)) {
        res.json({
            required: false,
            assigned_shift_id: null,
            shifts: [],
            analysts: [],
        });
        return;
    }

    const [assignment, shifts, analysts] = await Promise.all([
        queryOne<{ shift_id: string }>(
            'SELECT shift_id FROM user_shift_assignments WHERE user_id = $1',
            [userId]
        ),
        queryAll<ShiftRow>('SELECT id, name, code, start_time, end_time FROM shifts ORDER BY code'),
        queryAll<{ id: string; full_name: string }>(
            "SELECT id, full_name FROM user_profiles WHERE role = 'analyst' ORDER BY full_name"
        ),
    ]);

    res.json({
        required: true,
        assigned_shift_id: assignment?.shift_id || null,
        shifts,
        analysts,
    });
}));

router.post('/shift-session', requireAuth, asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const {
        shift_id,
        selection_mode,
        analyst_1_user_id,
        analyst_2_user_id,
        other_team_member,
    } = req.body ?? {};

    if (!shift_id) throw new ApiError('shift_id is required', 400);
    if (selection_mode !== 'auto' && selection_mode !== 'manual') {
        throw new ApiError('selection_mode must be auto or manual', 400);
    }
    if (analyst_1_user_id && analyst_2_user_id && analyst_1_user_id === analyst_2_user_id) {
        throw new ApiError('Analis 1 dan Analis 2 tidak boleh sama', 400);
    }

    const [profile, shift] = await Promise.all([
        queryOne<{ full_name: string; role: string }>(
            'SELECT full_name, role FROM user_profiles WHERE id = $1',
            [userId]
        ),
        queryOne<ShiftRow>(
            'SELECT id, name, code, start_time, end_time FROM shifts WHERE id = $1',
            [shift_id]
        ),
    ]);

    if (!profile) throw new ApiError('Profile not found', 404);
    if (!['operator', 'analyst'].includes(profile.role)) {
        throw new ApiError('Shift session is only required for operator and analyst roles', 403);
    }
    if (!shift) throw new ApiError('Shift not found', 404);

    const analystIds = [analyst_1_user_id, analyst_2_user_id].filter(Boolean);
    const analystNameMap = new Map<string, string>();

    if (analystIds.length > 0) {
        const selectedAnalysts = await queryAll<{ id: string; full_name: string }>(
            "SELECT id, full_name FROM user_profiles WHERE role = 'analyst' AND id = ANY($1::uuid[])",
            [analystIds]
        );

        if (selectedAnalysts.length !== new Set(analystIds).size) {
            throw new ApiError('Selected analysts are invalid', 400);
        }

        selectedAnalysts.forEach((analyst) => {
            analystNameMap.set(analyst.id, analyst.full_name);
        });
    }

    const created = await insertReturning<ShiftSessionRow>(
        `INSERT INTO user_shift_sessions (
            user_id,
            shift_id,
            selection_mode,
            operator_name,
            analyst_1_user_id,
            analyst_1_name,
            analyst_2_user_id,
            analyst_2_name,
            other_team_member
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, user_id, shift_id, selection_mode, operator_name, analyst_1_user_id, analyst_1_name, analyst_2_user_id, analyst_2_name, other_team_member, created_at`,
        [
            userId,
            shift.id,
            selection_mode,
            profile.full_name,
            analyst_1_user_id || null,
            analyst_1_user_id ? analystNameMap.get(analyst_1_user_id) || null : null,
            analyst_2_user_id || null,
            analyst_2_user_id ? analystNameMap.get(analyst_2_user_id) || null : null,
            other_team_member?.trim() || null,
        ]
    );

    res.status(201).json(toShiftSessionResponse(created, shift));
}));

export default router;
