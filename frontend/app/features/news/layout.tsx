import type { ReactNode } from 'react';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';
import './news.css';

export default function NewsLayout({ children }: { children: ReactNode }) {
  return <>
    <PublicSiteHeader/>
    <main id="public-content" className="news-page" tabIndex={-1}>{children}</main>
    <MarketplaceFooter showSearch={false}/>
  </>;
}
