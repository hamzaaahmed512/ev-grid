import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import type { ApiUser } from '@/lib/api';
import styles from './DriverProfileReminder.module.css';

const fields = [
  ['name', 'full name'],
  ['phone', 'phone number'],
  ['city', 'city'],
] as const;

const formatFields = new Intl.ListFormat('en', { type: 'conjunction' });

export default function DriverProfileReminder({ profile }: { profile?: Pick<ApiUser, 'name' | 'phone' | 'city'> | null }) {
  if (!profile) return null;
  const missing = fields.filter(([key]) => !profile[key]?.trim()).map(([, label]) => label);
  if (!missing.length) return null;

  return (
    <section className={styles.reminder} aria-labelledby="driver-profile-reminder">
      <TriangleAlert size={22} className={styles.icon} aria-hidden="true" />
      <div>
        <h2 id="driver-profile-reminder">Complete your profile</h2>
        <p>Add your {formatFields.format(missing)} to keep your EV Grid profile up to date.</p>
      </div>
      <Link className="btn btn-primary" href="/profile#personal-information">Complete profile</Link>
    </section>
  );
}
