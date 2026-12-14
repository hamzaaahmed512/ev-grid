import { NextResponse, type NextRequest } from 'next/server';
import { commerceVisible, isCommercePath } from './lib/commerce-visibility';
import { MAINTENANCE_COOKIE, maintenanceEnabled, validPreviewToken } from './lib/maintenance';
import { updateSession } from './lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (['/maintenance', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/sw.js'].includes(pathname)) return NextResponse.next();
  if (maintenanceEnabled && !pathname.startsWith('/api/') && !pathname.startsWith('/_next/')
      && pathname !== '/charging-station.mp4' && pathname !== '/charging-connector.mp4'
      && !await validPreviewToken(request.cookies.get(MAINTENANCE_COOKIE)?.value)) {
    return NextResponse.redirect(new URL('/maintenance', request.url), { headers: { 'Cache-Control': 'no-store' } });
  }
  if (!commerceVisible && isCommercePath(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public assets like .svg, .png, .jpg, .webp, .woff2
     * - app downloads (/downloads/*, *.apk), so the Android app can be downloaded even during maintenance
     */
    '/((?!_next/static|_next/image|favicon.ico|downloads/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2|apk)$).*)',
  ],
};
