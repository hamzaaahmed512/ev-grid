import type { Metadata } from 'next';
import { ProviderOverviewView } from '@/components/services/ProviderOverviewView';

export const metadata: Metadata = {
  title: 'EV Provider Dashboard — EV Grid',
};

export default function ServicesDashboardPage() {
  return <ProviderOverviewView />;
}
