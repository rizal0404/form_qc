# SYSTEM_MAP.md — CemLab QC

> **Terakhir diperbarui:** 2026-04-21
> Gunakan file ini sebagai "daftar isi" proyek. AI cukup baca file ini untuk mengetahui lokasi kode, alur logika, dan struktur data tanpa harus scan seluruh codebase.

---

## 1. Project Summary

| Item | Detail |
|---|---|
| **Nama** | CemLab QC (`cemlab-qc`) |
| **Tujuan** | Sistem QC laboratorium semen — input data analisis (hourly/daily), tracking trend, laporan kualitas, sampel kontrol, dan integrasi WhatsApp/Google Sheets/PowerBI |
| **Arsitektur** | Monorepo: React SPA (frontend) + Express API (backend) + Supabase Edge Functions |
| **Frontend** | React 19 + Vite 6 + TypeScript, TanStack Router/Query/Table, Zustand, ECharts, TailwindCSS 3, Framer Motion |
| **Backend** | Express.js + node-postgres (`pg`), JWT auth (bcryptjs + jsonwebtoken) |
| **Database** | PostgreSQL (Supabase hosted atau self-hosted VPS) |
| **Edge Functions** | Supabase Edge Functions (Deno) — 18 fungsi |
| **Pola Arsitektur** | Provider Pattern (API switchable Supabase ↔ REST), Repository Pattern (service layer), Granular RBAC |

---

## 2. Core Logic Flow (Function-Level)

### 2.1 Alur Utama: Input Data → Laporan

```
index.tsx (ReactDOM.createRoot)
  → App.tsx (QueryClientProvider > ThemeProvider > ToastProvider > AuthGuard > RouterProvider)
    → router.tsx (TanStack Router — route definitions + permission guards)
      → AppLayout.tsx (sidebar + breadcrumb + <Outlet />)
        → pages/* (Dashboard, Report, Configuration, DataQA, OfflineData, SampelKontrolPage)
          → components/* (UI views + modals)
            → services/apiProvider.ts (factory: rest | supabase)
              → services/providers/rest/index.ts  ← HTTP calls ke backend
              → services/providers/supabase/index.ts  ← Direct Supabase SDK calls
                → server/src/index.ts (Express API)
                  → server/src/routes/* (auth, organization, samples, records, users, system, reports, domains)
                    → server/src/config/database.ts (pg Pool → PostgreSQL)
```

### 2.2 Alur Auth

```
Login.tsx [handleLogin]
  → api.auth.signIn(email, password)
    → REST: POST /api/auth/login (server/src/routes/auth.ts)
      → bcrypt.compare → generateToken (JWT)
    → Supabase: supabase.auth.signInWithPassword
  → authStore.setSession(session)
  → api.auth.getUserProfile(userId)
  → authStore.setUserProfile(profile)
  → [role operator | analyst]
      → ShiftSetupModal.tsx → api.auth.getShiftSetupOptions()
        (Mencari jadwal regu hari ini dari shift_crew_schedule untuk pre-fill shift & anggota)
      → api.auth.createShiftSession({ shift_id, selection_mode, analyst_1_user_id, analyst_2_user_id, other_team_member })
      → authStore.setShiftSession(shiftSession)
  → [role admin | manager | guest]
      → langsung navigate ke dashboard
  → AppLayout [useEffect] → validasi profile + shiftSession sebelum protected route
      → useShiftAutoLogout hook → deteksi shift expired → munculkan ShiftExpiryModal (blocking)
  → router beforeLoad guards → PermissionService.canView(feature)

Login.tsx [handleForgotPassword] — Lupa Password
  → api.auth.resetPassword(email)
    → supabase.auth.resetPasswordForEmail(email, { redirectTo })
  → User receives email → clicks link → redirected to /login?type=recovery
  → AppLayout onAuthStateChange(PASSWORD_RECOVERY) → redirect to /login?type=recovery
  → Login.tsx [mode='reset'] → handleResetPassword()
    → api.auth.updatePassword(newPassword)
      → supabase.auth.updateUser({ password })
    → signOut → redirect to signin

Sidebar.tsx [ChangePasswordModal] — Ganti Password dari Profile
  → api.auth.updatePassword(newPassword)
    → supabase.auth.updateUser({ password })
```

