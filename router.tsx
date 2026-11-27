/**
 * APPLICATION ROUTER
 *
 * Purpose:
 *   Declares public, mobile, and protected routes with auth and permission
 *   guards, including login routes that remain accessible during shift setup.
 * Caller:
 *   App.tsx via RouterProvider.
 * Dependencies:
 *   TanStack Router, authStore, AppLayout, PermissionService.
 * Main exports:
 *   router.
 * Side effects:
 *   Redirects users based on auth session, permissions, and shift setup state.
 */

import React, { Suspense, lazy } from 'react';
import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import { PageSkeleton } from './components/ui';
import { useAuthStore } from './stores/authStore';
import { AppLayout } from './components/layout/AppLayout';
import { PermissionService } from './services/permissions';

// ─── Lazy Page Imports ─────────────────────────────────────────────────────────
const LandingPage = lazy(() => import('./pages/LandingPage').then(m => ({ default: m.LandingPage })));
const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Legal = lazy(() => import('./pages/Legal').then(m => ({ default: m.Legal })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Report = lazy(() => import('./pages/Report').then(m => ({ default: m.Report })));
const Configuration = lazy(() => import('./pages/Configuration').then(m => ({ default: m.Configuration })));
const DataQA = lazy(() => import('./pages/DataQA').then(m => ({ default: m.DataQA })));
const OfflineData = lazy(() => import('./pages/OfflineData').then(m => ({ default: m.OfflineData })));
const SampelKontrolPage = lazy(() => import('./pages/SampelKontrolPage'));
const MobileDashboard = lazy(() => import('./pages/mobile/MobileDashboard').then(m => ({ default: m.MobileDashboard })));
const MobileLogin = lazy(() => import('./pages/mobile/MobileLogin').then(m => ({ default: m.MobileLogin })));
const NcqrIncidentPage = lazy(() => import('./pages/NcqrIncidentPage').then(m => ({ default: m.NcqrIncidentPage })));
const NcqrConfigPage = lazy(() => import('./components/ncqr/NcqrConfigPage').then(m => ({ default: m.NcqrConfigPage })));
const CementEvaluationPage = lazy(() => import('./pages/CementEvaluationPage').then(m => ({ default: m.CementEvaluationPage })));
const PsdAnalysisPage = lazy(() => import('./pages/PsdAnalysisPage').then(m => ({ default: m.PsdAnalysisPage })));
const SmartAssistantPage = lazy(() => import('./pages/SmartAssistantPage').then(m => ({ default: m.SmartAssistantPage })));
const SmartAssistantConfigPage = lazy(() => import('./pages/SmartAssistantConfigPage').then(m => ({ default: m.SmartAssistantConfigPage })));

// Dashboard child views
const MainDashboard = lazy(() => import('./components/dashboard/MainDashboard').then(m => ({ default: m.MainDashboard })));
const InputData = lazy(() => import('./components/dashboard/InputData').then(m => ({ default: m.InputData })));
const PsdDataEntryPage = lazy(() => import('./pages/PsdDataEntryPage').then(m => ({ default: m.PsdDataEntryPage })));
const Analysis = lazy(() => import('./components/dashboard/Analysis').then(m => ({ default: m.Analysis })));
const SampleBrowserView = lazy(() => import('./components/dashboard/SampleBrowserView').then(m => ({ default: m.SampleBrowserView })));
const SampelKontrolViewDash = lazy(() => import('./components/dashboard/SampelKontrolView').then(m => ({ default: m.SampelKontrolView })));

// Report tab views — no longer needed as router routes directly to Report with activeTab
// const ReportView = lazy(() => import('./components/dashboard/ReportView').then(m => ({ default: m.ReportView })));

// ─── Auth Helpers ──────────────────────────────────────────────────────────────

/** Access auth state outside of React hooks (for route loaders / beforeLoad). */
const getAuth = () => useAuthStore.getState();

/** Returns a PermissionService for the current user in a loader context. */
const getPermissions = () => new PermissionService(getAuth().userProfile);

const needsShiftSetup = () => {
    const { session, userProfile, shiftSession } = getAuth();
    if (!session || !userProfile) return false;
    return (userProfile.role === 'operator' || userProfile.role === 'analyst') && !shiftSession;
};

const canEnterProtectedApp = () => {
    const { session, userProfile, loading } = getAuth();
    return !loading && !!session && userProfile?.id === session.user.id && !needsShiftSetup();
};

const isPasswordRecoveryUrl = () => {
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    return query.get('type') === 'recovery' || hash.get('type') === 'recovery';
};

// ─── Wrapper helpers ─────────────────────────────────────────────────────────

const Wrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <Suspense fallback={<PageSkeleton />}>
        {children}
    </Suspense>
);

// ─── Root Route ────────────────────────────────────────────────────────────────

const rootRoute = createRootRoute();

// ─── Public Routes ─────────────────────────────────────────────────────────────

const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <Wrap><LandingPage /></Wrap>,
    beforeLoad: () => {
        const { session } = getAuth();
        if (session) {
            throw redirect({ to: canEnterProtectedApp() ? '/dashboard' : '/login' });
        }
    },
});

