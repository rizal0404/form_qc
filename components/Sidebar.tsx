import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Factory, Sun, Moon, Monitor, Search, ChevronDown, LogOut, KeyRound, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useTheme } from './ThemeProvider';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { usePermissions } from '../services/permissions';
import { NAVIGATION_CONFIG, filterNavByPermissions } from '../config/navigationConfig';
import { SidebarNavSection } from './sidebar/SidebarNavSection';
import { ChangePasswordModal } from './sidebar/ChangePasswordModal';
import { t } from '../utils/i18n';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

const themes = [
  { value: 'light', label: 'Terang', Icon: Sun },
  { value: 'dark', label: 'Gelap', Icon: Moon },
  { value: 'system', label: 'Sistem', Icon: Monitor },
] as const;

export function Sidebar({ isOpen = false, onClose }: SidebarProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { sidebarCollapsed, toggleSidebar } = useAppStore();
  const { userProfile, session, logout } = useAuthStore();
  const permissions = usePermissions(userProfile ?? null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [query, setQuery] = useState('');
  const drawer = useRef<HTMLDialogElement>(null);
  const previousTrigger = useRef<HTMLElement | null>(null);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: state => state.location.pathname });
  const lastPath = useRef(pathname);

  useEffect(() => {
    const dialog = drawer.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (lastPath.current !== pathname && isOpen) onClose?.();
    lastPath.current = pathname;
  }, [pathname, isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeOnDesktop = () => { if (desktop.matches) onClose?.(); };
    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [isOpen, onClose]);

  const handleLogout = async () => {
    try {
      const { api } = await import('../services/apiProvider');
      api.auth.clearProfileCache();
      await api.auth.signOut();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      localStorage.clear();
      logout();
      navigate({ to: '/login' });
    }
  };

  const permitted = useMemo(() => filterNavByPermissions(NAVIGATION_CONFIG, permissions).filter(
    item => !item.children || item.children.length > 0 || item.dynamicChildren,
  ), [permissions]);
  const term = query.trim().toLocaleLowerCase('id');
  const filtered = permitted.flatMap(item => {
    if (!term || item.label.toLocaleLowerCase('id').includes(term)) return [item];
    const children = item.children?.filter(child => child.label.toLocaleLowerCase('id').includes(term));
    return children?.length ? [{ ...item, children }] : [];
  });
  const name = userProfile?.full_name || 'Pengguna';
  const email = session?.user?.email;
  const initial = (userProfile?.full_name || email || 'U').charAt(0).toUpperCase();

  const content = (collapsed: boolean, mobile: boolean) => {
    const items = collapsed ? permitted : filtered;
    const toggleLabel = collapsed ? 'Lebarkan navigasi' : 'Ringkas navigasi';
    const sections = [
      { key: 'platform', label: '' },
      { key: 'reports-tools', label: 'Laporan dan alat' },
    ];

    return (
      <div className="qc-nav-content" data-collapsed={collapsed}>
        <div className="qc-nav-brand">
          {!collapsed && <div><Factory size={19} aria-hidden="true" /><span>CemLab QC</span></div>}
          {mobile ? (
            <button type="button" className="qc-nav-icon" aria-label="Tutup navigasi" onClick={onClose} autoFocus><X size={19} /></button>
          ) : (
            <button type="button" id="sidebar-toggle" className="qc-nav-icon" aria-label={toggleLabel}
              title={toggleLabel} aria-expanded={!collapsed} onClick={toggleSidebar}>
              {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
          )}
        </div>

        {!collapsed && (
          <label className="qc-nav-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="Cari menu" placeholder="Cari menu" />
          </label>
        )}

        <nav className="qc-nav-links" aria-label="Navigasi utama">
          {!items.length && <p className="qc-nav-empty" role="status">Menu tidak ditemukan.</p>}
          {sections.map(section => (
            <SidebarNavSection key={section.key} label={section.label}
              items={items.filter(item => item.section === section.key)} isCollapsed={collapsed}
              forceExpand={!collapsed && Boolean(term)} onExpandSidebar={toggleSidebar} onNavigate={mobile ? onClose : undefined} />
          ))}
        </nav>

        <div className="qc-nav-footer">
          {collapsed ? (
            <>
              <button type="button" className="qc-nav-icon" aria-label="Ganti tema" title="Ganti tema"
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
                {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <button type="button" className="qc-nav-icon" onClick={handleLogout} aria-label="Keluar" title="Keluar"><LogOut size={17} /></button>
            </>
          ) : (
            <>
              <button type="button" className="qc-nav-profile" aria-expanded={profileOpen}
                onClick={() => setProfileOpen(value => !value)}>
                <span className="qc-nav-avatar" aria-hidden="true">{initial}</span>
                <span><strong>{name}</strong>{email && <small>{email}</small>}</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              {profileOpen && (
                <div className="qc-nav-account">
                  <div className="qc-nav-themes" role="group" aria-label="Tema">
                    {themes.map(({ value, label, Icon }) => (
                      <button key={value} type="button" aria-pressed={theme === value} onClick={() => setTheme(value)}>
                        <Icon size={14} aria-hidden="true" />{label}
                      </button>
                    ))}
                  </div>
                  <button type="button" id="sidebar-change-password-btn" className="qc-nav-action" onClick={event => {
                    previousTrigger.current = mobile ? null : event.currentTarget;
                    if (mobile) onClose?.();
                    setPasswordOpen(true);
                  }}>
                    <KeyRound size={16} aria-hidden="true" />{t('sidebar.changePassword')}
                  </button>
                  <button type="button" className="qc-nav-action qc-nav-exit" onClick={handleLogout}>
                    <LogOut size={16} aria-hidden="true" />Keluar
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="qc-nav-desktop hidden md:flex" data-qc-theme="refero" data-collapsed={sidebarCollapsed}>
        {!isOpen && content(sidebarCollapsed, false)}
      </aside>
      <dialog ref={drawer} id="qc-mobile-navigation" className="qc-nav-drawer" data-qc-theme="refero"
        aria-label="Navigasi CemLab QC" onClose={onClose}
        onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}>
        {isOpen && content(false, true)}
      </dialog>
      <ChangePasswordModal isOpen={passwordOpen} onClose={() => {
        setPasswordOpen(false);
        requestAnimationFrame(() => (previousTrigger.current ?? document.getElementById('qc-mobile-menu'))?.focus());
      }} />
    </>
  );
}