### 2.3 Alur Input Data Analisis

```
InputData.tsx [SampleSlotCard onClick]
  → AnalysisModal.tsx [handleSaveRecord]
    → formulaEngine.calculateValues(values, parameters) ← hitung formula Bogue/Moduli
    → api.records.save(record)
      → REST: POST /api/records (server/src/routes/records.ts)
        → INSERT INTO analysis_records
```

### 2.4 Alur Laporan (Reports)

```
Report.tsx (tab container)
  ├─ ReportView.tsx → SpreadsheetView.tsx ← Tabular report (Glide Data Grid)
  ├─ MoistureReportTab.tsx → api.moisture.getMoistureData()
  ├─ CementQualityReportTab.tsx → api.records.getAggregatedReport()
  ├─ QAFClinkerReportTab.tsx → api.qafClinker.getReport()
  ├─ QISIDashboard.tsx ← QISI quality index dashboard
  ├─ QAFReportTab.tsx → api.qafReport.getReport() / recalculateMonths()
  ├─ HistogramReportTab.tsx → api.records.getRawByDateRange()
  ├─ LabComparisonReportTab.tsx → api.labComparison (api/labComparison.ts)
  └─ ExecutiveSummaryReportTab.tsx → api.executiveReport.getConfig/getNotes()
```

### 2.5 Alur Sampel Kontrol

```
SampelKontrolPage.tsx (tab: Config | Input | Chart | Report)
  → components/SampelKontrol/* (ControlSampleTypeConfig, DailyEntryForm, ControlChart, MonthlyReport)
    → api.controlSample.types/parameters/trueValues/records/config/stats
      → REST: /api/control-samples/* (server/src/routes/domains.ts)
```

### 2.6 Alur WhatsApp Hourly Report

```
HourlyReportConfig.tsx [sendToWhatsApp]
  → api.reports.sendToWhatsApp({ templateId, targetHour, reportText })
    → REST: POST /api/reports/whatsapp/send (server/src/routes/reports.ts)
      → Edge Function: send-hourly-report (supabase/functions/send-hourly-report/)
        → WuzAPI webhook → WhatsApp
```

---

## 3. Clean Tree

