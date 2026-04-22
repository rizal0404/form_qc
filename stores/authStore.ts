/**
 * AUTH STORE
 *
 * Purpose:
 *   Stores authenticated user state, profile, and login-time shift context.
 * Caller:
 *   App bootstrap, login pages, AppLayout, and protected views.
 * Dependencies:
 *   zustand, persisted local storage, shared user and shift session types.
 * Main exports:
 *   useAuthStore.
 * Side effects:
 *   Syncs legacy operator/shift localStorage keys for existing data-entry flow.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ShiftSession, UserProfile } from '../types';

const LEGACY_OPERATOR_KEY = 'cemlab_operator';
const LEGACY_SHIFT_KEY = 'cemlab_shift';

function syncLegacyShiftContext(shiftSession: ShiftSession | null) {
    try {
        if (!shiftSession) {
            localStorage.removeItem(LEGACY_OPERATOR_KEY);
            localStorage.removeItem(LEGACY_SHIFT_KEY);
            return;
        }

        localStorage.setItem(LEGACY_OPERATOR_KEY, shiftSession.operator_name);
        localStorage.setItem(LEGACY_SHIFT_KEY, shiftSession.shift_name);
    } catch {
        // Ignore storage sync errors.
    }
}

interface AuthState {
    session: any | null;
    userProfile: UserProfile | null;
    shiftSession: ShiftSession | null;
    requiresShiftSetup: boolean;
    /** true = shift sudah expired, ShiftExpiryModal harus tampil */
    shiftExpired: boolean;
    loading: boolean;
    setSession: (session: any | null) => void;
    setUserProfile: (profile: UserProfile | null) => void;
    setShiftSession: (shiftSession: ShiftSession | null) => void;
    setRequiresShiftSetup: (required: boolean) => void;
    setShiftExpired: (expired: boolean) => void;
    setLoading: (loading: boolean) => void;
    logout: () => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            session: null,
            userProfile: null,
            shiftSession: null,
            requiresShiftSetup: false,
            shiftExpired: false,
            loading: true,
            setSession: (session) => set({ session }),
            setUserProfile: (userProfile) => set({ userProfile }),
            setShiftSession: (shiftSession) => {
                syncLegacyShiftContext(shiftSession);
                set({ shiftSession, shiftExpired: false });
            },
            setRequiresShiftSetup: (requiresShiftSetup) => set({ requiresShiftSetup }),
            setShiftExpired: (shiftExpired) => set({ shiftExpired }),
            setLoading: (loading) => set({ loading }),
            logout: () => {
                syncLegacyShiftContext(null);
                set({
                    session: null,
                    userProfile: null,
                    shiftSession: null,
                    requiresShiftSetup: false,
                    shiftExpired: false,
                    loading: false,
                });
            },
        }),
        {
            name: 'cemlab-auth-store',
            partialize: (state) => ({
                userProfile: state.userProfile,
                shiftSession: state.shiftSession,
                requiresShiftSetup: state.requiresShiftSetup,
            }),
        }
    )
);
