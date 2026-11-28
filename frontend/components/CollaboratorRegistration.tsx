'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { ArrowLeft, Building2, Home, ShieldCheck } from 'lucide-react';
import PublicSiteHeader from './PublicSiteHeader';
import GoogleSignIn from './GoogleSignIn';
import { useAuth } from '@/lib/auth-context';
import type { PartnerKind } from '@/lib/partner-schema';

export default function CollaboratorRegistration({ kind, initialError }: { kind: PartnerKind; initialError?: string }) {
  const auth = useAuth();
  const destination = `/register/${kind}`;
  const title = kind === 'host' ? 'Charging Host' : 'Station Owner';
  const Icon = kind === 'host' ? Home : Building2;

  useEffect(() => {
    if (auth.user && auth.session?.user.email_confirmed_at) window.location.replace(destination);
  }, [auth.user, auth.session, destination]);
  return <><PublicSiteHeader active="Collaborator"/><main id="public-content" tabIndex={-1} className="collaborator-registration container">
    <section className="collaborator-intro">
      <Link className="back-link" href="/become-a-partner"><ArrowLeft size={16}/> All collaborator options</Link>
      <div className="marketing-icon"><Icon size={28}/></div>
      <div className="eyebrow">{title.toUpperCase()} REGISTRATION</div>
      <h1>Start your journey<br/>as a <em>{title.toLowerCase()}.</em></h1>
      <p>First, verify your email with Google. Then complete your private {kind === 'host' ? 'host' : 'business and station'} application using your EV Grid account.</p>
      <ol className="collaborator-registration-steps">
        <li><span>1</span><div><strong>Verify with Google</strong><small>Use your verified Google email address.</small></div></li>
        <li><span>2</span><div><strong>Complete your application</strong><small>Add your information, documents and charger details.</small></div></li>
        <li><span>3</span><div><strong>Receive a review decision</strong><small>Partner access opens only after approval.</small></div></li>
      </ol>
    </section>
    <section className="card collaborator-registration-card">
      <span className="partner-private"><ShieldCheck size={17}/> Collaborator registration</span>
      <h2>Continue with Google</h2>
      <p>Use the same Google sign-in as the rest of EV Grid to verify your email and start your {kind === 'host' ? 'host' : 'station-owner'} application.</p>
      {initialError && <div className="partner-alert" role="alert">{initialError}</div>}
      <GoogleSignIn disabled={auth.loading}/>
      <p className="small-note">Read the <Link className="partner-policy-link" href="/partner-policy">Partner Policy</Link> before you apply. You will review and accept the applicable policy separately when submitting your application.</p>
      <p className="small-note">New to EV Grid? Your account is created through Google. Already registered? Use your existing Google account to keep everything together.</p>
      <p className="small-note">Verification confirms your email, not your partner approval. Your driver access stays available while your application is reviewed.</p>
    </section>
  </main></>;
}
