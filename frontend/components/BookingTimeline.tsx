import { CalendarCheck, CheckCircle2, Clock, PlugZap, XCircle } from 'lucide-react';
import type { ApiBooking } from '@/lib/api';
import styles from './BookingTimeline.module.css';

const steps = [
  { label: 'Reserved', Icon: CalendarCheck },
  { label: 'Charging', Icon: PlugZap },
  { label: 'Completed', Icon: CheckCircle2 },
];

export default function BookingTimeline({ status }: { status: ApiBooking['status'] | 'ACTIVE' }) {
  if (status === 'REQUESTED' || status === 'CANCELLED') {
    const requested = status === 'REQUESTED';
    const Icon = requested ? Clock : XCircle;
    return <div className={styles.notice} data-state={requested ? 'pending' : 'cancelled'}>
      <Icon size={18} aria-hidden="true" />
      {requested ? 'Awaiting station confirmation' : 'This reservation was cancelled'}
    </div>;
  }

  const active = status === 'CONFIRMED' ? 0 : status === 'ACTIVE' || status === 'IN_PROGRESS' ? 1 : status === 'COMPLETED' ? 2 : -1;
  if (active < 0) return null;

  return <ol className={styles.timeline} aria-label="Reservation progress">
    {steps.map(({ label, Icon }, index) => {
      const state = index < active ? 'done' : index === active ? 'current' : 'upcoming';
      return <li key={label} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
        <span className={styles.stepIcon}><Icon size={18} aria-hidden="true" /></span>
        <span>{label}</span>
        {state !== 'current' && <span className="sr-only">{state === 'done' ? ' (done)' : ' (upcoming)'}</span>}
      </li>;
    })}
  </ol>;
}
