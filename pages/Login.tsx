/**
 * LOGIN PAGE
 *
 * Purpose : Authentication page — sign in, sign up, forgot password, and password recovery.
 * Caller  : router.tsx (loginRoute)
 * Deps    : services/apiProvider.ts (api.auth), stores/authStore.ts, utils/i18n.ts
 * Exports : Login
 * Side-effects: Supabase Auth API calls (signIn, signUp, resetPassword, updatePassword)
 */

import React, { useState, useEffect } from 'react';
import { api } from '../services/apiProvider';
import { Lock, Mail, Loader2, AlertCircle, CheckCircle, ArrowLeft, KeyRound } from 'lucide-react';
import { t } from '../utils/i18n';
import { useNavigate } from '@tanstack/react-router';
import { useAuthStore } from '../stores/authStore';

type LoginMode = 'signin' | 'signup' | 'forgot' | 'reset';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<LoginMode>('signin');
  const [message, setMessage] = useState('');

  // Detect PASSWORD_RECOVERY event from Supabase redirect (e.g. /login?type=recovery)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace('#', '?'));

    // Supabase sends recovery tokens in the URL hash or query params
    const isRecovery = params.get('type') === 'recovery' || hashParams.get('type') === 'recovery';

    if (isRecovery) {
      // Listen for the PASSWORD_RECOVERY auth event
      const { data } = api.auth.onAuthStateChange((event: string, session: any) => {
        if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && isRecovery)) {
          // User clicked the recovery link — session is set, now show reset form
          setMode('reset');
          if (session) {
            useAuthStore.getState().setSession(session);
          }
        }
      });

      // Also check if session is already set (user already confirmed recovery)
      api.auth.getSession().then(({ data: sessionData }) => {
        if (sessionData?.session && isRecovery) {
          setMode('reset');
          useAuthStore.getState().setSession(sessionData.session);
        }
      });

      return () => {
        try {
          const sub = (data as any)?.subscription ?? data;
          if (sub && typeof sub.unsubscribe === 'function') sub.unsubscribe();
        } catch (_) { }
      };
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      if (mode === 'signin') {
        const result = await api.auth.signIn(email, password);
        if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Login failed');
        // Seed Zustand IMMEDIATELY so beforeLoad guard sees the session
        if (result.session) {
          useAuthStore.getState().setSession(result.session);
          useAuthStore.getState().setLoading(true); // Wait for profile fetch in AppLayout
        }
        // Redirect to dashboard
        navigate({ to: '/dashboard' });
        return;
      } else {
        const result = await api.auth.signUp(email, password);
        if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Registration failed');
        setMessage(t('login.success.register'));
      }
    } catch (err: any) {
      setError(err.message || t('login.error.generic'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      if (!email.trim()) {
        throw new Error(t('login.email'));
      }
      if (!api.auth.resetPassword) {
        throw new Error('Reset password is not supported by the current API provider.');
      }
      const { error: resetError } = await api.auth.resetPassword(email);
      if (resetError) throw new Error(typeof resetError === 'string' ? resetError : resetError.message || 'Reset failed');
      setMessage(t('login.resetPassword.success'));
    } catch (err: any) {
      setError(err.message || t('login.error.generic'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      if (newPassword.length < 6) {
        throw new Error(t('login.newPassword.tooShort'));
      }
      if (newPassword !== confirmPassword) {
        throw new Error(t('login.newPassword.mismatch'));
      }
      if (!api.auth.updatePassword) {
        throw new Error('Update password is not supported by the current API provider.');
      }
      const { error: updateError } = await api.auth.updatePassword(newPassword);
      if (updateError) throw new Error(typeof updateError === 'string' ? updateError : updateError.message || 'Update failed');

      // Sign out after password change so user logs in with new password
      await api.auth.signOut();
      useAuthStore.getState().logout();

      setMessage(t('login.newPassword.success'));
      setMode('signin');
      setNewPassword('');
      setConfirmPassword('');

      // Clean URL
      window.history.replaceState({}, document.title, '/login');
    } catch (err: any) {
      setError(err.message || t('login.error.generic'));
    } finally {
      setIsLoading(false);
    }
  };

  const switchMode = (newMode: LoginMode) => {
    setMode(newMode);
    setError('');
    setMessage('');
  };

  const renderTitle = () => {
    switch (mode) {
      case 'forgot': return t('login.resetPassword.title');
      case 'reset': return t('login.newPassword.title');
      case 'signup': return t('login.signup.title');
      default: return t('login.signin.title');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 transition-colors">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-lg shadow-xl overflow-hidden border border-gray-200 dark:border-slate-800 transition-colors">
        <div className="bg-cement-900 dark:bg-black p-6 text-center transition-colors">
          <h1 className="text-2xl font-bold text-white tracking-tight">CemLab<span className="text-cement-300">QC</span></h1>
          <p className="text-cement-400 text-sm mt-1">{t('login.subtitle')}</p>
        </div>

        <div className="p-8">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-slate-100 mb-6 text-center transition-colors">
            {renderTitle()}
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

          {/* ── Sign In / Sign Up Form ───────────────── */}
          {(mode === 'signin' || mode === 'signup') && (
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
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              {/* Forgot Password Link (only on sign-in) */}
              {mode === 'signin' && (
                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-sm text-cement-600 dark:text-cement-400 hover:text-cement-800 dark:hover:text-cement-200 hover:underline transition-colors"
                    id="forgot-password-link"
                  >
                    {t('login.forgotPassword')}
                  </button>
                </div>
              )}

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
          )}

          {/* ── Forgot Password Form ───────────────── */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-sm text-gray-500 dark:text-slate-400 text-center mb-2">
                {t('login.resetPassword.desc')}
              </p>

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
                    autoFocus
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-cement-800 text-white py-2 rounded hover:bg-cement-900 transition-colors font-medium flex items-center justify-center gap-2 disabled:opacity-70"
                id="send-reset-link-btn"
              >
                {isLoading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> {t('login.button.processing')}
                  </>
                ) : (
                  <>
                    <Mail size={16} />
                    {t('login.resetPassword.send')}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full text-sm text-cement-600 dark:text-cement-400 hover:text-cement-800 dark:hover:text-cement-200 flex items-center justify-center gap-1 transition-colors"
                id="back-to-login-btn"
              >
                <ArrowLeft size={14} />
                {t('login.resetPassword.backToLogin')}
              </button>
            </form>
          )}

          {/* ── Reset Password Form (after clicking email link) ───── */}
          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1 transition-colors">{t('login.newPassword.label')}</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded focus:ring-2 focus:ring-cement-500 focus:border-cement-500 dark:focus:border-cement-500 outline-none text-slate-900 dark:text-white transition-colors"
                    placeholder="••••••••"
                    minLength={6}
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1 transition-colors">{t('login.newPassword.confirm')}</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={18} />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 rounded focus:ring-2 focus:ring-cement-500 focus:border-cement-500 dark:focus:border-cement-500 outline-none text-slate-900 dark:text-white transition-colors"
                    placeholder="••••••••"
                    minLength={6}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-emerald-700 text-white py-2 rounded hover:bg-emerald-800 transition-colors font-medium flex items-center justify-center gap-2 disabled:opacity-70"
                id="save-new-password-btn"
              >
                {isLoading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> {t('login.button.processing')}
                  </>
                ) : (
                  <>
                    <KeyRound size={16} />
                    {t('login.newPassword.submit')}
                  </>
                )}
              </button>
            </form>
          )}

          {/* ── Mode Switcher (sign in ↔ sign up) ── */}
          {(mode === 'signin' || mode === 'signup') && (
            <div className="mt-6 text-center text-sm text-gray-500 dark:text-slate-400 transition-colors">
              {mode === 'signin' ? (
                <>
                  {t('login.noAccount')}{' '}
                  <button onClick={() => switchMode('signup')} className="text-cement-700 dark:text-cement-400 font-semibold hover:underline transition-colors">
                    {t('login.button.register')}
                  </button>
                </>
              ) : (
                <>
                  {t('login.hasAccount')}{' '}
                  <button onClick={() => switchMode('signin')} className="text-cement-700 dark:text-cement-400 font-semibold hover:underline transition-colors">
                    {t('login.button.signin')}
                  </button>
                </>
              )}
            </div>
          )}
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
  );
};