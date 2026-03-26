# PRD: CemLab QC — Incremental Frontend UI/UX Improvement

> **Document Version**: 1.0
> **Created**: 2026-03-03
> **Status**: Draft — Pending Approval
> **Project**: `e:\ProyekAi\form_qc` (cemlab-qc)

---

## 1. Executive Summary

CemLab QC adalah aplikasi LIMS (Laboratory Information Management System) untuk pabrik semen. Dokumen ini mendefinisikan rencana incremental improvement frontend untuk mencapai:
- **UI/UX yang minimalis, fungsional, modern, dan profesional**
- **Bundle ringan & cepat loading** (target: <2MB dari 4.9MB saat ini)
- **Mudah di-customize** oleh developer (report template, chart builder)
- **Backend & database tidak berubah** — hanya frontend yang direfactor

### Keputusan Teknis (Disetujui)

| Keputusan | Pilihan |
|-----------|---------|
| Data Table | **TanStack Table v8** (ganti Handsontable) |
| Chart Library | **Apache ECharts** (ganti Chart.js + Recharts) |
| Mobile | Skip perubahan (fokus desktop) |
| Report System | Developer-friendly template (bukan drag-drop) |
| Deploy Primer | **Vercel** (static SPA), alternatif Docker/VPS |
| Pendekatan | **Incremental** per fase |

---

## 2. Arsitektur Saat Ini

### Stack
- React 19.2 + TypeScript + Vite 6.2
- TailwindCSS 3.4 (PostCSS build **+ CDN duplicate**)
- Hash-based routing dalam `App.tsx` (manual `if/else`)
- Supabase / REST dual API provider (`services/apiProvider.ts`)
- Chart.js + react-chartjs-2 + Recharts (redundan)
- Handsontable (spreadsheet editing, ~500KB)
- Lucide React + Material Icons CDN (redundan)

### Build Output Saat Ini

| File | Size |
|------|------|
| `vendor.js` | 3.8 MB |
| `index.js` | 1.1 MB |
| CSS total | 55 KB |
| **TOTAL** | **~4.9 MB** |

### Masalah Utama
1. TailwindCSS double-load (CDN + PostCSS)
2. Chart library redundan (2 library untuk 1 fungsi)
3. Handsontable sangat berat (500KB+, commercial license)
4. Tidak ada code splitting / lazy loading
5. Shared UI primitives hampir tidak ada (1 file di `components/ui/`)
6. Design tokens tersebar di 3 tempat
7. Data fetching dengan raw `useEffect` + `useState` (no caching)

---

## 3. Target Arsitektur

### New Stack (Perubahan Saja)

| Layer | Before | After |
|-------|--------|-------|
| Routing | Hash manual (`App.tsx`) | **React Router v7** |
| Data Fetching | raw useEffect | **TanStack Query v5** |
| Global State | — | **Zustand** |
| Charts | Chart.js + Recharts | **Apache ECharts** (via `echarts-for-react`) |
| Data Table | Handsontable | **TanStack Table v8** |
| Icons | Lucide + Material CDN | **Lucide only** |
| CSS | TailwindCSS CDN + PostCSS | **PostCSS only** |

### Target Build Output

| Metric | Before | Target | Reduction |
|--------|--------|--------|-----------|
| vendor.js | 3.8 MB | <800 KB | -79% |
| index.js | 1.1 MB | <500 KB | -55% |
| **TOTAL** | 4.9 MB | **<1.5 MB** | **-69%** |

---

## 4. Phases (Fase Incremental)

> [!IMPORTANT]
> Setiap fase HARUS menghasilkan aplikasi yang **tetap berjalan** dan **bisa di-deploy**. Tidak boleh ada fase yang merusak fungsionalitas existing. Setiap fase diakhiri dengan verification step.

---

### FASE 1: Foundation & Cleanup
**Scope**: Bersihkan technical debt, bangun design system, shared UI
**Effort**: 3-5 hari
**Risk**: Low

#### 1.1 Hapus TailwindCSS CDN dari `index.html`

**File**: `index.html`

**Apa yang dilakukan**:
- Hapus `<script src="https://cdn.tailwindcss.com"></script>`
- Hapus blok `<script>tailwind.config = { ... }</script>` (inline config)
- Hapus `<link>` Material Icons CDN
- Pertahankan font Inter dari Google Fonts
- Pastikan `index.css` (PostCSS build) sudah mengcover semua utility classes

**Acceptance Criteria**:
- [ ] Tidak ada CDN script TailwindCSS di `index.html`
- [ ] Tidak ada Material Icons CDN di `index.html`
- [ ] Semua halaman tetap ter-style dengan benar (visual regression check)
- [ ] `npm run build` berhasil tanpa error

> [!WARNING]
> Beberapa komponen MUNGKIN menggunakan class Tailwind yang hanya ada di CDN config (misal: `cement-*` colors, custom animations). Pastikan semua custom config sudah ada di `tailwind.config.js` sebelum menghapus CDN.

**Migrasi yang diperlukan**:
1. Pindahkan `cement` color palette dari `index.html` ke `tailwind.config.js`
2. Pindahkan `animation` dan `keyframes` (`fadeInUp`, `zoomIn`) ke `tailwind.config.js`
3. Update `tailwind.config.js` content paths agar mencakup semua file TSX (saat ini hanya scan `./src/**/*` tapi file berada di root)

```js
// tailwind.config.js - content paths HARUS diupdate
content: [
  "./index.html",
  "./**/*.{js,ts,jsx,tsx}",  // scan semua file di root
  "!./node_modules/**",
  "!./dist/**",
],
```

#### 1.2 Unified Design Tokens

**File**: `tailwind.config.js`, `index.css`

**Apa yang dilakukan**:
- Gabungkan semua color definitions ke satu tempat di `tailwind.config.js`
- Definisikan CSS custom properties untuk warna utama (agar bisa di-override via theme)
- Standarisasi spacing, border-radius, shadow tokens

**Design Tokens yang didefinisikan**:

```js
// tailwind.config.js
colors: {
  // Brand
  primary: { DEFAULT: '#2f9b9d', light: '#e0f2f2', dark: '#1e7a7c' },
  // Semantic
  success: { DEFAULT: '#22c55e', light: '#dcfce7' },
  warning: { DEFAULT: '#f59e0b', light: '#fef3c7' },
  danger:  { DEFAULT: '#ef4444', light: '#fee2e2' },
  info:    { DEFAULT: '#3b82f6', light: '#dbeafe' },
  // Surface
  background: { light: '#f8fafc', dark: '#0f172a' },
  surface:    { light: '#ffffff', dark: '#1e293b' },
  border:     { light: '#e2e8f0', dark: '#334155' },
  // Cement (legacy compat)
  cement: { 50:'#f4f6f8', 100:'#e4e7eb', 200:'#c5cdd6', 300:'#94a3b8', 500:'#64748b', 600:'#475569', 700:'#334155', 800:'#1e293b', 900:'#0f172a' },
}
```

**Acceptance Criteria**:
- [ ] Semua warna terdefinisi di `tailwind.config.js` saja
- [ ] Dark mode tetap berfungsi

#### 1.3 Shared UI Component Library

**Directory Baru**: `components/ui/`

**Komponen yang dibuat**:

