'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CheckCircle2, LockKeyhole } from 'lucide-react';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import { ErrorNotice, LoadingState } from '@/components/Interface';
import { createClient } from '@/lib/supabase/client';

type InviteState = 'verifying' | 'ready' | 'invalid' | 'complete';

export default function AcceptInvitePage() {
  const [state, setState] = useState<InviteState>('verifying');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const verificationStarted = useRef(false);

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    async function verifyInvite() {
      const supabase = createClient();
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const tokenHash = query.get('token_hash');
      const code = query.get('code');
      const accessToken = fragment.get('access_token');
      const refreshToken = fragment.get('refresh_token');
      const openedAt = Number(window.sessionStorage.getItem('evgrid-invite-link-opened'));
      const verifiedByCallback = query.get('verified') === '1' || (openedAt > 0 && Date.now() - openedAt < 10 * 60_000);

      try {
        if (tokenHash) {
          const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });
          if (verifyError) throw verifyError;
        } else if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else if (accessToken && refreshToken) {
          // Default Supabase invitation emails return the new session in the
          // fragment, which is invisible to the server and middleware.
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionError) {
            // The browser auth client may already have consumed the same
            // one-time fragment while its initial session was loading.
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw sessionError;
          }
        } else if (!verifiedByCallback) {
          throw new Error('The invitation link is missing its verification details.');
        }

        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user) throw userError ?? new Error('The invitation session could not be verified.');
        window.sessionStorage.removeItem('evgrid-invite-link-opened');
        // Remove tokens from the address bar after they have been exchanged.
        window.history.replaceState(null, '', '/accept-invite');
        setEmail(user.email ?? '');
        setState('ready');
      } catch (cause) {
        window.sessionStorage.removeItem('evgrid-invite-link-opened');
        setError((cause as Error).message || 'This invitation link is invalid or has expired.');
        setState('invalid');
      }
    }
    void verifyInvite();
  }, []);

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (password !== confirmation) {
      setError('Your passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      window.sessionStorage.removeItem('evgrid-pending-invite');
      window.sessionStorage.removeItem('evgrid-invite-link-opened');
      await supabase.auth.signOut({ scope: 'local' });
      setState('complete');
    } catch (cause) {
      setError((cause as Error).message || 'Your password could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PublicSiteHeader />
    <main id="public-content" className="container standalone-page">
      <section className="ui-reset-card">
        <span className="ui-dialog-symbol" aria-hidden="true">{state === 'complete' ? <CheckCircle2 size={27} /> : <LockKeyhole size={27} />}</span>
        <div className="eyebrow">EV GRID INVITATION</div>
        <h1>{state === 'complete' ? 'Account ready' : 'Set up your password'}</h1>
        {state === 'verifying' ? <LoadingState label="Verifying your invitation…" /> : state === 'invalid' ? <>
          <ErrorNotice message={error} />
          <p>Ask the person who invited you to send a fresh invitation.</p>
          <Link href="/login" className="btn btn-primary">Go to sign in</Link>
        </> : state === 'complete' ? <>
          <p>Your account is ready. Sign in with your email and new password.</p>
          <Link href="/login" className="btn btn-primary">Go to sign in</Link>
        </> : <>
          <p>Your invitation for {email} is verified. Choose a password to finish setting up your account.</p>
          {error && <ErrorNotice message={error} />}
          <form onSubmit={finish}>
            <label className="form-field"><span>New password</span><input required minLength={12} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
            <label className="form-field"><span>Confirm new password</span><input required minLength={12} type="password" autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
            <button className="btn btn-primary full" disabled={busy}>{busy ? 'Saving…' : 'Finish account setup'}</button>
          </form>
        </>}
      </section>
    </main>
  </>;
}
