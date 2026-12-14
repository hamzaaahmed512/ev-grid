'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ProfileSetup from '@/components/ProfileSetup';
import { useAuth } from '@/lib/auth-context';
import styles from './welcome.module.css';

export default function WelcomeSetup({ next, audience = 'driver' }: { next: string; audience?: 'driver' | 'partner' }) {
  const router = useRouter();
  const auth = useAuth();
  const leave = () => { router.replace(next); router.refresh(); };
  const first = auth.user?.name && auth.user.name !== auth.user.email.split('@')[0] ? auth.user.name.trim().split(/\s+/)[0] : '';

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand} aria-label="EV Grid home">
          <Image src="/ev-grid-logo-teal.webp?v=2" alt="" width={34} height={34} sizes="34px" priority />
          <strong>EV Grid</strong>
        </Link>
      </header>
      <main className={styles.main} id="welcome-content">
        <div className={styles.intro}>
          <span className={styles.mascot} aria-hidden="true" />
          <div>
            <p className={styles.eyebrow}>Welcome to EV Grid</p>
            <h1>{first ? `Hi ${first}, let’s set up your account` : 'Let’s set up your account'}</h1>
            <p>{audience === 'partner' ? 'Add your contact details so drivers and the EV Grid team can reach you about bookings. It takes less than a minute.' : 'Two quick steps so you can book chargers that fit your car. It takes about a minute.'}</p>
          </div>
        </div>
        <div className={styles.card}>
          {auth.loading ? <p className={styles.loading} aria-busy="true">Loading your account&hellip;</p>
            : <ProfileSetup variant="page" audience={audience} onDone={leave} onSkip={leave} />}
        </div>
      </main>
    </div>
  );
}
