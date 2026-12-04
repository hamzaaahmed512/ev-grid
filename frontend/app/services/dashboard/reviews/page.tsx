import type { Metadata } from 'next';
import { ProviderReviewsView } from '@/components/services/ProviderReviewsView';

export const metadata: Metadata = {
  title: 'EV Specialist Reviews — EV Grid',
};

export default function ServicesDashboardReviewsPage() {
  return <ProviderReviewsView />;
}
