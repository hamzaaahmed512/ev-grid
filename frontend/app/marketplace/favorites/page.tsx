import type { Metadata } from 'next';
import FavoritesView from '@/components/marketplace/FavoritesView';

export const metadata: Metadata = {
  title: 'Saved Favorites | EV Grid Marketplace',
  description: 'View and manage your saved electric vehicle and parts listings.',
};

export default function MarketplaceFavoritesPage() {
  return <FavoritesView />;
}