| Komponen | File | Deskripsi |
|----------|------|-----------|
| `Button` | `components/ui/Button.tsx` | Primary, secondary, ghost, danger variants. Sizes: sm, md, lg. Loading state. |
| `Modal` | `components/ui/Modal.tsx` | Overlay + content. Close on escape/backdrop. Sizes: sm, md, lg, full. |
| `Card` | `components/ui/Card.tsx` | Container dengan header, body, footer slots. |
| `Badge` | `components/ui/Badge.tsx` | Status indicators. Variants: success, warning, danger, info, neutral. |
| `Input` | `components/ui/Input.tsx` | Text, number, search inputs. Label, error message, icon support. |
| `Select` | `components/ui/Select.tsx` | Native select wrapper dengan consistent styling. |
| `Tabs` | `components/ui/Tabs.tsx` | Tab navigation component. |
| `Tooltip` | `components/ui/Tooltip.tsx` | Hover tooltips. |
| `Skeleton` | `components/ui/Skeleton.tsx` | Loading skeleton placeholders. |
| `EmptyState` | `components/ui/EmptyState.tsx` | Placeholder untuk data kosong. |

**Utility File**:
```ts
// lib/cn.ts — className merge utility
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }
```

**New Dependencies**: `clsx`, `tailwind-merge`

**Acceptance Criteria**:
- [ ] Semua 10 komponen dibuat dengan TypeScript props yang tepat
- [ ] Setiap komponen mendukung dark mode
- [ ] `cn()` utility tersedia
- [ ] Import path: `import { Button } from '../components/ui/Button'`

#### 1.4 Utility & Helper Cleanup

**File Baru**: `lib/cn.ts`, `lib/formatters.ts`

```ts
// lib/formatters.ts
export function formatNumber(value: number, decimals = 2): string { ... }
export function formatDate(date: Date | string, format = 'short'): string { ... }
export function formatPercent(value: number): string { ... }
```

**Acceptance Criteria**:
- [ ] `lib/` directory dibuat dengan utility functions
- [ ] Tidak ada perubahan fungsionalitas

#### Fase 1 — Verification

```bash
# 1. Build harus berhasil
npm run build

# 2. Dev server harus berjalan
npm run dev

# 3. Visual check: buka http://localhost:3000
#    - Login page tampil dengan benar
#    - Dashboard ter-render
#    - Dark mode toggle berfungsi
#    - Semua warna konsisten (tidak ada fallback ke default Tailwind)

# 4. Build size check
# Lihat output build — vendor.js harus sama atau sedikit lebih kecil
```

---

### FASE 2: Performance — Library Migration
**Scope**: Ganti library berat, implement lazy loading
**Effort**: 5-7 hari
**Risk**: Medium (migrasi chart & table paling berisiko)

#### 2.1 React.lazy + Suspense untuk Pages

**File**: `App.tsx`

**Apa yang dilakukan**:
- Ganti semua static imports di `App.tsx` dengan `React.lazy()`
- Tambahkan `<Suspense>` wrapper dengan loading fallback (gunakan Skeleton dari Fase 1)
- Ini membuat setiap page menjadi chunk terpisah

```tsx
// BEFORE
import { Dashboard } from './pages/Dashboard';
import { Configuration } from './pages/Configuration';

// AFTER
const Dashboard = React.lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Configuration = React.lazy(() => import('./pages/Configuration').then(m => ({ default: m.Configuration })));
```

**Acceptance Criteria**:
- [ ] Semua page components menggunakan `React.lazy()`
- [ ] Loading skeleton muncul saat navigasi antar page
- [ ] Network tab menunjukkan chunk terpisah untuk setiap page
- [ ] Build menghasilkan file terpisah per page

#### 2.2 Vite Chunk Optimization

**File**: `vite.config.ts`

**Apa yang dilakukan**:
- Granular manual chunks untuk vendor libraries
- Pisahkan library besar agar bisa di-cache secara independen

```ts
// vite.config.ts
rollupOptions: {
  output: {
    manualChunks: {
      'vendor-react': ['react', 'react-dom'],
      'vendor-supabase': ['@supabase/supabase-js'],
      'vendor-echarts': ['echarts', 'echarts-for-react'],
      'vendor-tanstack': ['@tanstack/react-table', '@tanstack/react-query'],
      'vendor-pdf': ['jspdf', 'html2canvas', 'exceljs'],
    }
  }
}
```

**Acceptance Criteria**:
- [ ] Build menghasilkan min 5 chunk files terpisah
- [ ] Tidak ada satu chunk > 500KB
- [ ] Total combined size < sebelumnya

#### 2.3 Migrasi Chart.js + Recharts → Apache ECharts

**Scope**: Ganti SEMUA chart components

**Dependencies**:
```bash
# Install
npm install echarts echarts-for-react

# Uninstall
npm uninstall chart.js react-chartjs-2 recharts
```

**Files yang HARUS dimigrasi** (cari semua import dari chart.js / recharts):

| File Lama | Fungsi | Migrasi |
|-----------|--------|---------|
| `components/TrendChart.tsx` | Line chart tren kualitas | ECharts line/area chart |
| `components/HistogramChart.tsx` | Distribution histogram | ECharts bar chart |
| `components/BoxPlotChart.tsx` | Box-whisker plot | ECharts box plot |
| `components/AbnormalityPareto.tsx` | Pareto chart | ECharts bar + line combo |
| `components/AbnormalitySpiderChart.tsx` | Radar/spider chart | ECharts radar |
| `components/dashboard/TrendsView.tsx` | Trend view container | Update chart refs |
| `components/reports/HistogramReportTab.tsx` | Report histogram | Update chart refs |
| `components/reports/QISIDashboard.tsx` | QISI dashboard charts | Update chart refs |
| Semua file lain yang `import from 'recharts'` atau `'chart.js'` | Cari dengan grep | Migrasi |

**Pattern: ECharts Wrapper Component**:

Buat wrapper reusable di `components/ui/Chart.tsx`:

```tsx
// components/ui/Chart.tsx
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';

interface ChartProps {
  option: EChartsOption;
  height?: string | number;
  loading?: boolean;
  theme?: 'light' | 'dark';
  className?: string;
  onEvents?: Record<string, Function>;
}

export const Chart = ({ option, height = 300, loading, theme, className, onEvents }: ChartProps) => {
  return (
    <ReactECharts
      option={option}
      style={{ height }}
      className={className}
      showLoading={loading}
      theme={theme === 'dark' ? 'dark' : undefined}
      opts={{ renderer: 'canvas' }}
      onEvents={onEvents}
    />
  );
};
```

**Factory Functions untuk Common Charts**:

Buat file `lib/chartOptions.ts` dengan factory functions:

```ts
// lib/chartOptions.ts
export function createTrendChartOption(data: TrendData[], params: string[]): EChartsOption { ... }
export function createHistogramOption(data: number[], bins: number): EChartsOption { ... }
export function createBoxPlotOption(data: BoxPlotData): EChartsOption { ... }
export function createRadarOption(data: RadarData): EChartsOption { ... }
export function createParetoOption(categories: string[], values: number[]): EChartsOption { ... }
```

> [!IMPORTANT]
> ECharts mendukung **tree-shaking** — hanya import module yang dipakai.
> Gunakan import per-module untuk minimalisir bundle:
> ```ts
> import * as echarts from 'echarts/core';
> import { LineChart, BarChart } from 'echarts/charts';
> import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
> import { CanvasRenderer } from 'echarts/renderers';
> echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer]);
> ```

**Acceptance Criteria**:
- [ ] `chart.js`, `react-chartjs-2`, `recharts` dihapus dari `package.json`
- [ ] Semua chart ter-render dengan ECharts
- [ ] Dark mode pada chart berfungsi
- [ ] Chart responsive (resize mengikuti container)
- [ ] Export chart ke image tetap berfungsi (jika ada fitur ini)

