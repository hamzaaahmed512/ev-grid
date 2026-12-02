import Image from 'next/image';
import Link from 'next/link';
import { upcomingFeatures, type UpcomingFeature } from '@/lib/upcoming-features';
import { ChargerSearch } from './MarketplaceHome';

const groups = [
  { heading: 'Charging', links: [
    ['Find chargers', '/?section=Find+Chargers'],
    ['How it works', '/?section=How+It+Works'],
    ['Pricing', '/?section=Pricing'],
  ], features: ['mobile-app', 'membership', 'receipts'] },
  { heading: 'Partners', links: [
    ['Become a host', '/collaborator/register?kind=host'],
    ['Register a station', '/collaborator/register?kind=station'],
    ['Collaborator applications', '/become-a-partner'],
  ], features: ['fleet-charging', 'landowners', 'products'] },
  { heading: 'EV Grid', links: [
    ['About us', '/?section=About'],
    ['News', '/features/news'],
    ['Support', '/?section=Contact'],
    ['Partner policy', '/partner-policy'],
  ], features: ['support-tickets', 'newsletter'] },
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
              <div className="gs-newsletter-fields">
                <input aria-label="First name" placeholder="First name" disabled/>
                <input aria-label="Email address" type="email" placeholder="Email address" disabled/>
              </div>
              <p>Newsletter subscriptions are in development.</p>
              <Link className="gs-button" href="/features/newsletter">About the newsletter</Link>
            </section>
          </div>
          {groups.map(group => (
            <nav key={group.heading} aria-label={group.heading}>
              <h2>{group.heading}</h2>
              {group.links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
              {group.features.map(feature => (
                <Link key={feature} href={'/features/' + feature}>{upcomingFeatures[feature]}</Link>
              ))}
            </nav>
          ))}
        </div>
        <p className="ev-editorial-copyright">© {new Date().getFullYear()} EV Grid</p>
      </div>
    </footer>
  );
}
