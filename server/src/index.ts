/**
 * CEMLAB QC — BACKEND API SERVER
 * 
 * Express.js server that replaces Supabase backend services.
 * Optimized for VPS deployment (1GB RAM).
 * 
 * Route Categories:
 *   /api/auth          → Autentikasi (login, register, profile)
 *   /api/plants        → Struktur Organisasi — Plants
 *   /api/units         → Struktur Organisasi — Units
 *   /api/sub-units     → Struktur Organisasi — Sub Units
 *   /api/org/*         → Struktur Organisasi — Shifts, Operators, Categories, Product Types
 *   /api/samples       → Definisi Sampel
 *   /api/parameters    → Parameter Analisis
 *   /api/templates     → Template Parameter
 *   /api/records       → Data Analisis (CRUD + aggregasi)
 *   /api/users         → Manajemen User
 *   /api/validations   → Validasi Data
 *   /api/system        → Pengaturan Sistem & Backup
 *   /api/reports       → Laporan (hourly, executive, daily, WhatsApp)
 *   /api/silo          → Silo & Dust Destinations
 *   /api/quality-targets → Target Kualitas
 *   /api/moisture      → Moisture Block Config
 *   /api/control-samples → Sampel Kontrol (types, params, records, config)
 *   /api/abnormality   → Abnormality Records
 *   /api/functions     → Functions Proxy (Edge Function replacement)
 *   /api/shift-crews   → Manajemen Regu Shift (Phase 2B)
 *   /api/shift-crew-schedule   → Jadwal Regu Harian
 *   /api/shift-crew-overrides  → Substitusi Personil
 *   /api/shift-crew-effective  → Tim Efektif (computed)
 */

import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';

import { pool } from './config/database';
import { errorHandler } from './middleware/errorHandler';

// Route imports
import authRoutes from './routes/auth';
import organizationRoutes from './routes/organization';
import samplesRoutes from './routes/samples';
import recordsRoutes from './routes/records';
import usersRoutes from './routes/users';
import systemRoutes from './routes/system';
import reportsRoutes from './routes/reports';
import domainsRoutes from './routes/domains';
import shiftCrewRoutes from './routes/shiftCrew';
import cementEvaluationRoutes from './routes/cementEvaluation';
import psdCementAnalysisRoutes from './routes/psdCementAnalysis';

const app = express();
const PORT = parseInt(process.env.PORT || '3001');

// ──────────────────────────────────────────────
// MIDDLEWARE
// ──────────────────────────────────────────────
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging (lightweight)
app.use((req, _res, next) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log(`${req.method} ${req.path}`);
    }
    next();
});

// ──────────────────────────────────────────────
// ROUTES
// ──────────────────────────────────────────────

// Health check
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Category: Autentikasi
app.use('/api/auth', authRoutes);

// Category: Struktur Organisasi
app.use('/api', organizationRoutes);

// Category: Definisi Sampel & Parameter
app.use('/api', samplesRoutes);

// Category: Data Analisis
app.use('/api', recordsRoutes);

// Category: Manajemen User & Validasi
app.use('/api', usersRoutes);

// Category: Pengaturan Sistem
app.use('/api', systemRoutes);

// Category: Laporan & Notifikasi
app.use('/api', reportsRoutes);

// Category: Domain-specific (silo, quality, moisture, control samples, abnormality, functions)
app.use('/api', domainsRoutes);

// Category: Manajemen Regu Shift (Phase 2B)
app.use('/api', shiftCrewRoutes);

// Category: Evaluasi Mutu Semen
app.use('/api', cementEvaluationRoutes);

// Category: Analisis PSD Semen
app.use('/api', psdCementAnalysisRoutes);

// ──────────────────────────────────────────────
// ERROR HANDLING
// ──────────────────────────────────────────────
app.use(errorHandler);

// ──────────────────────────────────────────────
// START SERVER
// ──────────────────────────────────────────────
async function start() {
    // Verify database connection
    try {
        await pool.query('SELECT NOW()');
        console.log('✅ Database connected');
    } catch (err) {
        console.error('❌ Database connection failed:', err);
        console.error('   Check DATABASE_URL in .env');
        process.exit(1);
    }

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`\n🚀 CemLab QC API Server running on port ${PORT}`);
        console.log(`   Health: http://localhost:${PORT}/api/health`);
        console.log(`   Mode: ${process.env.NODE_ENV || 'development'}\n`);
        console.log('   Route Categories:');
        console.log('   ├── /api/auth           → Autentikasi');
        console.log('   ├── /api/plants|units   → Struktur Organisasi');
        console.log('   ├── /api/org/*          → Shifts, Operators, Categories');
        console.log('   ├── /api/samples        → Definisi Sampel');
        console.log('   ├── /api/parameters     → Parameter Analisis');
        console.log('   ├── /api/records        → Data Analisis');
        console.log('   ├── /api/users          → Manajemen User');
        console.log('   ├── /api/validations    → Validasi Data');
        console.log('   ├── /api/system         → Pengaturan Sistem');
        console.log('   ├── /api/reports        → Laporan & WhatsApp');
        console.log('   ├── /api/silo           → Silo & Dust');
        console.log('   ├── /api/quality-targets → Target Kualitas');
        console.log('   ├── /api/moisture       → Moisture Config');
        console.log('   ├── /api/control-samples → Sampel Kontrol');
        console.log('   ├── /api/abnormality    → Abnormality');
        console.log('   ├── /api/functions      → Functions Proxy');
        console.log('   └── /api/shift-crews    → Manajemen Regu Shift');
    });
}

start();
