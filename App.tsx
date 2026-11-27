import React, { useEffect, useState } from 'react';
import { RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ThemeProvider } from './components/ThemeProvider';
import { ToastProvider } from './components/Toast';
import { router } from './router';
import { useAuthStore } from './stores/authStore';
import { api } from './services/apiProvider';
import { PageSkeleton } from './components/ui';
import { supabase } from './services/supabaseClient';
import { requireSupabaseUser } from './services/supabaseSession';
import type { UserProfile } from './types';

// Global QueryClient — shared across the entire app
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,  // 5 minutes default
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AuthGuard({ children }: { children: React.ReactNode }) {
  const userId = useAuthStore(state => state.session?.user?.id as string | undefined);
  const sessionVersion = useAuthStore(state => state.sessionVersion);
  const loading = useAuthStore(state => state.loading);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    let providerChanged = false;
    const pendingGoogleTokens = new Set<string>();
    const unsubscribeStore = useAuthStore.subscribe((state, previous) => {
      if (state.sessionVersion === previous.sessionVersion) return;
      queryClient.clear();
      if (previous.session && !state.session) {
        try { api.auth.clearProfileCache(); } catch { /* Storage may be unavailable. */ }
        const path = router.state.location.pathname;
        if (path === '/mobile') void router.navigate({ to: '/mobile/login', replace: true });
        else if (router.state.matches.some(match => match.routeId === '/_app')) {
          void router.navigate({ to: '/login', replace: true });
        }
      }
    });

    const { data } = api.auth.onAuthStateChange((event, session) => {
      if (!live) return;
      providerChanged = true;
      useAuthStore.getState().setSession(session);
      if (event === 'PASSWORD_RECOVERY' && !new URLSearchParams(window.location.search).has('type', 'recovery')) {
        window.location.replace('/login?type=recovery');
        return;
      }

      const googleToken = (session as { provider_refresh_token?: string } | null)?.provider_refresh_token;
      if (!googleToken || pendingGoogleTokens.has(googleToken)
          || !(window.location.pathname.includes('config')
            || sessionStorage.getItem('cemlab_pending_sheets_oauth') === 'true')) return;

      sessionStorage.removeItem('cemlab_pending_sheets_oauth');
      pendingGoogleTokens.add(googleToken);
      const version = useAuthStore.getState().sessionVersion;
      // Start the follow-up after Supabase releases the auth event lock.
      window.setTimeout(() => {
        if (!live || useAuthStore.getState().sessionVersion !== version) return;
        void api.system.saveGoogleToken(googleToken, session)
          .then(() => alert('Google Account Connected Successfully!'))
          .catch((error: Error) => {
            if (!error.message?.includes('timeout')) alert('Failed to save Google Connection: ' + error.message);
            pendingGoogleTokens.delete(googleToken);
          });
      }, 0);
    });

    void api.auth.getSession().then(({ data, error }) => {
      if (live && !providerChanged) useAuthStore.getState().setSession(error ? null : data.session);
    }).catch(() => {
      if (live && !providerChanged) useAuthStore.getState().logout();
    });

    const verifyOnFocus = () => {
      if (supabase && useAuthStore.getState().session) {
        // Temporary network errors leave the current session available for retry.
        void requireSupabaseUser(supabase.auth).catch(() => {});
      }
    };
    window.addEventListener('focus', verifyOnFocus);
    return () => {
      live = false;
      unsubscribeStore();
      if (typeof data.subscription === 'function') data.subscription();
      else data.subscription.unsubscribe();
      window.removeEventListener('focus', verifyOnFocus);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    const isCurrent = () => live && useAuthStore.getState().sessionVersion === sessionVersion;
    const loadProfile = async () => {
      try {
        if (supabase) await requireSupabaseUser(supabase.auth);
        if (!isCurrent()) return;
        const profile = await api.auth.getUserProfile(userId, true);
        if (isCurrent()) useAuthStore.getState().setUserProfile(profile);
      } catch (error) {
        if (!isCurrent()) return;
        console.error('Profile verification failed:', error);
        useAuthStore.getState().setUserProfile(null);
      } finally {
        if (isCurrent()) {
          useAuthStore.getState().setLoading(false);
          void router.invalidate();
        }
      }
    };
    // React effects run outside the provider's auth callback.
    void loadProfile();

    const channel = supabase?.channel('profile_updates')
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'user_profiles', filter: `id=eq.${userId}`,
      }, ({ new: profile }) => {
        if (isCurrent() && !useAuthStore.getState().loading) {
          useAuthStore.getState().setUserProfile(profile as UserProfile);
          void router.invalidate();
        }
      })
      .subscribe();

    return () => {
      live = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, sessionVersion]);

  useEffect(() => {
    if (!loading) setReady(true);
  }, [loading]);

  if (!ready) return <PageSkeleton />;
  return <>{children}</>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthGuard>
            <RouterProvider router={router} />
          </AuthGuard>
        </ToastProvider>
      </ThemeProvider>
      {/* DevTools only shown in dev mode */}
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}

export default App;
