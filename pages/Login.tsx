
import React, { useState } from 'react';
import { api } from '../services/apiProvider';
import { Lock, Mail, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { t } from '../utils/i18n';

// New Google Icon component
const GoogleIcon = () => (
  <svg className="w-5 h-5" viewBox="0 0 48 48">
    <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12s5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"></path>
    <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"></path>
    <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.519-3.486-11.187-8.166l-6.554,5.043C9.507,39.556,16.227,44,24,44z"></path>
    <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571l6.19,5.238C41.38,36.143,44,30.637,44,24C44,22.659,43.862,21.35,43.611,20.083z"></path>
  </svg>
);

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [message, setMessage] = useState('');

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      if (mode === 'signin') {
        const result = await api.auth.signIn(email, password);
        if (result.error) throw new Error(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Login failed');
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

  const handleGoogleSignIn = async () => {
    if (!api.auth.signInWithGoogle) {
      setError('Google sign-in tidak tersedia di mode VPS/REST');
      return;
    }
    setIsGoogleLoading(true);
    setError('');
    const result = await api.auth.signInWithGoogle();
    if (result.error) {
      setError(typeof result.error === 'string' ? result.error : (result.error as any).message || 'Google Sign-In failed');
      setIsGoogleLoading(false);
    }
    // On success, Supabase handles the redirect, so we don't need to setIsLoading(false)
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
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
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

          <div className="my-6 flex items-center">
            <div className="flex-grow border-t border-gray-300 dark:border-slate-800 transition-colors"></div>
            <span className="flex-shrink mx-4 text-gray-400 dark:text-slate-600 text-sm transition-colors">OR</span>
            <div className="flex-grow border-t border-gray-300 dark:border-slate-800 transition-colors"></div>
          </div>

          <button
            onClick={handleGoogleSignIn}
            disabled={isLoading || isGoogleLoading}
            className="w-full bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-200 py-2 rounded hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors font-medium flex items-center justify-center gap-3 disabled:opacity-70"
          >
            {isLoading ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <GoogleIcon />
            )}
            {t('login.google')}
          </button>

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
            <a href="/privacy.html" className="text-cement-600 dark:text-cement-400 hover:text-cement-900 dark:hover:text-cement-200 transition-colors uppercase tracking-wider">{t('nav.privacy')}</a>
            <a href="/terms.html" className="text-cement-600 dark:text-cement-400 hover:text-cement-900 dark:hover:text-cement-200 transition-colors uppercase tracking-wider">{t('nav.terms')}</a>
          </div>
          <div className="text-[10px] text-gray-400 dark:text-slate-500 font-medium transition-colors">
            {t('login.footer')}
          </div>
        </div>
      </div>
    </div>
  );
};