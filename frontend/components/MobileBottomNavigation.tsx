'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Store, UserRound, Wrench, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { activeModule, moduleLink, modules } from '@/lib/module-navigation';
import { portalRole } from '@/lib/roles';

const icons = { charging: Zap, marketplace: Store, services: Wrench };

export default function MobileBottomNavigation() {
  const auth = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = activeModule(pathname, params.get('section'));
  const isDriver = portalRole(auth.roles) === 'driver';
  const browsing = pathname === '/' || selected === 'marketplace' || selected === 'services';
  const visible = auth.user
    ? isDriver && !/^\/(login|register|reset-password|collaborator|maintenance)(\/|$)/.test(pathname)
    : !auth.loading && browsing;

  useEffect(() => {
    document.documentElement.classList.toggle('ev-has-bottom-nav', visible);
    return () => document.documentElement.classList.remove('ev-has-bottom-nav');
  }, [visible]);

  if (!visible) return null;
  return (
    <nav className="ev-bottom-nav" aria-label="Main sections">
      {modules.map(module => {
        const Icon = icons[module.id];
        const { href, label } = moduleLink(module, isDriver);
        return <Link key={module.id} href={href} aria-current={selected === module.id ? 'location' : undefined}>
          <Icon size={20} aria-hidden="true"/><span>{label}</span>
        </Link>;
      })}
      <Link href={auth.user ? '/profile' : '/login'} aria-current={pathname === '/profile' ? 'page' : undefined}>
        <UserRound size={20} aria-hidden="true"/><span>{auth.user ? 'Account' : 'Log in'}</span>
      </Link>
    </nav>
  );
}
