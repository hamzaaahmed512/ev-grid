'use client';

/**
 * AuthContext — standardized on native Supabase Auth sessions.
 * Manages Supabase cookie-based sessions, auto-token refresh,
 * onAuthStateChange listeners, and eliminates manual localStorage JWT conflicts.
 */

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import { createClient, setSessionOnlyCookies, useSessionOnlyCookies } from './supabase/client';
import type { ApiUser, UserProfileUpdateInput } from './api';
import { readRoles, type AccountRole } from './roles';
import { currentPartnerReturn } from './partner-return';
import { currentReservationReturn } from './reservation-return';
import { ownerQueryClient } from './query-client';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AuthState {
  /** null = loading, undefined = not logged in, ApiUser = logged in */
  user: ApiUser | null | undefined;
  session: Session | null;
  roles: AccountRole[];
  rolesLoading: boolean;
  rolesError: string | null;
  /** True until initial session hydration from Supabase completes */
  loading: boolean;
  /** Sign up with email & password */
  signup(name: string, email: string, password: string): Promise<string | null>;
  /** Log in with email & password */
  login(email: string, password: string, rememberMe?: boolean): Promise<string | null>;
  /** Trigger Supabase Google OAuth redirect */
  googleLogin(): Promise<string | null>;
  /** Update user profile attributes in Supabase user metadata */
  updateProfile(data: UserProfileUpdateInput): Promise<string | null>;
  /** Refresh current user profile */
  refreshUser(): Promise<ApiUser | null>;
  /** Log out and clear Supabase session */
  logout(): Promise<void>;
}

// ── User Mapping Helper ───────────────────────────────────────────────────────

export function mapSupabaseUser(user: SupabaseUser | null | undefined): ApiUser | null {
  if (!user) return null;

  const metadata = user.user_metadata || {};
  const name =
    metadata.full_name ||
    metadata.name ||
    user.email?.split('@')[0] ||
    'EV Driver';

  return {
    id: user.id,
    name,
    email: user.email || '',
    phone: user.phone || metadata.phone || null,
    city: metadata.city || null,
    profile_image_url: metadata.avatar_url || metadata.picture || metadata.profile_image_url || null,
    role: null,
    created_at: user.created_at,
    updated_at: user.updated_at || null,
  };
}

