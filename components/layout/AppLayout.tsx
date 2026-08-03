/**
 * APP LAYOUT
 *
 * Purpose:
 *   Hosts protected routes, boots authenticated profile state, and enforces
 *   login-time shift setup for operator and analyst users.
 * Caller:
 *   router.tsx protected `_app` route.
 * Dependencies:
 *   authStore, apiProvider, Supabase realtime, Sidebar, CommandPalette.
 * Main exports:
 *   AppLayout.
 * Side effects:
 *   Reads auth session/profile, redirects to `/login`, and subscribes to
 *   realtime profile updates.
 */

import React, { useEffect, useRef } from 'react';
import { Outlet, useNavigate } from '@tanstack/react-router';
import { PageSkeleton, CommandPalette } from '../ui';
import { useAuthStore } from '../../stores/authStore';
import { api } from '../../services/apiProvider';
import { supabase } from '../../services/supabaseClient';
import { Sidebar } from '../Sidebar';
import { ShiftExpiryModal } from '../auth/ShiftExpiryModal';
import { useShiftAutoLogout } from '../../hooks/useShiftAutoLogout';
import type { UserProfile } from '../../types';

const DEV_BYPASS_AUTH = false;

export function AppLayout() {
    const {
        session,
        userProfile,
        shiftSession,
        loading,
        setSession,
        setUserProfile,
        setShiftSession,
        setRequiresShiftSetup,
        setLoading,
        logout,
    } = useAuthStore();
    const navigate = useNavigate();

    // Auto-logout hook: watches shift end time + 10 min grace period
    const { isShiftExpired, dismiss: dismissExpiry } = useShiftAutoLogout();

    // Refs to avoid stale closures and deduplication
    const profileInFlightRef = useRef<Promise<void> | null>(null);
    const lastFetchedUserIdRef = useRef<string | null>(null);
    const userProfileRef = useRef<UserProfile | null>(userProfile);

    // Keep ref in sync
    useEffect(() => {
        userProfileRef.current = userProfile;
    }, [userProfile]);

    const roleRequiresShiftSetup = (role?: string | null) =>
        role === 'operator' || role === 'analyst';

    const applyShiftSetupState = (profile: UserProfile | null, userId: string) => {
        const currentShiftSession = useAuthStore.getState().shiftSession;
        const validShiftSession = currentShiftSession?.user_id === userId ? currentShiftSession : null;

        if (currentShiftSession && !validShiftSession) {
            setShiftSession(null);
        }

        if (roleRequiresShiftSetup(profile?.role)) {
            if (!validShiftSession) {
                setRequiresShiftSetup(true);
                navigate({ to: '/login' });
                return;
            }

            setRequiresShiftSetup(false);
            return;
        }

        if (validShiftSession) {
            setShiftSession(null);
        }

        setRequiresShiftSetup(false);
    };

    const fetchProfile = async (userId: string): Promise<void> => {
        if (profileInFlightRef.current && lastFetchedUserIdRef.current === userId) {
            return profileInFlightRef.current;
        }
        const fetchPromise = (async () => {
            try {
                // Authorization must use the database profile that belongs to the
                // current session, never a persisted/sessionStorage snapshot.
                const profile = await api.auth.getUserProfile(userId, true);
                setUserProfile(profile);
                userProfileRef.current = profile;
                lastFetchedUserIdRef.current = userId;
            } catch (err) {
                console.error('❌ Profile fetch error:', err);
                // Fail closed. A stale admin/manager profile must not authorize UI
                // while Supabase RLS evaluates a different/current database profile.
                api.auth.clearProfileCache();
                const fallback = { id: userId, role: 'guest' as const, full_name: 'User' };
                setUserProfile(fallback);
                userProfileRef.current = fallback;
                lastFetchedUserIdRef.current = userId;
            }
        })();
        profileInFlightRef.current = fetchPromise;
        await fetchPromise;
        profileInFlightRef.current = null;
    };

    useEffect(() => {
        if (DEV_BYPASS_AUTH) {
            const mockUser = { id: 'dev-user-id', email: 'developer@cemlab.com', aud: 'authenticated' };
            setSession({ user: mockUser } as any);
            setUserProfile({ id: 'dev-user-id', role: 'admin', full_name: 'Dev Admin' });
            setLoading(false);
            return;
        }

        const clearInvalidSession = () => {
            const keysToRemove = Object.keys(localStorage).filter(
                key => key.startsWith('sb-') && key.includes('-auth-token')
            );
            keysToRemove.forEach(key => localStorage.removeItem(key));
            logout();
            navigate({ to: '/login' });
        };

        // If Login.tsx already seeded the session, skip the initial check
        // to avoid race condition redirecting back to /login
        const alreadySeeded = !!useAuthStore.getState().session;

        if (alreadySeeded) {
            // Session is already set by Login — just fetch the profile if needed
            const existingSession = useAuthStore.getState().session;
            const existingProfile = useAuthStore.getState().userProfile;
            const profileMatchesSession =
                existingSession?.user && existingProfile?.id === existingSession.user.id;

            if (existingSession?.user) {
                if (!profileMatchesSession) {
                    // A persisted profile from another account must never authorize the
                    // current Supabase session. RLS uses the session user, not this cache.
                    setUserProfile(null);
                    userProfileRef.current = null;
                    lastFetchedUserIdRef.current = null;
                    setShiftSession(null);
                    setRequiresShiftSetup(false);
                }

                // Even a same-user cached profile may contain stale role/access_rules.
                // Always refetch once from the database before protected UI is ready.
                fetchProfile(existingSession.user.id)
                    .then(() => applyShiftSetupState(userProfileRef.current, existingSession.user.id))
                    .finally(() => setLoading(false));
            } else {
                setLoading(false);
            }
        } else {
            // Initial session load (page refresh, direct URL visit)
            api.auth.getSession()
                .then((result) => {
                    const data = result?.data;
                    const error = (result as any)?.error;
                    const sess = data?.session;

                    if (error) {
                        console.error('❌ Session error:', error.message);
                        if (error.message.includes('Refresh Token') || error.message.includes('Invalid')) {
                            clearInvalidSession();
                        } else {
                            logout();
                        }
                        return;
                    }

                    setSession(sess as any);
                    if (sess?.user) {
                        fetchProfile(sess.user.id)
                            .then(() => applyShiftSetupState(userProfileRef.current, sess.user.id))
                            .finally(() => setLoading(false));
                    } else {
                        setLoading(false);
                        navigate({ to: '/login' });
                    }
                })
                .catch((err) => {
                    console.error('❌ Unexpected auth error:', err);
                    if (err?.message?.includes('Refresh Token') || err?.message?.includes('Invalid')) {
                        clearInvalidSession();
                    } else {
                        logout();
                    }
                });
        }

        // Google Sheets token processing set
        const processedTokens = new Set<string>();

        const { data } = api.auth.onAuthStateChange(async (event, sess) => {
            if (event === 'TOKEN_REFRESHED') {
                if (sess) setSession(sess as any);
                return;
            }
            if (event === 'INITIAL_SESSION') return;

            if (event === 'SIGNED_OUT') {
                api.auth.clearProfileCache();
                logout();
                navigate({ to: '/login' });
                return;
            }

            // PASSWORD_RECOVERY: User clicked reset link from email.
            // Redirect to /login with recovery flag so Login.tsx shows the new password form.
            if (event === 'PASSWORD_RECOVERY') {
                setSession(sess as any);
                window.location.href = '/login?type=recovery';
                return;
            }

            setSession(sess as any);

            if (sess?.user) {
                const currentProfile = userProfileRef.current;
                const alreadyHaveProfile = currentProfile?.id === sess.user.id;
                const alreadyFetched = lastFetchedUserIdRef.current === sess.user.id;

                if (!alreadyHaveProfile && !alreadyFetched) {
                    await fetchProfile(sess.user.id);
                }
                applyShiftSetupState(userProfileRef.current, sess.user.id);
                setLoading(false);
            } else {
                setUserProfile(null);
                userProfileRef.current = null;
                setShiftSession(null);
                setRequiresShiftSetup(false);
                setLoading(false);
                navigate({ to: '/login' });
            }

            // Google Sheets OAuth token capture
            const sessionData = sess as any;
            if (sessionData?.provider_token && sessionData?.provider_refresh_token) {
                const providerRefreshToken = sessionData.provider_refresh_token;
                const isGoogleSheetsOAuth =
                    window.location.pathname.includes('config') ||
                    sessionStorage.getItem('cemlab_pending_sheets_oauth') === 'true';

                if (!isGoogleSheetsOAuth || processedTokens.has(providerRefreshToken)) return;

                sessionStorage.removeItem('cemlab_pending_sheets_oauth');
                processedTokens.add(providerRefreshToken);

                setTimeout(() => {
                    api.system.saveGoogleToken(providerRefreshToken, sess)
                        .then(() => alert('Google Account Connected Successfully!'))
                        .catch((err) => {
                            console.error('Failed to save Google Sheets Token:', err);
                            if (!err.message?.includes('timeout')) {
                                alert('Failed to save Google Connection: ' + err.message);
                            }
                            processedTokens.delete(providerRefreshToken);
                        });
                }, 0);
            }
        });

        return () => {
            try {
                const sub = (data as any)?.subscription ?? data;
                if (sub && typeof sub.unsubscribe === 'function') sub.unsubscribe();
            } catch (_) { }
        };
    }, []);

    // Realtime profile updates via Supabase Realtime
    useEffect(() => {
        if (!session?.user || !supabase) return;
        const channel = supabase
            .channel('profile_updates')
            .on('postgres_changes', {
                event: 'UPDATE',
                schema: 'public',
                table: 'user_profiles',
                filter: `id=eq.${session.user.id}`,
            }, (payload) => {
                const nextProfile = payload.new as UserProfile;
                setUserProfile(nextProfile);
                userProfileRef.current = nextProfile;
                applyShiftSetupState(nextProfile, session.user.id);
            })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [session]);

    if (loading) {
        return <PageSkeleton />;
    }

    return (
        <div className="flex h-screen overflow-hidden bg-[#F8FAFC] dark:bg-slate-900 transition-colors">
            <CommandPalette />
            {/* Shift expiry modal — blocking overlay when shift timer expires */}
            <ShiftExpiryModal open={isShiftExpired} onDismiss={dismissExpiry} />
            {/* Sidebar is shared for all protected routes */}
            <Sidebar />
            {/* Main content — each child route (Dashboard, Report, Config…) renders here */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
                <Outlet />
            </div>
        </div>
    );
}
