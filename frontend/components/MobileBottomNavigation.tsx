'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Store, UserRound, Wrench, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { activeModule, modules } from '@/lib/module-navigation';

const icons = { charging: Zap, marketplace: Store, services: Wrench };

export default function MobileBottomNavigation() {
  const auth = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = activeModule(pathname, params.get('section'));
  const browsing = pathname === '/' || selected === 'marketplace' || selected === 'services';
  const visible = auth.user
    ? auth.roles.includes('driver') && !/^\/(login|register|reset-password|collaborator)(\/|$)/.test(pathname)
    : !auth.loading && browsing;

  useEffect(() => {
    document.documentElement.classList.toggle('ev-has-bottom-nav', visible);
    return () => document.documentElement.classList.remove('ev-has-bottom-nav');
  }, [visible]);

  if (!visible) return null;
  return (
    <nav className="ev-bottom-nav" aria-label="Main sections">
      {modules.map(({ id, href, label }) => {
        const Icon = icons[id];
        const destination = id === 'charging' && auth.roles.includes('driver')
          ? '/dashboard/driver?view=explore'
          : href;
        return <Link key={id} href={destination} aria-current={selected === id ? 'location' : undefined}>
          <Icon size={20} aria-hidden="true"/><span>{label}</span>
        </Link>;
      })}
      <Link href={auth.user ? '/profile' : '/login'} aria-current={pathname === '/profile' ? 'page' : undefined}>
        <UserRound size={20} aria-hidden="true"/><span>{auth.user ? 'Account' : 'Log in'}</span>
      </Link>
    </nav>
  );
}
