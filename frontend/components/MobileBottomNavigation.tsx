'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CalendarDays, House, LogIn, MapPin, Route, Store, UserRound, Wrench, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { commerceVisible } from '@/lib/commerce-visibility';
import { portalRole } from '@/lib/roles';
import styles from './MobileBottomNavigation.module.css';

type Item = { label: string; href: string; Icon: LucideIcon; active: boolean };

const under = (pathname: string, ...prefixes: string[]) =>
  prefixes.some(prefix => pathname === prefix || pathname.startsWith(prefix + '/'));

export default function MobileBottomNavigation() {
  const auth = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const section = params.get('section');
  const view = params.get('view');
  const isDriver = portalRole(auth.roles) === 'driver';
  // Sign-in state is only known in the browser, so render after mount to match the server HTML.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const browsing = pathname === '/' || under(pathname, '/marketplace', '/services');
  const visible = mounted && (auth.user
    ? isDriver && !/^\/(login|register|reset-password|collaborator|maintenance|dashboard\/welcome)(\/|$)/.test(pathname)
    : !auth.loading && browsing);

  useEffect(() => {
    document.documentElement.classList.toggle('ev-has-bottom-nav', visible);
    return () => document.documentElement.classList.remove('ev-has-bottom-nav');
  }, [visible]);

  if (!visible) return null;

  const findActive = (pathname === '/dashboard/driver' && (view === 'explore' || view === 'saved'))
    || (pathname === '/' && section === 'Find Chargers');
  const commerce: Item[] = commerceVisible ? [
    { label: 'Market', href: '/marketplace', Icon: Store, active: under(pathname, '/marketplace') },
    { label: 'Services', href: '/services', Icon: Wrench, active: under(pathname, '/services') },
  ] : [];

  const items: Item[] = auth.user ? [
    { label: 'Home', href: '/dashboard/driver', Icon: House, active: pathname === '/dashboard/driver' && !findActive },
    { label: 'Find', href: '/dashboard/driver?view=explore', Icon: MapPin, active: findActive },
    { label: 'Bookings', href: '/dashboard/bookings', Icon: CalendarDays, active: under(pathname, '/dashboard/bookings', '/dashboard/sessions') },
    // With the marketplace on, it takes the journey slot; Plan a journey stays in the portal menu.
    ...(commerceVisible ? commerce.slice(0, 1) : [{ label: 'Journey', href: '/dashboard/journey', Icon: Route, active: under(pathname, '/dashboard/journey', '/journey') }]),
    { label: 'Account', href: '/profile', Icon: UserRound,
active: under(pathname, '/profile', '/settings', '/notifications', '/messages', '/vehicles', '/dashboard/vehicles') },
  ] : [
    { label: 'Home', href: '/', Icon: House, active: pathname === '/' && !section },
    { label: 'Chargers', href: '/?section=Find%20Chargers', Icon: MapPin, active: findActive },
    ...commerce,
    { label: 'Log in', href: '/login', Icon: LogIn, active: false },
  ];

  return (
    <nav className={`ev-bottom-nav ${styles.nav}`} aria-label="Main sections">
      <ul className={styles.list} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(({ label, href, Icon, active }) => (
          <li key={label}>
            <Link href={href} className={styles.item} aria-current={active ? 'page' : undefined}>
              <span className={styles.indicator}><Icon size={21} strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" /></span>
              <span className={styles.label}>{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
