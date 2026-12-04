import type { Metadata } from 'next';
import { ProviderProfileManageView } from '@/components/services/ProviderProfileManageView';

export const metadata: Metadata = {
  title: 'Edit EV Provider Profile — EV Grid',
};

export default function ServicesDashboardProfilePage() {
  return <ProviderProfileManageView />;
}
