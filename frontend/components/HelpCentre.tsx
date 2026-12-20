import Link from 'next/link';
import { CalendarDays, Car, ChevronRight, CircleHelp, CirclePlay, Mail, PlugZap, ShieldCheck, type LucideIcon } from 'lucide-react';
import { driverGuideVideoUrl } from '@/lib/driver-guide';
import { contactEmail, contactMailto } from '@/lib/public-site';
import SupportForm from '@/app/(public-info)/support/SupportForm';
import type { AccountRole } from '@/lib/roles';
import PortalFrame from './PortalFrame';
import styles from './HelpCentre.module.css';

type Shortcut = { href: string; title: string; text: string; Icon: LucideIcon; external?: boolean; mailto?: boolean };

function shortcuts(role: AccountRole | null): Shortcut[] {
  const emailShortcut: Shortcut = { href: contactMailto(), title: 'Email EV Grid', text: contactEmail, Icon: Mail, mailto: true };
  const faq = { href: '/faq', title: 'Browse FAQs', text: 'Quick answers about charging, pricing and listings.', Icon: CircleHelp };
  if (role === 'host' || role === 'station_operator') {
    const base = role === 'host' ? '/dashboard/host' : '/dashboard/station';
    return [emailShortcut, faq,
      { href: `${base}/bookings`, title: 'Bookings', text: 'Find the booking you need help with.', Icon: CalendarDays },
      { href: `${base}/chargers`, title: 'Chargers', text: 'Update a price, connector or status.', Icon: PlugZap },
      { href: '/application-status', title: 'Verification', text: 'See where your application stands.', Icon: ShieldCheck }];
  }
  if (role === 'driver') return [emailShortcut, faq,
    { href: driverGuideVideoUrl, title: 'Video guide', text: 'Watch how to find, book and use a charger.', Icon: CirclePlay, external: true },
    { href: '/dashboard/bookings', title: 'My bookings', text: 'Find the booking you need help with.', Icon: CalendarDays },
    { href: '/dashboard/vehicles', title: 'My vehicles', text: 'Add or change your EV and connector.', Icon: Car }];
  return [emailShortcut, faq];
}

/** Help & support inside the portal: the public contact form, filled in for the signed-in person, plus shortcuts. */
export default function HelpCentre({ role, name, email }: { role: AccountRole | null; name?: string; email?: string }) {
  return (
    <PortalFrame role={role ?? undefined} title="Help & support">
      <div className={styles.page}>
        <header>
          <h1>Help &amp; support</h1>
          <p>Send us a message below or email <a href={contactMailto()}>{contactEmail}</a>, or check the shortcuts for a quick answer.</p>
        </header>
        <div className={styles.columns}>
          <SupportForm name={name} email={email} />
          <nav className={styles.shortcuts} aria-label="Help shortcuts">
            <h2>Quick help</h2>
            {shortcuts(role).map(({ href, title, text, Icon, external, mailto }) => {
              const content = <>
                <span className={styles.icon} aria-hidden="true"><Icon size={19} /></span>
                <span><strong>{title}</strong><small>{text}</small></span>
                <ChevronRight size={17} aria-hidden="true" />
              </>;
              if (mailto) return <a key={href} href={href}>{content}</a>;
              return external
                ? <a key={href} href={href} target="_blank" rel="noopener noreferrer">{content}</a>
                : <Link key={href} href={href}>{content}</Link>;
            })}
          </nav>
        </div>
      </div>
    </PortalFrame>
  );
}
