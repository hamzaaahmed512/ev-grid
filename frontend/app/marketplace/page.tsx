import type { Metadata } from 'next';
import MarketplaceLandingView from '@/components/marketplace/MarketplaceLandingView';

export const metadata: Metadata = {
  title: 'EV Marketplace — Vehicles & Parts | EV Grid',
  description:
    'Buy and sell electric cars, motorcycles, scooters, batteries, chargers, and EV components across Pakistan.',
};

export default function MarketplacePage() {
  return <MarketplaceLandingView />;
}
