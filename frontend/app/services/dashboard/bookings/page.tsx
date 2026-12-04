import type { Metadata } from 'next';
import { ProviderBookingsView } from '@/components/services/ProviderBookingsView';

export const metadata: Metadata = {
  title: 'EV Service Bookings — EV Grid',
};

export default function ServicesDashboardBookingsPage() {
  return <ProviderBookingsView />;
}
