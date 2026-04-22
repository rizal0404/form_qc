/**
 * LOGIN PAGE
 *
 * Purpose:
 *   Handles email/password authentication and login-time shift setup flow.
 * Caller:
 *   router.tsx public `/login` route.
 * Dependencies:
 *   apiProvider, authStore, ShiftSetupModal, i18n, TanStack Router.
 * Main exports:
 *   Login.
 * Side effects:
 *   Authenticates users, updates auth store, and creates shift session records.
 */

import React, { useEffect, useState } from 'react';
import { api } from '../services/apiProvider';
import { Lock, Mail, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { t } from '../utils/i18n';
import { useNavigate } from '@tanstack/react-router';
import { useAuthStore } from '../stores/authStore';
import { ShiftSetupModal } from '../components/auth/ShiftSetupModal';
import type { ShiftSession, UserProfile } from '../types';

const SHIFT_REQUIRED_ROLES = new Set(['operator', 'analyst']);

export const Login: React.FC = () => {
  const navigate = useNavigate();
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
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [message, setMessage] = useState('');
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
          profile = await api.auth.getUserProfile(session.user.id);
          if (cancelled) return;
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
    navigate({ to: '/dashboard' });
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

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      if (mode === 'signin') {
        const result = await api.auth.signIn(email, password);
        if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Login failed');
        if (!result.session) throw new Error('Login failed');

        setSession(result.session);
        setShiftSession(null);

        const profile = await api.auth.getUserProfile(result.session.user.id, true);
        setUserProfile(profile);
        setLoading(false);

        if (shouldPromptShiftSetup(profile)) {
          setRequiresShiftSetup(true);
          setShiftSetupOpen(true);
          return;
        }

        setRequiresShiftSetup(false);
        navigate({ to: '/dashboard' });
        return;
      }

      const result = await api.auth.signUp(email, password);
      if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Registration failed');
      setMessage(t('login.success.register'));
    } catch (err: any) {
      setError(err.message || t('login.error.generic'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 transition-colors">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-lg shadow-xl overflow-hidden border border-gray-200 dark:border-slate-800 transition-colors">
          <div className="bg-cement-900 dark:bg-black p-6 text-center transition-colors">
            <h1 className="text-2xl font-bold text-white tracking-tight">CemLab<span className="text-cement-300">QC</span></h1>
            <p className="text-cement-400 text-sm mt-1">{t('login.subtitle')}</p>
          </div>

          <div className="p-8">
            <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100 mb-6 text-center transition-colors">
              {mode === 'signin' ? t('login.signin.title') : t('login.signup.title')}
            </h2>

            {error && (
              <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/30 rounded text-red-600 dark:text-red-400 text-sm flex items-center gap-2 transition-colors">
                <AlertCircle size={16} />
                {error}
              </div>
            )}

            {message && (
              <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-900/30 rounded text-green-700 dark:text-green-400 text-sm flex items-center gap-2 transition-colors">
                <CheckCircle size={16} />
                {message}
              </div>
            )}

            <form onSubmit={handleAuth} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1 transition-colors">{t('login.email')}</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded focus:ring-2 focus:ring-cement-500 focus:border-cement-500 dark:focus:border-cement-500 outline-none text-slate-900 dark:text-white transition-colors"
                    placeholder="lab@cement.com"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1 transition-colors">{t('login.password')}</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded focus:ring-2 focus:ring-cement-500 focus:border-cement-500 dark:focus:border-cement-500 outline-none text-slate-900 dark:text-white transition-colors"
                    placeholder="........"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-cement-800 text-white py-2 rounded hover:bg-cement-900 transition-colors font-medium flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {isLoading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> {t('login.button.processing')}
                  </>
                ) : (
                  mode === 'signin' ? t('login.button.signin') : t('login.button.register')
                )}
              </button>
            </form>

            <div className="mt-6 text-center text-sm text-gray-500 dark:text-slate-400 transition-colors">
              {mode === 'signin' ? (
                <>
                  {t('login.noAccount')}{' '}
                  <button onClick={() => { setMode('signup'); setError(''); }} className="text-cement-700 dark:text-cement-400 font-semibold hover:underline transition-colors">
                    {t('login.button.register')}
                  </button>
                </>
              ) : (
                <>
                  {t('login.hasAccount')}{' '}
                  <button onClick={() => { setMode('signin'); setError(''); }} className="text-cement-700 dark:text-cement-400 font-semibold hover:underline transition-colors">
                    {t('login.button.signin')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="bg-gray-50 dark:bg-slate-900/50 p-6 border-t border-gray-100 dark:border-slate-800 text-center transition-colors">
            <div className="flex justify-center gap-6 mb-3 text-xs font-bold">
              <a href="/privacy" className="text-cement-600 dark:text-cement-400 hover:text-cement-900 dark:hover:text-cement-200 transition-colors uppercase tracking-wider">{t('nav.privacy')}</a>
              <a href="/terms" className="text-cement-600 dark:text-cement-400 hover:text-cement-900 dark:hover:text-cement-200 transition-colors uppercase tracking-wider">{t('nav.terms')}</a>
            </div>
            <div className="text-[10px] text-gray-400 dark:text-slate-500 font-medium transition-colors">
              {t('login.footer')}
            </div>
          </div>
        </div>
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
