import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../lib/supabase';

/**
 * notice: 'confirm-email' when the account was made but must be confirmed by email before
 * signing in; 'existing' when that email already has an account.
 */
export type SignUpResult = {
  error: string | null;
  notice: 'confirm-email' | 'existing' | null;
};

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signUp: (
    email: string,
    password: string,
  ) => Promise<SignUpResult>;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<{ error: string | null }>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let listenerRan = false;

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        listenerRan = true;
        if (!mounted) {
          return;
        }
        setSession(nextSession);
        setLoading(false);
      },
    );

    // Once the auth listener has run, ignore a late getSession() result.
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted || listenerRan) {
        return;
      }
      setSession(data.session);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<SignUpResult> => {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      return { error: error.message, notice: null };
    }
    if (data.session) {
      return { error: null, notice: null };
    }
    // No session: Supabase wants the email confirmed first. An empty identities list
    // means the email already has an account (Supabase hides that to protect privacy).
    const existing = (data.user?.identities?.length ?? 0) === 0;
    return { error: null, notice: existing ? 'existing' : 'confirm-email' };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error: error?.message ?? null };
  }, []);

  const signOut = useCallback(async () => {
    try {
      // While still signed in: this phone stops getting this account's pushes.
      const { unregisterPushToken } = await import('../lib/pushTokens');
      await unregisterPushToken();
    } catch (error) {
      console.warn('Failed to remove push token', error);
    }
    try {
      const { cancelReminders } = await import('../lib/reminders');
      await cancelReminders();
    } catch (error) {
      console.warn('Failed to cancel reminders', error);
    }
    const { signOutOfGoogle } = await import('../lib/socialSignIn');
    await signOutOfGoogle();
    const { error } = await supabase.auth.signOut();
    return { error: error?.message ?? null };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signUp,
      signIn,
      signOut,
    }),
    [session, loading, signUp, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
