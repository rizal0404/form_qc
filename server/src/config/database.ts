/**
 * DATABASE CONNECTION
 * PostgreSQL connection pool using node-postgres (pg).
 * Optimized for 1GB RAM VPS with max 10 connections.
 */

import { Pool, PoolConfig } from 'pg';

const config: PoolConfig = {
    connectionString: process.env.DATABASE_URL,
    max: 10,                    // Max connections in pool
    idleTimeoutMillis: 30000,   // Close idle connections after 30s
    connectionTimeoutMillis: 5000,
};

export const pool = new Pool(config);

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('Closing database pool...');
    await pool.end();
});

/**
 * Helper: Execute a single query
 */
export async function query(text: string, params?: any[]) {
    const result = await pool.query(text, params);
    return result;
}

/**
 * Helper: Get a single row or null
 */
export async function queryOne<T = any>(text: string, params?: any[]): Promise<T | null> {
    const result = await pool.query(text, params);
    return (result.rows[0] as T) || null;
}

/**
 * Helper: Get all rows
 */
export async function queryAll<T = any>(text: string, params?: any[]): Promise<T[]> {
    const result = await pool.query(text, params);
    return result.rows as T[];
}

/**
 * Helper: Execute insert and return the inserted row
 */
export async function insertReturning<T = any>(text: string, params?: any[]): Promise<T> {
    const result = await pool.query(text, params);
    return result.rows[0] as T;
}