#### 2.4 Migrasi Handsontable → TanStack Table

**Dependencies**:
```bash
# Install
npm install @tanstack/react-table

# Uninstall
npm uninstall handsontable @handsontable/react
```

**Files yang HARUS dimigrasi** (cari semua import dari handsontable):

```bash
# Jalankan untuk menemukan semua file:
grep -r "handsontable\|@handsontable\|HotTable" --include="*.tsx" --include="*.ts" -l
```

**Pattern: DataTable Wrapper Component**:

Buat `components/ui/DataTable.tsx` sebagai wrapper TanStack Table:

```tsx
// components/ui/DataTable.tsx
import { useReactTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel, flexRender, ColumnDef } from '@tanstack/react-table';

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, any>[];
  loading?: boolean;
  searchable?: boolean;
  sortable?: boolean;
  pagination?: boolean;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
}

export function DataTable<T>({ data, columns, loading, ... }: DataTableProps<T>) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), ... });
  // Render table with Tailwind styling
}
```

**Penting**: Handsontable dipakai untuk *spreadsheet-like editing* (cell-by-cell input). Karena fitur editing spreadsheet **tidak kritikal** (keputusan user), data entry bisa diganti dengan:
- Tabel read-only dengan TanStack Table untuk *viewing* data
- Modal/form-based input untuk *editing* individual records
- Inline editing ringan (double-click to edit cell) jika diperlukan

**Acceptance Criteria**:
- [ ] `handsontable`, `@handsontable/react` dihapus dari `package.json`
- [ ] Semua data table ter-render dengan TanStack Table
- [ ] Sorting, filtering berfungsi
- [ ] Data entry masih berfungsi (via modal/form)
- [ ] Export data tetap berfungsi

#### Fase 2 — Verification

```bash
# 1. Build harus berhasil & lebih kecil
npm run build
# Bandingkan size di dist/assets/ — target: total < 2.5MB

# 2. Dev server
npm run dev

# 3. Visual check semua chart:
#    - Dashboard > Trends tab — line chart berfungsi
#    - Reports > Histogram — histogram ter-render
#    - Reports > Box Plot — jika ada
#    - ECharts tooltip, zoom, legend berfungsi
#    - Dark mode pada chart benar

# 4. Visual check data table:
#    - Dashboard > Data Entry — tabel data ter-render
#    - Configuration > Parameters — tabel ter-render
#    - Sorting dengan klik header
#    - Data tetap bisa diinput/diedit

# 5. Lazy loading check:
#    - Buka DevTools > Network
#    - Refresh halaman — hanya chunk yang dibutuhkan yang di-load
#    - Navigasi ke halaman lain — chunk baru dimuat
```

---

### FASE 3: Architecture — Routing & State Management
**Scope**: Modern routing, data fetching, global state
**Effort**: 5-7 hari
**Risk**: Medium-High (perubahan fundamental)

> [!NOTE]
> **Status Update (2026-03-04)**: TanStack Router sudah di-implementasi di `router.tsx` dan `App.tsx`. Zustand sudah ada di `stores/appStore.ts` dan `stores/authStore.ts`. TanStack Query sudah di-setup di `App.tsx`. Bagian 3.1 (routing) dan 3.3 (Zustand) sebagian besar sudah selesai. **Namun**, `Dashboard.tsx` masih menggunakan `window.location.hash` untuk internal view switching — ini ditangani di **FASE 3A** di bawah.

#### 3.1 ~~React Router v7~~ TanStack Router (SUDAH TERIMPLEMENTASI)

**Dependencies**:
```bash
npm install react-router-dom
```

**Apa yang dilakukan**:
- Ganti hash-based routing (`window.location.hash` + `if/else`) dengan React Router
- Buat route definitions yang jelas
- Implement Layout component (Sidebar + content area)
- Nested routes untuk sub-pages (dashboard views, report tabs)
- Protected routes via `loader` atau wrapper component

**Route Structure**:

```tsx
// routes.tsx
<BrowserRouter>
  <Routes>
    {/* Public */}
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<Login />} />
    <Route path="/privacy" element={<Legal type="privacy" />} />
    <Route path="/terms" element={<Legal type="terms" />} />

    {/* Protected — wrapped in <AuthGuard> + <AppLayout> */}
    <Route element={<AuthGuard><AppLayout /></AuthGuard>}>
      <Route path="/dashboard" element={<Dashboard />}>
        <Route index element={<MainDashboard />} />
        <Route path="entry/:subUnitId" element={<DataEntryView />} />
        <Route path="trends/:sampleId" element={<TrendsView />} />
        <Route path="spreadsheet/:sampleId" element={<SpreadsheetView />} />
      </Route>
      <Route path="/reports" element={<Report />}>
        <Route index element={<ReportView />} />
        <Route path="histogram" element={<HistogramReportTab />} />
        <Route path="executive" element={<ExecutiveSummaryReportTab />} />
        {/* ... */}
      </Route>
      <Route path="/config" element={<AdminGuard><Configuration /></AdminGuard>}>
        <Route index element={<ConfigOverview />} />
        <Route path="structure" element={<StructureAndSamples />} />
        <Route path="parameters" element={<Parameters />} />
        {/* ... */}
      </Route>
      <Route path="/data-qa" element={<DataQA />} />
    </Route>
  </Routes>
</BrowserRouter>
```

**Layout Component** (`components/layout/AppLayout.tsx`):
```tsx
export function AppLayout() {
  return (
    <div className="flex h-screen">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
```

> [!WARNING]
> **Breaking Change**: URL format berubah dari `#dashboard` ke `/dashboard`.
> Vercel dikonfigurasi untuk SPA rewrites (sudah implicitly didukung oleh Vite build).
> Untuk VPS (Nginx), perlu tambahkan `try_files $uri $uri/ /index.html;` di nginx config.

**Acceptance Criteria**:
- [ ] Semua navigasi menggunakan `<Link>` dan `useNavigate()` dari React Router
- [ ] Hash-based routing di `App.tsx` dihapus
- [ ] Protected routes berfungsi (redirect ke login jika belum auth)
- [ ] Browser back/forward berfungsi
- [ ] URL bersih tanpa hash (e.g., `/dashboard`, `/reports`)
- [ ] Vercel deploy tetap berfungsi
- [ ] Nginx config di VPS diupdate

#### 3.2 TanStack Query (React Query)

**Dependencies**:
```bash
npm install @tanstack/react-query
```

**Apa yang dilakukan**:
- Setup `QueryClientProvider` di root
- Buat custom hooks untuk setiap data fetching operation
- Replace raw `useEffect` + `useState` + `setLoading` patterns
- Implement cache invalidation, background refresh

**Hooks yang dibuat** (`hooks/` directory):

| Hook | Mengganti | Source |
|------|-----------|--------|
| `useQueryPlants()` | `api.plants.getAll()` di berbagai komponen | `services/apiProvider` |
| `useQueryUnits(plantId)` | `api.units.getByPlant(plantId)` | `services/apiProvider` |
| `useQuerySubUnits(unitId)` | `api.subUnits.getByUnit(unitId)` | `services/apiProvider` |
| `useQuerySampleDefs(subUnitId)` | `api.sampleDefinitions.getBySubUnit()` | `services/apiProvider` |
| `useQueryParameters(sampleDefId)` | `api.parameters.getBySample()` | `services/apiProvider` |
| `useQueryRecords(sampleDefId, date)` | `api.analysisRecords.getByDateRange()` | `services/apiProvider` |
| `useQueryShifts()` | `api.organization.getShifts()` | `services/apiProvider` |
| `useQueryOperators()` | `api.organization.getOperators()` | `services/apiProvider` |
| `useMutationRecord()` | `api.analysisRecords.upsert()` | `services/apiProvider` |
| `useQuerySettings()` | `api.system.getSettings()` | `services/apiProvider` |

