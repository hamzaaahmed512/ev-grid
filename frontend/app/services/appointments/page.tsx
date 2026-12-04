import type { Metadata } from 'next';
import { CustomerAppointmentsView } from '@/components/services/CustomerAppointmentsView';

export const metadata: Metadata = {
  title: 'My EV Service Appointments — EV Grid',
  description: 'Track EV repair and diagnostic appointments, confirm reschedules, and leave verified reviews.',
};

export default function ServiceAppointmentsPage() {
  return <CustomerAppointmentsView />;
}