const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    component: () => <Wrap><Login /></Wrap>,
    beforeLoad: () => {
        // Allow access during password recovery flow (user has session from reset link
        // but needs to stay on /login to set a new password)
        if (isPasswordRecoveryUrl()) return;

        if (canEnterProtectedApp()) throw redirect({ to: '/dashboard' });
    },
});

const privacyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/privacy',
    component: () => <Wrap><Legal type="privacy" onBack={() => window.history.back()} /></Wrap>,
});

const termsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/terms',
    component: () => <Wrap><Legal type="terms" onBack={() => window.history.back()} /></Wrap>,
});

// ─── Mobile Routes ─────────────────────────────────────────────────────────────

const mobileLoginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/mobile/login',
    component: () => <Wrap><MobileLogin /></Wrap>,
    beforeLoad: () => {
        if (canEnterProtectedApp()) throw redirect({ to: '/mobile' });
    },
});

const mobileRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/mobile',
    component: function MobileDashboardWrapper() {
        const { session, userProfile, loading, requiresShiftSetup } = useAuthStore();
        if (loading || !session || userProfile?.id !== session.user.id || requiresShiftSetup) return <PageSkeleton />;
        return <Wrap><MobileDashboard userProfile={userProfile} /></Wrap>;
    },
    beforeLoad: () => {
        if (!canEnterProtectedApp()) throw redirect({ to: '/mobile/login' });
    },
});

// ─── Protected Layout Route ────────────────────────────────────────────────────

const appLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_app',
    component: AppLayout,
    beforeLoad: () => {
        if (!canEnterProtectedApp()) throw redirect({ to: '/login' });
    },
});

const smartAssistantRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/smart-assistant',
    component: () => <Wrap><SmartAssistantPage /></Wrap>,
    beforeLoad: () => {
        // AppLayout refreshes the current profile before rendering; the page repeats the dedicated gate.
        if (!getAuth().loading && !getPermissions().canAccessSmartAssistant()) throw redirect({ to: '/dashboard' });
    },
});
const smartAssistantConfigRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/smart-assistant/config',
    component: () => <Wrap><SmartAssistantConfigPage /></Wrap>,
    beforeLoad: () => {
        if (!getAuth().loading && !getPermissions().canAccessSmartAssistant('configure')) throw redirect({ to: '/dashboard' });
    },
});

// ─── Dashboard Routes (Nested) ─────────────────────────────────────────────────

/**
 * Dashboard layout route — renders the Dashboard shell (header + plant selector + <Outlet />).
 * All data-entry and analysis sub-views are nested under this.
 */
const dashboardRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/dashboard',
    component: function DashboardWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return (
            <Wrap>
                <Dashboard userProfile={userProfile} />
            </Wrap>
        );
    },
});

/** Dashboard index — MainDashboard overview. */
const dashboardIndexRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/',
    component: () => (
        <Wrap>
            <MainDashboard />
        </Wrap>
    ),
});

