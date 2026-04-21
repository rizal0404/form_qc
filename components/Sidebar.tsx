/**
 * Sidebar — Application navigation shell.
 *
 * Refactored to include framer-motion animations, NeuralOS reference UI,
 * Search bar, a User Profile section with embedded Theme toggle,
 * and a Change Password modal for authenticated users.
 *
 * Purpose : Main sidebar navigation component with user profile actions.
 * Caller  : components/layout/AppLayout.tsx
 * Deps    : stores/appStore, stores/authStore, services/permissions,
 *           config/navigationConfig, sidebar/ChangePasswordModal
 * Exports : Sidebar
 */

import React, { useMemo, useState } from 'react';
import { Menu, Sun, Moon, Monitor, Sparkles, Search, ChevronDown, ChevronUp, LogOut, KeyRound } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from '@tanstack/react-router';
import { useTheme } from './ThemeProvider';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { usePermissions } from '../services/permissions';
import { NAVIGATION_CONFIG, filterNavByPermissions } from '../config/navigationConfig';
import { SidebarNavSection } from './sidebar/SidebarNavSection';
import { ChangePasswordModal } from './sidebar/ChangePasswordModal';
import { t } from '../utils/i18n';

interface SidebarProps {
  /** Whether the mobile overlay is open */
  isOpen?: boolean;
  /** Close the mobile overlay */
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen = false,
  onClose,
}) => {
  const { theme, setTheme } = useTheme();
  const { sidebarCollapsed: isCollapsed, toggleSidebar } = useAppStore();
  const { userProfile, session, logout } = useAuthStore();
  const permissions = usePermissions(userProfile ?? null);
  const [isProfileExpanded, setIsProfileExpanded] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      const { supabase } = await import('../services/supabaseClient');
      if (supabase) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      localStorage.clear();
      logout();
      navigate({ to: '/login' });
    }
  };

  // Build the filtered navigation tree based on user's permissions
  const filteredNav = useMemo(
    () => filterNavByPermissions(NAVIGATION_CONFIG, permissions),
    [permissions],
  );

  const platformItems = filteredNav.filter((n) => n.section === 'platform');
  const reportsToolsItems = filteredNav.filter((n) => n.section === 'reports-tools');

  const SidebarContent = (
    <div className="flex flex-col h-full w-full overflow-x-hidden">
      
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className={`flex items-center h-16 px-4 shrink-0 transition-all ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
        {!isCollapsed && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="flex items-center gap-2"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Sparkles size={16} className="text-white" />
            </div>
            <span className="text-base font-bold text-white tracking-tight">CemLab QC</span>
          </motion.div>
        )}
        <button
          onClick={toggleSidebar}
          id="sidebar-toggle"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-all"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <Menu size={18} /> : <div className="p-1 bg-white/5 rounded-md"><ChevronDown className="rotate-90" size={14} strokeWidth={2.5}/></div>}
        </button>
      </div>

      {/* ── Search (Visible only when expanded) ────────────────── */}
      {!isCollapsed && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="px-3 mb-4 shrink-0">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-emerald-400 transition-colors" size={14} />
            <input 
              type="text" 
              placeholder="Search..." 
              className="w-full bg-[#131E19] text-sm text-slate-200 placeholder:text-slate-500 rounded-lg py-2 pl-9 pr-3 border border-[#1A2621] focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/50 transition-all"
            />
          </div>
        </motion.div>
      )}

      {/* ── Navigation ─────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-2 space-y-4 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-800 pb-4">
        <SidebarNavSection
          label=""
          items={platformItems}
          isCollapsed={isCollapsed}
        />
        
        <SidebarNavSection
          label="Reports & Tools"
          items={reportsToolsItems}
          isCollapsed={isCollapsed}
        />
      </div>

      {/* ── Footer: Profile & Extra Settings ───────────────────── */}
      <div className="px-2 py-3 border-t border-[#1A2621] shrink-0 mt-auto bg-[#0B1310]">
        {!isCollapsed && isProfileExpanded && (
           <motion.div 
             initial={{ opacity: 0, height: 0 }} 
             animate={{ opacity: 1, height: 'auto' }} 
             exit={{ opacity: 0, height: 0 }}
             className="mb-2 px-2 overflow-hidden"
           >
              {/* Theme Toggle */}
              <div className="flex items-center gap-1 bg-[#131E19] rounded-lg p-1 border border-[#1A2621] mb-2">
                {(['light', 'dark', 'system'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTheme(t)}
                    className={[
                      'flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-semibold transition-all',
                      theme === t
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5',
                    ].join(' ')}
                    title={t.charAt(0).toUpperCase() + t.slice(1)}
                  >
                    {t === 'light' && <Sun size={12} />}
                    {t === 'dark' && <Moon size={12} />}
                    {t === 'system' && <Monitor size={12} />}
                    <span className="capitalize">{t}</span>
                  </button>
                ))}
              </div>
              {/* Change Password Button */}
              <button
                onClick={() => setIsChangePasswordOpen(true)}
                className="w-full flex items-center gap-2 px-2 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 rounded-lg transition-colors"
                title="Change Password"
                id="sidebar-change-password-btn"
              >
                <KeyRound size={14} />
                {t('sidebar.changePassword')}
              </button>
              {/* Logout Button */}
              <button 
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-2 py-2 text-xs font-medium text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                title="Sign Out"
              >
                <LogOut size={14} />
                Sign Out
              </button>
           </motion.div>
        )}

        {isCollapsed ? (
             <div className="flex flex-col gap-2 items-center">
                <button
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  className="w-full flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all border border-transparent"
                  title="Toggle theme"
                >
                  {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                </button>
                <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold text-xs shadow-md mx-auto relative cursor-pointer" onClick={handleLogout} title="Sign Out">
                   {userProfile?.full_name?.charAt(0).toUpperCase() || (session?.user?.email ? session.user.email.charAt(0).toUpperCase() : 'U')}
                   <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-[#0B1310] rounded-full"></div>
                </div>
             </div>
        ) : (
          <button 
             onClick={() => setIsProfileExpanded(!isProfileExpanded)}
             className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 transition-all text-left"
          >
             <div className="relative">
                <img 
                   src={`https://api.dicebear.com/7.x/notionists/svg?seed=${session?.user?.email || 'user'}`} 
                   alt="Avatar" 
                   className="w-9 h-9 rounded-full bg-slate-800"
                />
                <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-[#0B1310] rounded-full"></div>
             </div>
             <div className="flex-1 truncate">
                 <p className="text-sm font-semibold text-white truncate">{userProfile?.full_name || 'User'}</p>
                 <p className="text-xs text-slate-400 truncate">{session?.user?.email || 'No email'}</p>
             </div>
             <div className="text-slate-500 shrink-0">
                {isProfileExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
             </div>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <motion.aside 
         initial={false}
         animate={{ width: isCollapsed ? 72 : 260 }}
         transition={{ duration: 0.3, ease: 'easeInOut' }}
         className="hidden md:flex flex-shrink-0 h-full overflow-hidden border-r border-[#1A2621] bg-[#0B1310]"
      >
         <div className="w-full h-full shrink-0"> 
           {SidebarContent}
         </div>
      </motion.aside>

      {/* Mobile overlay */}
      <AnimatePresence>
        {isOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
              onClick={onClose}
            />
            {/* Drawer */}
            <motion.aside 
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              className="relative flex-shrink-0 h-full w-[260px] shadow-2xl border-r border-[#1A2621] bg-[#0B1310]"
            >
              <div className="w-full h-full shrink-0">
                {SidebarContent}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </>
  );
};