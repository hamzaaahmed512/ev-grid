import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { readRolesCached, type AccountRole } from '../roles';
import { dashboardDestination } from '../navigation';
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from './session-cookies';

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // These endpoints serve the same public response regardless of session.
  if (path === '/api/stations' || path === '/charging-station.mp4' || path === '/charging-connector.mp4') {
    return NextResponse.next();
  }

  const isUnder = (prefix: string) => path === prefix || path.startsWith(prefix + '/');
  const protectedPage = ['/dashboard', '/admin', '/profile', '/settings', '/vehicles', '/business', '/notifications', '/messages', '/help'].some(isUnder);
  const driverApi = ['/api/bookings','/api/vehicles','/api/sessions','/api/testing/booking','/api/stations/compatible'].some(isUnder);
  const partnerApi = isUnder('/api/workspaces/host') ? 'host' : isUnder('/api/workspaces/station') ? 'station_operator' : null;
  const protectedPath = protectedPage || driverApi || !!partnerApi || isUnder('/api/admin');
  let supabaseResponse = NextResponse.next({
    request,
  });

  // Public pages and endpoints do not need a server-side session check. The
  // browser auth client refreshes signed-in sessions when needed.
  if (!protectedPath) {
    return supabaseResponse;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (protectedPath) return new NextResponse('Authentication is not configured.', { status: 503 });
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, sessionCookieOptions(name, options, request.cookies.get(SESSION_ONLY_COOKIE)?.value === '1'))
        );
      },
    },
  });

  // Verify the JWT locally with the project's cached JWKS. getClaims() avoids
  // an Auth-server round-trip on every navigation; getUser() always makes one.
  // Symmetric-secret projects fall back to the Auth server inside getClaims().
  let userId: string | null = null;
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsData?.claims?.sub) {
    userId = claimsData.claims.sub;
  } else if (claimsError) {
    // JWKS verification failed (for example, a temporary key-fetch error).
    // Fall back to the authoritative Auth-server check rather than signing out.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }

  if (protectedPath) {
    const withCookies = (response: NextResponse) => {
      supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
      return response;
    };
    const api = isUnder('/api');
    if (!userId) return withCookies(api ? NextResponse.json({error:'Please sign in to continue.'},{status:401}) : NextResponse.redirect(new URL('/login', request.url)));
    const required: AccountRole | null = isUnder('/admin') || isUnder('/api/admin') ? 'admin'
      : isUnder('/dashboard/host') ? 'host'
      : isUnder('/dashboard/station') || isUnder('/business') ? 'station_operator'
      // The first-sign-in setup page serves drivers, hosts and stations, and checks roles itself.
      : isUnder('/dashboard/welcome') ? null
      : partnerApi || (driverApi || isUnder('/dashboard') || isUnder('/vehicles') ? 'driver' : null);
    try {
      const roles = await readRolesCached(supabase, userId);
      if (required && !roles.includes(required)) return withCookies(api
        ? NextResponse.json({error:'This action belongs to a different account portal.'},{status:403})
        : NextResponse.redirect(new URL(dashboardDestination(roles) || '/application-status',request.url)));
    } catch {
      return withCookies(new NextResponse('Account permissions are temporarily unavailable.', { status: 503 }));
    }
  }

  return supabaseResponse;
}