```
form_qc/
├── index.html                    # HTML shell
├── index.tsx                     # React entrypoint
├── index.css                     # Global styles
├── App.tsx                       # Root component (providers + auth guard)
├── router.tsx                    # Semua route definitions + permission guards
├── constants.ts                  # Formula Bogue, mock data, Supabase config
├── package.json                  # Frontend dependencies
├── vite.config.ts                # Vite build config
├── tailwind.config.js            # TailwindCSS config
├── tsconfig.json                 # TypeScript config
│
├── pages/
│   ├── LandingPage.tsx           # Public landing
│   ├── Login.tsx                 # Auth login
│   ├── Legal.tsx                 # Privacy & Terms
│   ├── Dashboard.tsx             # Dashboard shell (header + plant selector + Outlet)
│   ├── Report.tsx                # Report tab container
│   ├── Configuration.tsx         # Admin/manager config panel
│   ├── DataQA.tsx                # Data QA / validation page
│   ├── OfflineData.tsx           # Offline data entry
│   ├── SampelKontrolPage.tsx     # Control sample management
│   └── mobile/
│       ├── MobileDashboard.tsx
│       ├── MobileLogin.tsx
│       ├── MobileDataEntry.tsx
│       ├── MobileAnalysisForm.tsx
│       ├── MobileReportView.tsx
│       ├── MobileLayout.tsx
│       └── mobile.css
│
├── components/
│   ├── auth/
│   │   └── ShiftSetupModal.tsx   # Modal setup shift + tim untuk login operator/analis
│   ├── layout/
│   │   ├── AppLayout.tsx         # Main layout (sidebar + content + auth listener + shift setup guard)
│   │   └── Breadcrumb.tsx
│   ├── sidebar/
│   │   ├── SidebarNavItem.tsx
│   │   ├── SidebarNavSection.tsx
│   │   ├── SidebarPlantTree.tsx
│   │   └── ChangePasswordModal.tsx  # Modal ganti password dari sidebar profile
│   ├── Sidebar.tsx               # Navigasi sidebar (with change password action)
│   ├── ThemeProvider.tsx          # Dark/light theme context
│   ├── Toast.tsx                  # Toast notification system
│   │
│   ├── ui/                       # Design system primitives
│   │   ├── Badge, Button, Card, Chart, CommandPalette
│   │   ├── DataTable, EmptyState, Input, Modal
│   │   ├── MultiSelect, SearchableSelect, Select
│   │   ├── Skeleton, Tabs, Tooltip
│   │   └── index.ts              # Barrel export
│   │
│   ├── dashboard/                # Dashboard child views
│   │   ├── MainDashboard.tsx     # Overview cards + KPI
│   │   ├── InputData.tsx         # Sample slot grid (hourly/daily)
│   │   ├── DataEntryView.tsx     # Data entry form view
│   │   ├── Analysis.tsx          # Analysis tab switcher
│   │   ├── TrendsView.tsx        # Trend charts (84KB)
│   │   ├── SpreadsheetView.tsx   # Glide Data Grid tabular view (52KB)
│   │   ├── ReportView.tsx        # Legacy report view
│   │   ├── SampleBrowserView.tsx # Advanced sample browser + filter
│   │   ├── AbnormalityView.tsx   # Abnormality tracking
│   │   └── SampelKontrolView.tsx # Control sample in-dashboard view
│   │
│   ├── reports/                  # Report tab components
│   │   ├── QAFReportTab.tsx      # QAF report utama (62KB)
│   │   ├── CementQualityReportTab.tsx
│   │   ├── MoistureReportTab.tsx
│   │   ├── QAFClinkerReportTab.tsx
│   │   ├── QISIDashboard.tsx
│   │   ├── HistogramReportTab.tsx
│   │   ├── LabComparisonReportTab.tsx
│   │   ├── ExecutiveSummaryReportTab.tsx
│   │   ├── ControlSampleValidation.tsx
│   │   ├── CementReportConfigModal.tsx
│   │   ├── StartStopTable.tsx
│   │   ├── MoistureBlock.tsx
│   │   ├── QAFClinkerBlock.tsx
│   │   └── AbnormalityDataTable.tsx
│   │
│   ├── configuration/            # Admin config modals/panels
│   │   ├── Organization.tsx
│   │   ├── StructureAndSamples.tsx (54KB)
│   │   ├── Parameters.tsx
│   │   ├── Parameter_Library.tsx
│   │   ├── HourlyReportConfig.tsx (73KB)
│   │   ├── MoistureConfig.tsx
│   │   ├── QualityTargetsConfig.tsx
│   │   ├── CorrectionFactorConfig.tsx  # Parameter correction factor config (toggle, if-condition, preview)
│   │   ├── SiloAndDustConfig.tsx
│   │   ├── WhatsAppRecipientsConfig.tsx
│   │   ├── UserManagement.tsx (48KB)
│   │   ├── BackupRestore.tsx (47KB)
│   │   ├── System.tsx
│   │   ├── ValidationQueue.tsx
│   │   ├── PermissionConfigModal.tsx
│   │   ├── SpiderConfigModal.tsx
│   │   ├── ExecutiveReportConfigModal.tsx
│   │   ├── AbnormalityManagementModal.tsx
│   │   └── redesign/
│   │       ├── ConfigDetail.tsx
│   │       ├── ConfigHeader.tsx
│   │       ├── ConfigNavigation.tsx
│   │       ├── ConfigStats.tsx
│   │       └── ConfigTree.tsx
│   │
│   ├── executive/
│   │   └── ExecutiveSection.tsx   # Executive summary section (55KB)
│   │
│   ├── SampelKontrol/            # Control sample module
│   │   ├── Configuration/ (ControlSampleTypeConfig, ParameterConfig, TrueValueConfig, ChartConfig)
│   │   ├── InputData/ (DailyEntryForm, EntryHistory)
│   │   ├── Reports/ (MonthlyReport, StatisticsTable)
│   │   ├── Visualization/ (ControlChart, ParameterSelector)
│   │   └── index.ts
│   │
│   ├── AnalysisModal.tsx          # Modal input data analisis (61KB)
│   ├── HourlyReportModal.tsx      # Preview hourly report → WhatsApp
│   ├── ShiftReportModal.tsx       # Shift report modal
│   ├── SampleSlotCard.tsx         # Card per sample slot di dashboard
│   ├── TrendChart.tsx             # Single trend chart component
│   ├── ComparisonTrendChart.tsx   # Multi-series trend chart
│   ├── HistogramChart.tsx         # Histogram chart
│   ├── BoxPlotChart.tsx           # Box plot chart
│   ├── AbnormalityPareto.tsx      # Pareto chart for abnormality
│   └── AbnormalitySpiderChart.tsx # Spider/radar chart
│
├── services/
│   ├── apiProvider.ts             # Factory: memilih REST atau Supabase provider
│   ├── api.ts                     # Re-export backward compat
│   ├── supabaseClient.ts          # Supabase JS client init
│   ├── permissions.ts             # PermissionService class (Granular RBAC)
│   ├── formulaEngine.ts           # calculateValues() — formula Bogue/Moduli
│   ├── navigationUtils.ts         # Helper navigasi sidebar/route
│   ├── timeUtils.ts               # Utilitas waktu (changeover, shift calc)
│   ├── archiveClient.ts           # Client untuk archive/backup edge functions
│   ├── backupClient.ts            # Client untuk backup operations
│   ├── api/                       # Service layer per domain (Repository Pattern)
│   │   ├── index.ts               # Barrel export + unified `api` object
│   │   ├── auth.ts, users.ts, organization.ts
│   │   ├── samples.ts, records.ts, templates.ts
│   │   ├── system.ts, validation.ts
│   │   ├── hourlyReport.ts, moisture.ts, qualityTargets.ts
│   │   ├── qafClinker.ts, qafReport.ts
│   │   ├── cementReportConfig.ts, labComparison.ts
│   │   ├── executiveReport.ts, sampleBrowser.ts
│   │   └── abnormality.ts
│   └── providers/
│       ├── types.ts               # ApiProvider interface (404 baris) — kontrak semua provider
│       ├── rest/
│       │   ├── httpClient.ts      # Axios-like HTTP client + token management
│       │   └── index.ts           # REST provider implementation (25KB)
│       └── supabase/
│           └── index.ts           # Supabase provider implementation
│
├── stores/
│   ├── appStore.ts                # Zustand: sidebar state, plant/subUnit selection
│   └── authStore.ts               # Zustand: session, userProfile, shiftSession, requiresShiftSetup, loading
│
├── hooks/
│   ├── index.ts                   # Barrel export
│   ├── useQueryMetadata.ts        # Combined metadata fetch (plants+units+subUnits+samples+params)
│   ├── useQueryPlants.ts          # TanStack Query: plants
│   ├── useQueryUnits.ts           # TanStack Query: units
│   ├── useQuerySubUnits.ts        # TanStack Query: sub-units
│   ├── useQuerySamples.ts         # TanStack Query: samples
│   ├── useQueryParameters.ts      # TanStack Query: parameters
│   ├── useQueryRecords.ts         # TanStack Query: records
│   ├── useQueryShifts.ts          # TanStack Query: shifts
│   └── useQuerySettings.ts        # TanStack Query: settings
│
├── types/
│   ├── index.ts                   # Barrel: organization, sampling, analysis, users, system, reports, moisture, controlSample, abnormality, qafReport, shiftSession
│   ├── organization.ts            # Plant, Unit, SubUnit, Shift, Operator, etc.
│   ├── sampling.ts                # SampleDefinition, AnalysisParameter, ParameterTemplate
│   ├── analysis.ts                # AnalysisRecord, ValidationStatus
│   ├── users.ts                   # UserProfile, UserRole, AccessRules, PermissionLevel, FeaturePermissions, ReportPermissions, etc.
│   ├── shiftSession.ts            # ShiftSetupOptions, ShiftSession, ShiftSessionInput
│   ├── system.ts                  # AppSetting, TimeSettings, GoogleSettings, ArchivingLog, ExportLog
│   ├── reports.ts                 # HourlyReportTemplate, HourlyReportItem
│   ├── moisture.ts                # MoistureBlockConfig, MoistureBlockMaterial, MoistureBlockData
│   ├── controlSample.ts           # ControlSampleType/Parameter/TrueValue/Record/Config/Statistics
│   ├── abnormality.ts             # Abnormality types
│   └── qafReport.ts               # QAF report types
│
├── config/
│   └── navigationConfig.ts        # Sidebar navigation menu structure
│
├── utils/
│   └── i18n.ts                    # Internasionalisasi (ID/EN)
│
├── lib/
│   ├── cn.ts                      # clsx + tailwind-merge helper
│   └── formatters.ts              # Number/date formatters
│
├── server/                        # ── BACKEND (Express API) ──
│   ├── package.json               # Dependencies: express, pg, bcryptjs, jsonwebtoken
│   ├── tsconfig.json
│   ├── Dockerfile
│   ├── .env.example               # DATABASE_URL, JWT_SECRET, WUZAPI_URL, POWERBI_PUSH_URL
│   └── src/
│       ├── index.ts               # Express server entrypoint (port 3001)
│       ├── config/
│       │   └── database.ts        # pg Pool + query helpers (query, queryOne, queryAll, insertReturning)
│       ├── middleware/
│       │   ├── auth.ts            # JWT verify, generateToken, requireAuth, optionalAuth
│       │   └── errorHandler.ts    # Global error handler
│       ├── routes/
│       │   ├── auth.ts            # POST login, register, GET profile
│       │   ├── organization.ts    # CRUD plants, units, sub-units, shifts, operators, categories, product_types
│       │   ├── samples.ts         # CRUD samples, parameters, templates
│       │   ├── records.ts         # CRUD analysis records + aggregation
│       │   ├── users.ts           # User management + role update
│       │   ├── system.ts          # Settings, backup, archiving, Google integration
│       │   ├── reports.ts         # Hourly report templates, WhatsApp send, recipients
│       │   └── domains.ts         # Silo, quality targets, moisture, control samples, abnormality, functions proxy (39KB)
│       └── db/
│           └── init.sql           # Full database schema (24KB)
│
├── supabase/
│   ├── functions/                 # 18 Supabase Edge Functions (Deno)
│   │   ├── archiver/              # Automatic data archiving
│   │   ├── backup-config/         # Config backup
│   │   ├── backup-data/           # Data backup
│   │   ├── restore-config/        # Config restore
│   │   ├── restore-data/          # Data restore
│   │   ├── export-backup/         # Export backup
│   │   ├── import-backup/         # Import backup
│   │   ├── read-backup/           # Read backup
│   │   ├── read-archive/          # Read archive
│   │   ├── export-daily-report/   # Daily report to Sheets
│   │   ├── export-to-sheets/      # Generic Sheets export
│   │   ├── send-hourly-report/    # Hourly report via WhatsApp (WuzAPI)
│   │   ├── get-db-stats/          # Database statistics
│   │   ├── import-labhar/         # LIMS lab data import
│   │   ├── replicator/            # Data replication
│   │   ├── set-google-token/      # Google OAuth token storage
│   │   ├── sync-powerbi/          # PowerBI data sync
│   │   └── wuzapi-webhook/        # WuzAPI webhook handler
│   └── migrations/                # 54 SQL migration files
│
├── scripts/                       # Utility scripts
│   ├── sync_lims.py               # Sync dari LIMS database (Python)
│   ├── sync_measurements.py       # Sync measurement data
│   ├── sync_parameters.py         # Sync parameter definitions
│   ├── migrate.ts                 # Migration runner (TypeScript)
│   ├── archiver.js                # Manual archiver script
│   ├── setup_neon_views.py        # Setup Neon DB views
│   ├── refresh_neon_views.py      # Refresh materialized views
│   ├── LIMSSync.bas               # VBA script untuk LIMS sync
│   └── verify_*.py                # Verification scripts
│
├── deploy/
│   ├── DEPLOY.md                  # Deployment guide
│   └── nginx.conf                 # Nginx reverse proxy config
│
├── docs/
│   ├── PRD_frontend_improvement.md
│   ├── RLS_MIGRATION_GUIDE.md
│   ├── FIX_SECURE_RLS_GUIDE.md
│   └── GCP_PUBLISHING_GUIDE.md
│
├── .env.example                   # VITE_API_PROVIDER, VITE_SUPABASE_URL, GEMINI_API_KEY
├── .env.local                     # Local env (gitignored)
├── .env.production                # Production env
├── Dockerfile                     # Frontend Docker build
├── docker-compose.yml             # Compose: frontend + backend
└── vercel.json                    # Vercel deployment config
```

