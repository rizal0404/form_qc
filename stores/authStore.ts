import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { UserProfile } from '../types';

interface AuthState {
    session: any | null;
    userProfile: UserProfile | null;
    loading: boolean;
    setSession: (session: any | null) => void;
    setUserProfile: (profile: UserProfile | null) => void;
    setLoading: (loading: boolean) => void;
    logout: () => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            session: null,
            userProfile: null,
            loading: true,
            setSession: (session) => set({ session }),
            setUserProfile: (userProfile) => set({ userProfile }),
            setLoading: (loading) => set({ loading }),
            logout: () => set({ session: null, userProfile: null, loading: false }),
        }),
        {
            name: 'cemlab-auth-store',
            // Only persist userProfile for faster initial render (session is re-validated via Supabase)
            partialize: (state) => ({ userProfile: state.userProfile }),
        }
    )
);
