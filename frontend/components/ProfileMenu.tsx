'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Car, ChevronDown, Headset, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { avatarSource } from '@/lib/navigation';
import type { AccountRole } from '@/lib/roles';
import { useDropdown } from '@/lib/use-dropdown';
import styles from './ProfileMenu.module.css';

type Account = { name?: string | null; email?: string | null; profile_image_url?: string | null } | null | undefined;

function Picture({ account }: { account: Account }) {
  const [failed, setFailed] = useState<string>();
  const picture = avatarSource(account?.profile_image_url);
  const initials = (account?.name || 'EV').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return picture && picture !== failed
    // eslint-disable-next-line @next/next/no-img-element -- uploaded or preset avatar
    ? <img src={picture} alt="" width={44} height={44} referrerPolicy="no-referrer" onError={() => setFailed(picture)} />
    : <>{initials}</>;
}

/** Picture, name and email at the top of the account menus. */
export function AccountHead({ account }: { account: Account }) {
  return (
    <div className={styles.head}>
      <span className={styles.avatar} aria-hidden="true"><Picture account={account} /></span>
      <span className={styles.who}>
        <strong>{account?.name || 'EV Grid account'}</strong>
        {account?.email && <small title={account.email}>{account.email}</small>}
      </span>
    </div>
  );
}

/** The profile picture in the portal header: opens the account menu. */
export default function ProfileMenu({ account, role, label, busy, onSignOut }: {
  account: Account; role?: AccountRole | null; label: string; busy: boolean; onSignOut: () => Promise<void>;
}) {
  const id = useId();
  const { open, setOpen, root, trigger, onBlur } = useDropdown();
  const close = () => setOpen(false);

  return (
    <div className={styles.root} ref={root} onBlur={onBlur}>
      <button ref={trigger} type="button" className={`portal-user ${styles.trigger}`} aria-label={`Account menu, ${account?.name || 'EV Grid account'}`}
        aria-expanded={open} aria-controls={`${id}-menu`} onClick={() => setOpen(!open)}>
        <span className="portal-avatar"><Picture account={account} /></span>
        <ChevronDown className={styles.chevron} size={16} aria-hidden="true" />
        <span><strong>{account?.name || 'EV Grid account'}</strong><small>{label}</small></span>
      </button>

      {open && <nav id={`${id}-menu`} className={styles.panel} aria-label="Account menu">
        <AccountHead account={account} />
        <div className={styles.links}>
          <Link href="/profile" onClick={close}><UserRound size={19} aria-hidden="true" />Profile</Link>
          {role === 'driver' && <Link href="/dashboard/vehicles" onClick={close}><Car size={19} aria-hidden="true" />My vehicles</Link>}
          {(role === 'host' || role === 'station_operator') && <Link href="/application-status" onClick={close}><ShieldCheck size={19} aria-hidden="true" />Verification</Link>}
          {role !== 'admin' && <Link href="/help" onClick={close}><Headset size={19} aria-hidden="true" />Support</Link>}
        </div>
        {account && <div className={styles.links}>
          <button type="button" className={styles.signOut} disabled={busy} onClick={() => void onSignOut().finally(close)}>
            <LogOut size={19} aria-hidden="true" />{busy ? 'Logging out…' : 'Log out'}
          </button>
        </div>}
      </nav>}
    </div>
  );
}
