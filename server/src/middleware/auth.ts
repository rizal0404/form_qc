/**
 * AUTH MIDDLEWARE
 * JWT token verification for protected routes.
 */

import { Request, Response, NextFunction } from 'express';
import jwt, { Secret, SignOptions } from 'jsonwebtoken';
import { query, queryOne } from '../config/database';

export interface AuthUser {
    id: string;
    email: string;
}

export const VALID_ROLES = ['admin', 'manager', 'analyst', 'operator', 'viewer', 'guest'] as const;
export type UserRole = typeof VALID_ROLES[number];

export interface UserAuthorization {
    role: UserRole;
    access_rules: Record<string, any>;
}

// Extend Express Request with user
declare global {
    namespace Express {
        interface Request {
            user?: AuthUser;
            authorization?: UserAuthorization;
        }
    }
}

const JWT_SECRET_VALUE = process.env.JWT_SECRET;

if (process.env.NODE_ENV === 'production' && (!JWT_SECRET_VALUE || JWT_SECRET_VALUE === 'change-this-secret')) {
    throw new Error('JWT_SECRET must be set to a strong non-default value in production');
}

const JWT_SECRET: Secret = JWT_SECRET_VALUE || 'change-this-secret';

/**
 * Generate JWT token for a user
 */
export function generateToken(user: AuthUser): string {
    const payload = { id: user.id, email: user.email };
    const options: SignOptions = { expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any };
    return jwt.sign(payload, JWT_SECRET, options);
}

/**
 * Verify JWT token and extract user
 */
export function verifyToken(token: string): AuthUser {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded as AuthUser;
}

