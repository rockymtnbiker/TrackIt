import { AuthError, type User } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Matches email sign-up (EmailSignUpScreen). */
export const MIN_PASSWORD = 8;

/** A light check before asking Supabase; Supabase has the final say. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export type EmailChangeResult =
  | { kind: 'changed' }
  | { kind: 'pending'; newEmail: string }
  | { kind: 'error'; message: string };

export type PasswordChangeResult = { kind: 'changed' } | { kind: 'error'; message: string };

const OFFLINE = "You're offline. Check your connection and try again.";

/** True for a request that never reached Supabase (no connection, timeout). */
function isOffline(error: unknown): boolean {
  if (error instanceof AuthError) {
    return error.name === 'AuthRetryableFetchError' || error.status === 0;
  }
  return error instanceof TypeError && /network/i.test(error.message);
}

function errorCode(error: unknown): string {
  return error instanceof AuthError ? (error.code ?? '') : '';
}

function emailMessage(error: unknown): string {
  if (isOffline(error)) {
    return OFFLINE;
  }
  const code = errorCode(error);
  const text = error instanceof Error ? error.message : '';
  if (code === 'email_exists' || /already (been )?registered|already exists/i.test(text)) {
    return 'That email is already used by another account.';
  }
  if (code === 'email_address_invalid' || code === 'validation_failed' || /invalid/i.test(text)) {
    return "That doesn't look like a valid email address.";
  }
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'Too many tries. Wait a few minutes and try again.';
  }
  return 'Could not change your email. Try again.';
}

function passwordMessage(error: unknown): string {
  if (isOffline(error)) {
    return OFFLINE;
  }
  const code = errorCode(error);
  if (code === 'same_password') {
    return 'Use a password different from your current one.';
  }
  if (code === 'weak_password') {
    return 'That password is too easy to guess. Try a longer one.';
  }
  if (code === 'reauthentication_needed') {
    return 'For your security, log out and log back in, then change your password.';
  }
  return 'Could not change your password. Try again.';
}

/**
 * Asks Supabase to change the account email. With email confirmation on, the email stays the
 * old one and user.new_email holds the new one until the link is confirmed ('pending').
 * Otherwise the email changes now and the auth listener updates the app ('changed').
 */
export async function changeEmail(newEmail: string): Promise<EmailChangeResult> {
  const email = newEmail.trim();
  try {
    const { data, error } = await supabase.auth.updateUser({ email });
    if (error) {
      return { kind: 'error', message: emailMessage(error) };
    }
    if (data.user?.email?.toLowerCase() === email.toLowerCase()) {
      return { kind: 'changed' };
    }
    return { kind: 'pending', newEmail: data.user?.new_email ?? email };
  } catch (error) {
    return { kind: 'error', message: emailMessage(error) };
  }
}

export async function changePassword(password: string): Promise<PasswordChangeResult> {
  try {
    const { error } = await supabase.auth.updateUser({ password });
    return error ? { kind: 'error', message: passwordMessage(error) } : { kind: 'changed' };
  } catch (error) {
    return { kind: 'error', message: passwordMessage(error) };
  }
}

/**
 * The account as the server has it now: picks up an email change confirmed from a link (outside
 * the app) and a pending new_email. When the email changed, the session is refreshed so the rest
 * of the app (useAuth) sees the new one too. Null when it can't be read (offline).
 */
export async function readFreshUser(sessionEmail: string | undefined): Promise<User | null> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return null;
    }
    if ((data.user.email ?? '') !== (sessionEmail ?? '')) {
      void supabase.auth.refreshSession().catch(() => undefined);
    }
    return data.user;
  } catch {
    return null;
  }
}
