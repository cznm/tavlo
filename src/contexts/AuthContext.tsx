import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PROFILE_SELECT, type Profile } from '../lib/types';
import { normalizeUsername } from '../lib/utils';

type AuthMode = 'login' | 'signup' | 'forgot';

interface SignUpParams {
  email: string;
  password: string;
  username: string;
  displayName?: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  authModalOpen: boolean;
  authModalMode: AuthMode;
  authModalReason: string | null;
  recoveryOpen: boolean;
  authBannerError: string | null;
  dismissAuthBanner: () => void;
  closeRecoveryModal: () => void;
  openAuthModal: (mode?: AuthMode, reason?: string) => void;
  closeAuthModal: () => void;
  requireAuth: (reason?: string) => boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (params: SignUpParams) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

function parseAuthErrorFromUrl(): string | null {
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);
  const queryParams = new URLSearchParams(window.location.search);

  const errorCode = hashParams.get('error_code') || queryParams.get('error_code');
  const error = hashParams.get('error') || queryParams.get('error');
  const errorDesc = hashParams.get('error_description') || queryParams.get('error_description');

  if (!error && !errorCode && !errorDesc) return null;

  // Clean URL so stale error params don't linger across refreshes
  window.history.replaceState({}, document.title, window.location.pathname);

  if (errorCode === 'otp_expired') {
    return 'That email link has expired or was already used. Please request a new link and try again.';
  }
  if (errorDesc) {
    return decodeURIComponent(errorDesc.replace(/\+/g, ' '));
  }
  return 'The authentication link is invalid or expired. Please try again.';
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>('login');
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [authBannerError, setAuthBannerError] = useState<string | null>(() =>
    parseAuthErrorFromUrl()
  );

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Failed to load profile:', error);
      return null;
    }
    setProfile(data as unknown as Profile | null);
    return data as unknown as Profile | null;
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    // Also catch hash type=recovery directly in case it fires before listener finishes
    const rawHash = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);
    if (hashParams.get('type') === 'recovery') {
      setRecoveryOpen(true);
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user) {
        await fetchProfile(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!mounted) return;
      setSession(newSession);

      if (event === 'PASSWORD_RECOVERY') {
        setAuthModalOpen(false);
        setRecoveryOpen(true);
      }

      if (newSession?.user) {
        const loaded = await fetchProfile(newSession.user.id);
        if (!loaded) {
          setTimeout(() => {
            if (mounted && newSession.user) {
              void fetchProfile(newSession.user.id);
            }
          }, 500);
        }
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const dismissAuthBanner = useCallback(() => {
    setAuthBannerError(null);
  }, []);

  const closeRecoveryModal = useCallback(() => {
    setRecoveryOpen(false);
  }, []);

  const openAuthModal = useCallback((mode: AuthMode = 'login', reason?: string) => {
    setAuthModalMode(mode);
    setAuthModalReason(reason ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalReason(null);
  }, []);

  const requireAuth = useCallback(
    (reason?: string) => {
      if (!isSupabaseConfigured) {
        openAuthModal('login', 'Connect your Supabase project in .env first to enable accounts.');
        return false;
      }
      if (!session?.user) {
        openAuthModal('login', reason ?? 'Sign in to continue.');
        return false;
      }
      return true;
    },
    [session, openAuthModal]
  );

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured yet. Add your URL and anon key to .env.' };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message };
    setAuthModalOpen(false);
    setAuthModalReason(null);
    return { error: null };
  }, []);

  const signUp = useCallback(
    async ({ email, password, username, displayName }: SignUpParams) => {
      if (!isSupabaseConfigured) {
        return { error: 'Supabase is not configured yet. Add your URL and anon key to .env.' };
      }
      const cleanUsername = normalizeUsername(username);
      const { data: available, error: availErr } = await supabase.rpc('is_username_available', {
        target_username: cleanUsername,
      });

      if (availErr) {
        return {
          error: availErr.message.includes('function')
            ? 'Run supabase/schema.sql in your Supabase SQL Editor first.'
            : availErr.message,
        };
      }
      if (!available) {
        return { error: `The username @${cleanUsername} is already taken.` };
      }

      const cleanDisplay = (displayName?.trim() || cleanUsername).slice(0, 40);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            username: cleanUsername,
            display_name: cleanDisplay,
          },
        },
      });

      if (error) return { error: error.message };

      if (!data.session) {
        return { error: null, needsConfirmation: true };
      }

      setAuthModalOpen(false);
      setAuthModalReason(null);
      return { error: null, needsConfirmation: false };
    },
    []
  );

  const resetPassword = useCallback(async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured yet. Add your URL and anon key to .env.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured yet.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    await fetchProfile(session.user.id);
  }, [session, fetchProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      configured: isSupabaseConfigured,
      authModalOpen,
      authModalMode,
      authModalReason,
      recoveryOpen,
      authBannerError,
      dismissAuthBanner,
      closeRecoveryModal,
      openAuthModal,
      closeAuthModal,
      requireAuth,
      signIn,
      signUp,
      resetPassword,
      updatePassword,
      signOut,
      refreshProfile,
    }),
    [
      session,
      profile,
      loading,
      authModalOpen,
      authModalMode,
      authModalReason,
      recoveryOpen,
      authBannerError,
      dismissAuthBanner,
      closeRecoveryModal,
      openAuthModal,
      closeAuthModal,
      requireAuth,
      signIn,
      signUp,
      resetPassword,
      updatePassword,
      signOut,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
