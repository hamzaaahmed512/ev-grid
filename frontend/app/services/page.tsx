import type { Metadata } from 'next';
import { ServicesLandingView } from '@/components/services/ServicesLandingView';

export const metadata: Metadata = {
  title: 'EV Services Marketplace — EV Grid',
  description:
    'Discover verified EV mechanics, battery technicians, motor specialists, charging installers, and diagnostic workshops across Pakistan.',
};

export default function ServicesPage() {
  return <ServicesLandingView />;
}
