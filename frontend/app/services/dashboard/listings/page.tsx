import type { Metadata } from 'next';
import { ProviderListingsManageView } from '@/components/services/ProviderListingsManageView';

export const metadata: Metadata = {
  title: 'Manage EV Service Listings — EV Grid',
};

export default function ServicesDashboardListingsPage() {
  return <ProviderListingsManageView />;
}
