import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ListingDetailView from '@/components/marketplace/ListingDetailView';

export const metadata: Metadata = {
  title: 'Listing Details | EV Grid Marketplace',
  description: 'Inspect vehicle or component specifications, photographs, and contact the seller.',
};

export default async function MarketplaceListingDetailPage({
  params,
}: {
  params: Promise<{ listingId: string }>;
}) {
  const { listingId } = await params;
  if (!/^\d+$/.test(listingId)) {
    notFound();
  }
  const parsedId = Number(listingId);
  if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
    notFound();
  }
  return <ListingDetailView listingId={parsedId} />;
}
