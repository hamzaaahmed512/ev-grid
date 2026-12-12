import Image from 'next/image';
import Link from 'next/link';
import { commerceVisible } from '@/lib/commerce-visibility';
import { upcomingFeatures, type UpcomingFeature } from '@/lib/upcoming-features';
import { ChargerSearch } from './MarketplaceHome';

const groups = [
  { heading: 'Charging', links: [
    ['Find chargers', '/?section=Find+Chargers'],
    ['How it works', '/?section=How+It+Works'],
    ['Pricing', '/?section=Pricing'],
  ], features: ['mobile-app', 'membership', 'receipts'] },
  { heading: 'Marketplace', links: [
    ['EV Marketplace', '/marketplace'],
    ['Electric Vehicles', '/marketplace/vehicles'],
    ['EV Parts & Components', '/marketplace/parts'],
    ['Sell on EV Grid', '/marketplace/sell'],
    ['Seller Hub', '/marketplace/seller'],
    ['EV Services', '/services'],
    ['Apply as EV Specialist', '/services/register'],
  ], features: [] },
  { heading: 'Partners', links: [
    ['Become a host', '/collaborator/register?kind=host'],
    ['Register a station', '/collaborator/register?kind=station'],
    ['Collaborator applications', '/become-a-partner'],
  ], features: ['fleet-charging', 'landowners', 'products'] },
  { heading: 'EV Grid', links: [
    ['About us', '/about'],
    ['FAQs', '/faq'],
    ['News', '/features/news'],
    ['Support', '/support'],
    ['Partner policy', '/partner-policy'],
  ], features: ['newsletter'] },
] satisfies {heading: string; links: [string, string][]; features: UpcomingFeature[]}[];

export default function MarketplaceFooter({ showSearch = true }: { showSearch?: boolean }) {
  return (
    <footer className="ev-editorial-footer gs-footer" data-with-search={showSearch}>
      <div className="gs-wrap">
        {showSearch && <ChargerSearch id="shared-footer-search"/>}
        <div className="ev-editorial-footer-grid">
          <div>
            <Link href="/" className="brand" aria-label="EV Grid home">
              <Image src="/ev-grid-logo-teal.webp?v=2" alt="" width={33} height={33} className="brand-symbol"/>
              <span className="brand-words"><strong>EV Grid</strong></span>
            </Link>
            <p>Charging for drivers, hosts and station operators across Pakistan.</p>
            <section className="gs-newsletter" aria-labelledby="footer-newsletter">
              <h2 id="footer-newsletter">Get EV Grid news and updates in your inbox.</h2>
              <Link className="gs-button" href="/features/newsletter" prefetch={false}>Notify me when subscriptions open</Link>
            </section>
          </div>
          {groups.filter(group => commerceVisible || group.heading !== 'Marketplace').map(group => (
            <nav key={group.heading} aria-label={group.heading}>
              <h2>{group.heading}</h2>
              {group.links.map(([label, href]) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}
              {group.features.map(feature => (
                <Link key={feature} href={'/features/' + feature} prefetch={false}>{upcomingFeatures[feature]}</Link>
              ))}
            </nav>
          ))}
        </div>
        <p className="ev-editorial-copyright">© {new Date().getFullYear()} EV Grid</p>
      </div>
    </footer>
  );
}
