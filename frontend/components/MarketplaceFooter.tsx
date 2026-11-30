import Image from 'next/image';
import Link from 'next/link';
import { upcomingFeatures, type UpcomingFeature } from '@/lib/upcoming-features';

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
    ['Support', '/?section=Contact'],
    ['Partner policy', '/partner-policy'],
  ], features: ['news', 'support-tickets', 'newsletter'] },
] satisfies {heading: string; links: [string, string][]; features: UpcomingFeature[]}[];

export default function MarketplaceFooter() {
  return (
    <footer className="ev-editorial-footer">
      <div className="container">
        <div className="ev-editorial-footer-grid">
          <div>
            <Link href="/" className="brand" aria-label="EV Grid home">
              <Image src="/ev-grid-logo.webp" alt="" width={47} height={33} className="brand-symbol"/>
              <span className="brand-words"><strong>EV Grid</strong></span>
            </Link>
            <p>Charging for drivers, hosts and station operators across Pakistan.</p>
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
