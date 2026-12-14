'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { AlertCircle, ArrowLeft, Building2, Home, ShieldCheck } from 'lucide-react';
import PublicSiteHeader from './PublicSiteHeader';
import GoogleSignIn from './GoogleSignIn';
import { useAuth } from '@/lib/auth-context';
import type { PartnerKind } from '@/lib/partner-schema';
import styles from './PartnerApply.module.css';

export default function CollaboratorRegistration({ kind, initialError }: { kind: PartnerKind; initialError?: string }) {
  const auth = useAuth();
  const destination = `/register/${kind}`;
  const title = kind === 'host' ? 'charging host' : 'station owner';
  const Icon = kind === 'host' ? Home : Building2;

  useEffect(() => {
    if (auth.user && auth.session?.user.email_confirmed_at) window.location.replace(destination);
  }, [auth.user, auth.session, destination]);

  return <>
    <PublicSiteHeader active="Collaborator" />
    <main id="public-content" tabIndex={-1} className={styles.register}>
      <section className={styles.registerIntro}>
        <Link className={styles.back} href="/become-a-partner"><ArrowLeft size={16} aria-hidden="true" />All partner options</Link>
        <span className={styles.optionIcon} aria-hidden="true"><Icon size={26} /></span>
        <span className={styles.eyebrow}>{kind === 'host' ? 'Host application' : 'Station application'}</span>
        <h1>Apply as a <span>{title}</span></h1>
        <p>First confirm your email with Google. Then fill in your {kind === 'host' ? 'host' : 'business and station'} application with your EV Grid account.</p>
        <ol className={styles.miniSteps}>
          <li data-current><span>1</span><div><strong>Verify with Google</strong><small>Use a Google account with a verified email.</small></div></li>
          <li><span>2</span><div><strong>Fill in your application</strong><small>Your details, documents and charger information.</small></div></li>
          <li><span>3</span><div><strong>Get a decision</strong><small>Your partner portal opens once you’re approved.</small></div></li>
        </ol>
      </section>

      <section className={styles.registerCard} aria-labelledby="register-title">
        <span className={styles.privateTag}><ShieldCheck size={15} aria-hidden="true" />Step 1 of 3</span>
        <h2 id="register-title">Continue with Google</h2>
        <p>Use the same Google account as the rest of EV Grid. New here? Your account is created when you continue.</p>
        {initialError && <p className={styles.error} role="alert"><AlertCircle size={17} aria-hidden="true" />{initialError}</p>}
        <GoogleSignIn disabled={auth.loading} buttonClassName={styles.google} divider={false} />
        <ul className={styles.facts}>
          <li>Verifying your email doesn’t approve you as a partner. Approval comes after review.</li>
          <li>Please read the <Link href="/partner-policy">partner policy</Link> first. You’ll accept it when you submit your application.</li>
        </ul>
      </section>
    </main>
  </>;
}