**Pattern**:
```ts
// hooks/useQueryPlants.ts
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/apiProvider';

export function useQueryPlants() {
  return useQuery({
    queryKey: ['plants'],
    queryFn: () => api.plants.getAll(),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}
```

**Acceptance Criteria**:
- [ ] `QueryClientProvider` di root App
- [ ] Min 10 custom hooks dibuat di `hooks/`
- [ ] Raw `useEffect` fetching patterns diganti
- [ ] Loading states menggunakan `isLoading` dari useQuery
- [ ] Error states handled gracefully
- [ ] Cache berfungsi (navigasi kembali ke halaman yang sudah di-visit tidak refetch)

#### 3.3 Zustand Global State

**Dependencies**:
```bash
npm install zustand
```

**Stores yang dibuat** (`stores/` directory):

```ts
// stores/appStore.ts
interface AppState {
  selectedPlantId: string | null;
  sidebarCollapsed: boolean;
  setSelectedPlant: (id: string) => void;
  toggleSidebar: () => void;
}

// stores/authStore.ts
interface AuthState {
  session: Session | null;
  userProfile: UserProfile | null;
  setSession: (session: Session | null) => void;
  setUserProfile: (profile: UserProfile | null) => void;
  logout: () => void;
}
```

**Acceptance Criteria**:
- [ ] Zustand stores menggantikan prop drilling untuk global state
- [ ] Sidebar collapsed state persisted (localStorage)
- [ ] Plant selection synced across components

#### Fase 3 — Verification

```bash
# 1. Build
npm run build

# 2. Dev check
npm run dev

# 3. Routing check:
#    - Direct URL access: masuk /dashboard langsung (tanpa redirect chain)
#    - Browser back/forward navigasi benar
#    - Protected route: buka /config tanpa login → redirect ke /login
#    - 404 page untuk route tidak dikenal

# 4. Data caching check:
#    - Buka Dashboard → data di-load
#    - Pindah ke Reports → pindah kembali ke Dashboard → data instant (dari cache)
#    - DevTools Network tab: tidak ada double fetch

# 5. State check:
#    - Collapse sidebar → navigasi ke halaman lain → sidebar tetap collapsed
#    - Pilih plant → pindah halaman → plant selection tetap

# 6. Deploy ke Vercel:
#    - vercel build harus berhasil
#    - SPA fallback (semua route mengarah ke index.html)
```

---

### FASE 3A: Sidebar & Dashboard Refactoring — Proper Routing & RBAC
**Scope**: Refactor `Sidebar.tsx` dan `Dashboard.tsx` untuk robust routing, clean RBAC, dan industrial-standard architecture
**Effort**: 5-7 hari
**Risk**: Medium-High (perubahan pada 2 komponen kunci + router)
**Prerequisite**: Fase 3 (TanStack Router + Zustand sudah ada)

> [!IMPORTANT]
> Fase ini menangani masalah arsitektur kritis: sub-routing via `window.location.hash` di dalam `Dashboard.tsx` yang bypass TanStack Router, `CustomEvent` + `sessionStorage` hacks untuk komunikasi Sidebar↔Dashboard, dan monolithic component design (577 baris per file).

#### 3A.1 Konversi Hash Sub-Routes ke TanStack Router Nested Routes

**File**: `router.tsx`

**Masalah Saat Ini**:
- `Dashboard.tsx` menggunakan `window.location.hash` (`#input-hourly`, `#analysis/trends`, dst.) untuk internal view switching (L334-357)
- Sub-views tidak terlihat oleh TanStack Router → browser back/forward rusak, deep link tidak bisa, no preloading
- `Sidebar.tsx` set `window.location.hash` SEBELUM `navigate()` → race condition (L102-109)

**Solusi**:
Ganti hash routing dengan nested routes di `router.tsx`:

```tsx
// router.tsx — Nested routes di bawah dashboardRoute
const dashboardRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/dashboard',
    component: DashboardLayoutWrapper, // Layout only: header + plant selector + <Outlet />
});

// Dashboard child routes
const dashboardIndexRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/',
    component: MainDashboardWrapper,
});

const inputHourlyRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/input/hourly',
    component: InputHourlyWrapper,
    beforeLoad: () => {
        const { userProfile } = getAuth();
        const perms = new PermissionService(userProfile);
        if (!perms.canView('input_data_hourly')) throw redirect({ to: '/dashboard' });
    },
});

const inputDailyRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/input/daily',
    component: InputDailyWrapper,
    beforeLoad: () => {
        const { userProfile } = getAuth();
        const perms = new PermissionService(userProfile);
        if (!perms.canView('input_data_daily')) throw redirect({ to: '/dashboard' });
    },
});

// Analysis routes (contoh — buat untuk setiap tab)
const analysisTrendsRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/trends',
    component: AnalysisTrendsWrapper,
    beforeLoad: () => {
        const { userProfile } = getAuth();
        const perms = new PermissionService(userProfile);
        if (!perms.canAccessAnalysis('trends')) throw redirect({ to: '/dashboard' });
    },
});
// ... histogram, lab-comparison, executive-summary, browser-sampel, abnormality

// Reports routes (di bawah reportsRoute existing)
const reportsRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports',
    component: ReportLayoutWrapper, // <Outlet /> wrapper
});

const reportsIndexRoute = createRoute({
    getParentRoute: () => reportsRoute,
    path: '/',
    component: TabularReportWrapper,
    beforeLoad: () => {
        const { userProfile } = getAuth();
        const perms = new PermissionService(userProfile);
        if (!perms.canAccessReport('tabular')) throw redirect({ to: '/dashboard' });
    },
});
// ... moisture, cement-quality, clinker-qaf, qisi, lab-comparison, executive
```

**URL Mapping (Lama → Baru)**:

| Hash Lama | Route Baru | RBAC Guard |
|-----------|-----------|------------|
| `#input-hourly` | `/dashboard/input/hourly` | `canView('input_data_hourly')` |
| `#input-daily` | `/dashboard/input/daily` | `canView('input_data_daily')` |
| `#analysis/trends` | `/dashboard/analysis/trends` | `canAccessAnalysis('trends')` |
| `#analysis/histogram` | `/dashboard/analysis/histogram` | `canAccessAnalysis('histogram')` |
| `#analysis/lab-comparison` | `/dashboard/analysis/lab-comparison` | `canAccessAnalysis('lab_comparison')` |
| `#analysis/executive-summary` | `/dashboard/analysis/executive-summary` | `canAccessAnalysis('executive_summary')` |
| `#analysis/browser-sampel` | `/dashboard/analysis/browser-sampel` | `canAccessAnalysis('browser_sampel')` |
| `#analysis/abnormality` | `/dashboard/analysis/abnormality` | `canAccessAnalysis('abnormality')` |
| `#sampel-kontrol` | `/sampel-kontrol` (sudah ada) | `canView('sampel_kontrol')` |
| `/reports#moisture` | `/reports/moisture` | `canAccessReport('moisture')` |
| `/reports#cement-quality` | `/reports/cement-quality` | `canAccessReport('cement_quality')` |
| `/reports#clinker-qaf` | `/reports/clinker-qaf` | `canAccessReport('clinker_qaf')` |
| `/reports#QISI` | `/reports/qisi` | `canAccessReport('qisi')` |
| `/reports#lab-comparison` | `/reports/lab-comparison` | `canAccessReport('lab_comparison')` |
| `/reports#executive` | `/reports/executive` | `canAccessReport('executive_summary')` |

