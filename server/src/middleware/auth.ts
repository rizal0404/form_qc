/**
 * AUTH MIDDLEWARE
 * JWT token verification for protected routes.
 */

import { Request, Response, NextFunction } from 'express';
import jwt, { Secret, SignOptions } from 'jsonwebtoken';

export interface AuthUser {
    id: string;
    email: string;
}

// Extend Express Request with user
declare global {
    namespace Express {
        interface Request {
            user?: AuthUser;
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
