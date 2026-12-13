import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * The signed-in user, verified from the session token.
 *
 * The project signs tokens with an asymmetric (ES256) key, so getClaims()
 * checks the signature locally against the cached JWKS. getUser() instead
 * makes a round trip to Supabase Auth on every call, which added roughly a
 * quarter of a second to each page and API request.
 *
 * Only token fields are available (id, email, phone, user_metadata,
 * app_metadata, role). Use supabase.auth.getUser() where a fresh server copy
 * of the user matters more than speed, such as sign-in and account pages.
 */
export async function getVerifiedUser(client: SupabaseClient): Promise<User | null> {
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    aud: Array.isArray(claims.aud) ? claims.aud[0] : claims.aud ?? 'authenticated',
    role: claims.role,
    email: claims.email,
    phone: claims.phone,
    user_metadata: claims.user_metadata ?? {},
    app_metadata: claims.app_metadata ?? {},
    created_at: '',
  } as User;
}
