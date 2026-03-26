import React, { useMemo } from 'react';
import { Outlet, useNavigate, useMatches } from '@tanstack/react-router';
import { Factory, ChevronRight, User, Briefcase, LogOut } from 'lucide-react';
import { t } from '../utils/i18n';
import { UserProfile } from '../types';
import { useAppStore } from '../stores/appStore';
import { useQueryPlants } from '../hooks';
import { useAuthStore } from '../stores/authStore';
import { Breadcrumb } from '../components/layout/Breadcrumb';

interface DashboardProps {
  userProfile: UserProfile | null;
}

/**
 * Dashboard — Layout Shell
 *
 * Renders the common header (plant selector, session info, role badge)
 * and an <Outlet /> where child routes (input/hourly, analysis/trends, etc.) are mounted.
 *
 * All per-view data fetching is done inside the child route components via custom hooks.
 */
export const Dashboard: React.FC<DashboardProps> = ({ userProfile }) => {
  const navigate = useNavigate();
  const matches = useMatches();
  const { selectedPlantId, setSelectedPlantId } = useAppStore();
  const { data: allPlants = [] } = useQueryPlants();

  // Filter plants by user's access rules
  const plants = useMemo(() => {
    if (!userProfile || userProfile.role === 'admin') return allPlants;
    const access = userProfile.access_rules || {};
    // @ts-ignore legacy compat
    const explicitRules = access.allowed_plants || access.plants || [];
    if (explicitRules.includes('*')) return allPlants;
    return allPlants.filter((p: any) => explicitRules.includes(p.id));
  }, [allPlants, userProfile]);

  // Auto-select first plant when the plants list changes.
  // ⚠️  Do NOT add selectedPlantId or setSelectedPlantId to the dep array —
  //     that would cause an infinite loop (set → re-render → effect fires → set…).
  //     We only want to react when the `plants` array itself changes.
  React.useEffect(() => {
    // Read current value from store directly to avoid stale closure issues
    const currentId = useAppStore.getState().selectedPlantId;

    if (plants.length > 0) {
      const isCurrentValid = plants.some((p: any) => p.id === currentId);
      if (!currentId || !isCurrentValid) {
        setSelectedPlantId(plants[0].id);
      }
    } else if (currentId !== null) {
      // Only clear if it isn't already null (prevents unnecessary re-render)
      setSelectedPlantId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plants]);

  // Build breadcrumb from current route matches
  const breadcrumbItems = useMemo(() => {
    const items: { label: string; href?: string }[] = [{ label: 'Dashboard', href: '/dashboard' }];
    const path = matches[matches.length - 1]?.pathname ?? '';

    if (path.includes('/input/hourly')) items.push({ label: 'Data Entry' }, { label: 'Hourly' });
    else if (path.includes('/input/daily')) items.push({ label: 'Data Entry' }, { label: 'Daily' });
    else if (path.includes('/analysis/trends')) items.push({ label: 'Analysis' }, { label: 'Trends' });
    else if (path.includes('/analysis/histogram')) items.push({ label: 'Analysis' }, { label: 'Histogram' });
    else if (path.includes('/analysis/lab-comparison')) items.push({ label: 'Analysis' }, { label: 'Lab Comparison' });
    else if (path.includes('/analysis/executive-summary')) items.push({ label: 'Analysis' }, { label: 'Executive Summary' });
    else if (path.includes('/analysis/browser-sampel')) items.push({ label: 'Analysis' }, { label: 'Browser Sampel' });
    else if (path.includes('/analysis/abnormality')) items.push({ label: 'Analysis' }, { label: 'Abnormalitas' });

    return items;
  }, [matches]);

  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [activeSession] = React.useState(() => ({
    operator: localStorage.getItem('cemlab_operator') || (userProfile?.role === 'operator' ? userProfile.full_name : ''),
    shift: localStorage.getItem('cemlab_shift') || '',
  }));

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative">
      <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent dark:from-blue-900/10 dark:to-transparent pointer-events-none" />

      {/* Header Area */}
      <header className="px-6 pt-4 pb-2 flex flex-col gap-2 relative z-10 shrink-0">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="md:hidden w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 transition-colors shadow-lg shadow-slate-900/20"
            >
              <Factory size={20} />
            </button>

            {/* Plant Selector */}
            {matches.some(m => m.pathname.includes('/input/')) && (
              <div>
                <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
                  <span>{t('dashboard.plants')}</span>
                  <ChevronRight size={14} />
                  <select
                    value={selectedPlantId ?? ''}
                    onChange={(e) => setSelectedPlantId(e.target.value)}
                    className="text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-md outline-none cursor-pointer font-bold transition-colors"
                  >
                    {plants.map((p: any) => (
                      <option key={p.id} value={p.id} className="dark:bg-slate-800 dark:text-slate-200">
                        {p.name}
                      </option>
                    ))}
                    {plants.length === 0 && (
                      <option value="" className="dark:bg-slate-800 dark:text-slate-200">
                        No Plants
                      </option>
                    )}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Session Info */}
            <div className="hidden sm:flex bg-white dark:bg-slate-800 rounded-xl p-1 shadow-sm border border-slate-200 dark:border-slate-700 mr-2 items-center px-3 gap-3 transition-colors">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 pr-3">
                <User size={16} className={activeSession.operator ? 'text-emerald-500' : 'text-slate-400'} />
                {activeSession.operator || <span className="italic text-slate-400">{t('dashboard.noOperator')}</span>}
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400">
                <Briefcase size={16} className={activeSession.shift ? 'text-blue-500' : 'text-slate-400'} />
                {activeSession.shift || <span className="italic text-slate-400">{t('dashboard.noShift')}</span>}
              </div>
            </div>

            {/* Role Badge & Logout */}
            {userProfile && (
              <div className="flex items-center gap-2 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 px-3 py-1.5 transition-colors">
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${userProfile.role === 'admin'
                  ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400'
                  : userProfile.role === 'operator'
                    ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                  }`}>
                  {userProfile.role.toUpperCase()}
                </span>
                <button
                  onClick={async () => {
                    try {
                      const { supabase } = await import('../services/supabaseClient');
                      if (supabase) {
                        const { error } = await supabase.auth.signOut();
                        if (error) console.warn('Logout warning:', error.message);
                      }
                    } catch (err) {
                      console.error('Logout failed:', err);
                    } finally {
                      localStorage.clear();
                      window.location.href = '/';
                    }
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                  title="Sign Out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
        <Breadcrumb items={breadcrumbItems} />
      </header>

      {/* Child Route Content */}
      <div className="flex-1 overflow-y-auto px-6 pb-6 relative z-10 scroll-smooth page-transition">
        <Outlet />
      </div>
    </main>
  );
};
