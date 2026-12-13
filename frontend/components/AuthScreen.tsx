"use client";
import type { FormEvent } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { AlertCircle, ArrowLeft, ArrowRight, CalendarCheck2, CheckCircle2, Eye, EyeOff, KeyRound, LockKeyhole, Mail, MapPin, Route, UserRound, Zap } from 'lucide-react';
import styles from './AuthScreen.module.css';

const GoogleSignIn = dynamic(() => import('./GoogleSignIn'));

export type AuthPage = 'Login' | 'Sign Up' | 'Forgot Password' | 'Email Verification' | string;

type Props = {
  page: AuthPage;
  onPage: (page: AuthPage) => void;
  appLogin: boolean;
  onHome: () => void;
  name: string; onName: (value: string) => void;
  email: string; onEmail: (value: string) => void;
  password: string; onPassword: (value: string) => void;
  showPassword: boolean; onShowPassword: () => void;
  remember: boolean; onRemember: (value: boolean) => void;
  error: string;
  notice: string;
  submitting: boolean;
  onSubmit: (event: FormEvent) => void;
  onRecover: (event: FormEvent) => void;
};

const features = [
  { Icon: MapPin, title: 'Live charger map', text: 'See which connectors are free right now.' },
  { Icon: CalendarCheck2, title: 'Reserve ahead', text: 'Book a slot so a charger is waiting for you.' },
  { Icon: Route, title: 'Plan longer trips', text: 'Find charging stops along your route.' },
];

function Brand({ light = false }: { light?: boolean }) {
  return <span className={styles.brand} data-light={light || undefined}>
    <Image src="/ev-grid-logo-teal.webp?v=2" alt="" width={36} height={36} sizes="36px" priority />
    <span><strong>EV Grid</strong><small>Charge. Share. Go.</small></span>
  </span>;
}

