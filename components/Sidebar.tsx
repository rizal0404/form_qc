


import React, { useState, useEffect } from 'react';
import { LayoutGrid, Table as TableIcon, Settings, LogOut, Activity, Database, Server } from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { UserProfile } from '../types';

interface SidebarProps {
  currentHash?: string;
  onNavigate: (hash: string) => void;
  children?: React.ReactNode;
  userProfile?: UserProfile | null;
}

const SidebarItem = ({ icon: Icon, label, active, onClick }: any) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 group
      ${active
        ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20'
        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
      }`}
  >
    <Icon size={20} className={`transition-transform duration-300 ${active ? 'scale-110' : 'group-hover:scale-110'}`} />
    <span className="font-medium text-sm tracking-wide">{label}</span>
    {active && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
  </button>
);

const StatusIndicator = ({ label, isOnline, icon: Icon, color }: { label: string, isOnline: boolean, icon: any, color: string }) => (
  <div className="flex items-center gap-3 px-4 py-2 opacity-80 hover:opacity-100 transition-opacity">
    <div className={`p-1.5 rounded-lg bg-slate-800 ${color}`}>
      <Icon size={14} />
    </div>
    <div className="flex flex-col">
      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{label}</span>
      <span className={`text-xs font-semibold ${isOnline ? 'text-emerald-400' : 'text-red-400'}`}>
        {isOnline ? 'Connected' : 'Offline'}
      </span>
    </div>
    <div className={`ml-auto w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-red-500'}`} />
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({ currentHash = '', onNavigate, children, userProfile }) => {
  const [supabaseStatus, setSupabaseStatus] = useState(true);

  // Neon Status is inferred via proxy/logic, or assumed online if App is working, 
  // since direct ping isn't possible from browser safely. 
  // In a real app, this could check a health endpoint on the Edge Function.
  const [neonStatus, setNeonStatus] = useState(true);

  useEffect(() => {
    // Simple connectivity check
    const checkConnection = async () => {
      const { error } = await supabase.from('plants').select('id').limit(1);
      setSupabaseStatus(!error);
      // For Neon, we assume if Supabase Edge Functions are reachable (which use Supabase), it's likely okay.
      // Or we default to true for visual purposes in this demo.
      setNeonStatus(!error);
    };
    checkConnection();
    const interval = setInterval(checkConnection, 30000); // Check every 30s
    return () => clearInterval(interval);
  }, []);

  return (
    <aside className="hidden md:flex flex-col w-72 bg-[#0F172A] gap-2 shadow-2xl z-20 h-screen">
      <div className="px-6 py-6 mb-2">
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/30">
            <Activity size={18} className="text-white" />
          </div>
          CemLab<span className="text-blue-400 font-light">QC</span>
        </h1>
        <p className="text-xs text-slate-500 mt-2 ml-10">v2.1 Analytics</p>
        {userProfile && (
          <div className="mt-4 px-3 py-2 bg-slate-800/50 rounded-lg border border-slate-700/50 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-[10px] uppercase text-slate-500 font-bold">Role</span>
              <span className={`text-xs font-bold ${userProfile.role === 'admin' ? 'text-purple-400' : userProfile.role === 'operator' ? 'text-emerald-400' : 'text-amber-400'}`}>
                {userProfile.role.toUpperCase()}
              </span>
            </div>
          </div>
        )}
      </div>

      <nav className="flex-1 px-4 space-y-1 overflow-y-auto scrollbar-hide">
        <SidebarItem
          icon={LayoutGrid}
          label="Dashboard"
          active={currentHash === '' || currentHash === '#'}
          onClick={() => onNavigate('')}
        />
        <SidebarItem
          icon={TableIcon}
          label="Reports"
          active={currentHash === '#report'}
          onClick={() => onNavigate('#report')}
        />

        {children}

      </nav>

      {/* System & Status Footer */}
      <div className="mt-auto bg-[#0B1120] border-t border-slate-800 pb-4">
        <div className="px-6 py-4">
          {userProfile?.role === 'admin' && (
            <SidebarItem
              icon={Settings}
              label="Configuration"
              active={currentHash === '#config'}
              onClick={() => onNavigate('#config')}
            />
          )}
          <SidebarItem icon={LogOut} label="Sign Out" onClick={() => supabase.auth.signOut()} />
        </div>

        <div className="mx-4 my-2 h-px bg-slate-800/50" />

        <div className="flex flex-col gap-1 pb-2">
          <StatusIndicator
            label="Hot Storage"
            isOnline={supabaseStatus}
            icon={Database}
            color="text-emerald-400"
          />
          <StatusIndicator
            label="Cold Archive"
            isOnline={neonStatus}
            icon={Server}
            color="text-blue-400"
          />
        </div>

        <div className="mt-2 px-6 flex justify-between text-[10px] font-bold text-slate-600 uppercase tracking-widest">
          <button onClick={() => onNavigate('#privacy')} className="hover:text-slate-400 transition-colors">Privacy</button>
          <button onClick={() => onNavigate('#terms')} className="hover:text-slate-400 transition-colors">Terms</button>
          <span>v2.1</span>
        </div>
      </div>
    </aside>
  );
};