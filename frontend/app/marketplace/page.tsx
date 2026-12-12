import { marketingMetadata } from '@/lib/marketing-metadata';
import MarketplaceLandingView from '@/components/marketplace/MarketplaceLandingView';

export const metadata = marketingMetadata('EV Marketplace — Vehicles & Parts | EV Grid', 'Buy and sell electric cars, motorcycles, scooters, batteries, chargers, and EV components across Pakistan.', '/marketplace');

export default function MarketplacePage() {
  return <MarketplaceLandingView />;
}
