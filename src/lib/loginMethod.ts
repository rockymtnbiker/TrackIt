import type { User } from '@supabase/supabase-js';

export type LoginMethod = 'email' | 'apple' | 'google';

/**
 * How someone signs in, from the providers list (not provider, which is only the first one).
 * Anyone with a password counts as email, even with Apple or Google linked too.
 */
export function loginMethodOf(user: User | null | undefined): LoginMethod {
  const meta = user?.app_metadata ?? {};
  const list: unknown[] = Array.isArray(meta.providers) ? meta.providers : [meta.provider];
  if (list.includes('email')) {
    return 'email';
  }
  if (list.includes('apple')) {
    return 'apple';
  }
  if (list.includes('google')) {
    return 'google';
  }
  return 'email';
}

export function loginMethodLabel(method: LoginMethod): string {
  if (method === 'apple') {
    return 'Apple';
  }
  if (method === 'google') {
    return 'Google';
  }
  return 'Email';
}