// ── Context ───────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [supabase] = useState(() => createClient());
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<ApiUser | null | undefined>(null);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<AccountRole[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [rolesUser, setRolesUser] = useState<string | null>(null);
  const cachedUserId = useRef<string | null>(null);

  const sessionUserId = session?.user.id ?? null;

  useEffect(() => {
    let cancelled = false;
    setRolesError(null);

    if (!sessionUserId) {
      setRoles([]);
      setRolesUser(null);
      setRolesLoading(false);
      return;
    }

    // Token refreshes replace the session object but keep the same user. Do not
    // clear/reload roles in that case: flipping rolesLoading back to true makes
    // BusinessGuard unmount the current page, which can restart its fetch and
    // create a fetch → refresh → remount loop.
    if (rolesUser === sessionUserId) {
      setRolesLoading(false);
      return;
    }

    setRoles([]);
    setRolesLoading(true);
    readRoles(supabase, sessionUserId).then(value => {
      if (!cancelled) setRoles(value);
    }).catch(error => {
      if (!cancelled) setRolesError(error.message);
    }).finally(() => {
      if (!cancelled) {
        setRolesUser(sessionUserId);
        setRolesLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [supabase, sessionUserId, rolesUser]);

  // Initial session hydration and onAuthStateChange listener
  useEffect(() => {
    let mounted = true;

    async function hydrateSession() {
      try {
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession();

        if (mounted) {
          cachedUserId.current = initialSession?.user.id ?? null;
          setSession(initialSession);
          setUser(initialSession ? mapSupabaseUser(initialSession.user) : undefined);
          setLoading(false);
        }
      } catch (err) {
        console.error('Failed to hydrate Supabase auth session:', err);
        if (mounted) {
          setUser(undefined);
          setLoading(false);
        }
      }
    }

    hydrateSession();

    // Listen to native Supabase session events
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, currentSession) => {
      if (!mounted) return;
      const nextUserId = currentSession?.user.id ?? null;
      // Never let one account see another account's cached portal data.
      if (event === 'SIGNED_OUT' || (nextUserId && cachedUserId.current && nextUserId !== cachedUserId.current)) {
        ownerQueryClient.clear();
      }
      cachedUserId.current = nextUserId;
      setSession(currentSession);
      setUser(currentSession ? mapSupabaseUser(currentSession.user) : undefined);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const refreshUser = useCallback(async (): Promise<ApiUser | null> => {
    try {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      const mapped = mapSupabaseUser(currentUser);
      setUser(mapped || undefined);
      return mapped;
    } catch {
      return null;
    }
  }, [supabase]);

  const signup = useCallback(
    async (name: string, email: string, password: string): Promise<string | null> => {
      try {
        const { data: { user: invitedUser } } = await supabase.auth.getUser();
        if (invitedUser?.email?.toLowerCase() === email.trim().toLowerCase()) {
          // Following an invitation verifies the address and signs the user in.
          // Set the password on that account instead of signing up a second time.
          const { error } = await supabase.auth.updateUser({
            password,
            data: { ...invitedUser.user_metadata, full_name: name, name },
          });
          return error?.message ?? null;
        }
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const returnTo = currentPartnerReturn() ?? currentReservationReturn();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: name,
              name,
              role: 'driver',
            },
            emailRedirectTo: `${origin}/api/auth/callback${returnTo ? `?next=${encodeURIComponent(returnTo)}` : ''}`,
          },
        });

        if (error) return error.message;

        // Supabase also returns no session for an address that already has an
        // invited/confirmed account, without sending another email. The UI
        // must not claim that a confirmation message was sent.
        if (!data.session) {
          return 'EMAIL_CONFIRMATION_REQUIRED';
        }

        return null;
      } catch (err: unknown) {
        return (err as Error)?.message ?? 'Signup failed. Please try again.';
      }
    },
    [supabase],
  );

  const login = useCallback(
    async (email: string, password: string, rememberMe = true): Promise<string | null> => {
      const previousSessionOnly = useSessionOnlyCookies();
      setSessionOnlyCookies(!rememberMe);
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          setSessionOnlyCookies(previousSessionOnly);
          return error.message;
        }
        return null;
      } catch (err: unknown) {
        setSessionOnlyCookies(previousSessionOnly);
        return (err as Error)?.message ?? 'Login failed. Please try again.';
      }
    },
    [supabase],
  );

  const googleLogin = useCallback(async (): Promise<string | null> => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const callback = new URL('/api/auth/callback', origin);
      const returnTo = currentPartnerReturn() ?? currentReservationReturn();
      if (/\bEVGridAndroid\/2\b/.test(window.navigator.userAgent)) {
        callback.searchParams.set('android', '1');
      }
      if (returnTo) callback.searchParams.set('next', returnTo);
      // NOTE: do NOT pass access_type:'offline' / prompt:'consent'.
      // prompt:'consent' forces Google to re-issue consent every time and is a
      // known contributor to Supabase's "Unable to exchange external code"
      // failure with PKCE flows (the single-use authorization code gets
      // replayed/voided). Supabase manages refresh tokens itself.
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callback.toString(),
        },
      });

      if (error) return error.message;
      return null;
    } catch (err: unknown) {
      return (err as Error)?.message ?? 'Google sign-in failed. Please try again.';
    }
  }, [supabase]);

  const updateProfile = useCallback(
    async (data: UserProfileUpdateInput): Promise<string | null> => {
      try {
        const updates: Record<string, unknown> = {};
        if (data.name !== undefined) updates.full_name = data.name;
        if (data.phone !== undefined) updates.phone = data.phone;
        if (data.city !== undefined) updates.city = data.city;
        if (data.profile_image_url !== undefined) updates.avatar_url = data.profile_image_url;

        const { data: updated, error } = await supabase.auth.updateUser({
          data: updates,
        });

        if (error) return error.message;
        setUser(mapSupabaseUser(updated.user));
        return null;
      } catch (err: unknown) {
        return (err as Error)?.message ?? 'Failed to update profile.';
      }
    },
    [supabase],
  );

  const logout = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setSessionOnlyCookies(false);
    ownerQueryClient.clear();
    cachedUserId.current = null;
    setSession(null);
    setUser(undefined);
  }, [supabase]);

  const memoizedUser = useMemo(
    () => (user ? { ...user, role: roles[0] || null, roles } : user),
    [user, roles],
  );

  const isRolesLoading = rolesLoading || (!!session && rolesUser !== session.user.id);

  const contextValue = useMemo<AuthState>(
    () => ({
      user: memoizedUser,
      session,
      roles,
      rolesLoading: isRolesLoading,
      rolesError,
      loading,
      signup,
      login,
      googleLogin,
      updateProfile,
      refreshUser,
      logout,
    }),
    [
      memoizedUser,
      session,
      roles,
      isRolesLoading,
      rolesError,
      loading,
      signup,
      login,
      googleLogin,
      updateProfile,
      refreshUser,
      logout,
    ],
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
