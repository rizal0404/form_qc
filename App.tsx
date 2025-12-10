
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Configuration } from './pages/Configuration';
import { Report } from './pages/Report';
import { api } from './services/api';
import { UserProfile } from './types';
import { supabase } from './services/supabaseClient';

// --- DEVELOPMENT CONFIG ---
// Set to true to skip the Login screen and go straight to Dashboard
const DEV_BYPASS_AUTH = false; 

const App = () => {
  const [session, setSession] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Simple Router based on Hash
  const [currentHash, setCurrentHash] = useState(window.location.hash);

  const fetchProfile = async (userId: string) => {
    const profile = await api.auth.getUserProfile(userId);
    setUserProfile(profile);
  };

  useEffect(() => {
    // 1. Setup Hash Listener (Always needed for routing)
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener('hashchange', handleHashChange);

    let authSubscription: any = null;

    // 2. Auth Logic
    if (DEV_BYPASS_AUTH) {
        console.log("🚧 Auth Bypassed for Development");
        // Create a mock session object
        const mockUser = { id: 'dev-user-id', email: 'developer@cemlab.com', aud: 'authenticated' };
        setSession({ user: mockUser } as any);
        setUserProfile({ id: 'dev-user-id', role: 'admin', full_name: 'Dev Admin' });
        setLoading(false);
    } else {
        // Real Supabase Auth
        api.auth.getSession().then(({ data: { session } }) => {
            setSession(session as any);
            if (session?.user) {
              fetchProfile(session.user.id).then(() => setLoading(false));
            } else {
              setLoading(false);
            }
        });

        const { data } = api.auth.onAuthStateChange((_event, session) => {
            setSession(session as any);
            if (session?.user) {
              setLoading(true); // Show loader while fetching profile
              fetchProfile(session.user.id).then(() => setLoading(false));
            } else {
              setUserProfile(null);
              setLoading(false);
            }
        });
        authSubscription = data.subscription;
    }

    // Cleanup
    return () => {
        window.removeEventListener('hashchange', handleHashChange);
        if (authSubscription) authSubscription.unsubscribe();
    };
  }, []);

  // 3. Realtime Profile Updates
  // This ensures that if an Admin updates the role in Supabase, the user sees it immediately
  useEffect(() => {
    if (!session?.user) return;

    const channel = supabase
      .channel('profile_updates')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_profiles',
          filter: `id=eq.${session.user.id}`,
        },
        (payload) => {
          console.log('Profile updated realtime:', payload.new);
          setUserProfile(payload.new as UserProfile);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session]);

  if (loading) return <div className="h-screen flex items-center justify-center text-cement-500 font-medium">Loading CemLab...</div>;

  if (!session && !DEV_BYPASS_AUTH) {
    return <Login />;
  }

  // --- Role Based Routing ---

  if (currentHash === '#config') {
      // Only Admin can access configuration
      if (userProfile?.role === 'admin') {
          return <Configuration onBack={() => window.location.hash = ''} />;
      } else {
          // Redirect unauthorized users back to dashboard
          window.location.hash = '';
          return null; 
      }
  }
  
  if (currentHash === '#report') {
      return <Report userProfile={userProfile} />;
  }

  return <Dashboard userProfile={userProfile} />;
};

export default App;
