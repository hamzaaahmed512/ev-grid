import type { ReactNode } from 'react';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';

export default function PublicInfoLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicSiteHeader />
      <main id="public-content" tabIndex={-1}>{children}</main>
      <MarketplaceFooter showSearch={false} />
    </>
  );
}
