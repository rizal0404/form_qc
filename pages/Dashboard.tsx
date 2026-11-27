import React, { useEffect, useMemo, useRef } from 'react';
import { Link, Outlet, useMatches } from '@tanstack/react-router';
import { User, Briefcase } from 'lucide-react';
import { t } from '../utils/i18n';
import { UserProfile } from '../types';
import { useAppStore } from '../stores/appStore';
import { useQueryPlants } from '../hooks';
import { Breadcrumb } from '../components/layout/Breadcrumb';
import { NAVIGATION_CONFIG, filterNavByPermissions } from '../config/navigationConfig';
import { usePermissions } from '../services/permissions';
import '../components/dashboard/Analysis.css';

const analysisNavigation = NAVIGATION_CONFIG.find(item => item.id === 'analysis');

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
  const matches = useMatches();
  const path = matches[matches.length - 1]?.pathname.replace(/\/$/, '') ?? '';
  const analysisItem = analysisNavigation?.children?.find(item => item.path === path);
  const permissions = usePermissions(userProfile);
  const analysisLinks = useMemo(() => analysisNavigation
    ? filterNavByPermissions([analysisNavigation], permissions)[0]?.children ?? []
    : [], [permissions]);
  const analysisNavRef = useRef<HTMLElement>(null);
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

  useEffect(() => {
    const nav = analysisNavRef.current;
    const activeLink = nav?.querySelector('[aria-current="page"]');
    if (!nav || !activeLink || nav.scrollWidth <= nav.clientWidth) return;

    const navBounds = nav.getBoundingClientRect();
    const linkBounds = activeLink.getBoundingClientRect();
    if (linkBounds.left < navBounds.left) nav.scrollLeft += linkBounds.left - navBounds.left - 4;
    else if (linkBounds.right > navBounds.right) nav.scrollLeft += linkBounds.right - navBounds.right + 4;
  }, [analysisItem, analysisLinks]);

  // Build breadcrumb from current route matches
  const breadcrumbItems = useMemo(() => {
    const items: { label: string; href?: string }[] = [{ label: 'Dashboard', href: '/dashboard' }];

    if (path.includes('/input/hourly')) items.push({ label: 'Data Entry' }, { label: 'Hourly' });
    else if (path.includes('/input/daily')) items.push({ label: 'Data Entry' }, { label: 'Daily' });
    else if (path.includes('/input/psd')) items.push({ label: 'Data Entry' }, { label: 'PSD' });

    if (analysisItem) items.push({ label: 'Analysis' }, { label: analysisItem.label });
    return items;
  }, [analysisItem, path]);

  const [activeSession] = React.useState(() => ({
    operator: localStorage.getItem('cemlab_operator') || (userProfile?.role === 'operator' ? userProfile.full_name : ''),
    shift: localStorage.getItem('cemlab_shift') || '',
  }));

  return (
    <main className="qc-dashboard-shell flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      <header className="qc-dashboard-header px-4 md:px-6 py-3 shrink-0" data-qc-theme="refero">
        <Breadcrumb items={breadcrumbItems} variant="refero" />
        <div className="qc-dashboard-context">
          {matches.some(match => match.pathname.includes('/input/')) && (
            <label>
              {t('dashboard.plants')}
              <select value={selectedPlantId ?? ''} onChange={event => setSelectedPlantId(event.target.value)}
                disabled={!plants.length}>
                {plants.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}
                {!plants.length && <option value="">Plant belum tersedia</option>}
              </select>
            </label>
          )}
          <div className="qc-session-context ml-auto">
            <span><User size={15} aria-hidden="true" />{activeSession.operator || t('dashboard.noOperator')}</span>
            <span><Briefcase size={15} aria-hidden="true" />{activeSession.shift || t('dashboard.noShift')}</span>
          </div>
        </div>
      </header>

      {/* Child Route Content */}
      <div
        className={analysisItem ? "qc-analytics relative z-10 flex-1 min-h-0 min-w-0 overflow-y-auto" : "flex-1 overflow-y-auto px-6 pb-6 relative z-10 scroll-smooth page-transition"}
        data-qc-theme={analysisItem ? "refero" : undefined}
      >
        {analysisItem && analysisLinks.length > 1 && (
          <nav ref={analysisNavRef} className="qc-analytics-nav" aria-label="Halaman Analysis">
            {analysisLinks.map(({ id, path: linkPath, icon: Icon, label }) => (
              <Link key={id} to={linkPath} activeOptions={{ exact: true, includeSearch: false }} className="qc-analytics-link">
                <Icon size={15} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
        )}
        <Outlet />
      </div>
    </main>
  );
};
