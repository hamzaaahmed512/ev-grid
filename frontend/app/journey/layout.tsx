import type { ReactNode } from 'react';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';

// Public /journey gets the main site nav. /dashboard/journey re-exports only the
// page, so it keeps the portal layout instead.
export default function JourneyLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicSiteHeader />
      <main id="public-content" tabIndex={-1}>{children}</main>
      <MarketplaceFooter showSearch={false} />
    </>
  );
}
