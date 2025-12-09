
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Configuration } from './pages/Configuration';
import { Report } from './pages/Report';
import { api } from './services/api';
import { supabase } from './services/supabaseClient';

// --- DEVELOPMENT CONFIG ---
// Set to true to skip the Login screen and go straight to Dashboard
const DEV_BYPASS_AUTH = false; 

const App = () => {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // Simple Router based on Hash
  const [currentHash, setCurrentHash] = useState(window.location.hash);

  // FIX: Handle double-hash OAuth callback (#config#access_token=...) so Supabase can set session and save tokens.
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#config#')) return;

    const normalized = '#' + hash.slice(1).replace('config#', '');
    const params = new URLSearchParams(normalized.slice(1));
    const accessToken = params.get('access_token') || undefined;
    const refreshToken = params.get('refresh_token') || undefined;
    const providerRefreshToken = params.get('provider_refresh_token') || undefined;

    (async () => {
      try {
        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (error) {
            console.error('Failed to set session from OAuth hash:', error);
            return;
          }
        }

        if (providerRefreshToken) {
          await api.system.saveGoogleToken(providerRefreshToken);
        }
      } catch (err) {
        console.error('OAuth hash processing failed:', err);
      } finally {
        window.history.replaceState(null, '', window.location.pathname + '#config');
      }
    })();
  }, []);

  useEffect(() => {
    // 1. Setup Hash Listener (Always needed for routing)
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);

    let authSubscription: any = null;

    // 2. Auth Logic
    if (DEV_BYPASS_AUTH) {
        console.log("🚧 Auth Bypassed for Development");
        // Create a mock session object
        setSession({ 
            user: { 
                id: 'dev-user-id', 
                email: 'developer@cemlab.com',
                aud: 'authenticated'
            } 
        } as any);
        setLoading(false);
    } else {
        // Real Supabase Auth
        api.auth.getSession().then(({ data: { session } }) => {
            setSession(session as any);
            setLoading(false);
        });

        const { data } = api.auth.onAuthStateChange((_event, session) => {
            setSession(session as any);
            setLoading(false);
        });
        authSubscription = data.subscription;
    }

    // Cleanup
    return () => {
        window.removeEventListener('hashchange', handleHashChange);
        if (authSubscription) authSubscription.unsubscribe();
    };
  }, []);

  if (loading) return <div className="h-screen flex items-center justify-center text-cement-500">Loading CemLab...</div>;

  if (!session && !DEV_BYPASS_AUTH) {
    return <Login />;
  }

  if (currentHash === '#config') {
      return <Configuration onBack={() => window.location.hash = ''} />;
  }
  
  if (currentHash === '#report') {
      return <Report />;
  }

  return <Dashboard />;
};

export default App;
