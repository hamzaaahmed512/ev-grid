"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, Bell, ChevronRight, ExternalLink, KeyRound, LogOut, Mail, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import PortalFrame from '@/components/PortalFrame';
import { ErrorNotice, LoadingState } from '@/components/Interface';
import styles from './settings.module.css';

function Row({ icon, title, description, children }: { icon: ReactNode; title: string; description: ReactNode; children?: ReactNode }) {
  return <div className={styles.row}>
    <span className={styles.rowIcon} aria-hidden="true">{icon}</span>
    <div className={styles.rowText}><strong>{title}</strong><p>{description}</p></div>
    {children && <div className={styles.rowAction}>{children}</div>}
  </div>;
}

export default function SettingsPage() {
  const router = useRouter();
  const auth = useAuth();
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!deleteOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    deleteDialog.current?.showModal();
    return () => { deleteDialog.current?.close(); previous?.focus(); };
  }, [deleteOpen]);

  const role = auth.roles[0];
  const google = auth.session?.user.app_metadata?.provider === 'google';

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmation !== 'DELETE' || deleting) return;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch('/api/account/delete', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Your account could not be deleted.');
      await auth.logout().catch(() => {});
      router.replace('/?account=deleted');
    } catch (cause) {
      setError((cause as Error).message);
      setDeleteOpen(false);
      setDeleting(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try { await auth.logout(); router.replace('/'); }
    catch { setSigningOut(false); setError('You could not be signed out. Please try again.'); }
  }

  return <PortalFrame title="Settings">
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>Settings</h1>
        <p>Sign-in, security, notifications and your account.</p>
      </header>

      {auth.loading ? <LoadingState label="Loading settings…" /> : <>
        {error && <ErrorNotice message={error} />}

        <section className={styles.section} aria-labelledby="security-title">
          <h2 id="security-title">Sign-in &amp; security</h2>
          <div className={styles.card}>
            <Row icon={<Mail size={18} />} title="Email" description={auth.user?.email || '—'}>
              <span className={styles.badge}><ShieldCheck size={13} aria-hidden="true" />{google ? 'Google account' : 'Email & password'}</span>
            </Row>
            <Row icon={<KeyRound size={18} />} title="Password"
              description={google ? 'Your password and two-step verification are managed by Google.' : 'We’ll email you a secure link to set a new password.'}>
              {google
                ? <a className={styles.button} href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Google security <ExternalLink size={14} aria-hidden="true" /></a>
                : <Link className={styles.button} href="/login?recovery=1">Change password</Link>}
            </Row>
            <Row icon={<LogOut size={18} />} title="Sign out" description="Sign out of EV Grid on this device.">
              <button type="button" className={styles.button} onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
            </Row>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="prefs-title">
          <h2 id="prefs-title">Notifications &amp; profile</h2>
          <div className={styles.card}>
            <Link href="/notifications" className={styles.linkRow}>
              <span className={styles.rowIcon} aria-hidden="true"><Bell size={18} /></span>
              <span className={styles.rowText}><strong>Notifications</strong><p>Booking changes, messages, application decisions and reviews. Updates appear in the app; email delivery isn’t set up yet.</p></span>
              <ChevronRight size={18} aria-hidden="true" className={styles.chevron} />
            </Link>
            <Link href="/profile" className={styles.linkRow}>
              <span className={styles.rowIcon} aria-hidden="true"><UserRound size={18} /></span>
              <span className={styles.rowText}><strong>Profile</strong><p>Your name, phone number, city and photo.</p></span>
              <ChevronRight size={18} aria-hidden="true" className={styles.chevron} />
            </Link>
          </div>
        </section>

        {role === 'driver' && <section className={styles.section} aria-labelledby="danger-title">
          <h2 id="danger-title">Danger zone</h2>
          <div className={`${styles.card} ${styles.danger}`}>
            <Row icon={<Trash2 size={18} />} title="Delete my account"
              description="Removes your sign-in access. Past bookings and charging records are kept for the stations’ records.">
              <button type="button" className={styles.dangerButton} onClick={() => { setDeleteConfirmation(''); setDeleteOpen(true); }}>
                Delete account
              </button>
            </Row>
          </div>
        </section>}
      </>}

      {deleteOpen && <dialog ref={deleteDialog} className={styles.dialog} aria-labelledby="delete-account-title"
        onCancel={event => { event.preventDefault(); if (!deleting) setDeleteOpen(false); }}>
        <form onSubmit={deleteAccount}>
          <button type="button" className={styles.close} aria-label="Close" disabled={deleting} onClick={() => setDeleteOpen(false)}><X size={18} /></button>
          <span className={styles.dialogIcon} aria-hidden="true"><AlertTriangle size={26} /></span>
          <h2 id="delete-account-title">Delete your account?</h2>
          <p>Your sign-in will be removed and you won’t be able to book or message stations. Past bookings and charging records stay in EV Grid. <strong>This can’t be undone.</strong></p>
          <label>
            <span id="delete-account-help">Type <b>DELETE</b> to confirm</span>
            <input autoFocus required aria-describedby="delete-account-help" autoComplete="off" spellCheck={false}
              value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} />
          </label>
          <div className={styles.dialogActions}>
            <button type="button" className={styles.button} disabled={deleting} onClick={() => setDeleteOpen(false)}>Keep account</button>
            <button type="submit" className={styles.dangerButton} disabled={deleting || deleteConfirmation !== 'DELETE'}>{deleting ? 'Deleting…' : 'Delete my account'}</button>
          </div>
        </form>
      </dialog>}
    </div>
  </PortalFrame>;
}
