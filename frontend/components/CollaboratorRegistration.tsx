'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Building2, CheckCircle, Home, Mail, ShieldCheck } from 'lucide-react';
import PublicSiteHeader from './PublicSiteHeader';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import type { PartnerKind } from '@/lib/partner-schema';

export default function CollaboratorRegistration({ kind, initialError }: { kind: PartnerKind; initialError?: string }) {
  const [client] = useState(createClient);
  const auth = useAuth();
  const [existing, setExisting] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState(initialError || '');
  const [notice, setNotice] = useState('');
  const destination = `/register/${kind}`;
  const title = kind === 'host' ? 'Charging Host' : 'Station Owner';
  const Icon = kind === 'host' ? Home : Building2;

  useEffect(() => {
    if (auth.user && auth.session?.user.email_confirmed_at) window.location.replace(destination);
  }, [auth.user, auth.session, destination]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function requestEmail(event?: FormEvent) {
    event?.preventDefault();
    if (busy || cooldown) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: requestError } = await client.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: {
          shouldCreateUser: !existing,
          data: existing ? undefined : { full_name: name.trim(), name: name.trim(), role: 'driver' },
          emailRedirectTo: `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(destination)}`,
        },
      });
      if (requestError) throw requestError;
      setRequested(true); setCooldown(60);
      setNotice('Verification email requested. Check your inbox and spam folder for a link or verification code.');
    } catch (err) { setError((err as Error).message || 'Unable to request verification. Please try again.'); }
    finally { setBusy(false); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: verifyError } = await client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
      if (verifyError) throw verifyError;
      if (!data.session || !data.user?.email_confirmed_at) throw new Error('Your email could not be verified. Request a new verification email.');
      window.location.replace(destination);
    } catch (err) { setError((err as Error).message || 'The code is invalid or expired. Please try again.'); }
    finally { setBusy(false); }
  }

  return <><PublicSiteHeader active="Collaborator"/><main id="public-content" tabIndex={-1} className="collaborator-registration container">
    <section className="collaborator-intro">
      <Link className="back-link" href="/become-a-partner"><ArrowLeft size={16}/> All collaborator options</Link>
      <div className="marketing-icon"><Icon size={28}/></div>
      <div className="eyebrow">{title.toUpperCase()} REGISTRATION</div>
      <h1>Start your journey<br/>as a <em>{title.toLowerCase()}.</em></h1>
      <p>First, verify your email. Then complete your private {kind === 'host' ? 'host' : 'business and station'} application using your EV Grid account.</p>
      <ol className="collaborator-registration-steps">
        <li><span>1</span><div><strong>Verify your email</strong><small>Confirm that this address belongs to you.</small></div></li>
        <li><span>2</span><div><strong>Complete your application</strong><small>Add your information, documents and charger details.</small></div></li>
        <li><span>3</span><div><strong>Receive a review decision</strong><small>Partner access opens only after approval.</small></div></li>
      </ol>
    </section>
    <section className="card collaborator-registration-card">
      <span className="partner-private"><ShieldCheck size={17}/> Collaborator registration</span>
      <h2>{requested ? 'Check your email' : existing ? 'Use your existing account' : 'Register as a collaborator'}</h2>
      <p>{requested ? `Continue with the verification email for ${email}.` : 'Email verification keeps your application linked to the right account. No separate driver account is needed.'}</p>
      {error && <div className="partner-alert" role="alert">{error}</div>}
      {notice && <div className="collaborator-notice" role="status"><CheckCircle size={18}/><span>{notice}</span></div>}
      {!requested ? <form onSubmit={requestEmail}>
        {!existing && <label className="form-field"><span>Full name</span><input required name="name" autoComplete="name" minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} disabled={busy} placeholder="Your full name"/></label>}
        <label className="form-field"><span>Email address</span><input required type="email" name="email" autoComplete="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} disabled={busy} placeholder="you@example.com"/></label>
        <button className="btn btn-primary full" disabled={busy || cooldown > 0}>{busy ? 'Requesting verification…' : cooldown ? `Request again in ${cooldown}s` : 'Verify my email'}<Mail size={17}/></button>
        <button type="button" className="link-button" disabled={busy} onClick={() => { setExisting(value => !value); setError(''); }}>{existing ? 'New to EV Grid? Register with your email' : 'Already have an EV Grid account? Continue with it'}</button>
      </form> : <>
        <p className="small-note">Open the secure link in your email. If the email includes a code instead, enter it below.</p>
        <form onSubmit={verify}>
          <label className="form-field"><span>Email verification code</span><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" minLength={6} maxLength={8} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} disabled={busy} placeholder="Enter your code"/></label>
          <button className="btn btn-primary full" disabled={busy}>{busy ? 'Verifying…' : 'Verify & continue to application'}<ArrowRight size={17}/></button>
        </form>
        <div className="inline-actions"><button className="link-button" disabled={busy || cooldown > 0} onClick={() => requestEmail()}>{cooldown ? `Request again in ${cooldown}s` : 'Request a new email'}</button><button className="link-button" disabled={busy} onClick={() => { setRequested(false); setNotice(''); setError(''); setCode(''); }}>Change email</button></div>
      </>}
      <p className="small-note">Verification confirms your email, not your partner approval. Your driver access stays available while your application is reviewed.</p>
    </section>
  </main></>;
}
