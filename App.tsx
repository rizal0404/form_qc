import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { ThemeProvider } from './components/ThemeProvider';
import { ToastProvider } from './components/Toast';
import { router } from './router';
import { useAuthStore } from './stores/authStore';
import { api } from './services/apiProvider';
import { PageSkeleton } from './components/ui';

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
  const { setSession, setLoading } = useAuthStore();
  const [init, setInit] = useState(false);

  useEffect(() => {
    api.auth.getSession().then(({ data, error }) => {
      if (data?.session && !error) {
        setSession(data.session as any);
        // Do NOT set loading to false here; AppLayout will fetch the profile and then set it to false
      } else {
        setSession(null);
        setLoading(false); // Ensure app rendering completes if user is anon
      }
      setInit(true);
    }).catch(() => {
      setSession(null);
      setLoading(false);
      setInit(true);
    });
  }, [setSession, setLoading]);

  if (!init) return <PageSkeleton />;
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