---

## 4. Module Map (The Chapters)

### 4.1 Frontend — Pages

| File | Fungsi/Class Utama | Peran |
|---|---|---|
| `pages/LandingPage.tsx` | `LandingPage` | Halaman publik marketing/landing |
| `pages/Login.tsx` | `Login` → `handleLogin()`, `handleForgotPassword()`, `handleResetPassword()` | Form login (email/password), forgot password, reset password, dan setup shift untuk operator/analis |
| `pages/Dashboard.tsx` | `Dashboard` | Shell dashboard: header, plant selector, `<Outlet />` untuk child routes |
| `pages/Report.tsx` | `Report` → tab switching per `activeTab` prop | Container semua tab laporan (tabular, moisture, cement quality, QAF, dll) |
| `pages/Configuration.tsx` | `Configuration` | Panel konfigurasi admin/manager — tabs: Organization, Parameters, Hourly, dll |
| `pages/DataQA.tsx` | `DataQA` | Halaman validasi data (approve/reject records) |
| `pages/OfflineData.tsx` | `OfflineData` | Data entry offline (CSV import/manual) |
| `pages/SampelKontrolPage.tsx` | `SampelKontrolPage` | Halaman utama sampel kontrol (config, input, chart, report) |

### 4.2 Frontend — Core Components

