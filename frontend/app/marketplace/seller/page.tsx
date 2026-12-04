import type { Metadata } from 'next';
import SellerDashboardView from '@/components/marketplace/SellerDashboardView';

export const metadata: Metadata = {
  title: 'Seller Dashboard | EV Grid Marketplace',
  description: 'Manage your EV Grid Marketplace seller profile, listings, and buyer inquiries.',
};

export default function MarketplaceSellerPage() {
  return <SellerDashboardView />;
}
