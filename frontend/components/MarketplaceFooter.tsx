import Image from 'next/image';
import Link from 'next/link';
import { Download, Mail } from 'lucide-react';
import { commerceVisible } from '@/lib/commerce-visibility';
import { androidApkReady, androidApkUrl } from '@/lib/app-download';
import { ChargerSearch } from './MarketplaceHome';
import styles from './MarketplaceFooter.module.css';

const groups: { heading: string; links: [string, string][] }[] = [
  { heading: 'Charging', links: [
    ['Find chargers', '/?section=Find+Chargers'],
    ['Plan a journey', '/journey'],
    ['How it works', '/?section=How+It+Works'],
    ['Pricing', '/?section=Pricing'],
    ...(androidApkReady ? [['Download the app', '/#download-app'] as [string, string]] : []),
  ] },
  { heading: 'Marketplace', links: [
    ['EV marketplace', '/marketplace'],
    ['Electric vehicles', '/marketplace/vehicles'],
    ['EV parts', '/marketplace/parts'],
    ['Sell on EV Grid', '/marketplace/sell'],
    ['EV services', '/services'],
  ] },
  { heading: 'Partners', links: [
    ['Become a host', '/collaborator/register?kind=host'],
    ['Register a station', '/collaborator/register?kind=station'],
    ['Charging partners', '/become-a-partner'],
    ['Application status', '/application-status'],
    ['Partner policy', '/partner-policy'],
  ] },
  { heading: 'EV Grid', links: [
    ['About us', '/about'],
    ['FAQs', '/faq'],
    ['News', '/features/news'],
    ['Support', '/support'],
  ] },
];

export default function MarketplaceFooter({ showSearch = true }: { showSearch?: boolean }) {
  return (
    <footer className={styles.footer} data-with-search={showSearch}>
      <div className={styles.wrap}>
        {showSearch && <ChargerSearch id="shared-footer-search" />}
        <div className={styles.grid}>
          <div className={styles.brandCol}>
            <Link href="/" className={styles.brand} aria-label="EV Grid home">
              <Image src="/ev-grid-logo-teal.webp?v=2" alt="" width={38} height={38} />
              <span><strong>EV Grid</strong><small>Charge. Share. Go.</small></span>
            </Link>
            <p>Charging for drivers, hosts and station operators across Pakistan.</p>
            <div className={styles.actions}>
              {androidApkReady && <a className={styles.apk} href={androidApkUrl} download><Download size={17} aria-hidden="true" />Android app (APK)</a>}
              <Link className={styles.news} href="/features/newsletter" prefetch={false}><Mail size={16} aria-hidden="true" />Get news by email</Link>
            </div>
          </div>
          {groups.filter(group => commerceVisible || group.heading !== 'Marketplace').map(group => (
            <nav key={group.heading} aria-label={group.heading} className={styles.group}>
              <h2>{group.heading}</h2>
              {group.links.map(([label, href]) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}
            </nav>
          ))}
        </div>
        <div className={styles.bottom}>
          <p>© {new Date().getFullYear()} EV Grid</p>
          <nav aria-label="Legal">
            <Link href="/partner-policy" prefetch={false}>Platform policies</Link>
            <Link href="/support" prefetch={false}>Contact</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