> [!WARNING]
> **Breaking URL Change**: URL berubah dari hash format ke path format. Tambahkan redirect logic di router untuk backward compatibility:
> ```tsx
> // Opsional: redirect dari hash ke path baru
> // Bisa dilakukan di Dashboard component mount atau di router catch-all
> ```

**Acceptance Criteria**:
- [ ] Semua sub-views bisa diakses via URL langsung (deep link)
- [ ] Browser back/forward berfungsi untuk semua sub-views
- [ ] Tidak ada `window.location.hash` di `Dashboard.tsx` atau `Sidebar.tsx`
- [ ] Setiap sub-view punya `beforeLoad` RBAC guard
- [ ] Guest role tidak bisa akses `/dashboard/input/*` atau `/dashboard/analysis/*`
- [ ] Operator role tidak bisa akses `/dashboard/input/daily`
- [ ] Analyst role tidak bisa akses `/dashboard/input/hourly`

#### 3A.2 Declarative Navigation Config

**File Baru**: `config/navigationConfig.ts`

**Masalah Saat Ini**:
- Navigation items di-hardcode di JSX `Sidebar.tsx` dengan permission checks tersebar
- Setiap menu item punya logika onClick yang berbeda (L121-161)
- Penambahan menu baru memerlukan modifikasi JSX yang kompleks

**Solusi**:
Buat konfigurasi navigasi deklaratif yang dipakai oleh Sidebar dan CommandPalette:

```ts
// config/navigationConfig.ts
import { LucideIcon, LayoutGrid, Clock, Calendar, Activity, TrendingUp,
    BarChart2, GitCompare, ClipboardList, Search, AlertTriangle,
    TableIcon, Droplets, Package, Layers, Settings, Database,
    FileSpreadsheet } from 'lucide-react';
import type { FeaturePermissions, ReportPermissions, AnalysisPermissions } from '../types';

export interface NavItem {
    id: string;
    label: string;
    icon: LucideIcon;
    path: string;
    section: 'platform' | 'reports-tools';
    permission?: {
        feature?: keyof FeaturePermissions;
        report?: keyof ReportPermissions;
        analysis?: keyof AnalysisPermissions;
    };
    children?: NavItem[];
    /** If true, children are dynamically built from plant/unit/subunit data */
    dynamicChildren?: 'hourly-tree' | 'daily-tree';
}

export const NAVIGATION_CONFIG: NavItem[] = [
    // === PLATFORM SECTION ===
    {
        id: 'dashboard', label: 'Dashboard', icon: LayoutGrid,
        path: '/dashboard', section: 'platform',
        permission: { feature: 'dashboard' },
    },
    {
        id: 'input-hourly', label: 'Input Data Hourly', icon: Clock,
        path: '/dashboard/input/hourly', section: 'platform',
        permission: { feature: 'input_data_hourly' },
        dynamicChildren: 'hourly-tree',
    },
    {
        id: 'input-daily', label: 'Input Data Daily', icon: Calendar,
        path: '/dashboard/input/daily', section: 'platform',
        permission: { feature: 'input_data_daily' },
        dynamicChildren: 'daily-tree',
    },
    {
        id: 'analysis', label: 'Analysis', icon: Activity,
        path: '/dashboard/analysis', section: 'platform',
        permission: { feature: 'analysis' },
        children: [
            { id: 'trends', label: 'Trends', icon: TrendingUp,
              path: '/dashboard/analysis/trends', section: 'platform',
              permission: { analysis: 'trends' } },
            { id: 'histogram', label: 'Histogram', icon: BarChart2,
              path: '/dashboard/analysis/histogram', section: 'platform',
              permission: { analysis: 'histogram' } },
            { id: 'lab-comparison', label: 'Komparasi QA-QC', icon: GitCompare,
              path: '/dashboard/analysis/lab-comparison', section: 'platform',
              permission: { analysis: 'lab_comparison' } },
            { id: 'executive-summary', label: 'Executive Summary', icon: ClipboardList,
              path: '/dashboard/analysis/executive-summary', section: 'platform',
              permission: { analysis: 'executive_summary' } },
            { id: 'browser-sampel', label: 'Browser Sampel', icon: Search,
              path: '/dashboard/analysis/browser-sampel', section: 'platform',
              permission: { analysis: 'browser_sampel' } },
            { id: 'abnormality', label: 'Abnormalitas', icon: AlertTriangle,
              path: '/dashboard/analysis/abnormality', section: 'platform',
              permission: { analysis: 'abnormality' } },
        ],
    },
    // === REPORTS & TOOLS SECTION ===
    {
        id: 'report', label: 'Report', icon: TableIcon,
        path: '/reports', section: 'reports-tools',
        permission: { feature: 'report' },
        children: [
            { id: 'tabular', label: 'Tabular Data', icon: TableIcon,
              path: '/reports', section: 'reports-tools',
              permission: { report: 'tabular' } },
            { id: 'moisture', label: 'Moisture', icon: Droplets,
              path: '/reports/moisture', section: 'reports-tools',
              permission: { report: 'moisture' } },
            { id: 'cement-quality', label: 'Cement Quality', icon: Package,
              path: '/reports/cement-quality', section: 'reports-tools',
              permission: { report: 'cement_quality' } },
            { id: 'clinker-qaf', label: 'Clinker QAF', icon: Layers,
              path: '/reports/clinker-qaf', section: 'reports-tools',
              permission: { report: 'clinker_qaf' } },
            { id: 'qisi', label: 'QISI Dashboard', icon: Activity,
              path: '/reports/qisi', section: 'reports-tools',
              permission: { report: 'qisi' } },
            { id: 'lab-comparison-report', label: 'Komparasi QA-QC', icon: GitCompare,
              path: '/reports/lab-comparison', section: 'reports-tools',
              permission: { report: 'lab_comparison' } },
            { id: 'executive-report', label: 'Executive Summary', icon: ClipboardList,
              path: '/reports/executive', section: 'reports-tools',
              permission: { report: 'executive_summary' } },
        ],
    },
    {
        id: 'configuration', label: 'Configuration', icon: Settings,
        path: '/config', section: 'reports-tools',
        permission: { feature: 'configuration' },
    },
    {
        id: 'data-qa', label: 'Data QA', icon: Database,
        path: '/data-qa', section: 'reports-tools',
        permission: { feature: 'data_qa' },
    },
    {
        id: 'offline-input', label: 'Offline Input', icon: FileSpreadsheet,
        path: '/offline-entry', section: 'reports-tools',
        permission: { feature: 'offline_input' },
    },
    {
        id: 'sampel-kontrol', label: 'Sampel Kontrol', icon: Droplets,
        path: '/sampel-kontrol', section: 'reports-tools',
        permission: { feature: 'sampel_kontrol' },
    },
];
```

