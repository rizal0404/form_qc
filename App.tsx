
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
    try {
      const profile = await api.auth.getUserProfile(userId);
      setUserProfile(profile);
    } catch (err) {
      console.error("❌ Profile fetch error:", err);
      // On error, set a minimal profile but DON'T log out the user
      // The session is still valid, we just couldn't fetch the profile
      setUserProfile({ id: userId, role: 'guest', full_name: 'User' });
    }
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
      // Helper function to clear invalid session from localStorage
      const clearInvalidSession = () => {
        console.warn("🔄 Clearing invalid session from localStorage...");
        // Remove Supabase auth storage keys that might be corrupt
        const keysToRemove = Object.keys(localStorage).filter(key =>
          key.startsWith('sb-') && key.includes('-auth-token')
        );
        keysToRemove.forEach(key => {
          console.log(`  Removing: ${key}`);
          localStorage.removeItem(key);
        });
        setSession(null);
        setUserProfile(null);
        setLoading(false);
      };

      // Initial Session Load with Comprehensive Error Handling
      api.auth.getSession()
        .then((result) => {
          const { data, error } = result;
          const session = data?.session;

          if (error) {
            console.error("❌ Session retrieval error:", error.message);
            // If the error is about invalid refresh token, clear the corrupt data
            if (error.message.includes('Refresh Token') || error.message.includes('Invalid')) {
              clearInvalidSession();
            } else {
              setSession(null);
              setUserProfile(null);
              setLoading(false);
            }
            return;
          }

          setSession(session as any);
          if (session?.user) {
            // Fetch profile - errors are handled inside fetchProfile
            fetchProfile(session.user.id)
              .finally(() => setLoading(false));
          } else {
            setLoading(false);
          }
        })
        .catch((err) => {
          // Catch any unexpected errors (network issues, corrupt localStorage, etc.)
          console.error("❌ Unexpected auth error:", err);
          // Check if it's a refresh token error
          if (err?.message?.includes('Refresh Token') || err?.message?.includes('Invalid')) {
            clearInvalidSession();
          } else {
            setSession(null);
            setUserProfile(null);
            setLoading(false);
          }
        });

      // Use a ref to track processed provider tokens to avoid repeated alerts/saves
      const processedTokens = new Set<string>();

      // Listen for changes (Sign In, Sign Out, Token Refresh)
      const { data } = api.auth.onAuthStateChange(async (event, session) => {
        console.log("🔑 Auth state change:", event);

        // Handle token refresh failures - this catches the Invalid Refresh Token error
        if (event === 'TOKEN_REFRESHED') {
          // Token successfully refreshed, just update session if needed
          if (session) setSession(session as any);
          return;
        }

        // Handle initial session event which may contain errors
        if (event === 'INITIAL_SESSION') {
          // If no session on initial load and we're still loading, set loading false
          if (!session && loading) {
            setSession(null);
            setLoading(false);
          }
          return;
        }

        // Handle sign out (including forced sign out due to invalid tokens)
        if (event === 'SIGNED_OUT') {
          setSession(null);
          setUserProfile(null);
          setLoading(false);
          return;
        }

        setSession(session as any);

        if (session?.user) {
          // If event is SIGNED_IN (new login), we fetch profile.
          // We do NOT set loading(true) here aggressively to avoid unmounting the app on minor updates.
          await fetchProfile(session.user.id);
          // Ensure loading is false if it was stuck
          setLoading(false);
        } else {
          // No session
          setUserProfile(null);
          setLoading(false);
        }

        // --- GOOGLE TOKEN CAPTURE (GLOBAL) ---
        // This must be here to catch the token even if the user is redirected or treated as a "Guest" initially.
        if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
          const token = session.provider_refresh_token;

          // Check if we already processed this specific token to avoid multiple alerts
          if (processedTokens.has(token)) {
            console.log("⏭️ Google token already processed, skipping.");
            return;
          }

          processedTokens.add(token);
          console.log("Found Google Refresh Token (New), attempting to save...");

          api.system.saveGoogleToken(token, session)
            .then(() => {
              alert("Google Account Connected Successfully! \n\nIf you are redirected to login, please sign in again as Admin to continue.");
            })
            .catch((err) => {
              console.error("Failed to save Google Token globally:", err);
              // Only alert if it's not a common/expected error to reduce noise
              if (!err.message?.includes('timeout')) {
                alert("Failed to save Google Connection: " + err.message);
              }
              // Remove from processed set so user can try again if they want
              processedTokens.delete(token);
            });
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