/** Input Data — Hourly (operator role). */
const inputHourlyRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/input/hourly',
    component: () => (
        <Wrap>
            <InputData sampleTypeFilter="hourly" />
        </Wrap>
    ),
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('input_data_hourly')) throw redirect({ to: '/dashboard' });
    },
});

/** Input Data — Daily / Composite (analyst role). */
const inputDailyRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/input/daily',
    component: () => (
        <Wrap>
            <InputData sampleTypeFilter="composite" />
        </Wrap>
    ),
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('input_data_daily')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Trends. */
const analysisTrendsRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/trends',
    component: () => <Wrap><Analysis activeTab="trends" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('trends')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Histogram. */
const analysisHistogramRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/histogram',
    component: () => <Wrap><Analysis activeTab="histogram" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('histogram')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Lab Comparison. */
const analysisLabComparisonRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/lab-comparison',
    component: () => <Wrap><Analysis activeTab="lab-comparison" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('lab_comparison')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Executive Summary. */
const analysisExecutiveSummaryRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/executive-summary',
    component: () => <Wrap><Analysis activeTab="executive-summary" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('executive_summary')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Browser Sampel. */
const analysisBrowserSampelRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/browser-sampel',
    component: () => <Wrap><SampleBrowserView /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('browser_sampel')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Abnormality. */
const analysisAbnormalityRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/abnormality',
    component: () => <Wrap><Analysis activeTab="abnormality" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('abnormality')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Coating Behavior. */
const analysisCoatingBehaviorRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/coating-behavior',
    component: () => <Wrap><Analysis activeTab="coating-behavior" /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('coating_behavior')) throw redirect({ to: '/dashboard' });
    },
});

/** PSD Data Entry — tabular Excel/CSV import for admin and manager. */
const inputPsdRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/input/psd',
    component: () => <Wrap><PsdDataEntryPage /></Wrap>,
    beforeLoad: () => {
        const role = getAuth().userProfile?.role;
        if (role !== 'admin' && role !== 'manager') throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Combined cement evaluation. */
const analysisCementEvaluationRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/cement-evaluation',
    component: () => <Wrap><CementEvaluationPage /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('cement_evaluation')) throw redirect({ to: '/dashboard' });
    },
});

/** Analysis — Standalone cement particle-size distribution report. */
const analysisPsdRoute = createRoute({
    getParentRoute: () => dashboardRoute,
    path: '/analysis/psd-analysis',
    component: () => <Wrap><PsdAnalysisPage /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('analysis')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessAnalysis('psd_analysis')) throw redirect({ to: '/dashboard' });
    },
});

// ─── Report Routes (Nested) ────────────────────────────────────────────────────

/**
 * Report layout — each sub-route renders Report with the appropriate activeTab.
 * Report.tsx self-fetches all needed data via useQueryMetadata.
 */
const reportsRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports',
    component: function ReportWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="tabular" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('tabular')) throw redirect({ to: '/dashboard' });
    },
});

const reportsMoistureRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports/moisture',
    component: function ReportMoistureWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="moisture" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('moisture')) throw redirect({ to: '/reports' });
    },
});

const reportsCementQualityRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports/cement-quality',
    component: function ReportCementWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="cementQuality" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('cement_quality')) throw redirect({ to: '/reports' });
    },
});

const reportsClinkerQafRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports/clinker-qaf',
    component: function ReportClinkerWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="qafClinker" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('clinker_qaf')) throw redirect({ to: '/reports' });
    },
});

const reportsQisiRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports/qisi',
    component: function ReportQisiWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="qisi" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('qisi')) throw redirect({ to: '/reports' });
    },
});

const reportsQafRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/reports/qaf',
    component: function ReportQafWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><Report userProfile={userProfile} activeTab="qafReport" /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('report')) throw redirect({ to: '/dashboard' });
        if (!perms.canAccessReport('qaf_report')) throw redirect({ to: '/reports' });
    },
});

// ─── Other Protected Routes ────────────────────────────────────────────────────

const configRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/config',
    component: function ConfigurationWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return (
            <Wrap>
                <Configuration
                    onBack={() => window.history.back()}
                    userProfile={userProfile ? { id: userProfile.id } : undefined}
                    onRefreshUserProfile={async () => {
                        // Handled by AppLayout auth listener
                    }}
                />
            </Wrap>
        );
    },
    beforeLoad: () => {
        const { userProfile } = getAuth();
        if (!userProfile || (userProfile.role !== 'admin' && userProfile.role !== 'manager')) {
            throw redirect({ to: '/dashboard' });
        }
    },
});

const dataQaRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/data-qa',
    component: function DataQAWrapper() {
        const userProfile = useAuthStore(s => s.userProfile);
        return <Wrap><DataQA userProfile={userProfile} /></Wrap>;
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('data_qa')) throw redirect({ to: '/dashboard' });
    },
});

const offlineEntryRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/offline-entry',
    component: () => <Wrap><OfflineData /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('offline_input')) throw redirect({ to: '/dashboard' });
    },
});

const sampelKontrolRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/sampel-kontrol',
    component: () => <Wrap><SampelKontrolPage /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('sampel_kontrol')) throw redirect({ to: '/dashboard' });
    },
});

const ncqrIncidentsRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/ncqr/incidents',
    component: () => <Wrap><NcqrIncidentPage /></Wrap>,
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('ncqr')) throw redirect({ to: '/dashboard' });
    },
});

const ncqrConfigRoute = createRoute({
    getParentRoute: () => appLayoutRoute,
    path: '/ncqr/config',
    component: function NcqrConfigWrapper() {
        return (
            <Wrap>
                <NcqrConfigPage onBack={() => window.history.back()} />
            </Wrap>
        );
    },
    beforeLoad: () => {
        const perms = getPermissions();
        if (!perms.canView('configuration')) throw redirect({ to: '/dashboard' });
    },
});

// ─── 404 Route ─────────────────────────────────────────────────────────────────

const notFoundRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '*',
    component: () => (
        <div className="h-screen flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-4">
            <div className="text-6xl font-black text-slate-200 dark:text-slate-700">404</div>
            <p className="text-lg font-semibold">Page not found</p>
            <a href="/dashboard" className="text-blue-600 dark:text-blue-400 text-sm hover:underline">
                ← Go to Dashboard
            </a>
        </div>
    ),
});

// ─── Router Tree ───────────────────────────────────────────────────────────────

const routeTree = rootRoute.addChildren([
    indexRoute,
    loginRoute,
    privacyRoute,
    termsRoute,
    mobileLoginRoute,
    mobileRoute,
    appLayoutRoute.addChildren([
        smartAssistantRoute,
        smartAssistantConfigRoute,
        // Dashboard with nested child routes
        dashboardRoute.addChildren([
            dashboardIndexRoute,
            inputHourlyRoute,
            inputDailyRoute,
            inputPsdRoute,
            analysisTrendsRoute,
            analysisHistogramRoute,
            analysisLabComparisonRoute,
            analysisExecutiveSummaryRoute,
            analysisBrowserSampelRoute,
            analysisAbnormalityRoute,
            analysisCoatingBehaviorRoute,
            analysisCementEvaluationRoute,
            analysisPsdRoute,
        ]),
        // Reports — flat routes under appLayoutRoute (each renders Report with activeTab directly)
        reportsRoute,
        reportsMoistureRoute,
        reportsCementQualityRoute,
        reportsClinkerQafRoute,
        reportsQisiRoute,
        reportsQafRoute,
        configRoute,
        dataQaRoute,
        offlineEntryRoute,
        sampelKontrolRoute,
        ncqrIncidentsRoute,
        ncqrConfigRoute,
    ]),
    notFoundRoute,
]);

export const router = createRouter({
    routeTree,
    defaultPreload: 'intent',
    scrollRestoration: true,
});

// Type augmentation for full type safety
declare module '@tanstack/react-router' {
    interface Register {
        router: typeof router;
    }
}
