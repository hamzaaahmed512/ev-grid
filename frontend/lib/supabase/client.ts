import { createBrowserClient } from '@supabase/ssr';
import { AuthError } from '@supabase/supabase-js';

export const AUTH_CONFIGURATION_ERROR = 'Sign-in is unavailable because the site’s authentication connection is not configured. Please contact the site administrator.';

export function createClient() {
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
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
