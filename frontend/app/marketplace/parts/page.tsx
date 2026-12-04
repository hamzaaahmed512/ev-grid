import { Suspense } from 'react';
import type { Metadata } from 'next';
import MarketplaceBrowseView from '@/components/marketplace/MarketplaceBrowseView';
import { ListingGridSkeleton } from '@/components/marketplace/ListingCard';

export const metadata: Metadata = {
  title: 'EV Parts & Components | EV Grid Marketplace',
  description:
    'Browse EV batteries, BMS units, motors, controllers, chargers, cables, inverters, and spare parts.',
};

export default function MarketplacePartsPage() {
  return (
    <Suspense
      fallback={
        <section className="mp-wrap mp-page">
          <ListingGridSkeleton count={6} />
        </section>
      }
    >
      <MarketplaceBrowseView
        kind="part"
        title="EV Parts & Components"
        description="Find batteries, BMS, motors, controllers, chargers, charging cables, inverters, and compatible EV accessories."
      />
    </Suspense>
  );
}