**Helper Function**:
```ts
// config/navigationConfig.ts
export function filterNavByPermissions(
    items: NavItem[],
    permissions: PermissionService
): NavItem[] {
    return items.reduce<NavItem[]>((acc, item) => {
        // Check feature permission
        if (item.permission?.feature && !permissions.canView(item.permission.feature)) return acc;
        if (item.permission?.report && !permissions.canAccessReport(item.permission.report)) return acc;
        if (item.permission?.analysis && !permissions.canAccessAnalysis(item.permission.analysis)) return acc;

        const filtered = { ...item };
        if (filtered.children) {
            filtered.children = filterNavByPermissions(filtered.children, permissions);
        }
        acc.push(filtered);
        return acc;
    }, []);
}
```

**Acceptance Criteria**:
- [ ] `NAVIGATION_CONFIG` menjadi single source of truth untuk semua menu items
- [ ] `filterNavByPermissions()` menghasilkan menu yang terfilter per role
- [ ] Sidebar dan CommandPalette keduanya menggunakan config yang sama
- [ ] Menambah menu baru CUKUP dengan menambah entry di config (tidak perlu edit JSX)

#### 3A.3 Decompose Sidebar Component

**File**: `components/Sidebar.tsx` → dipecah menjadi beberapa file

**Masalah Saat Ini**:
- 577 baris monolithic component
- `SidebarItem` inline component tanpa type safety (menggunakan `any`)
- 6+ `useState` untuk menu expansion state
- Deprecated props (`currentHash`, `onNavigate`) masih di interface
- Data props (`plants`, `units`, `subUnits`, `samples`) di-pass dari Dashboard
- `new PermissionService()` setiap render (bukan menggunakan `usePermissions` hook)
- `sessionStorage` + `CustomEvent` untuk SubUnit selection

**Solusi — File Structure Baru**:

```
components/
├── Sidebar.tsx              # Shell: ~100 baris (header, footer, nav container)
├── sidebar/
│   ├── SidebarNavSection.tsx # Group label + list items (per section)
│   ├── SidebarNavItem.tsx    # Typed nav item (properti TypeScript, bukan `any`)
│   ├── SidebarPlantTree.tsx  # Plant→Unit→SubUnit expandable tree
│   └── types.ts             # Sidebar-specific types
```

**Perubahan Kunci**:

1. **Hapus deprecated props**: `currentHash`, `onNavigate`
2. **Hapus data props**: `plants`, `units`, `subUnits`, `samples` — fetch dari Zustand/hooks
3. **Gunakan `usePermissions` hook** bukan `new PermissionService()`
4. **Gunakan `useNavigate()` dari TanStack Router** dengan path routes, bukan hash
5. **Menu expansion state di Zustand** (`expandedMenus: Record<string, boolean>`)
6. **SubUnit selection via Zustand** (`selectedSubUnitId`) bukan CustomEvent
7. **Properly typed `SidebarNavItem`** — hapus `any` dari props

**SidebarNavItem Typed Interface**:
```tsx
interface SidebarNavItemProps {
    icon?: LucideIcon;
    label: string;
    active: boolean;
    onClick: () => void;
    isSubItem?: boolean;
    hasSubMenu?: boolean;
    isExpanded?: boolean;
    isCollapsed?: boolean;
}
```

**Acceptance Criteria**:
- [ ] `Sidebar.tsx` ≤ 150 baris
- [ ] Tidak ada `any` di component props
- [ ] Tidak ada `window.location.hash` di Sidebar
- [ ] Tidak ada `sessionStorage` atau `CustomEvent` di Sidebar
- [ ] Tidak ada deprecated props
- [ ] `usePermissions` hook digunakan bukan `new PermissionService()`
- [ ] Menu expansion state di Zustand (persist via localStorage)

#### 3A.4 Simplify Dashboard to Layout Shell

**File**: `pages/Dashboard.tsx`

**Masalah Saat Ini**:
- 577 baris, owns all data + all views
- Hash-based view switching (`viewState` computed from `window.location.hash`)
- Duplicate `fetchMetadata` call (L83-90 dan L129-136)
- `targetSubUnitId` via `sessionStorage` + `CustomEvent`
- `navigateTo()` function memanipulasi hash

**Solusi**:
Dashboard menjadi thin layout wrapper:

```tsx
// pages/Dashboard.tsx — AFTER refactoring (~80 baris)
export const Dashboard: React.FC = () => {
    const userProfile = useAuthStore(s => s.userProfile);
    const { selectedPlantId, setSelectedPlantId } = useAppStore();
    const { data: plants, isLoading } = useQueryPlants(userProfile);
    // ... plant selector & header logic

    return (
        <div className="flex flex-col min-w-0 relative">
            <header>
                {/* Plant selector, operator/shift display, role badge */}
            </header>
            <Breadcrumb />
            <div className="flex-1 overflow-y-auto">
                <Outlet /> {/* Child routes render here */}
            </div>
        </div>
    );
};
```

**Data Fetching** pindah ke:
- Child components (`InputData`, `Analysis`, dll.) fetch data sendiri via custom hooks
- Atau: Zustand store di-populate oleh `AppLayout` (satu kali saat auth berhasil)

**Acceptance Criteria**:
- [ ] `Dashboard.tsx` ≤ 120 baris
- [ ] Tidak ada `window.location.hash` di Dashboard
- [ ] Tidak ada `viewState` hash parsing
- [ ] Tidak ada `CustomEvent` listener
- [ ] Tidak ada duplicate `fetchMetadata()`
- [ ] `<Outlet />` digunakan untuk nested routes
- [ ] Breadcrumb auto-generated dari route path

#### 3A.5 Update Zustand Store

**File**: `stores/appStore.ts`

**Perubahan**:
```ts
interface AppState {
    // EXISTING
    sidebarCollapsed: boolean;
    selectedPlantId: string | null;
    selectedSubUnitId: string | null;

    // NEW — navigation state
    expandedMenus: Record<string, boolean>;
    setExpandedMenu: (menuId: string, expanded: boolean) => void;
    toggleExpandedMenu: (menuId: string) => void;

    // EXISTING actions
    toggleSidebar: () => void;
    setSidebarCollapsed: (collapsed: boolean) => void;
    setSelectedPlantId: (id: string | null) => void;
    setSelectedSubUnitId: (id: string | null) => void;
}
```

**Acceptance Criteria**:
- [ ] Menu expansion state persisted via Zustand + localStorage
- [ ] Sidebar refresh preserves expanded state
- [ ] `selectedSubUnitId` digunakan bukan `sessionStorage`

#### Fase 3A — Verification

```bash
# 1. Build check
npm run build   # Harus berhasil, zero errors

# 2. Dev server
npm run dev

# 3. Route navigation check:
#    - /dashboard → MainDashboard
#    - /dashboard/input/hourly → InputData hourly
#    - /dashboard/input/daily → InputData daily
#    - /dashboard/analysis/trends → Trends view
#    - /dashboard/analysis/histogram → Histogram view
#    - /reports → Tabular report
#    - /reports/moisture → Moisture report
#    - Browser Back/Forward → berfungsi benar
#    - Direct URL access (paste /dashboard/analysis/trends) → load langsung

# 4. RBAC check:
#    - Login as admin → semua menu visible
#    - Login as operator → "Input Data Daily" TIDAK visible
#    - Login as analyst → "Input Data Hourly" TIDAK visible
#    - Login as guest → hanya Reports visible
#    - Akses manual /dashboard/input/daily as operator → redirect ke /dashboard

# 5. Sidebar check:
#    - Klik menu item → navigasi benar
#    - Expand/collapse submenu → state persist setelah navigasi
#    - Collapsed sidebar → tooltip + navigasi tetap berfungsi
#    - Plant tree → klik sub-unit → data ter-load di view

# 6. Regression check:
#    - Data entry (klik time slot → modal → save) tetap berfungsi
#    - Chart/analysis views ter-render
#    - Plant selector → data refresh
#    - Theme toggle berfungsi
```

