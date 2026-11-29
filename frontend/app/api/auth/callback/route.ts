import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';
import { dashboardDestination } from '@/lib/navigation';
import { collaboratorErrorReturn } from '@/lib/partner-return';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const requestedNext = searchParams.get('next') ?? '/';
  const next = requestedNext.startsWith('/') && !requestedNext.startsWith('//') && !requestedNext.includes('\\') ? requestedNext : '/';
  const oauthError = searchParams.get('error');
  const oauthErrorDescription = searchParams.get('error_description');

  // Supabase redirects here with ?error=… when the OAuth provider or the
  // redirect configuration rejects the flow. Surface a readable reason.
  if (oauthError) {
    const message = (
      oauthErrorDescription || `Google sign-in failed: ${oauthError}`
    );
    return NextResponse.redirect(`${origin}${collaboratorErrorReturn(next, message)}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const {data:{user}}=await supabase.auth.getUser();
      const roles=user?await readRoles(supabase,user.id):[];
      const ownPortal=dashboardDestination(roles);
      const destination=next==='/reset-password'?next:next==='/'||next==='/login'||next.startsWith('/dashboard')||roles.some(role=>role!=='driver')?ownPortal||'/application-status':next;
      const forwardedHost = request.headers.get('x-forwarded-host');
      const isLocalEnv = process.env.NODE_ENV === 'development';
      if (isLocalEnv) {
        return NextResponse.redirect(`${origin}${destination}`);
      } else if (forwardedHost) {
        return NextResponse.redirect(`https://${forwardedHost}${destination}`);
      } else {
        return NextResponse.redirect(`${origin}${destination}`);
      }
    }
    console.error('Supabase code exchange failed:', error.message);
    // Surface the exchange failure reason to the UI (shown on the login
    // screen) instead of leaving only a server-side log.
    return NextResponse.redirect(
      `${origin}${collaboratorErrorReturn(next, 'Google verification could not be completed. Please try again. ' + error.message)}`
    );
  }

  // No code at all — Supabase never reached us with an authorization code.
  return NextResponse.redirect(
    `${origin}${collaboratorErrorReturn(next, 'No authentication code was returned. Please start Google sign-in again.')}`
  );
}
