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
    sessionVersion: number;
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
        (set, get) => ({
            session: null,
            userProfile: null,
            shiftSession: null,
            requiresShiftSetup: false,
            shiftExpired: false,
            loading: true,
            sessionVersion: 0,
            setSession: (session) => {
                const previous = get();
                if (!session?.user?.id) {
                    if (previous.session || previous.loading || previous.shiftSession) previous.logout();
                    return;
                }
                if (previous.session?.user?.id === session.user.id) {
                    set({ session });
                    return;
                }
                const shiftSession = previous.shiftSession?.user_id === session.user.id
                    ? previous.shiftSession : null;
                syncLegacyShiftContext(shiftSession);
                set({
                    session,
                    sessionVersion: previous.sessionVersion + 1,
                    userProfile: null,
                    shiftSession,
                    requiresShiftSetup: false,
                    shiftExpired: false,
                    loading: true,
                });
            },
            setUserProfile: (userProfile) => {
                if (userProfile && userProfile.id !== get().session?.user?.id) return;
                const needsShift = userProfile?.role === 'operator' || userProfile?.role === 'analyst';
                if (userProfile && !needsShift && get().shiftSession) get().setShiftSession(null);
                set({
                    userProfile,
                    requiresShiftSetup: needsShift && !get().shiftSession,
                });
            },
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
                    sessionVersion: get().sessionVersion + 1,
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
                shiftSession: state.shiftSession,
            }),
            merge: (persisted, current) => ({
                ...current,
                shiftSession: (persisted as Partial<AuthState> | undefined)?.shiftSession ?? null,
            }),
        }
    )
);