---

### FASE 4: UX Polish
**Scope**: Navigation improvements, animations, accessibility
**Effort**: 3-5 hari
**Risk**: Low

#### 4.1 Command Palette (Ctrl+K)

**File Baru**: `components/ui/CommandPalette.tsx`

Quick navigation overlay. User tekan `Ctrl+K` → search bar muncul → ketik nama halaman/fitur → navigasi langsung.

**Items**:
- Semua navigasi menu (Dashboard, Reports, Config, dll)
- Quick actions (Export, Toggle Dark Mode, Logout)
- Sample search (cari sampel by nama)

**Acceptance Criteria**:
- [ ] `Ctrl+K` membuka command palette
- [ ] Search/filter berfungsi
- [ ] Keyboard navigation (arrow keys + Enter)
- [ ] `Escape` menutup

#### 4.2 Page Transitions

**Apa yang dilakukan**:
- CSS transitions pada route change (fade/slide)
- Gunakan CSS-only approach (no Framer Motion) untuk keep bundle minimal:

```css
/* Page transition via CSS */
.page-enter { opacity: 0; transform: translateY(8px); }
.page-enter-active { opacity: 1; transform: translateY(0); transition: all 200ms ease-out; }
```

**Acceptance Criteria**:
- [ ] Transisi halus antar halaman
- [ ] Tidak ada flash/flicker saat pindah halaman

#### 4.3 Breadcrumb Navigation

**File Baru**: `components/layout/Breadcrumb.tsx`

Auto-generated breadcrumbs berdasarkan route path:

```
Dashboard > Raw Mill 411 > Trends
Reports > Histogram > SiO2
Configuration > Structure > Plant A
```

**Acceptance Criteria**:
- [ ] Breadcrumb otomatis di setiap halaman
- [ ] Clickable untuk navigasi ke parent

#### 4.4 Enhanced Theme System

**Apa yang dilakukan**:
- Keep existing ThemeProvider (light/dark/system)
- Tambahkan color accent customization (pilih warna primary)
- Persist preference ke localStorage
- Smooth transition saat ganti theme

Tambahkan di `ThemeProvider.tsx`:
```tsx
// CSS custom properties approach
document.documentElement.style.setProperty('--color-primary', selectedColor);
```

**Acceptance Criteria**:
- [ ] Theme toggle tetap berfungsi
- [ ] Primary color bisa diubah (opsional, via config/settings)
- [ ] Transisi smooth saat ganti theme

#### Fase 4 — Verification

```
Manual visual testing:
1. Ctrl+K → command palette muncul → ketik "report" → pilih → navigasi benar
2. Navigasi antar page → transisi halus, tidak ada flash
3. Buka page nested (Config > Structure) → breadcrumb terlihat & clickable
4. Toggle dark mode → smooth transition
```

---

### FASE 5: Customization — Report & Chart System
**Scope**: Developer-friendly extensibility
**Effort**: 5-7 hari
**Risk**: Medium

#### 5.1 Report Template Engine

**Konsep**: Report didefinisikan sebagai JSON/TypeScript config. Developer cukup membuat config baru untuk menambahkan report type baru tanpa menulis JSX penuh dari nol.

**File Baru**: `lib/reportEngine/`

```
lib/reportEngine/
├── index.ts            # Engine core
├── types.ts            # Template type definitions
├── templates/          # Template definitions
│   ├── daily.ts
│   ├── monthly.ts
│   ├── histogram.ts
│   └── custom/         # Tempat developer menambah template baru
└── renderers/          # Render functions per section type
    ├── TableRenderer.tsx
    ├── ChartRenderer.tsx
    ├── SummaryRenderer.tsx
    └── HeaderRenderer.tsx
```

**Template Format**:
```ts
// lib/reportEngine/types.ts
interface ReportTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  sections: ReportSection[];
  defaultFilters: FilterConfig;
  exportFormats: ('pdf' | 'excel' | 'csv')[];
}

interface ReportSection {
  type: 'header' | 'summary-cards' | 'data-table' | 'chart' | 'text';
  title?: string;
  config: Record<string, any>; // Section-specific config
  span?: 'full' | 'half';     // Layout: full width or half width
}

// Contoh template baru:
const dailyReport: ReportTemplate = {
  id: 'daily-quality',
  name: 'Daily Quality Report',
  description: 'Laporan kualitas harian per sub-unit',
  icon: 'FileText',
  sections: [
    { type: 'header', config: { showDate: true, showPlant: true, showLogo: true } },
    { type: 'summary-cards', config: { metrics: ['avg_lsf', 'avg_sm', 'avg_am', 'total_samples'] } },
    { type: 'chart', title: 'Trend 24 Jam', config: { chartType: 'line', dataSource: 'hourly', parameters: ['LSF', 'SM'] }, span: 'full' },
    { type: 'data-table', title: 'Detail Sampel', config: { dataSource: 'records', columns: 'auto' }, span: 'full' },
  ],
  defaultFilters: { dateRange: 'today', aggregation: 'hourly' },
  exportFormats: ['pdf', 'excel'],
};
```

**Acceptance Criteria**:
- [ ] Report engine bisa render template dari config
- [ ] Minimal 2 template existing dimigrasi ke format baru
- [ ] Developer guide: cara menambah report template baru

#### 5.2 Chart Builder Utilities

**File Baru**: `lib/chartBuilder.ts`

Simplified API untuk membuat ECharts options dari data:

```ts
// lib/chartBuilder.ts
export class ChartBuilder {
  static trend(data: DataPoint[], options?: TrendOptions): EChartsOption { ... }
  static histogram(data: number[], options?: HistogramOptions): EChartsOption { ... }
  static boxplot(data: BoxData[], options?: BoxplotOptions): EChartsOption { ... }
  static radar(data: RadarData, options?: RadarOptions): EChartsOption { ... }
  static pareto(data: ParetoData, options?: ParetoOptions): EChartsOption { ... }
  static heatmap(data: HeatmapData, options?: HeatmapOptions): EChartsOption { ... }
  static gauge(value: number, options?: GaugeOptions): EChartsOption { ... }
}

// Usage:
const option = ChartBuilder.trend(trendData, {
  title: 'LSF Trend - 24h',
  yAxis: { min: 90, max: 100 },
  markLine: { value: 95, label: 'Target' },
  darkMode: true,
});
```

**Acceptance Criteria**:
- [ ] ChartBuilder dapat generate semua chart types yang ada
- [ ] Tema otomatis mengikuti dark/light mode
- [ ] Developer guide: cara menambah chart type baru

#### Fase 5 — Verification

```
1. Report test:
   - Buka Reports page → semua report types ter-render dari template engine
   - Export PDF masih berfungsi
   - Export Excel masih berfungsi

2. Chart builder test:
   - Buat test page (temporary) dengan semua chart types dari ChartBuilder
   - Semua chart ter-render dengan benar
   - Toggle dark mode → chart berubah tema

3. Developer guide test:
   - Ikuti guide untuk menambah report template baru
   - Template baru muncul di Reports page
```

---

## 5. Dependency Summary (Keseluruhan)

### Dependencies BARU

