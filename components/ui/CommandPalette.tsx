import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search, Monitor, Moon, Sun, LayoutDashboard, FileText, Settings, LogOut, Database, Map } from 'lucide-react';
import { useTheme } from '../ThemeProvider';
import { useAuthStore } from '../../stores/authStore';

export function CommandPalette() {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    const logout = useAuthStore(s => s.logout);

    const toggleTheme = () => {
        setTheme(theme === 'dark' ? 'light' : 'dark');
    };

    const handleLogout = async () => {
        try {
            const { supabase } = await import('../../services/supabaseClient');
            if (supabase) await supabase.auth.signOut();
        } catch (e) {
            console.error(e);
        } finally {
            localStorage.clear();
            logout();
            window.location.href = '/';
        }
    };

    const commands = [
        { id: 'dash', name: 'Dashboard', icon: <LayoutDashboard size={18} />, action: () => { window.location.hash = ''; navigate({ to: '/dashboard' }); } },
        { id: 'input-hourly', name: 'Input Data Hourly', icon: <Database size={18} />, action: () => { window.location.hash = '#input-hourly'; navigate({ to: '/dashboard' }); } },
        { id: 'input-daily', name: 'Input Data Daily', icon: <Database size={18} />, action: () => { window.location.hash = '#input-daily'; navigate({ to: '/dashboard' }); } },
        { id: 'reports', name: 'Reports', icon: <FileText size={18} />, action: () => { window.location.hash = ''; navigate({ to: '/reports' }); } },
        { id: 'config', name: 'Configuration', icon: <Settings size={18} />, action: () => { window.location.hash = ''; navigate({ to: '/config' }); } },
        { id: 'data-qa', name: 'Data QA', icon: <Map size={18} />, action: () => { window.location.hash = ''; navigate({ to: '/data-qa' }); } },
        { id: 'theme-toggle', name: `Toggle Theme (${theme})`, icon: theme === 'dark' ? <Sun size={18} /> : theme === 'light' ? <Moon size={18} /> : <Monitor size={18} />, action: toggleTheme },
        { id: 'logout', name: 'Sign Out', icon: <LogOut size={18} />, action: handleLogout },
    ];

    const filtered = commands.filter(c => c.name.toLowerCase().includes(query.toLowerCase()));

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                setIsOpen(prev => !prev);
                setQuery('');
                setSelectedIndex(0);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        if (isOpen) {
            inputRef.current?.focus();
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
    }, [isOpen]);

    useEffect(() => {
        setSelectedIndex(0);
    }, [query]);

    useEffect(() => {
        if (listRef.current && listRef.current.children[selectedIndex]) {
            const el = listRef.current.children[selectedIndex] as HTMLElement;
            el.scrollIntoView({ block: 'nearest' });
        }
    }, [selectedIndex]);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            setIsOpen(false);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(prev => (prev + 1) % filtered.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(prev => (prev - 1 + filtered.length) % filtered.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (filtered[selectedIndex]) {
                filtered[selectedIndex].action();
                setIsOpen(false);
            }
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh]">
            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setIsOpen(false)} />
            <div className="relative w-full max-w-xl bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden page-transition">
                <div className="flex items-center px-4 border-b border-slate-200 dark:border-slate-700">
                    <Search className="text-slate-400" size={20} />
                    <input
                        ref={inputRef}
                        type="text"
                        className="w-full bg-transparent border-0 px-4 py-4 text-slate-800 dark:text-slate-200 outline-none placeholder:text-slate-400"
                        placeholder="Type a command or search... (Ctrl+K)"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        onKeyDown={handleKeyDown}
                    />
                    <div className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded border border-slate-200 dark:border-slate-600">
                        ESC
                    </div>
                </div>

                <div className="max-h-[60vh] overflow-y-auto scrollbar-hide p-2">
                    {filtered.length === 0 ? (
                        <div className="py-8 text-center text-slate-500 dark:text-slate-400">
                            No results found.
                        </div>
                    ) : (
                        <ul ref={listRef}>
                            {filtered.map((cmd, idx) => (
                                <li
                                    key={cmd.id}
                                    className={`flex items-center gap-3 px-4 py-3 rounded-xl cursor-pointer transition-colors ${idx === selectedIndex ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}
                                    onClick={() => {
                                        cmd.action();
                                        setIsOpen(false);
                                    }}
                                    onMouseEnter={() => setSelectedIndex(idx)}
                                >
                                    <div className={`p-2 rounded-lg ${idx === selectedIndex ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                                        {cmd.icon}
                                    </div>
                                    <span className="font-medium">{cmd.name}</span>
                                    {idx === selectedIndex && (
                                        <div className="ml-auto text-[10px] font-bold text-blue-500 uppercase tracking-widest flex items-center gap-1">
                                            Return <span>↵</span>
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