export default function AuthScreen(props: Props) {
  const { page, onPage, appLogin, onHome, error, notice, submitting } = props;
  const signUp = page === 'Sign Up';
  const credentials = page === 'Login' || signUp;
  const longEnough = props.password.length >= 6;

  return <div className={styles.screen}>
    <aside className={styles.art}>
      <div className={styles.artTop}>
        {appLogin ? <Brand light /> : <button type="button" className={styles.brandButton} onClick={onHome} aria-label="EV Grid home"><Brand light /></button>}
      </div>

      <div className={styles.artBody}>
        <span className={styles.kicker}><Zap size={14} aria-hidden="true" />EV charging, made simple</span>
        <h2>{signUp ? 'Start charging smarter today.' : 'Your next charge is a tap away.'}</h2>
        <p>Find chargers, reserve a connector and plan your journey with EV Grid.</p>
        <ul className={styles.features}>
          {features.map(({ Icon, title, text }) => <li key={title}>
            <span aria-hidden="true"><Icon size={18} /></span>
            <div><strong>{title}</strong><small>{text}</small></div>
          </li>)}
        </ul>
      </div>

      <div className={styles.preview} aria-hidden="true">
        <span className={styles.previewIcon}><Zap size={18} /></span>
        <div><strong>Charger available</strong><small>CCS2 · 60 kW · ready to book</small></div>
        <span className={styles.previewChip}>Free</span>
      </div>
      <span className={styles.mascot} data-pose={signUp ? 'b' : 'a'} aria-hidden="true" />
    </aside>

    <main className={styles.main}>
      <div className={styles.mainTop}>
        <span className={styles.mobileBrand}><Brand /></span>
        {!appLogin && <button type="button" className={styles.back} onClick={onHome}><ArrowLeft size={16} aria-hidden="true" />Back to website</button>}
      </div>

      <div className={styles.card}>
        {credentials ? <>
          <div className={styles.switch} role="tablist" aria-label="Account">
            <button type="button" role="tab" aria-selected={!signUp} onClick={() => !signUp || onPage('Login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={signUp} onClick={() => signUp || onPage('Sign Up')}>Create account</button>
          </div>

          <header className={styles.heading}>
            <h1>{signUp ? 'Create your account' : 'Welcome back'}</h1>
            <p>{signUp ? 'Free to join. It takes less than a minute.' : 'Sign in to manage your bookings and charging.'}</p>
          </header>

          <GoogleSignIn disabled={submitting} signIn={!signUp} buttonClassName={styles.google} divider={false} />
          <div className={styles.divider}><span>or use your email</span></div>

          <form className={styles.form} onSubmit={props.onSubmit}>
            {signUp && <label className={styles.field}>
              <span>Full name</span>
              <span className={styles.control}>
                <UserRound size={18} aria-hidden="true" />
                <input name="name" autoComplete="name" placeholder="Your full name" value={props.name} onChange={event => props.onName(event.target.value)} required />
              </span>
            </label>}

            <label className={styles.field} htmlFor="auth-email">
              <span>Email address</span>
              <span className={styles.control}>
                <Mail size={18} aria-hidden="true" />
                <input id="auth-email" name="email" type="email" inputMode="email" autoComplete={signUp ? 'email' : 'username'} placeholder="you@example.com"
                  value={props.email} onChange={event => props.onEmail(event.target.value)} required />
              </span>
            </label>

            <div className={styles.field}>
              <span className={styles.labelRow}>
                <label htmlFor="auth-password">Password</label>
                {!signUp && <button type="button" className={styles.link} onClick={() => onPage('Forgot Password')}>Forgot password?</button>}
              </span>
              <span className={styles.control}>
                <LockKeyhole size={18} aria-hidden="true" />
                <input id="auth-password" name="password" required minLength={6} type={props.showPassword ? 'text' : 'password'}
                  autoComplete={signUp ? 'new-password' : 'current-password'} placeholder={signUp ? 'Create a password' : 'Enter your password'}
                  aria-describedby={signUp ? 'auth-password-rule' : undefined}
                  value={props.password} onChange={event => props.onPassword(event.target.value)} />
                <button type="button" className={styles.reveal} onClick={props.onShowPassword} aria-controls="auth-password" aria-label={props.showPassword ? 'Hide password' : 'Show password'}>
                  {props.showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
              {signUp && <small id="auth-password-rule" className={styles.rule} data-ok={longEnough || undefined}>
                <CheckCircle2 size={14} aria-hidden="true" />At least 6 characters
              </small>}
            </div>

            {!signUp && <label className={styles.remember}>
              <input type="checkbox" name="remember" checked={props.remember} onChange={event => props.onRemember(event.target.checked)} />
              <span>Keep me signed in on this device</span>
            </label>}

            {error && <p className={styles.error} role="alert"><AlertCircle size={17} aria-hidden="true" />{error}</p>}
            {notice && <p className={styles.notice} role="status"><CheckCircle2 size={17} aria-hidden="true" />{notice}</p>}

            <button type="submit" className={styles.submit} disabled={submitting}>
              {submitting ? 'Please wait…' : signUp ? 'Create account' : 'Sign in'}
              {!submitting && <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </form>

          <p className={styles.footer}>
            {signUp ? <>Already have an account? <button type="button" className={styles.link} onClick={() => onPage('Login')}>Sign in</button></>
              : <>New to EV Grid? <button type="button" className={styles.link} onClick={() => onPage('Sign Up')}>Create an account</button></>}
          </p>
          {signUp && <p className={styles.legal}>By creating an account you agree to the <a href="/partner-policy">platform policies</a>.</p>}
        </> : <>
          <span className={styles.recoveryIcon} aria-hidden="true"><KeyRound size={26} /></span>
          <header className={styles.heading}>
            <h1>{page === 'Email Verification' ? 'Verify your email' : 'Reset your password'}</h1>
            <p>{page === 'Email Verification' ? 'Verify your email address to continue.' : 'Enter the email you signed up with and we’ll send you a secure link to set a new password.'}</p>
          </header>
          <form className={styles.form} onSubmit={props.onRecover}>
            <label className={styles.field}>
              <span>Email address</span>
              <span className={styles.control}>
                <Mail size={18} aria-hidden="true" />
                <input name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={props.email} onChange={event => props.onEmail(event.target.value)} required />
              </span>
            </label>
            {error && <p className={styles.error} role="alert"><AlertCircle size={17} aria-hidden="true" />{error}</p>}
            {notice && <p className={styles.notice} role="status"><CheckCircle2 size={17} aria-hidden="true" />{notice}</p>}
            <button type="submit" className={styles.submit} disabled={submitting}>{submitting ? 'Sending…' : 'Send reset link'}{!submitting && <ArrowRight size={18} aria-hidden="true" />}</button>
          </form>
          <button type="button" className={styles.backToLogin} onClick={() => onPage('Login')}><ArrowLeft size={16} aria-hidden="true" />Back to sign in</button>
        </>}
      </div>
    </main>
  </div>;
}
