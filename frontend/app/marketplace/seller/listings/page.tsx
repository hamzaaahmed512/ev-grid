import type { Metadata } from 'next';
import SellerListingsView from '@/components/marketplace/SellerListingsView';

export const metadata: Metadata = {
  title: 'My Listings — Seller Hub | EV Grid Marketplace',
  description: 'Create, edit, pause, activate, archive, or mark your marketplace listings as sold.',
};

export default function MarketplaceSellerListingsPage() {
  return <SellerListingsView />;
}