```json
{
  "dependencies": {
    "echarts": "^5.6.x",
    "echarts-for-react": "^3.0.x",
    "@tanstack/react-table": "^8.x",
    "@tanstack/react-query": "^5.x",
    "zustand": "^5.x",
    "react-router-dom": "^7.x",
    "clsx": "^2.x",
    "tailwind-merge": "^3.x"
  }
}
```

### Dependencies DIHAPUS

```json
{
  "chart.js": "^4.5.1",        // ← diganti ECharts
  "react-chartjs-2": "^5.3.1", // ← diganti ECharts
  "recharts": "^3.6.0",        // ← diganti ECharts
  "handsontable": "^16.2.0",   // ← diganti TanStack Table
  "@handsontable/react": "^16.2.0" // ← diganti TanStack Table
}
```

### Dependencies TETAP

```json
{
  "@supabase/supabase-js": "^2.86.2",
  "exceljs": "^4.4.0",
  "file-saver": "^2.0.5",
  "html2canvas": "^1.4.1",
  "jspdf": "^4.0.0",
  "lucide-react": "^0.556.0",
  "papaparse": "^5.5.3",
  "react": "^19.2.1",
  "react-dom": "^19.2.1",
  "uuid": "^13.0.0"
}
```

---

## 6. File Structure (Target Akhir)

```
form_qc/
├── index.html               # Clean (no CDN scripts)
├── index.css                 # Tailwind directives only
├── index.tsx                 # App bootstrap
├── App.tsx                   # React Router setup
├── routes.tsx                # Route definitions
├── vite.config.ts            # Optimized chunks
├── tailwind.config.js        # SINGLE source of design tokens
│
├── components/
│   ├── ui/                   # ← SHARED PRIMITIVES (Fase 1)
│   │   ├── Button.tsx
│   │   ├── Modal.tsx
│   │   ├── Card.tsx
│   │   ├── Badge.tsx
│   │   ├── Input.tsx
│   │   ├── Select.tsx
│   │   ├── Tabs.tsx
│   │   ├── Tooltip.tsx
│   │   ├── Skeleton.tsx
│   │   ├── EmptyState.tsx
│   │   ├── DataTable.tsx      # TanStack Table wrapper (Fase 2)
│   │   ├── Chart.tsx          # ECharts wrapper (Fase 2)
│   │   └── CommandPalette.tsx # Ctrl+K (Fase 4)
│   │
│   ├── layout/               # ← LAYOUT (Fase 3)
│   │   ├── AppLayout.tsx
│   │   ├── Sidebar.tsx        # Refactored (lebih kecil)
│   │   ├── Header.tsx
│   │   ├── Breadcrumb.tsx     # (Fase 4)
│   │   └── AuthGuard.tsx
│   │
│   ├── dashboard/             # EXISTING (direfactor menggunakan shared UI)
│   ├── configuration/         # EXISTING (direfactor menggunakan shared UI)
│   └── reports/               # EXISTING (direfactor menggunakan shared UI)
│
├── pages/                     # SIMPLER — delegasi ke components
│   ├── Dashboard.tsx
│   ├── Configuration.tsx
│   ├── Report.tsx
│   ├── Login.tsx
│   ├── LandingPage.tsx
│   ├── Legal.tsx
│   ├── DataQA.tsx
│   └── OfflineData.tsx
│
├── hooks/                     # ← DATA HOOKS (Fase 3)
│   ├── useQueryPlants.ts
│   ├── useQueryUnits.ts
│   ├── useQueryRecords.ts
│   ├── useMutationRecord.ts
│   └── ...
│
├── stores/                    # ← ZUSTAND (Fase 3)
│   ├── appStore.ts
│   └── authStore.ts
│
├── lib/                       # ← UTILITIES (Fase 1, 2, 5)
│   ├── cn.ts                  # className utility
│   ├── formatters.ts          # Number/date formatting
│   ├── chartBuilder.ts        # ECharts option builders (Fase 5)
│   ├── chartOptions.ts        # Chart type factories (Fase 2)
│   └── reportEngine/          # Report template system (Fase 5)
│       ├── index.ts
│       ├── types.ts
│       ├── templates/
│       └── renderers/
│
├── services/                  # TIDAK BERUBAH
│   ├── api.ts
│   ├── apiProvider.ts
│   ├── providers/
│   │   ├── supabase/
│   │   ├── rest/
│   │   └── types.ts
│   ├── formulaEngine.ts
│   ├── supabaseClient.ts
│   └── ...
│
└── types/                     # EXISTING (mungkin ditambah types baru)
```

---

## 7. Aturan Pengembangan untuk AI Agent

> [!IMPORTANT]
> Aturan berikut WAJIB diikuti oleh AI agent saat mengerjakan setiap fase.

### General Rules

1. **Jangan ubah `services/` directory** kecuali benar-benar diperlukan (Goal #4)
2. **Jangan ubah `types/` directory** kecuali menambah type baru
3. **Setiap perubahan harus bisa `npm run build` tanpa error**
4. **Setiap perubahan harus bisa `npm run dev` dan aplikasi berjalan**
5. **Commit setiap akhir sub-task** (1.1, 1.2, dst)
6. **Test visual di browser** setelah setiap sub-task selesai

### Coding Standards

1. **TypeScript strict** — no `any` kecuali terpaksa (legacy compat)
2. **Named exports** — `export function Button()` bukan `export default`
3. **Functional components** — no class components
4. **Custom hooks** — prefix `use` (e.g., `useQueryPlants`)
5. **File naming** — PascalCase untuk components, camelCase untuk utilities
6. **Import paths** — relative (`../components/ui/Button`), gunakan `@/` alias jika sudah dikonfigurasi

### Styling Rules

1. **Tailwind utility classes** — utamakan utility over custom CSS
2. **`cn()` utility** — gunakan untuk conditional classes
3. **Dark mode** — selalu sertakan `dark:` variant
4. **Responsive** — utamakan desktop, skip mobile kecuali existing
5. **Design tokens** — gunakan token dari `tailwind.config.js`, jangan hardcode warna

### Performance Rules

1. **Lazy load** semua halaman
2. **Memoize** komponen berat (`React.memo`)
3. **useMemo/useCallback** untuk expensive computations
4. **Image lazy loading** jika ada

---

## 8. Referensi Dokumentasi

Untuk implementasi, gunakan Context7 sebagai referensi terbaru:

| Library | Context7 URL |
|---------|-------------|
| ECharts | `https://context7.com/apache/echarts` |
| TanStack Table | `https://context7.com/tanstack/table` |
| TanStack Query | `https://context7.com/tanstack/query` |
| React Router | `https://context7.com/remix-run/react-router` |
| Zustand | `https://context7.com/pmndrs/zustand` |
| Vite | `https://context7.com/vitejs/vite` |
| TailwindCSS 3 | `https://context7.com/tailwindlabs/tailwindcss` |

---

## 9. Glossary

| Term | Arti |
|------|------|
| LIMS | Laboratory Information Management System |
| LSF | Lime Saturation Factor (parameter kualitas semen) |
| SM | Silica Modulus |
| AM | Alumina Modulus |
| Hot Storage | Database Supabase (data aktif < 30 hari) |
| Cold Storage | Database Neon (data arsip > 30 hari) |
| Sub-Unit | Titik sampling spesifik (misal: Raw Mill 411) |
| ECharts | Apache ECharts — library chart open-source |
| TanStack | Ecosystem library (Table, Query, Router) by Tanner Linsley |
