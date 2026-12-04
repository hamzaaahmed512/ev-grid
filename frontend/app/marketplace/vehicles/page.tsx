import { Suspense } from 'react';
import type { Metadata } from 'next';
import MarketplaceBrowseView from '@/components/marketplace/MarketplaceBrowseView';
import { ListingGridSkeleton } from '@/components/marketplace/ListingCard';

export const metadata: Metadata = {
  title: 'Electric Vehicles for Sale | EV Grid Marketplace',
  description:
    'Browse electric cars, motorcycles, scooters, bicycles, and three-wheelers across Pakistan.',
};

export default function MarketplaceVehiclesPage() {
  return (
    <Suspense
      fallback={
        <section className="mp-wrap mp-page">
          <ListingGridSkeleton count={6} />
        </section>
      }
    >
      <MarketplaceBrowseView
        kind="vehicle"
        title="Electric Vehicles"
        description="Search electric cars, motorcycles, scooters, e-bikes, and three-wheelers with verified battery and range specs."
      />
    </Suspense>
  );
}
