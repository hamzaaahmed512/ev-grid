import type { Metadata } from 'next';
import SellerInquiriesView from '@/components/marketplace/SellerInquiriesView';

export const metadata: Metadata = {
  title: 'Inquiries — Seller Hub | EV Grid Marketplace',
  description: 'View and reply to buyer inquiries and track messages sent to sellers.',
};

export default function MarketplaceSellerInquiriesPage() {
  return <SellerInquiriesView />;
}
