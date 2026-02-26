
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { LandingPage } from './pages/LandingPage';
import { Configuration } from './pages/Configuration';
import { Report } from './pages/Report';
import { DataQA } from './pages/DataQA';
import { OfflineData } from './pages/OfflineData';
import { Legal } from './pages/Legal';
import { MobileDashboard } from './pages/mobile/MobileDashboard';
import { MobileLogin } from './pages/mobile/MobileLogin';
import { api } from './services/apiProvider';
import { UserProfile } from './types';
import { supabase } from './services/supabaseClient';
import { ToastProvider } from './components/Toast';
import { ThemeProvider } from './components/ThemeProvider';
import { PermissionService } from './services/permissions';

// --- DEVELOPMENT CONFIG ---
// Set to true to skip the Login screen and go straight to Dashboard
const DEV_BYPASS_AUTH = false;

const App = () => {
  const [session, setSession] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Simple Router based on Hash
  const [currentHash, setCurrentHash] = useState(window.location.hash);

  // Refs for deduplication: prevent spam requests on repeated SIGNED_IN events
  const profileInFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchedUserIdRef = useRef<string | null>(null);
  // Ref to track current profile (avoids stale closure in auth listener)
  const userProfileRef = useRef<UserProfile | null>(null);

  const fetchProfile = async (userId: string): Promise<void> => {
    // Skip if already fetching for the same user (deduplication)
    if (profileInFlightRef.current && lastFetchedUserIdRef.current === userId) {
      console.log("⏭️ Profile fetch already in-flight for this user, skipping duplicate");
      return profileInFlightRef.current;
    }

    const fetchPromise = (async () => {
      try {
        const profile = await api.auth.getUserProfile(userId);
        setUserProfile(profile);
        userProfileRef.current = profile; // Update ref for stale closure fix
        lastFetchedUserIdRef.current = userId;
      } catch (err) {
        console.error("❌ Profile fetch error:", err);
        // CRITICAL FIX: Preserve existing profile if available, only fallback to guest if null
        // This prevents admin/operator from being downgraded to guest on timeout/error
        setUserProfile(prev => {
          const preserved = prev ?? { id: userId, role: 'guest' as const, full_name: 'User' };
          userProfileRef.current = preserved; // Keep ref in sync
          return preserved;
        });
      }
    })();

    profileInFlightRef.current = fetchPromise;
    await fetchPromise;
    profileInFlightRef.current = null;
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

        // Handle initial session event - skip completely
        // Initial load is already handled by getSession() above, so we ignore this event
        // to avoid race conditions and stale closure issues
        if (event === 'INITIAL_SESSION') {
          return;
        }

        // Handle sign out (including forced sign out due to invalid tokens)
        if (event === 'SIGNED_OUT') {
          api.auth.clearProfileCache(); // Clear cached profile on sign out
          setSession(null);
          setUserProfile(null);
          setLoading(false);
          return;
        }

        setSession(session as any);

        if (session?.user) {
          // If event is SIGNED_IN (new login), we fetch profile.
          // OPTIMIZATION: Skip refetch if we already have this user's profile
          // Use ref instead of state to avoid stale closure problem
          const currentProfile = userProfileRef.current;
          const alreadyHaveProfile = currentProfile?.id === session.user.id;
          const alreadyFetched = lastFetchedUserIdRef.current === session.user.id;

          if (alreadyHaveProfile || alreadyFetched) {
            console.log("⏭️ Profile already loaded for this user, skipping refetch");
            setLoading(false);
            // Continue to check for Google Sheets token below
          } else {
            // We do NOT set loading(true) here aggressively to avoid unmounting the app on minor updates.
            await fetchProfile(session.user.id);
            // Ensure loading is false if it was stuck
            setLoading(false);
          }
        } else {
          // No session
          setUserProfile(null);
          userProfileRef.current = null;
          setLoading(false);
        }

        // --- GOOGLE SHEETS TOKEN CAPTURE (ONLY FOR GOOGLE SHEETS OAUTH) ---
        // This ONLY captures tokens when user connects Google Sheets from Configuration page.
        // Normal Google login should NOT save the provider_refresh_token.
        if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
          const token = session.provider_refresh_token;

          // IMPORTANT: Only capture token if this is a Google Sheets OAuth flow
          // Detect by checking if we came from #config page (where "Connect Google Account" button is)
          const currentHash = window.location.hash;
          const isGoogleSheetsOAuth = currentHash.includes('config') ||
            sessionStorage.getItem('cemlab_pending_sheets_oauth') === 'true';

          if (!isGoogleSheetsOAuth) {
            console.log("⏭️ Provider token found but not from Sheets OAuth flow, skipping save.");
            return;
          }

          // Clear the pending flag
          sessionStorage.removeItem('cemlab_pending_sheets_oauth');

          // Check if we already processed this specific token to avoid multiple alerts
          if (processedTokens.has(token)) {
            console.log("⏭️ Google Sheets token already processed, skipping.");
            return;
          }

          processedTokens.add(token);
          console.log("📊 Found Google Sheets Refresh Token, attempting to save...");

          // Use setTimeout to run non-blocking and exit the auth event callstack
          // This prevents triggering additional auth recovers/refreshes
          setTimeout(() => {
            // DEBUG: Log what we're sending
            console.log("🔍 DEBUG saveGoogleToken:", {
              hasToken: !!token,
              tokenLength: token?.length,
              hasSession: !!session,
              hasAccessToken: !!session?.access_token,
              accessTokenLength: session?.access_token?.length,
              userEmail: session?.user?.email
            });

            api.system.saveGoogleToken(token, session)
              .then(() => {
                alert("Google Account Connected Successfully!");
              })
              .catch((err) => {
                console.error("Failed to save Google Sheets Token:", err);
                // Only alert if it's not a common/expected error to reduce noise
                if (!err.message?.includes('timeout')) {
                  alert("Failed to save Google Connection: " + err.message);
                }
                // Remove from processed set so user can try again if they want
                processedTokens.delete(token);
              });
          }, 0);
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
  // NOTE: Only works when Supabase client is available (not in REST-only VPS mode)
  useEffect(() => {
    if (!session?.user || !supabase) return;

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

  const renderContent = () => {
    // --- Mobile Routes (Accessible via #mobile) ---
    if (currentHash.startsWith('#mobile')) {
      if (!session && !DEV_BYPASS_AUTH) {
        return <MobileLogin />;
      }
      return <MobileDashboard userProfile={userProfile} />;
    }

    // --- Public Routes (Accessible without session) ---
    if (currentHash === '#privacy') {
      return <Legal type="privacy" onBack={() => window.location.hash = ''} />;
    }

    if (currentHash === '#terms') {
      return <Legal type="terms" onBack={() => window.location.hash = ''} />;
    }

    if (!session && !DEV_BYPASS_AUTH) {
      if (currentHash === '#login') {
        return <Login />;
      }
      return <LandingPage />;
    }

    // --- Protected Routes (Require Session) ---
    // Create permission service for granular access control
    const permissions = new PermissionService(userProfile);

    if (currentHash === '#config') {
      // Admin has full access, Manager can access if granted
      if (permissions.canView('configuration')) {
        // Refresh callback for when current user's permissions are updated
        const refreshCurrentUserProfile = async () => {
          if (session?.user?.id) {
            await fetchProfile(session.user.id);
          }
        };
        return (
          <Configuration
            onBack={() => window.location.hash = ''}
            userProfile={userProfile ? { id: userProfile.id } : undefined}
            onRefreshUserProfile={refreshCurrentUserProfile}
          />
        );
      } else {
        // Redirect unauthorized users back to dashboard
        window.location.hash = '';
        return null;
      }
    }

    // Data QA - Based on granular permissions
    if (currentHash === '#data-qa') {
      if (permissions.canView('data_qa')) {
        return <DataQA userProfile={userProfile} />;
      } else {
        window.location.hash = '';
        return null;
      }
    }

    // Offline Data Entry - Available to everyone
    if (currentHash === '#offline-entry') {
      return <OfflineData />;
    }

    if (currentHash.startsWith('#report')) {
      return <Report userProfile={userProfile} />;
    }


    // Analysis Route - accessible if granular permission exists (even for guest)
    if (currentHash.startsWith('#analysis')) {
      if (permissions.canView('analysis')) {
        return <Dashboard userProfile={userProfile} />;
      }
    }

    // Default Fallback for Guest: redirect to Report if they try to access Dashboard or other restricted areas
    if (userProfile?.role === 'guest' && !currentHash.startsWith('#analysis') && !currentHash.startsWith('#report')) {
      window.location.hash = '#report';
      return null;
    }

    return <Dashboard userProfile={userProfile} />;
  };

  return (
    <ThemeProvider>
      <ToastProvider>
        {renderContent()}
      </ToastProvider>
    </ThemeProvider>
  );
};


export default App;
