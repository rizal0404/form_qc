/**
 * ERROR HANDLER MIDDLEWARE
 * Global error handling for Express.
 */

import { Request, Response, NextFunction } from 'express';

export class ApiError extends Error {
    statusCode: number;

    constructor(message: string, statusCode: number = 500) {
        super(message);
        this.name = 'ApiError';
        this.statusCode = statusCode;
    }
}

/**
 * Async route wrapper — catches errors and forwards to error handler
 */
export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) {
    return (req: Request, res: Response, next: NextFunction) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}

/**
 * Global error handler middleware
 */
export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
    console.error(`[ERROR] ${err.message}`, err.stack?.split('\n')[1]?.trim());

    if (err instanceof ApiError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
    }

    // PostgreSQL constraint errors
    if ((err as any).code === '23505') {
        res.status(409).json({ error: 'Record already exists (duplicate key)' });
        return;
    }
    if ((err as any).code === '23503') {
        res.status(400).json({ error: 'Referenced record does not exist (foreign key)' });
        return;
    }
    if ((err as any).code === '23514') {
        res.status(400).json({ error: 'Data violates a configured validation rule' });
        return;
    }
    if ((err as any).code === '23P01') {
        res.status(409).json({ error: 'Effective date range overlaps an existing approved configuration' });
        return;
    }

    res.status(500).json({ error: 'Internal server error' });
}
