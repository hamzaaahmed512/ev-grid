import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';
import { dashboardDestination } from '@/lib/navigation';
import { collaboratorErrorReturn } from '@/lib/partner-return';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  if (searchParams.get('android') === '1') {
    // The original WebView has the PKCE verifier cookie. Let it exchange the
    // code after Android opens the app from this browser page.
    const returnParams = new URLSearchParams(searchParams);
    returnParams.delete('android');
    const query = returnParams.toString().replaceAll('&', '&amp;');
    const intent = `intent://auth/callback?${query}#Intent;scheme=evgrid;package=com.evgrid.mobile;end`;
    return new Response(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Return to EV Grid</title><main><h1>Return to EV Grid</h1><p>Open the app to finish signing in.</p><a href="${intent}">Open EV Grid</a></main></html>`,
      { headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      } },
    );
  }
  const code = searchParams.get('code');
  const requestedNext = searchParams.get('type') === 'invite' ? '/accept-invite?verified=1' : searchParams.get('next') ?? '/';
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

  const inviteTokenHash = searchParams.get('type') === 'invite' ? searchParams.get('token_hash') : null;
  if (code || inviteTokenHash) {
    const supabase = await createClient();
    const { error } = inviteTokenHash
      ? await supabase.auth.verifyOtp({ token_hash: inviteTokenHash, type: 'invite' })
      : await supabase.auth.exchangeCodeForSession(code!);
    if (!error) {
      const {data:{user}}=await supabase.auth.getUser();
      const roles=user?await readRoles(supabase,user.id):[];
      const ownPortal=dashboardDestination(roles);
      const destination=next.startsWith('/reset-password')||next.startsWith('/accept-invite')?next:next==='/'||next==='/login'||next.startsWith('/dashboard')||roles.some(role=>role!=='driver')?ownPortal||'/application-status':next;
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
      `${origin}${collaboratorErrorReturn(next, 'Email or sign-in verification could not be completed. Please try again. ' + error.message)}`
    );
  }

  // No code at all — Supabase never reached us with an authorization code.
  return NextResponse.redirect(
    `${origin}${collaboratorErrorReturn(next, 'No authentication code was returned. Please start Google sign-in again.')}`
  );
}
