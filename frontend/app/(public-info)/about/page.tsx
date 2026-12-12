import type { Metadata } from 'next';
import { MarketplaceInfo } from '@/components/MarketplaceHome';

export const metadata: Metadata = {
  title: 'About EV Grid',
  description: 'Learn how EV Grid connects drivers, private charging hosts and commercial station operators in Pakistan.',
};

export default function AboutPage() {
  return <MarketplaceInfo section="About" />;
}
