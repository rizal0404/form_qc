
import React, { useState, useEffect } from 'react';
import { LayoutGrid, Table as TableIcon, Settings, LogOut, Activity, Database, Server, ChevronDown, ChevronRight, Droplets, Package, FileSpreadsheet } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { UserProfile } from '../types';

interface SidebarProps {
  currentHash?: string;
  onNavigate: (hash: string) => void;
  children?: React.ReactNode;
  userProfile?: UserProfile | null;
  isOpen?: boolean;
  onClose?: () => void;
}

const SidebarItem = ({ icon: Icon, label, active, onClick, isSubItem = false }: any) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 group
      ${active
        ? 'bg-blue-600 shadow-lg shadow-blue-900/30 text-white'
        : 'text-slate-300 hover:bg-white/5 hover:text-white'
      } ${isSubItem ? 'px-3 py-1.5' : ''}`}
  >
    {Icon && <Icon size={isSubItem ? 16 : 18} className={`transition-transform duration-300 ${active ? 'scale-110 text-white' : 'group-hover:scale-110 text-slate-400 group-hover:text-blue-300'}`} />}
    {isSubItem && !Icon && <div className={`w-1.5 h-1.5 rounded-full mr-1 transition-colors ${active ? 'bg-white' : 'bg-slate-500 group-hover:bg-blue-400'}`} />}
    <span className={`font-medium ${isSubItem ? 'text-xs' : 'text-sm'} tracking-wide`}>{label}</span>
  </button>
);

const StatusIcon = ({ label, isOnline, icon: Icon, color }: { label: string, isOnline: boolean, icon: any, color: string }) => (
  <div className="group relative">
    <div className={`p-2 rounded-lg bg-white/5 border border-white/10 ${color} opacity-70 group-hover:opacity-100 transition-all cursor-help relative hover:bg-white/10`}>
      <Icon size={14} />
      <div className={`absolute -top-1 -right-1 w-2 h-2 rounded-full border-2 border-[#0B1120] ${isOnline ? 'bg-emerald-500' : 'bg-red-500'}`} />
    </div>

    {/* Tooltip */}
    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-slate-800 text-[10px] font-bold text-slate-200 rounded shadow-xl whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity border border-slate-600 z-50">
      {label}: {isOnline ? 'Online' : 'Offline'}
    </div>
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({ currentHash = '', onNavigate, children, userProfile, isOpen = false, onClose }) => {
  const [supabaseStatus, setSupabaseStatus] = useState(true);
  const [neonStatus, setNeonStatus] = useState(true);

  useEffect(() => {
    const checkConnection = async () => {
      const { error } = await supabase.from('plants').select('id').limit(1);
      setSupabaseStatus(!error);
      setNeonStatus(!error);
    };
    checkConnection();
    const interval = setInterval(checkConnection, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-sm transition-opacity"
          onClick={onClose}
        />
      )}

      <aside className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-[#0F172A] border-r border-white/5 font-sans shadow-2xl
        flex flex-col h-full transform transition-transform duration-300 ease-in-out
        md:relative md:translate-x-0
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        {/* Header / Logo */}
        <div className="px-6 pt-8 pb-6 bg-gradient-to-b from-blue-900/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-[0_0_20px_rgba(37,99,235,0.4)] transition-transform hover:scale-105 border border-blue-400/30">
              <Activity size={22} className="text-white" />
            </div>
            <div className="flex flex-col">
              <h1 className="text-xl font-bold text-white tracking-tight -mb-1">
                CemLab <span className="text-blue-400 font-light">QC</span>
              </h1>
              <span className="text-[10px] text-slate-400 font-medium tracking-wide">v2.1 Analytics</span>
            </div>
          </div>
        </div>

        {/* User / Role Section */}
        {userProfile && (
          <div className="mx-4 mb-4 px-3 py-2 bg-white/5 rounded-xl border border-white/10 flex items-center justify-between group hover:bg-white/10 transition-colors">
            <div className="flex flex-col">
              <span className="text-[8px] uppercase text-slate-400 font-extrabold tracking-[0.1em] mb-0.5">Role</span>
              <span className={`text-xs font-black tracking-wide ${userProfile.role === 'admin' ? 'text-purple-300' : userProfile.role === 'operator' ? 'text-emerald-300' : 'text-amber-300'}`}>
                {userProfile.role.toUpperCase()}
              </span>
            </div>
            <button
              onClick={async () => {
                try {
                  const { error } = await supabase.auth.signOut();
                  if (error) console.warn("Logout warning:", error.message);
                } catch (err) {
                  console.error("Logout failed:", err);
                } finally {
                  // FORCE CLEANUP: Ensure local storage is cleared even if server returns 403/401
                  localStorage.clear(); // Clear all app state to be safe
                  // Or specifically: localStorage.removeItem('cemlab-auth');

                  // Force reload to clear memory state and reset to login
                  window.location.href = '/';
                }
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-all"
              title="Sign Out"
            >
              <LogOut size={14} />
            </button>
          </div>
        )}

        {/* Navigation - Hidden for guests since they can only access Report */}
        {userProfile?.role !== 'guest' && (
          <>
            <div className="px-6 mb-2 mt-2 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Input Data</div>

            <nav className="flex-1 px-3 space-y-1 overflow-y-auto scrollbar-hide">
              {children}
            </nav>
          </>
        )}

        {/* Spacer for guests to push footer to bottom */}
        {userProfile?.role === 'guest' && (
          <div className="flex-1" />
        )}

        {/* Footer / Status */}
        <div className="mt-auto border-t border-white/10 pt-4 pb-4 bg-[#0B1120]/50">
          <div className="flex items-center gap-2 px-6 mb-4">
            <StatusIcon
              label="Hot Storage"
              isOnline={supabaseStatus}
              icon={Database}
              color="text-emerald-400"
            />
            <StatusIcon
              label="Cold Archive"
              isOnline={neonStatus}
              icon={Server}
              color="text-blue-400"
            />
          </div>

          <div className="px-4 pb-2 mb-2">
            {/* Report Menu with Subitems */}
            <div className="mb-1">
              <button
                onClick={() => {
                  if (currentHash.startsWith('#report')) {
                    // toggle if already active
                    // We need a local state for expansion if we want to toggle independent of nav, 
                    // but typically sidebar acts as nav. Let's make it simple: 
                    // If clicking main "Report", default to tabular.
                    onNavigate('#report/tabular');
                  } else {
                    onNavigate('#report/tabular');
                  }
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 group
                  ${currentHash.startsWith('#report')
                    ? 'bg-blue-600 shadow-lg shadow-blue-900/30 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
              >
                <TableIcon size={18} className={`transition-transform duration-300 ${currentHash.startsWith('#report') ? 'scale-110 text-white' : 'group-hover:scale-110 text-slate-400 group-hover:text-blue-300'}`} />
                <span className="font-medium text-sm tracking-wide flex-1 text-left">Report</span>
                <ChevronDown size={14} className={`transition-transform duration-300 ${currentHash.startsWith('#report') ? 'rotate-180 text-white' : 'text-slate-500'}`} />
              </button>

              {/* Submenu */}
              <div className={`overflow-hidden transition-all duration-300 ease-in-out ${currentHash.startsWith('#report') ? 'max-h-80 opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
                <div className="flex flex-col gap-0.5 ml-4 pl-4 border-l border-white/10">
                  <SidebarItem
                    label="Tabular Report"
                    active={currentHash === '#report' || currentHash === '#report/tabular'}
                    onClick={() => onNavigate('#report/tabular')}
                    isSubItem={true}
                  />
                  <SidebarItem
                    label="Mutu Semen"
                    active={currentHash === '#report/cement-quality'}
                    onClick={() => onNavigate('#report/cement-quality')}
                    isSubItem={true}
                  />
                  <SidebarItem
                    label="Moisture Report"
                    active={currentHash === '#report/moisture'}
                    onClick={() => onNavigate('#report/moisture')}
                    isSubItem={true}
                  />
                  <SidebarItem
                    label="QAF Clinker"
                    active={currentHash === '#report/clinker-qaf'}
                    onClick={() => onNavigate('#report/clinker-qaf')}
                    isSubItem={true}
                  />
                  <SidebarItem
                    label="QISI Dashboard"
                    active={currentHash === '#report/QISI'}
                    onClick={() => onNavigate('#report/QISI')}
                    isSubItem={true}
                  />
                  <SidebarItem
                    label="Histogram"
                    active={currentHash === '#report/histogram'}
                    onClick={() => onNavigate('#report/histogram')}
                    isSubItem={true}
                  />
                </div>
              </div>
            </div>

            {userProfile?.role === 'admin' && (
              <SidebarItem
                icon={Settings}
                label="Configuration"
                active={currentHash === '#config'}
                onClick={() => onNavigate('#config')}
              />
            )}

            {/* Data QA - Admin and Operator only */}
            {(userProfile?.role === 'admin' || userProfile?.role === 'operator') && (
              <SidebarItem
                icon={Database}
                label="Data QA"
                active={currentHash === '#data-qa'}
                onClick={() => onNavigate('#data-qa')}
              />
            )}

            {/* Offline Input - Available to everyone */}
            {userProfile?.role !== 'guest' && (
              <SidebarItem
                icon={FileSpreadsheet}
                label="Offline Input"
                active={currentHash === '#offline-entry'}
                onClick={() => onNavigate('#offline-entry')}
              />
            )}
          </div>

          <div className="px-6 flex justify-between items-center text-[10px] font-bold text-slate-500 uppercase tracking-widest">
            <div className="flex gap-4">
              <a href="/privacy.html" className="hover:text-slate-300 transition-colors">Privacy</a>
              <a href="/terms.html" className="hover:text-slate-300 transition-colors">Terms</a>
            </div>
            <span className="opacity-50">V2.1</span>
          </div>
        </div>
      </aside>
    </>
  );
};