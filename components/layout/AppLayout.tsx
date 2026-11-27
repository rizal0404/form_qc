/**
 * APP LAYOUT
 *
 * Purpose:
 *   Hosts protected routes and enforces
 *   login-time shift setup for operator and analyst users.
 * Caller:
 *   router.tsx protected `_app` route.
 * Dependencies:
 *   authStore, Sidebar, CommandPalette.
 * Main exports:
 *   AppLayout.
 */

import React, { useCallback, useState } from 'react';
import { Factory, Menu } from 'lucide-react';
import './Navigation.css';
import { Outlet } from '@tanstack/react-router';
import { PageSkeleton, CommandPalette } from '../ui';
import { useAuthStore } from '../../stores/authStore';
import { Sidebar } from '../Sidebar';
import { ShiftExpiryModal } from '../auth/ShiftExpiryModal';
import { useShiftAutoLogout } from '../../hooks/useShiftAutoLogout';

export function AppLayout() {
    const { session, userProfile, loading, requiresShiftSetup } = useAuthStore();
    const { isShiftExpired, dismiss: dismissExpiry } = useShiftAutoLogout();

    const [navigationOpen, setNavigationOpen] = useState(false);
    const closeNavigation = useCallback(() => setNavigationOpen(false), []);

    if (loading || !session || userProfile?.id !== session.user.id || requiresShiftSetup) {
        return <PageSkeleton />;
    }

    return (
        <div className="flex h-screen overflow-hidden bg-[#F8FAFC] dark:bg-slate-900 transition-colors">
            <CommandPalette />
            {/* Shift expiry modal — blocking overlay when shift timer expires */}
            <ShiftExpiryModal open={isShiftExpired} onDismiss={dismissExpiry} />
            {/* Sidebar is shared for all protected routes */}
            <Sidebar isOpen={navigationOpen} onClose={closeNavigation} />
            {/* Main content — each child route (Dashboard, Report, Config…) renders here */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <div className="qc-shell-bar" data-qc-theme="refero">
                    <div><Factory size={18} aria-hidden="true" /><span>CemLab QC</span></div>
                    <button type="button" id="qc-mobile-menu" aria-label="Buka navigasi"
                        aria-haspopup="dialog" aria-expanded={navigationOpen} aria-controls="qc-mobile-navigation"
                        onClick={() => setNavigationOpen(true)}>
                        <Menu size={22} aria-hidden="true" />
                    </button>
                </div>
                <Outlet />
            </div>
        </div>
    );
}
