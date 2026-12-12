import Link from 'next/link';
import { ArrowUpRight, CalendarDays, CircleCheck, Heart, MapPin } from 'lucide-react';
import styles from './DriverDashboardStats.module.css';

const metrics = [
  { key: 'stations', label: 'Discoverable stations', action: 'Explore chargers', href: '/dashboard/driver?view=explore', Icon: MapPin },
  { key: 'upcoming', label: 'Upcoming bookings', action: 'View bookings', href: '/dashboard/bookings', Icon: CalendarDays },
  { key: 'saved', label: 'Saved stations', action: 'Open saved locations', href: '/dashboard/driver?view=saved', Icon: Heart },
  { key: 'completed', label: 'Completed reservations', action: 'View charging history', href: '/dashboard/sessions', Icon: CircleCheck },
] as const;

type Counts = Record<(typeof metrics)[number]['key'], number | null>;

export default function DriverDashboardStats({ counts }: { counts: Counts }) {
  return (
    <ul className={styles.grid} aria-label="Driver dashboard summary">
      {metrics.map(({ key, label, action, href, Icon }) => (
        <li key={key}>
          <Link className={styles.card} data-metric={key} href={href}>
            <span className={styles.icon}><Icon size={20} aria-hidden="true" /></span>
            <strong className={styles.count}>{counts[key] ?? <span aria-label="Count unavailable">—</span>}</strong>
            <span className={styles.label}>{label}</span>
            <span className={styles.action}>{action} <ArrowUpRight size={16} aria-hidden="true" /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