/**
 * Middleware: Require authenticated user
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing or invalid Authorization header' });
        return;
    }

    const token = authHeader.substring(7);

    try {
        const user = verifyToken(token);
        req.user = user;
        next();
    } catch (err) {
        res.status(401).json({ error: 'Invalid or expired token' });
    }
}

export const authenticateToken = requireAuth;

export function isValidRole(role: unknown): role is UserRole {
    return typeof role === 'string' && (VALID_ROLES as readonly string[]).includes(role);
}

async function loadAuthorization(userId: string): Promise<UserAuthorization | null> {
    const profile = await queryOne<{ role: string; access_rules: Record<string, any> | null }>(
        'SELECT role, access_rules FROM user_profiles WHERE id = $1',
        [userId]
    );

    if (!profile || !isValidRole(profile.role)) return null;
    return {
        role: profile.role,
        access_rules: profile.access_rules || {},
    };
}

function ensureBearerUser(req: Request, res: Response): boolean {
    if (req.user) return true;

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing or invalid Authorization header' });
        return false;
    }

    try {
        req.user = verifyToken(authHeader.substring(7));
        return true;
    } catch {
        res.status(401).json({ error: 'Invalid or expired token' });
        return false;
    }
}

export function requireRole(...roles: UserRole[]) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        if (!ensureBearerUser(req, res)) return;

        try {
            const authorization = await loadAuthorization(req.user!.id);
            if (!authorization) {
                res.status(403).json({ error: 'User profile or role is not authorized' });
                return;
            }

            req.authorization = authorization;
            if (!roles.includes(authorization.role)) {
                res.status(403).json({ error: 'Insufficient permissions' });
                return;
            }

            next();
        } catch (err) {
            next(err);
        }
    };
}

export function requirePermission(permission: string, fallbackRoles: UserRole[] = ['admin']) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        if (!ensureBearerUser(req, res)) return;

        try {
            const authorization = await loadAuthorization(req.user!.id);
            if (!authorization) {
                res.status(403).json({ error: 'User profile or role is not authorized' });
                return;
            }

            req.authorization = authorization;
            const permissions = authorization.access_rules?.permissions;
            const hasLegacyPermission =
                Array.isArray(permissions) && permissions.includes(permission);
            const permissionValue = permission
                .split('.')
                .reduce<unknown>(
                    (current, key) =>
                        current && typeof current === 'object'
                            ? (current as Record<string, unknown>)[key]
                            : undefined,
                    permissions,
                );
            const hasPermission =
                hasLegacyPermission ||
                permissionValue === true ||
                permissionValue === 'view' ||
                permissionValue === 'edit' ||
                permissionValue === 'full';
            if (!hasPermission && !fallbackRoles.includes(authorization.role)) {
                res.status(403).json({ error: 'Insufficient permissions' });
                return;
            }

            next();
        } catch (err) {
            next(err);
        }
    };
}

function jsonStringArray(value: unknown): string[] {
    return Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string')
        : [];
}

export function requireSampleAccess(sampleIdSelector: (req: Request) => unknown, roles: UserRole[] = ['admin', 'manager', 'operator', 'analyst']) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        if (!ensureBearerUser(req, res)) return;

        try {
            const authorization = await loadAuthorization(req.user!.id);
            if (!authorization || !roles.includes(authorization.role)) {
                res.status(403).json({ error: 'Insufficient permissions' });
                return;
            }

            req.authorization = authorization;
            if (authorization.role === 'admin' || authorization.role === 'manager') {
                next();
                return;
            }

            const sampleId = sampleIdSelector(req);
            if (typeof sampleId !== 'string' || !sampleId) {
                res.status(400).json({ error: 'sample_definition_id is required' });
                return;
            }

            const sample = await queryOne<{ plant_id: string; category: string | null }>(
                `SELECT p.id AS plant_id, sd.category
                 FROM sample_definitions sd
                 JOIN sub_units su ON su.id = sd.sub_unit_id
                 JOIN units u ON u.id = su.unit_id
                 JOIN plants p ON p.id = u.plant_id
                 WHERE sd.id = $1`,
                [sampleId]
            );

            if (!sample) {
                res.status(404).json({ error: 'Sample not found' });
                return;
            }

            const configuredPlants =
                authorization.access_rules?.permissions?.scope?.plants ??
                authorization.access_rules?.plants ??
                authorization.access_rules?.allowed_plants;
            const allowedPlants = jsonStringArray(configuredPlants);
            const allowedCategories = jsonStringArray(authorization.access_rules?.allowed_categories);

            if (
                Array.isArray(configuredPlants) &&
                !allowedPlants.includes('*') &&
                !allowedPlants.includes(sample.plant_id)
            ) {
                res.status(403).json({ error: 'Sample plant is outside user access rules' });
                return;
            }

            if (allowedCategories.length > 0 && sample.category && !allowedCategories.includes(sample.category)) {
                res.status(403).json({ error: 'Sample category is outside user access rules' });
                return;
            }

            next();
        } catch (err) {
            next(err);
        }
    };
}

export function requireSelfOrRole(paramName: string, roles: UserRole[] = ['admin', 'manager']) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        if (!ensureBearerUser(req, res)) return;

        if (req.params[paramName] === req.user!.id) {
            next();
            return;
        }

        try {
            const authorization = await loadAuthorization(req.user!.id);
            if (!authorization) {
                res.status(403).json({ error: 'User profile or role is not authorized' });
                return;
            }

            req.authorization = authorization;
            if (!roles.includes(authorization.role)) {
                res.status(403).json({ error: 'Insufficient permissions' });
                return;
            }

            next();
        } catch (err) {
            next(err);
        }
    };
}

export function requireRoleForMethods(roles: UserRole[], methods = ['POST', 'PUT', 'PATCH', 'DELETE'], skipPaths: string[] = []) {
    const roleMiddleware = requireRole(...roles);

    return (req: Request, res: Response, next: NextFunction): void => {
        if (!methods.includes(req.method) || skipPaths.includes(req.path)) {
            next();
            return;
        }

        void roleMiddleware(req, res, next);
    };
}

export async function auditSecurityEvent(
    req: Request,
    action: string,
    targetType: string,
    targetId?: string | null,
    metadata?: Record<string, any>
): Promise<void> {
    try {
        await query(
            `INSERT INTO security_audit_logs (actor_user_id, actor_email, action, target_type, target_id, metadata, ip_address, user_agent)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
                req.user?.id || null,
                req.user?.email || null,
                action,
                targetType,
                targetId || null,
                JSON.stringify(metadata || {}),
                req.ip,
                req.headers['user-agent'] || null,
            ]
        );
    } catch (err: any) {
        if (err?.code !== '42P01') {
            console.warn(`[AUDIT] Failed to write security audit log: ${err?.message || err}`);
        }
    }
}

/**
 * Middleware: Optional auth (sets req.user if token present, but doesn't reject)
 */
export function optionalAuth(req: Request, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;

    if (authHeader?.startsWith('Bearer ')) {
        try {
            req.user = verifyToken(authHeader.substring(7));
        } catch { /* ignore invalid token */ }
    }

    next();
}
