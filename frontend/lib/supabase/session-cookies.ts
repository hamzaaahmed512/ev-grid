import type { CookieOptions } from '@supabase/ssr';

export const SESSION_ONLY_COOKIE = 'evgrid-session-only';

export function sessionCookieOptions(name: string, options: CookieOptions, sessionOnly: boolean): CookieOptions {
  // Preserve expiration on deletions and leave PKCE cookies on their usual lifecycle.
  if (!sessionOnly || !/^sb-.*-auth-token(?:\.\d+)?$/.test(name) || (options.maxAge ?? 0) <= 0) {
    return options;
  }
  return { ...options, maxAge: undefined, expires: undefined };
}
