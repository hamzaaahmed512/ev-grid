import type { Metadata } from 'next';
import ListingFormView from '@/components/marketplace/ListingFormView';

export const metadata: Metadata = {
  title: 'Sell an EV or Part | EV Grid Marketplace',
  description: 'Create or edit an electric vehicle or EV component listing on EV Grid.',
};

export default async function MarketplaceSellPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { edit } = await searchParams;
  const editId =
    typeof edit === 'string' && /^\d+$/.test(edit) ? Number(edit) : undefined;
  return <ListingFormView key={editId ?? 'new'} editListingId={editId} />;
}