| File | Fungsi Utama | Peran |
|---|---|---|
| `components/layout/AppLayout.tsx` | `AppLayout` | Layout utama: sidebar + content area + auth state listener + shift setup enforcement |
| `components/auth/ShiftSetupModal.tsx` | `ShiftSetupModal` | Modal wajib pilih shift dan tim saat login operator/analis |
| `components/Sidebar.tsx` | `Sidebar` | Navigasi sidebar (legacy) |
| `components/dashboard/MainDashboard.tsx` | `MainDashboard` | Overview KPI + summary cards |
| `components/dashboard/InputData.tsx` | `InputData` | Grid slot-slot sampel untuk data entry |
| `components/AnalysisModal.tsx` | `AnalysisModal` → `handleSaveRecord()` | Modal input data analisis — form besar (61KB) |
| `components/dashboard/TrendsView.tsx` | `TrendsView` | Visualisasi trend (84KB, banyak chart logic) |
| `components/dashboard/SpreadsheetView.tsx` | `SpreadsheetView` | Tampilan spreadsheet Glide Data Grid (52KB) |
| `components/dashboard/SampleBrowserView.tsx` | `SampleBrowserView` | Browser sampel canggih + advanced filter (48KB) |
| `components/reports/QAFReportTab.tsx` | `QAFReportTab` | Laporan QAF utama — perhitungan + caching + export (62KB) |

