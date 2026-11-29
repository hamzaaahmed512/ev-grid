import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { readRoles, type AccountRole } from '../roles';

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isUnder = (prefix: string) => path === prefix || path.startsWith(prefix + '/');
  const protectedPath = ['/dashboard', '/admin', '/profile', '/vehicles', '/business', '/notifications'].some(isUnder);
  let supabaseResponse = NextResponse.next({
    request,
  });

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
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refreshing the auth token using getUser()
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (protectedPath) {
    const withCookies = (response: NextResponse) => {
      supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
      return response;
    };
    if (!user) return withCookies(NextResponse.redirect(new URL('/login', request.url)));
    const required: AccountRole = isUnder('/admin') ? 'admin'
      : isUnder('/dashboard/host') ? 'host'
      : (isUnder('/dashboard/station')||isUnder('/business')) ? 'station_operator' : 'driver';
    try {
      const roles = await readRoles(supabase, user.id);
      if (!roles.includes(required)) return withCookies(new NextResponse('An approved role is required for this workspace.', { status: 403 }));
    } catch {
      return withCookies(new NextResponse('Account permissions are temporarily unavailable.', { status: 503 }));
    }
  }

  return supabaseResponse;
}
