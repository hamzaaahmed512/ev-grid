import type { Metadata } from 'next';
import { ProviderAvailabilityView } from '@/components/services/ProviderAvailabilityView';

export const metadata: Metadata = {
  title: 'EV Workshop Hours & Coverage — EV Grid',
};

export default function ServicesDashboardAvailabilityPage() {
  return <ProviderAvailabilityView />;
}
