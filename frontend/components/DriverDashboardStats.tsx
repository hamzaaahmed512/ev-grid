import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import styles from './DriverDashboardStats.module.css';
import motion from './MarkhorMotion.module.css';

const metrics = [
  { key: 'stations', label: 'Discoverable stations', action: 'Explore chargers', href: '/dashboard/driver?view=explore' },
  { key: 'upcoming', label: 'Upcoming bookings', action: 'View bookings', href: '/dashboard/bookings' },
  { key: 'saved', label: 'Saved stations', action: 'Open saved locations', href: '/dashboard/driver?view=saved' },
  { key: 'completed', label: 'Completed reservations', action: 'View charging history', href: '/dashboard/sessions' },
] as const;

type Counts = Record<(typeof metrics)[number]['key'], number | null>;

export default function DriverDashboardStats({ counts }: { counts: Counts }) {
  return (
    <ul className={styles.grid} aria-label="Driver dashboard summary">
      {metrics.map(({ key, label, action, href }) => (
        <li key={key}>
          <Link className={`${styles.card} ${motion.trigger}`} data-metric={key} href={href}>
            <strong className={styles.count}>{counts[key] ?? <span aria-label="Count unavailable">—</span>}</strong>
            <span className={styles.label}>{label}</span>
            <span className={`${styles.mascot} ${motion.mascot}`} aria-hidden="true" />
            <span className={styles.action}>{action} <ArrowUpRight size={16} aria-hidden="true" /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
