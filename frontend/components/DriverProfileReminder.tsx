'use client';

import { useEffect, useRef, useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import type { ApiUser } from '@/lib/api';
import ProfileSetup from './ProfileSetup';
import styles from './DriverProfileReminder.module.css';

const fields = [
  ['name', 'full name'],
  ['phone', 'phone number'],
  ['city', 'city'],
] as const;

const formatFields = new Intl.ListFormat('en', { type: 'conjunction' });

export default function DriverProfileReminder({ profile, audience = 'driver' }: { profile?: Pick<ApiUser, 'name' | 'phone' | 'city'> | null; audience?: 'driver' | 'partner' }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    element.showModal();
    const restore = trigger.current;
    return () => { element.close(); restore?.focus(); };
  }, [open]);

  if (!profile) return null;
  const missing = fields.filter(([key]) => !profile[key]?.trim()).map(([, label]) => label);
  if (!missing.length && !open) return null;

  return (
    <>
      {missing.length > 0 && <section className={styles.reminder} aria-labelledby="driver-profile-reminder">
        <TriangleAlert size={22} className={styles.icon} aria-hidden="true" />
        <div>
          <h2 id="driver-profile-reminder">Complete your profile</h2>
          <p>Add your {formatFields.format(missing)} {audience === 'partner' ? 'so drivers and EV Grid can reach you about bookings.' : 'to keep your EV Grid profile up to date.'}</p>
        </div>
        <button ref={trigger} type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Complete profile</button>
      </section>}

      {open && <dialog ref={dialog} className={styles.dialog} aria-labelledby="profile-setup-title"
        onCancel={event => { event.preventDefault(); setOpen(false); }}
        onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <div className={styles.dialogInner}>
          <div className={styles.dialogTop}>
            <h2 id="profile-setup-title">Complete your profile</h2>
            <button type="button" className={styles.close} aria-label="Close" onClick={() => setOpen(false)}><X size={20} aria-hidden="true" /></button>
          </div>
          <ProfileSetup variant="dialog" audience={audience} onDone={() => setOpen(false)} onSkip={() => setOpen(false)} />
        </div>
      </dialog>}
    </>
  );
}