### 4.3 Frontend — Services Layer

| File | Fungsi/Export Utama | Peran |
|---|---|---|
| `services/apiProvider.ts` | `api` (factory) | Memilih backend: `rest` atau `supabase` berdasarkan `VITE_API_PROVIDER` |
| `services/providers/types.ts` | `ApiProvider` interface | Kontrak interface untuk semua provider (auth, plants, records, dll) |
| `services/providers/rest/index.ts` | `restApiProvider` | Implementasi REST provider — semua HTTP calls ke Express backend |
| `services/providers/rest/httpClient.ts` | `httpClient` | HTTP client wrapper + JWT token management |
| `services/providers/supabase/index.ts` | `supabaseApiProvider` | Implementasi Supabase provider — direct SDK calls |
| `services/permissions.ts` | `PermissionService` class | Granular RBAC: `canView()`, `canEdit()`, `canAccessReport()`, `canAccessConfigTab()` |
| `services/formulaEngine.ts` | `calculateValues()` | Hitung parameter terkalkulasi (LSF, SM, AM, C3S, dll) via `new Function()` |
| `services/supabaseClient.ts` | `supabase` client instance | Inisialisasi Supabase JS client |
| `services/api/index.ts` | `api` object + individual exports | Barrel export semua service (authService, recordService, dll) |
| `services/api/qafReport.ts` | `qafReportService` | QAF report: business units, attribute targets, tonnage, calculate, recalculate |

