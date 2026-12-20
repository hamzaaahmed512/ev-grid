import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { AuthError } from '@supabase/supabase-js';
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from './session-cookies';

export function useSessionOnlyCookies() {
  return parseCookieHeader(document.cookie).some(({ name, value }) => name === SESSION_ONLY_COOKIE && value === '1');
}

export function setSessionOnlyCookies(sessionOnly: boolean) {
  document.cookie = serializeCookieHeader(SESSION_ONLY_COOKIE, sessionOnly ? '1' : '', {
    path: '/',
    sameSite: 'lax',
    secure: location.protocol === 'https:',
    maxAge: sessionOnly ? undefined : 0,
  });
}

export const AUTH_CONFIGURATION_ERROR = 'Sign-in is unavailable because the site’s authentication connection is not configured. Please contact the site administrator.';

export function createClient() {
  // Supabase's invitation link returns to the site with type=invite in the
  // fragment. Capture it before the auth client consumes and clears the URL.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.hash.slice(1)).get('type') === 'invite') {
    window.sessionStorage.setItem(window.location.pathname === '/accept-invite' ? 'evgrid-invite-link-opened' : 'evgrid-pending-invite', String(Date.now()));
  }
  if (typeof window !== 'undefined' && window.location.pathname === '/login') {
    window.sessionStorage.removeItem('evgrid-pending-invite');
    window.sessionStorage.removeItem('evgrid-invite-link-opened');
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

  if (!supabaseUrl || !supabaseAnonKey) {
    // During static prerendering env vars may be absent; return a no-op stub
    // so the build doesn't crash. All real auth calls happen client-side at runtime.
    const client = createBrowserClient('https://placeholder.supabase.co', 'placeholder-key', {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async () => new Response(JSON.stringify({message: AUTH_CONFIGURATION_ERROR}), {status:503,headers:{'Content-Type':'application/json'}}),
      },
    });
    // OAuth can redirect without making a fetch request. Block that path too.
    client.auth.signInWithOAuth = async ({provider}) => ({data:{provider,url:null},error:new AuthError(AUTH_CONFIGURATION_ERROR)});
    return client;
  }

  return createBrowserClient(supabaseUrl, supabaseAnonKey, {
    ...(typeof document !== 'undefined' && {
      cookies: {
        getAll: () => parseCookieHeader(document.cookie),
        setAll(cookiesToSet) {
          const sessionOnly = useSessionOnlyCookies();
          for (const { name, value, options } of cookiesToSet) {
            document.cookie = serializeCookieHeader(name, value, sessionCookieOptions(name, options, sessionOnly));
          }
        },
      },
    }),
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
