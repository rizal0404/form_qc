/**
 * MOBILE LOGIN PAGE
 *
 * Purpose:
 *   Handles mobile authentication and the same shift setup requirement as web.
 * Caller:
 *   router.tsx public `/mobile/login` route.
 * Dependencies:
 *   apiProvider, authStore, ShiftSetupModal, mobile.css.
 * Main exports:
 *   MobileLogin.
 * Side effects:
 *   Authenticates users and creates login-time shift session context.
 */

import React, { useEffect, useState } from 'react';
import { api } from '../../services/apiProvider';
import { useAuthStore } from '../../stores/authStore';
import { ShiftSetupModal } from '../../components/auth/ShiftSetupModal';
import type { ShiftSession, UserProfile } from '../../types';
import './mobile.css';

const SHIFT_REQUIRED_ROLES = new Set(['operator', 'analyst']);

export const MobileLogin = () => {
    const {
        session,
        userProfile,
        shiftSession,
        setSession,
        setUserProfile,
        setShiftSession,
        setRequiresShiftSetup,
        setLoading,
        logout,
    } = useAuthStore();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLocalLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [shiftSetupOpen, setShiftSetupOpen] = useState(false);

    const shouldPromptShiftSetup = (profile: UserProfile | null, currentShiftSessionId?: string | null) =>
        !!profile && SHIFT_REQUIRED_ROLES.has(profile.role) && !currentShiftSessionId;

    useEffect(() => {
        let cancelled = false;

        const bootstrapShiftSetup = async () => {
            if (!session?.user?.id) {
                setShiftSetupOpen(false);
                return;
            }

            let profile = userProfile;

            if (!profile) {
                try {
                    const version = useAuthStore.getState().sessionVersion;
                    profile = await api.auth.getUserProfile(session.user.id, true);
                    if (cancelled || useAuthStore.getState().sessionVersion !== version) return;
                    setUserProfile(profile);
                } catch {
                    return;
                }
            }

            if (shouldPromptShiftSetup(profile, shiftSession?.id)) {
                setRequiresShiftSetup(true);
                setShiftSetupOpen(true);
            } else {
                setShiftSetupOpen(false);
            }
        };

        bootstrapShiftSetup();

        return () => {
            cancelled = true;
        };
    }, [session?.user?.id, userProfile?.id, userProfile?.role, shiftSession?.id, setRequiresShiftSetup, setUserProfile]);

    const handleShiftSetupComplete = (createdShiftSession: ShiftSession) => {
        setShiftSession(createdShiftSession);
        setRequiresShiftSetup(false);
        setLoading(false);
        setShiftSetupOpen(false);
        window.location.href = '/mobile';
    };

    const handleShiftSetupCancel = async () => {
        setShiftSetupOpen(false);
        setShiftSession(null);
        setRequiresShiftSetup(false);
        api.auth.clearProfileCache();
        try {
            await api.auth.signOut();
        } finally {
            logout();
        }
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLocalLoading(true);
        setError(null);

        try {
            const result = await api.auth.signIn(email, password);
            if (result.error) throw new Error(typeof result.error === 'string' ? result.error : 'Login failed');
            if (!result.session) throw new Error('Login failed');

            setSession(result.session);
            setShiftSession(null);

            const version = useAuthStore.getState().sessionVersion;
            const profile = await api.auth.getUserProfile(result.session.user.id, true);
            if (useAuthStore.getState().sessionVersion !== version) return;
            setUserProfile(profile);
            setLoading(false);

            if (shouldPromptShiftSetup(profile)) {
                setRequiresShiftSetup(true);
                setShiftSetupOpen(true);
                return;
            }

            setRequiresShiftSetup(false);
            window.location.href = '/mobile';
        } catch (err: any) {
            setError(err.message || 'An unexpected error occurred');
        } finally {
            setLocalLoading(false);
        }
    };

    return (
        <>
            <div className="mobile-app" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingBottom: '0' }}>

                <div style={{ textAlign: 'center', marginBottom: '40px', marginTop: '-60px' }}>
                    <div style={{
                        width: '80px',
                        height: '80px',
                        background: 'var(--ios-blue)',
                        borderRadius: '20px',
                        margin: '0 auto 20px auto',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'white',
                        fontSize: '40px',
                        fontWeight: 'bold',
                        boxShadow: '0 10px 20px rgba(0,122,255, 0.3)'
                    }}>
                        C
                    </div>
                    <h1 className="mobile-h1" style={{ padding: 0 }}>CemLab</h1>
                    <p className="mobile-caption">Quality Control System</p>
                </div>

                <form onSubmit={handleLogin}>
                    <div className="mobile-list-group">
                        <div className="mobile-list-item" style={{ padding: 0 }}>
                            <input
                                type="email"
                                className="mobile-input"
                                placeholder="Email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                style={{ borderRadius: 0, margin: 0 }}
                            />
                        </div>
                        <div className="mobile-list-item" style={{ padding: 0 }}>
                            <input
                                type="password"
                                className="mobile-input"
                                placeholder="Password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                style={{ borderRadius: 0, margin: 0 }}
                            />
                        </div>
                    </div>

                    {error && (
                        <div style={{
                            margin: '0 16px 16px 16px',
                            padding: '12px',
                            background: 'rgba(255, 59, 48, 0.1)',
                            color: 'var(--ios-red)',
                            borderRadius: '10px',
                            fontSize: '13px',
                            textAlign: 'center'
                        }}>
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        className="mobile-btn-primary"
                        disabled={loading}
                        style={{ opacity: loading ? 0.7 : 1 }}
                    >
                        {loading ? 'Signing In...' : 'Sign In'}
                    </button>

                    <button
                        type="button"
                        className="mobile-btn-text"
                        onClick={() => alert("Please contact IT support to reset your password.")}
                    >
                        Forgot Password?
                    </button>
                </form>
            </div>

            <ShiftSetupModal
                open={shiftSetupOpen}
                userProfile={userProfile}
                onComplete={handleShiftSetupComplete}
                onCancel={handleShiftSetupCancel}
            />
        </>
    );
};