### 4.4 Frontend — State Management

| File | Store | Peran |
|---|---|---|
| `stores/authStore.ts` | `useAuthStore` | Session, userProfile, shiftSession, shiftExpired (untuk auto-logout), requiresShiftSetup, loading state |
| `stores/appStore.ts` | `useAppStore` | Sidebar collapse, selectedPlantId, selectedSubUnitId, expandedMenus |

### 4.5 Backend — Express API

| File | Route/Export Utama | Peran |
|---|---|---|
| `server/src/index.ts` | `app` (Express) | Server entrypoint: middleware setup, route mounting, health check |
| `server/src/config/database.ts` | `pool`, `query()`, `queryOne()`, `queryAll()` | PostgreSQL connection pool + query helpers |
| `server/src/middleware/auth.ts` | `requireAuth`, `generateToken`, `verifyToken` | JWT authentication middleware |
| `server/src/middleware/errorHandler.ts` | `errorHandler` | Global error handler |
| `server/src/routes/auth.ts` | `POST /api/auth/login`, `/register`, `GET /profile`, `GET /shift-setup`, `POST /shift-session` | Autentikasi + setup shift login |
| `server/src/routes/organization.ts` | `CRUD /api/plants, /units, /sub-units, /org/*` | Struktur organisasi (plant → unit → sub-unit, shift, operator) |
| `server/src/routes/samples.ts` | `CRUD /api/samples, /parameters, /templates` | Definisi sampel & parameter analisis |
| `server/src/routes/records.ts` | `CRUD /api/records + /aggregated` | Data analisis (save, query, aggregasi) |
| `server/src/routes/users.ts` | `CRUD /api/users + /role, /access` | Manajemen user & role |
| `server/src/routes/system.ts` | `/api/system/*` | Settings, backup sync, archiving, Google integration |
| `server/src/routes/reports.ts` | `/api/reports/*` | Hourly report templates, WhatsApp send, recipients |
| `server/src/routes/domains.ts` | `/api/silo, quality-targets, moisture, control-samples, abnormality, functions` | Domain-specific (39KB — silo, moisture, sampel kontrol, abnormality, functions proxy) |
| `server/src/db/init.sql` | DDL | Full database schema (24KB) |

---

## 5. Data & Config

### 5.1 Environment Files

| File | Fungsi |
|---|---|
| `.env.example` | Template env frontend: `VITE_API_PROVIDER`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` |
| `.env.local` | Env lokal (gitignored) |
| `.env.production` | Env production |
| `server/.env.example` | Template env backend: `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `WUZAPI_URL`, `WUZAPI_TOKEN`, `POWERBI_PUSH_URL` |

### 5.2 Skema Data Inti (Entity + Relasi)

```
plants (1)
  └─ production_units (N)
      └─ sub_units (N)
          └─ sample_definitions (N)
              └─ analysis_parameters (N)
              └─ analysis_records (N) ← data analisis per jam/hari
              └─ quality_targets (N) ← target min/max per parameter
              └─ correction_factors (N) ← faktor koreksi tampilan per parameter (on/off, optional condition operator & value)

user_profiles (N)
  → role: admin | manager | operator | analyst | guest
  → access_rules: { permissions: { features, reports, config_tabs, analysis, scope } }

user_shift_assignments (1:1) ← DEPRECATED (Phase 1)
  → user_id → user_profiles.id
  → shift_id → shift default dari database untuk login operator/analis

shift_crews (N) ← Phase 2 (Manajemen Regu)
  ├─ shift_crew_members (N) ← Anggota default struktural regu
  ├─ shift_crew_schedule (N) ← Jadwal harian regu untuk suatu shift
  └─ shift_crew_overrides (N) ← Substitusi personil sementara (sakit/cuti)

user_shift_sessions (N)
  → user_id → user_profiles.id
  → shift_id → shifts.id
  → selection_mode: auto | manual
  → context tim: operator_name, analyst_1, analyst_2, other_team_member

hourly_report_templates (N) → hourly_report_items (N)
whatsapp_recipients (N)

moisture_block_configs (N) → moisture_block_materials (N)

control_sample_types (N)
  ├─ control_sample_parameters (N)
  ├─ control_sample_true_values (N)
  ├─ control_sample_records (N)
  └─ control_sample_configs (N)

abnormality_records (N)
  └─ analysis_abnormalities (N) ← junction ke analysis_records

silo_destinations (N), dust_destinations (N)

executive_summary_configs (N), executive_summary_notes (N)

qaf_business_units (N)
  └─ qaf_unit_sample_mappings (N)
qaf_attribute_targets (N)
qaf_tonnage_data (N)
qaf_report_cache (N) ← cache hasil kalkulasi bulanan

cement_report_configs (N)
lab_results (N) ← hasil lab eksternal
```

