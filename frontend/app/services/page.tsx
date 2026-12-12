import { marketingMetadata } from '@/lib/marketing-metadata';
import { ServicesLandingView } from '@/components/services/ServicesLandingView';

export const metadata = marketingMetadata('EV Services Marketplace — EV Grid', 'Discover verified EV mechanics, battery technicians, motor specialists, charging installers, and diagnostic workshops across Pakistan.', '/services');

export default function ServicesPage() {
  return <ServicesLandingView />;
}