### 5.3 Migration & Seed

- **Lokasi migration:** `supabase/migrations/` (54 file SQL)
- **Schema init backend:** `server/src/db/init.sql` (24KB — full DDL)
- **Migration runner:** `scripts/migrate.ts`
- **Seed data:** Tidak ada file seed terpisah; mock data di `constants.ts`

### 5.4 Output / Runtime Artifacts

| Path | Isi |
|---|---|
| `dist/` | Vite production build output |
| `server/dist/` | TypeScript compiled server |
| `scripts/logs/` | Script execution logs |
| `scripts/export_data/` | Exported data files |

---

## 6. External Integrations

| Service | Tujuan | Modul Pemanggil |
|---|---|---|
| **Supabase** (PostgreSQL + Auth + Storage) | Database, Auth, Edge Functions | `services/supabaseClient.ts`, `services/providers/supabase/` |
| **WuzAPI** (WhatsApp gateway) | Kirim laporan hourly via WhatsApp | `supabase/functions/send-hourly-report/`, `server/src/routes/reports.ts` |
| **Google Sheets** (OAuth) | Export laporan harian ke Sheets | `supabase/functions/export-to-sheets/`, `supabase/functions/export-daily-report/` |
| **Google OAuth** | Login via Google | `services/providers/supabase/index.ts` (signInWithGoogle) |
| **PowerBI** | Push data ke PowerBI dataset | `supabase/functions/sync-powerbi/` |
| **LIMS Database** | Sync data lab (VBA + Python) | `scripts/sync_lims.py`, `scripts/LIMSSync.bas` |
| **Gemini API** | AI features (optional) | `vite.config.ts` (env: `GEMINI_API_KEY`) |
| **Neon DB** | Backup/read views (FDW) | `scripts/setup_neon_views.py`, `scripts/refresh_neon_views.py` |

---

## 7. Risks / Blind Spots

| Risiko | Detail |
|---|---|
| **File besar, logika padat** | `AnalysisModal.tsx` (61KB), `TrendsView.tsx` (84KB), `HourlyReportConfig.tsx` (73KB), `QAFReportTab.tsx` (62KB), `Report.tsx` (59KB) — refaktorisasi belum dilakukan |
| **Dynamic import (lazy)** | Semua page di `router.tsx` menggunakan `lazy()` — path di-resolve runtime, bisa berubah tanpa compile error |
| **Edge Functions isolation** | 18 Edge Functions di `supabase/functions/` — masing-masing independen, tidak ada shared code selain Supabase client |
| **Dual provider** | `services/providers/rest/` dan `services/providers/supabase/` harus dijaga sinkron secara manual; fitur baru harus diimplementasi di kedua provider |
| **Generated code** | `tsconfig.tsbuildinfo`, bundle output di `dist/` — tidak perlu dibaca |
| **Config tidak terversikan** | `.env.local` tidak ada di repo; variabel kritis bisa hilang |
| **SQL migration ordering** | Beberapa migration file tidak memiliki prefix timestamp konsisten (e.g. `add_hourly_report_tables.sql` vs `20260102_...sql`) |
| **`server/src/routes/domains.ts`** | File routing monolitik (39KB) — menangani 6+ domain sekaligus (silo, quality targets, moisture, control samples, abnormality, functions) |
| **No test files** | Tidak ditemukan folder `__tests__`, `*.test.*`, atau `*.spec.*` di source code |
| **Type definitions verbose** | `services/providers/types.ts` (404 baris) — setiap perubahan API harus update interface ini |


